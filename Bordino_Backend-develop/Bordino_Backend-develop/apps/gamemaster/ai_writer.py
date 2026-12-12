"""«متن‌ها رو هوش مصنوعی بنویسه» (2026-12-12, the owner: «only AI if it is available, put its option»).

A creator who answered «برای کیه؟» may ask for the game's texts to be written by Claude for that
person instead of our pre-written variants. Iran cannot reach the Claude API, so the writing happens
in deploy/gm-writer/writer.py on the dev box, reached through the prod → dev tunnel
(settings.GM_AI_WRITER_URL + GM_AI_WRITER_SECRET).

The game is always made first, at once, with the pre-written texts (quick.py). The writing runs in
the background (tasks.gamemaster_ai_write) and replaces only the texts listed in FIELDS, only after
each one passed check() (length, the words it must keep, no answer the player still has to find), and
only if nobody changed the game meanwhile. Any failure leaves the pre-written texts: the option can
never cost the creator their game.

The state of a game's writing lives in the cache (gm-ai:<id>, a day), with the answers it was written
from, so «یه نسخهٔ دیگه بنویس» can ask again. The option is offered only while the writer answers
its health check (`available()`), and each creator has a daily number of writes (GM_AI_PER_DAY).
"""

from __future__ import annotations

import hashlib
import json
import logging
import re
import urllib.error
import urllib.request

from django.conf import settings
from django.core.cache import cache
from django.db import transaction
from django.utils import timezone

from apps.gamemaster import quick

log = logging.getLogger(__name__)

TTL = 24 * 3600
STALE_SECONDS = 180  # (a «writing» older than this: the worker died; shown as failed)
HEALTH_KEY = "gm-ai:health"

# Per template, the texts that may be written again: key → (where, what it is for, limit, words to keep).
# where = ("title",) for the game's own field, or ("s1", "question") for a stage's field.
# A text the creator wrote themselves (a «پیام» or an ending) is never in the list: see fields().
FIELDS = {
    "maybe_you_dont_know": [
        ("title", ("title",), "عنوان بازی؛ روی دعوت دیده می‌شه.", 70, ()),
        ("story", ("story",), "پیام شروع: سلام، مناسبت، و اینکه یه چیزی گم کرده و فقط اون می‌تونه کمک کنه پیداش کنه.", 400, ()),
        ("s1_question", ("s1", "question"), "تنها سؤال بازی: اولین جایی که همدیگه رو دیدن کجا بود؟ جوابش اسم همون جاست.", 150, ()),
        ("completion_message", ("completion_message",), "پیام آخر، بعد از جواب درست: که پیدا کرد، و همون مناسبت.", 400, ()),
    ],
    "birthday": [
        ("title", ("title",), "عنوان بازی تولد؛ روی دعوت دیده می‌شه.", 70, ()),
        ("story", ("story",), "پیام شروع: تولدش مبارک، و اینکه چند سرنخ گذاشتی که آخرش به هدیه می‌رسه.", 400, ()),
        ("s1_text", ("s1", "text"), "یه جملهٔ کوتاه قبل از اولین سؤال.", 150, ()),
        ("s1_question", ("s1", "question"), "سؤال: اولین بار کجا همدیگه رو دیدیم؟ جوابش اسم همون جاست.", 150, ()),
        ("s2_text", ("s2", "text"), "یه جملهٔ کوتاه قبل از سؤال چندگزینه‌ای.", 150, ()),
        ("s2_question", ("s2", "question"), "سؤال چندگزینه‌ای: از بین چند چیز کوچیک، کدوم رو بیشتر از همه دوست داره؟", 120, ()),
        ("s3_text", ("s3", "text"), "پیام تولد از ته دل، از طرف سازنده.", 500, ()),
        ("s4_text", ("s4", "text"), "آخرین مرحله: بگو هدیه‌ش کجاست (همون جایی که سازنده گفته).", 300, ("gift",)),
        ("completion_message", ("completion_message",), "پیام آخر: تولدت مبارک و اینکه هدیه همون‌جاست که آخرین سرنخ گفت.", 300, ()),
    ],
    "second_witness": [
        ("story", ("story",), "پیام شروع: یه پرونده دارم که تنهایی نمی‌تونم ببندمش؛ کمک می‌کنی، کارآگاه؟ (بازی شوخ کارآگاهیه)", 300, ()),
        ("s2_text", ("s2", "text"), "مرحله‌ای که می‌گه چنگال دوم رو برای کسی خواسته و حالا ببینه برای کی؛ کنار پنجره یه میز دونفره.", 400, ()),
        ("s5_text", ("s5", "text"), "دعوت آخر: چنگال دوم مال توئه؛ و جا و زمان قرار (همون که سازنده گفته).", 400, ("cafe", "when")),
    ],
}
# (the «اولین دیدار» envelopes are rebuilt from the creator's choices on every save: first_meeting.py)

