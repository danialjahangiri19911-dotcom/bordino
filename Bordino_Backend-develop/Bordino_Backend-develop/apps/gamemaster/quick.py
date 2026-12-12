"""«برای کیه؟» (2026-12-12, the owner, after joygram.io): a personal game made from a few answers about
the person it is for, not from game fields. The creator picks a template, says who it is for (a name,
their own name, the occasion, how they know each other, a tone) and answers the template's own questions
in plain words («اولین بار کجا همدیگه رو دیدید؟»). Everything the player reads is written here from
those answers; the creator can still change any of it later in the editor.

`forms()` is what the app shows (one form per template); `build()` turns the answers into a definition.
Nothing here is saved: services.create_game() stores the result as a normal draft.
"""

from __future__ import annotations

import hashlib

from apps.gamemaster import first_meeting, starters

TEXT_MAX = 60
NOTE_MAX = 400
NAME_MAX = 40

# ── the common questions ──

OCCASIONS = {
    "birthday": "تولد",
    "anniversary": "سالگرد",
    "miss": "دلتنگی",
    "thanks": "تشکر",
    "sorry": "آشتی",
    "just": "بی‌مناسبت",
}
RELATIONS = {
    "love": "عشقم / همسرم",
    "friend": "دوست",
    "family": "خانواده",
    "work": "همکار",
}
TONES = {
    "warm": "احساسی",
    "fun": "شوخ",
    "romantic": "عاشقانه",
}
# (romantic only for a partner: «دوستت دارم» to a colleague is not what anyone meant)
ROMANTIC_FOR = {"love"}

# One line per occasion and tone: said at the start and again at the end.
OCCASION_LINES = {
    "birthday": {"warm": "تولدت مبارک", "fun": "تولدت مبارک! یه سال دیگه بزرگ‌تر شدی 😄", "romantic": "تولدت مبارک، قشنگ‌ترین اتفاق زندگیم"},
    "anniversary": {"warm": "سالگردمون مبارک", "fun": "سالگردمون مبارک! یه سال دیگه منو تحمل کردی 😄", "romantic": "سالگردمون مبارک؛ هنوزم مثل روز اول دوستت دارم"},
    "miss": {"warm": "دلم برات تنگ شده", "fun": "دلم برات تنگ شده؛ حتی برای غرغرهات 😄", "romantic": "دلم برات یه ذره شده"},
    "thanks": {"warm": "ممنونم که هستی", "fun": "ممنونم که هستی؛ واقعاً بدون تو چی کار می‌کردم؟ 😄", "romantic": "ممنونم که توی زندگیمی"},
    "sorry": {"warm": "ببخشید؛ دلم می‌خواد دوباره مثل قبل باشیم", "fun": "قهر بسه دیگه؛ آشتی؟ 😄", "romantic": "ببخشید عزیزم؛ بدون تو هیچی خوب نیست"},
    "just": {"warm": "فقط خواستم بدونی چقدر برام عزیزی", "fun": "هیچ مناسبتی نداره؛ فقط دلم خواست 😄", "romantic": "فقط خواستم بدونی چقدر دوستت دارم"},
}


def _field(fid, kind, label, *, required=False, hint="", placeholder="", options=None, max_len=TEXT_MAX, default=""):
    f = {"id": fid, "kind": kind, "label": label, "required": required, "hint": hint, "placeholder": placeholder, "max": max_len}
    if options is not None:
        f["options"] = [{"value": v, "label": label_} for v, label_ in options]
    if default:
        f["default"] = default
    return f


TO = _field("to", "text", "اسمش", required=True, placeholder="مثلاً سارا", max_len=NAME_MAX, hint="همین اسم توی بازی صداش می‌زنه.")
FROM = _field("from", "text", "اسم تو", placeholder="مثلاً علی", max_len=NAME_MAX, hint="توی دعوت می‌بینه «از طرف …». خالی بمونه، اسم حسابت نشون داده می‌شه.")
OCCASION = _field("occasion", "choice", "مناسبت", required=True, options=OCCASIONS.items())
RELATION = _field("relation", "choice", "چه نسبتی با هم دارید؟", required=True, options=RELATIONS.items())
TONE = _field("tone", "choice", "لحن", options=TONES.items(), default="warm", hint="«عاشقانه» فقط وقتی نسبت «عشقم / همسرم» باشه.")

PLACE = _field(
    "place", "text", "اولین بار کجا همدیگه رو دیدید؟", required=True, placeholder="مثلاً کافه نارنج",
    hint="این جواب بازیه و فقط شما دوتا می‌دونید؛ اسم یه جا یا یه کلمه بهتر از یه جمله‌ست.",
)
HINT = _field("hint", "text", "اگه یادش نیومد، یه راهنمایی کوچیک (اختیاری)", placeholder="مثلاً یه کافه نزدیک دانشگاه بود…")

FORMS = {
    "maybe_you_dont_know": [
        TO, FROM, OCCASION, RELATION, TONE, PLACE, HINT,
        _field("ending", "note", "وقتی پیدا کرد، آخرش چی بخونه؟ (اختیاری)", max_len=NOTE_MAX,
               hint="خالی بمونه، یه پیام مناسب همین مناسبت و لحن براش می‌نویسیم."),
    ],
    "birthday": [
        TO, FROM, RELATION, TONE, PLACE, HINT,
        _field("favorite", "text", "از بین چیزهای کوچیک، چی رو بیشتر از همه دوست داره؟", required=True, placeholder="مثلاً گل",
               hint="یه کلمه؛ توی بازی کنار دو تا گزینهٔ دیگه می‌آد و باید درستشو انتخاب کنه."),
        _field("message", "note", "یه پیام از ته دل (اختیاری)", max_len=NOTE_MAX, hint="خالی بمونه، یه پیام تولد به همین لحن می‌نویسیم."),
        _field("gift", "text", "هدیه‌ش کجاست؟", required=True, placeholder="مثلاً توی کمد، طبقهٔ دوم", hint="آخر بازی همینو می‌خونه و می‌ره سراغش."),
    ],
    "second_witness": [
        TO, FROM,
        _field("cafe", "text", "کجا دعوتش می‌کنی؟", required=True, placeholder="مثلاً کافه نارنج"),
        _field("when", "text", "کِی؟", required=True, placeholder="مثلاً پنجشنبه ساعت ۶"),
        _field("joke", "note", "اون شوخی همیشگی بینتون (اختیاری)", max_len=NOTE_MAX,
               hint="خالی بمونه، همون شوخی کیک و چنگال قالب می‌مونه."),
    ],
    first_meeting.KEY: [
        TO, FROM,
        _field("feeling", "choice", "اولین بار که دیدیش، بیشتر چه حسی داشتی؟", required=True,
               options=[(k, label) for k, (label, _note) in first_meeting.FEELINGS.items()]),
        _field("memory", "choice", "از اون دیدار، چی بیشتر توی ذهنت موند؟", required=True,
               options=[(k, label) for k, (label, _note) in first_meeting.MEMORIES.items()]),
        _field("invites", "multi", "چه قراری واقعاً می‌تونی براش بذاری؟", required=True,
               options=[(k, label) for k, (label, _text) in first_meeting.INVITES.items()], hint="یکی یا چندتا؛ آخر بازی خودش انتخاب می‌کنه."),
        _field("secret", "note", "یه چیزی که اون روز ته دلت گفتی و هیچ‌وقت بهش نگفتی (اختیاری)", max_len=first_meeting.SECRET_MAX),
    ],
}


def forms() -> dict:
    """{template: [field, …]} for the app's «برای کیه؟» step."""
    return FORMS


class QuickError(Exception):
    def __init__(self, errors: dict):
        super().__init__("چند جواب هنوز کامل نیست.")
        self.errors = errors