# What the writer sees of the answers: the form's own labels, choices by their label.
FORM_LABELS = {"to": "اسمش", "from": "اسم سازنده", "occasion": "مناسبت", "relation": "نسبت", "tone": "لحن",
               "place": "اولین جایی که همدیگه رو دیدن", "hint": "راهنمایی سازنده", "favorite": "چیزی که بیشتر از همه دوست داره",
               "gift": "جای هدیه", "cafe": "جای قرار", "when": "زمان قرار", "joke": "شوخی همیشگی بینشون"}
CHOICES = {"occasion": quick.OCCASIONS, "relation": quick.RELATIONS, "tone": quick.TONES}


def offered(template: str | None) -> bool:
    return template in FIELDS


def configured() -> bool:
    from apps.gamemaster import services  # pylint: disable=import-outside-toplevel

    on = str(services.setting("GM_AI_WRITER") or "off").lower() in ("on", "true", "1")
    return on and bool(getattr(settings, "GM_AI_WRITER_URL", "")) and bool(getattr(settings, "GM_AI_WRITER_SECRET", ""))


def _call(path: str, body: dict | None = None, timeout: float = 90.0) -> tuple[int, dict]:
    url = settings.GM_AI_WRITER_URL.rstrip("/") + path
    data = json.dumps(body, ensure_ascii=False).encode() if body is not None else None
    req = urllib.request.Request(url, data=data, method="POST" if data is not None else "GET")
    req.add_header("Authorization", f"Bearer {settings.GM_AI_WRITER_SECRET}")
    req.add_header("Content-Type", "application/json")
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:  # noqa: S310 (our own writer's address)
            return r.status, json.loads(r.read() or b"{}")
    except urllib.error.HTTPError as exc:
        try:
            return exc.code, json.loads(exc.read() or b"{}")
        except ValueError:
            return exc.code, {}
    except (urllib.error.URLError, OSError, ValueError):
        return 0, {}


def available() -> bool:
    """Configured and the writer says it is ready (asked at most once a minute)."""
    if not configured():
        return False
    known = cache.get(HEALTH_KEY)
    if known is None:
        status, body = _call("/health", timeout=3.0)
        known = status == 200 and body.get("ready") is True
        cache.set(HEALTH_KEY, known, 60 if known else 30)
    return bool(known)


def _key(game_id) -> str:
    return f"gm-ai:{game_id}"


def _quota_key(user) -> str:
    return f"gm-ai-n:{user.pk}:{timezone.localdate().isoformat()}"


def left_today(user) -> int:
    from apps.gamemaster import services  # pylint: disable=import-outside-toplevel

    try:
        per_day = max(0, int(services.setting("GM_AI_PER_DAY")))
    except (TypeError, ValueError):
        per_day = 10
    return max(0, per_day - int(cache.get(_quota_key(user)) or 0))


def _take(user) -> bool:
    if left_today(user) <= 0:
        return False
    key = _quota_key(user)
    cache.add(key, 0, 2 * 24 * 3600)
    cache.incr(key)
    return True


def fingerprint(definition: dict) -> str:
    return hashlib.sha256(json.dumps(definition, sort_keys=True, ensure_ascii=False).encode()).hexdigest()


def fields(template: str, about: dict) -> list[tuple]:
    """FIELDS for this game, without the texts the creator wrote themselves."""
    own = set()
    if about.get("ending"):
        own.add("completion_message")
    if about.get("message"):
        own.add("s3_text")
    return [f for f in FIELDS.get(template, []) if f[0] not in own]


def _get(definition: dict, where: tuple) -> str | None:
    if len(where) == 1:
        return definition.get(where[0])
    stage = next((s for s in definition.get("stages") or [] if s.get("id") == where[0]), None)
    return None if stage is None else (stage.get(where[1]) or "")


def _set(definition: dict, where: tuple, text: str):
    if len(where) == 1:
        definition[where[0]] = text
        return
    stage = next(s for s in definition["stages"] if s.get("id") == where[0])
    stage[where[1]] = text


def _stage_order(definition: dict) -> dict:
    return {s.get("id"): i for i, s in enumerate(definition.get("stages") or [])}


def _secrets(definition: dict) -> list[tuple[int, str]]:
    """(stage position, answer) for each answer the player has to find: typed answers, and a choice
    with a single right option (a choice where every option is right hides nothing)."""
    out = []
    for i, s in enumerate(definition.get("stages") or []):
        answers = [a for a in s.get("answers") or [] if a]
        if s.get("type") == "question" or (s.get("type") == "choice" and len(answers) == 1):
            out += [(i, a) for a in answers]
    return out


def _norm(text: str) -> str:
    text = text.replace("ي", "ی").replace("ك", "ک").replace("‌", " ")
    return " ".join(text.split())


def _names(text: str, secret: str) -> bool:
    """Whether the text says this answer, as a word or words of its own."""
    s = _norm(secret)
    return bool(s) and re.search(rf"(?<!\w){re.escape(s)}(?!\w)", _norm(text)) is not None


def request_for(template: str, about: dict, definition: dict, again: bool = False) -> dict:
    form = {}
    for fid, label in FORM_LABELS.items():
        value = about.get(fid)
        if fid in CHOICES:
            value = CHOICES[fid].get(value or "")
        if value:
            form[label] = value
    out = []
    for key, where, job, limit, keep in fields(template, about):
        now = _get(definition, where)
        if now is None:
            continue
        out.append({"key": key, "job": job, "now": now, "max": limit, "keep": [about[k] for k in keep if about.get(k)]})
    return {
        "template": template,
        "form": form,
        "secrets": [a for _i, a in _secrets(definition)],
        "fields": out,
        "again": again,
    }


def check(template: str, about: dict, definition: dict, texts: dict) -> dict:
    """{key: text} for the texts that may be used; every other one keeps the pre-written version."""
    order = _stage_order(definition)
    secrets = _secrets(definition)
    accepted = {}
    for key, where, _job, limit, keep in fields(template, about):
        text = texts.get(key)
        if not isinstance(text, str):
            continue
        text = text.replace("ي", "ی").replace("ك", "ک").strip()
        if not text or len(text) > limit:
            continue
        if any(c in text for c in "[]{}<>") or re.search(r"https?://|www\.", text):
            continue
        if any(_norm(about[k]) not in _norm(text) for k in keep if about.get(k)):
            continue
        # (a text before or on a stage must not say that stage's answer, or a later one's; the ending may)
        at = order.get(where[0], -1) if len(where) == 2 else (len(order) if where[0] == "completion_message" else -1)
        if any(i >= at and _names(text, answer) for i, answer in secrets):
            continue
        accepted[key] = text
    return accepted


def apply(template: str, about: dict, definition: dict, accepted: dict) -> dict:
    out = json.loads(json.dumps(definition))
    for key, where, *_rest in fields(template, about):
        if key in accepted:
            _set(out, where, accepted[key])
    return out


# ── the state of a game's writing ──


def state(game) -> dict | None:
    """For the creator's game payload: {"state": writing|done|failed, "reason", "kept", "again"}."""
    entry = cache.get(_key(game.pk))
    if not entry:
        return None
    out = {k: entry.get(k) for k in ("state", "reason", "kept", "total")}
    if out["state"] == "writing" and timezone.now().timestamp() - entry.get("at", 0) > STALE_SECONDS:
        out.update(state="failed", reason="timeout")
    out["again"] = out["state"] != "writing" and available() and left_today(game.owner.user) > 0
    return out