def _clean(template: str, about) -> dict:
    """The answers, checked against the template's form; {"about.<id>": message} when something is off."""
    raw = about if isinstance(about, dict) else {}
    out, errors = {}, {}
    for f in FORMS[template]:
        value = raw.get(f["id"])
        options = [o["value"] for o in f.get("options", [])]
        if f["kind"] in ("text", "note"):
            text = " ".join(str(value or "").split()) if f["kind"] == "text" else str(value or "").strip()
            if len(text) > f["max"]:
                errors[f"about.{f['id']}"] = f"حداکثر {f['max']} حرف."
            out[f["id"]] = text[: f["max"]]
        elif f["kind"] == "choice":
            out[f["id"]] = value if value in options else f.get("default", "")
        else:  # multi
            picked = value if isinstance(value, list) else []
            out[f["id"]] = [o for o in options if o in picked]
        if f["required"] and not out[f["id"]]:
            errors.setdefault(f"about.{f['id']}", "این را لازم داریم." if f["kind"] in ("text", "note") else "یکی را انتخاب کن.")
    if starters.unfilled(" ".join(v for v in out.values() if isinstance(v, str))):
        # (a bracket copied from the template's own sample text would leave a blank in the game)
        errors.setdefault("about", "جواب‌ها را با کلمه‌های خودت بنویس، نه با پرانتزِ قالب.")
    if errors:
        raise QuickError(errors)
    if out.get("tone") == "romantic" and out.get("relation") not in ROMANTIC_FOR:
        out["tone"] = "warm"
    return out


def answers(template: str, about) -> dict:
    """The checked answers build() writes from (ai_writer.py writes from the same)."""
    return _clean(template, about)


def _greet(a: dict) -> str:
    """«سارا عزیزم», «سارا جان» or the name alone."""
    word = {"love": "عزیزم", "friend": "جان", "family": "جان"}.get(a.get("relation", ""), "")
    return f"{a['to']} {word}".strip()


def _line(a: dict, occasion: str | None = None) -> str:
    return OCCASION_LINES[occasion or a.get("occasion") or "just"][a.get("tone") or "warm"]


def _decoys(answer: str, n: int = 2) -> list[str]:
    """Two other small things to choose from, never the answer itself; the order is fixed per answer."""
    pool = ["کتاب", "گل", "شکلات", "قهوه", "موسیقی", "سفر", "بستنی", "فیلم", "عطر", "کیک"]
    norm = answer.replace("ي", "ی").replace("ك", "ک").strip()
    rest = [x for x in pool if x != norm]
    start = int(hashlib.sha256(norm.encode()).hexdigest(), 16) % len(rest)
    return [rest[(start + i * 3) % len(rest)] for i in range(n)]


def _maybe_you_dont_know(a: dict) -> dict:
    d = starters.definition("maybe_you_dont_know")
    love = a["relation"] == "love"
    fun = a["tone"] == "fun"
    d["title"] = "یه چیزی گم کردم، کمکم می‌کنی؟" if fun else ("شاید ندونی چقدر دوستت دارم" if love else "شاید ندونی چقدر برام عزیزی")
    d["summary"] = "یه سؤال که فقط تو جوابشو می‌دونی"
    d["story"] = (
        f"سلام {_greet(a)}! {_line(a)}.\n"
        + ("یه چیزی گم کردم و فقط تو می‌تونی پیداش کنی؛ قول می‌دم سخت نباشه 😄" if fun else "یه چیزی گم کردم و فقط تو می‌تونی کمکم کنی پیداش کنم.")
    )
    s = d["stages"][0]
    s.update({"title": "یه خاطره", "question": "اولین جایی که همو دیدیم کجا بود؟", "answers": [a["place"]], "hints": [a["hint"]] if a["hint"] else []})
    if a["ending"]:
        d["completion_message"] = a["ending"]
    elif fun:
        d["completion_message"] = f"آفرین کارآگاه! یادت بود 😄\n{_line(a)}."
    else:
        dear = "عزیزترین جای دنیاست" if love else "یکی از عزیزترین جاهای دنیاست"
        d["completion_message"] = f"پیدا کردی! همون‌جایی که اولین بار دیدمت؛ هنوزم {dear} برام.\n{_line(a)}{' ❤️' if a['tone'] == 'romantic' else '.'}"
    return d