def start(game, about: dict, again: bool = False) -> dict:
    """Asks for the texts in the background (after the current transaction commits)."""
    from apps.gamemaster import tasks  # pylint: disable=import-outside-toplevel

    entry = {"state": "writing", "about": about, "base": fingerprint(game.draft), "again": again,
             "at": timezone.now().timestamp()}
    if not offered(game.template) or not available():
        entry.update(state="failed", reason="unavailable")
    elif not _take(game.owner.user):
        entry.update(state="failed", reason="limit")
    cache.set(_key(game.pk), entry, TTL)
    if entry["state"] == "writing":
        transaction.on_commit(lambda: tasks.gamemaster_ai_write.delay(str(game.pk)))
    return entry


def again(user, game_id):
    """«یه نسخهٔ دیگه بنویس»: the same answers, written once more (one of today's writes)."""
    from apps.gamemaster import services  # pylint: disable=import-outside-toplevel

    with transaction.atomic():
        game = services.owned(user, game_id, lock=True)
        entry = cache.get(_key(game.pk))
        if not entry or not entry.get("about"):
            raise services.GameMasterError("جواب‌های «برای کیه؟» این بازی دیگه نیست؛ متن‌ها رو توی ویرایشگر عوض کن.", "invalid")
        current = state(game)
        if current and current["state"] == "writing":
            raise services.GameMasterError("هنوز داره می‌نویسه؛ چند لحظه صبر کن.", "locked")
        if game.status not in services.EDITABLE:
            raise services.GameMasterError("این بازی الان قابل ویرایش نیست.", "locked")
        if not available():
            raise services.GameMasterError("نوشتن با هوش مصنوعی الان در دسترس نیست.", "unavailable")
        if left_today(user) <= 0:
            raise services.GameMasterError("سهم امروزت از نوشتن با هوش مصنوعی تموم شده؛ فردا دوباره امتحان کن.", "limit")
        start(game, entry["about"], again=True)
    return game


def run(game_id: str) -> str:
    """The background job: ask the writer, check each text, put the good ones in the draft."""
    from apps.gamemaster import services  # pylint: disable=import-outside-toplevel
    from apps.gamemaster.models import Game  # pylint: disable=import-outside-toplevel

    entry = cache.get(_key(game_id))
    if not entry or entry.get("state") != "writing":
        return "nothing"

    def finish(state_: str, reason: str = "", **extra) -> str:
        cache.set(_key(game_id), {**entry, "state": state_, "reason": reason, **extra}, TTL)
        return state_ + (f":{reason}" if reason else "")

    game = Game.objects.filter(pk=game_id).select_related("owner__user").first()
    if game is None:
        return finish("failed", "gone")
    about = entry["about"]
    request = request_for(game.template, about, game.draft, again=entry.get("again", False))
    if not request["fields"]:
        return finish("failed", "nothing")
    status, body = _call("/write", request)
    if status != 200 or not isinstance(body.get("texts"), dict):
        log.warning("gm ai write for %s: writer answered %s %s", game_id, status, body.get("error"))
        return finish("failed", {422: "refused", 429: "busy", 503: "busy"}.get(status, "writer"))
    with transaction.atomic():
        game = Game.objects.select_for_update().select_related("owner__user").get(pk=game_id)
        if game.status not in services.EDITABLE or fingerprint(game.draft) != entry["base"]:
            return finish("failed", "edited")
        accepted = check(game.template, about, game.draft, body["texts"])
        if not accepted:
            return finish("failed", "checks")
        services.save_draft(game.owner.user, game.pk, apply(game.template, about, game.draft, accepted))
        services.audit(game, None, "ai_write", kept=len(accepted), total=len(request["fields"]), model=body.get("model", ""),
                       usage=body.get("usage") or {})
    return finish("done", kept=len(accepted), total=len(request["fields"]))