BIRTHDAY_NOTES = {
    "warm": "یه سال دیگه کنارت گذشت و هنوزم هر روزش برام قشنگ بود. ممنونم که هستی.",
    "fun": "یه سال دیگه گذشت و تو هنوزم همون آدم بامزه‌ای هستی که همه رو می‌خندونه. فقط شمع‌هات دارن زیاد می‌شن 😄",
    "romantic": "هر سال که کنارت می‌گذره، بیشتر مطمئن می‌شم قشنگ‌ترین اتفاق زندگیم تویی.",
}


def _birthday(a: dict) -> dict:
    d = starters.definition("birthday")
    fun = a["tone"] == "fun"
    d["title"] = f"یه معما برای تولدت، {a['to']}"
    d["summary"] = "سرنخ‌ها رو دنبال کن تا به هدیه‌ت برسی."
    d["story"] = (
        f"سلام {_greet(a)}! امروز روز توئه. {_line(a, 'birthday')}.\n"
        + "چند تا سرنخ برات گذاشتم؛ هر کدومو حل کنی، بعدی باز می‌شه و آخرش به هدیه‌ت می‌رسی."
        + (" تقلب ممنوع 😄" if fun else "")
    )
    s1, s2, s3, s4 = d["stages"]
    s1.update({"title": "خاطرهٔ اول", "text": "بریم سراغ اولین سرنخ.", "question": "اولین بار کجا همدیگه رو دیدیم؟", "answers": [a["place"]], "hints": [a["hint"]] if a["hint"] else []})
    first, second = _decoys(a["favorite"])
    s2.update({"title": "یه انتخاب", "text": "اینو باید دیگه بدونی 😉" if fun else "", "question": "کدوم رو بیشتر از همه دوست داری؟", "options": [first, a["favorite"], second], "answers": [a["favorite"]]})
    s3.update({"title": "یه پیام", "text": a["message"] or BIRTHDAY_NOTES[a["tone"]]})
    s4.update({"title": "هدیه", "text": f"هدیه‌ت اینجاست: {a['gift']} 🎁"})
    d["completion_message"] = f"تولدت مبارک {a['to']}! 🎉\nهدیه‌ت همون‌جاست که آخرین سرنخ گفت."
    return d


def _second_witness(a: dict) -> dict:
    d = starters.definition("second_witness")
    d["story"] = f"{a['to']}، یه پرونده دارم که تنهایی نمی‌تونم ببندمش. سه دقیقه وقت داری، کارآگاه؟"
    by_id = {s["id"]: s for s in d["stages"]}
    if a["joke"]:
        by_id["s3"]["text"] = a["joke"]
    by_id["s5"]["text"] = by_id["s5"]["text"].replace("پنجشنبه ساعت ۶، کافه‌ی نارنج؟", f"{a['when']}، {a['cafe']}؟")
    return d


def _first_meeting(a: dict) -> dict:
    choices = first_meeting.defaults()
    choices.update({
        "to": a["to"],
        "feeling": a["feeling"], "feeling_note": first_meeting.FEELINGS[a["feeling"]][1],
        "memory": a["memory"], "memory_note": first_meeting.MEMORIES[a["memory"]][1],
        "invites": {k: {"on": k in a["invites"], "text": text} for k, (_label, text) in first_meeting.INVITES.items()},
        "secret": a["secret"],
    })
    return first_meeting.build(choices)


BUILDERS = {
    "maybe_you_dont_know": _maybe_you_dont_know,
    "birthday": _birthday,
    "second_witness": _second_witness,
    first_meeting.KEY: _first_meeting,
}


def build(template: str, about) -> dict:
    """The whole game from the answers (raises QuickError with the fields to fix)."""
    if template not in FORMS:
        raise QuickError({"template": "این قالب فرم «برای کیه؟» ندارد."})
    a = _clean(template, about)
    d = BUILDERS[template](a)
    if a.get("from"):
        d["presenter"] = a["from"]
    return d
