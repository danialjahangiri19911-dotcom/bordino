"""A private game's invitation by SMS and its game code, and the players' answers for its creator
(2026-12-05).

- The code: 10 random digits per game (Game.invite_code), mapped to the game here. It opens exactly what
  the game's invite link opens, through the same function (missions.start_by_invite), so it works only
  while that link does (published, private, not archived) — the same access and revocation rules.
- The SMS: one fixed transactional message from Bordino's Kavenegar account (sender line
  GM_SMS_INVITE_SENDER, or an approved template GM_SMS_INVITE_TEMPLATE). It says nothing of the creator
  or the game: Bordino, the code-entry address, the code. A request id makes a double tap or a retry the
  same send; «accepted» means the provider took the request, never that it was delivered.
- The answers: what each player submitted at each stage that asks for one (typed or picked), as they
  saw it (the published stage never changes). Reading a card or a reveal button is not an answer.
  Only the game's owner reads them; a code or link only lets you play.
"""

import hashlib
import logging
import re
import secrets
from datetime import timedelta

from django.conf import settings
from django.db import IntegrityError, transaction
from django.utils import timezone

from apps.gamemaster.models import Game, GameSmsInvite

log = logging.getLogger(__name__)

CODE_DIGITS = 10
DIGITS = str.maketrans("۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩", "01234567890123456789")
INVALID_CODE = "این کد معتبر نیست. دوباره بررسیش کن."
SHARED_NOTE = "جواب‌هایی که ثبت می‌کنی برای سازندهٔ همین بازی نمایش داده می‌شن."
GUEST = "بازیکن مهمان"


def _services():
    from apps.gamemaster import services  # pylint: disable=import-outside-toplevel

    return services


# ── the code ──


def normalize_code(raw) -> str:
    """Pasted or typed: Persian, Arabic or Latin digits, spaces and dashes — only its digits."""
    return re.sub(r"\D", "", str(raw or "").translate(DIGITS))


def invite_code(game: Game) -> str:
    """The game's code (made the first time it is asked for; random, never derived from anything)."""
    if not game.invite_code:
        for _ in range(8):
            code = "".join(secrets.choice("0123456789") for _ in range(CODE_DIGITS))
            if code[0] == "0" or Game.objects.filter(invite_code=code).exists():
                continue
            if Game.objects.filter(pk=game.pk, invite_code__isnull=True).update(invite_code=code):
                break
        game.invite_code = Game.objects.values_list("invite_code", flat=True).get(pk=game.pk)
    return game.invite_code


def join_url() -> str:
    return f"{_services().public_base()}/pwa/play"


def open_by_code(customer, raw):
    """The private game this code opens, joined (or reopened) as its invite link would; anything else
    (an unknown code, a public game, a game not open now) is the same «not valid»."""
    from apps.missions import mystery  # pylint: disable=import-outside-toplevel
    from apps.missions.services import MissionError  # pylint: disable=import-outside-toplevel

    code = normalize_code(raw)
    game = Game.objects.filter(invite_code=code).first() if len(code) == CODE_DIGITS else None
    if game is None or not game.invite_token:
        raise MissionError(INVALID_CODE, "invalid_code")
    try:
        return mystery.start_by_invite(customer, game.invite_token)
    except Exception as exc:  # (not published, archived, unknown: nothing about the game is said)
        if isinstance(exc, MissionError) and exc.code in ("played", "full", "audience", "upcoming"):
            raise  # (a published game the player may not join: its own reason, nothing private in it)
        raise MissionError(INVALID_CODE, "invalid_code") from exc


# ── the SMS ──


class SmsError(Exception):
    def __init__(self, message: str, code: str = "sms_failed"):
        super().__init__(message)
        self.message = message
        self.code = code


def sms_text(code: str) -> str:
    """The message as it goes out. With an approved Kavenegar template: that template's text (as set in
    GM_SMS_INVITE_TEMPLATE_TEXT, its %token the code). Otherwise the fixed message: Bordino, the
    code-entry address and the code, each on its own line."""
    s = _services()
    template_text = str(s.setting("GM_SMS_INVITE_TEMPLATE_TEXT") or "").strip()
    if str(s.setting("GM_SMS_INVITE_TEMPLATE") or "").strip() and template_text:
        return re.sub(r"%token(?![0-9])%?", code, template_text.replace("\\n", "\n"))
    return f"بردینو | یه بازی خصوصی برات آماده‌ست.\nورود به بازی: {join_url()}\nکد بازی: {code}"


def missing_config() -> list[str]:
    """What must be set before an invitation SMS can be sent (empty: ready)."""
    s = _services()
    missing = []
    if not getattr(settings, "KAVENEGAR_API_KEY", None):
        missing.append("KAVENEGAR_API_KEY")
    if not (str(s.setting("GM_SMS_INVITE_SENDER") or "").strip() or str(s.setting("GM_SMS_INVITE_TEMPLATE") or "").strip()):
        missing.append("GM_SMS_INVITE_SENDER (شمارهٔ فرستندهٔ بردینو در کاوه‌نگار) یا GM_SMS_INVITE_TEMPLATE (قالب تأییدشده)")
    elif str(s.setting("GM_SMS_INVITE_TEMPLATE") or "").strip() and not str(s.setting("GM_SMS_INVITE_TEMPLATE_TEXT") or "").strip():
        # (without the template's text the preview could not show what really goes out)
        missing.append("GM_SMS_INVITE_TEMPLATE_TEXT (متن همان قالب، با %token برای کد)")
    if not join_url().startswith("https://"):
        missing.append("MISSIONS_PUBLIC_URL (نشانی https سایت)")
    return missing


def normalize_mobile(raw) -> str | None:
    """An Iranian mobile number as 09xxxxxxxxx (Persian/Arabic digits, spaces, +98 / 0098 accepted)."""
    digits = re.sub(r"\D", "", str(raw or "").translate(DIGITS))
    if digits.startswith("0098"):
        digits = "0" + digits[4:]
    elif digits.startswith("98") and len(digits) == 12:
        digits = "0" + digits[2:]
    elif digits.startswith("9") and len(digits) == 10:
        digits = "0" + digits
    return digits if re.fullmatch(r"09\d{9}", digits) else None


def _provider_send(phone: str, code: str) -> tuple[str, str]:
    """Hands the message to Kavenegar; (message id, its status). Raises on any refusal."""
    from kavenegar import KavenegarAPI  # pylint: disable=import-outside-toplevel

    s = _services()
    api = KavenegarAPI(settings.KAVENEGAR_API_KEY)
    template = str(s.setting("GM_SMS_INVITE_TEMPLATE") or "").strip()
    if template:
        # an approved template holds the fixed text and the address; the code is its token
        answer = api.verify_lookup({"receptor": phone, "template": template, "token": code, "type": "sms"})
    else:
        answer = api.sms_send({"sender": str(s.setting("GM_SMS_INVITE_SENDER")).strip(), "receptor": phone, "message": sms_text(code)})
    first = answer[0] if isinstance(answer, list) and answer else (answer if isinstance(answer, dict) else {})
    return str(first.get("messageid") or ""), str(first.get("statustext") or first.get("status") or "")


def send_sms_invite(user, game_id, raw_phone, request_id: str) -> GameSmsInvite:
    s = _services()
    request_id = str(request_id or "").strip()[:80]
    if not request_id:
        raise SmsError("درخواست ناقص است؛ دوباره امتحان کن.", "invalid")
    game = s.owned(user, game_id)
    # a request already handled (a double tap, a retry): its own answer, nothing sent again
    earlier = GameSmsInvite.objects.filter(sender=user, request_id=request_id, status=GameSmsInvite.Status.ACCEPTED).first()
    if earlier:
        return earlier  # (a failed one is tried again below, under the same request)
    share = s.share(game)
    if share["kind"] != "invite" or not share["active"]:
        raise SmsError("این بازی هنوز آمادهٔ دعوت نیست؛ اول منتشرش کن.", "not_ready")
    phone = normalize_mobile(raw_phone)
    if phone is None:
        raise SmsError("شمارهٔ موبایل درست نیست؛ مثل ۰۹۱۲۳۴۵۶۷۸۹ بنویسش.", "invalid_phone")
    missing = missing_config()
    if missing:
        log.error("Game Master SMS invite not sent: missing %s", ", ".join(missing))
        raise SmsError("ارسال پیامکی هنوز روی بردینو راه نیفتاده؛ فعلاً لینک رو کپی کن و خودت بفرست.", "not_configured")
    since = timezone.now() - timedelta(days=1)
    sent_today = GameSmsInvite.objects.filter(sender=user, status=GameSmsInvite.Status.ACCEPTED, create_time__gte=since).count()
    if sent_today >= int(s.setting("GM_SMS_INVITES_PER_DAY") or 0):
        raise SmsError("سقف پیامک‌های امروزت پر شده؛ فردا دوباره امتحان کن یا لینک رو کپی کن.", "limit")
    code = invite_code(game)
    phone_hash = hashlib.sha256(phone.encode()).hexdigest()
    try:
        with transaction.atomic():
            record, _new = GameSmsInvite.objects.get_or_create(
                sender=user, request_id=request_id,
                defaults={"game": game, "phone_hash": phone_hash, "phone_tail": phone[-4:], "status": GameSmsInvite.Status.FAILED},
            )
    except IntegrityError:
        record = GameSmsInvite.objects.get(sender=user, request_id=request_id)
    with transaction.atomic():
        # (one attempt at a time for this request: two copies at once wait here, the second finds it sent)
        record = GameSmsInvite.objects.select_for_update().get(pk=record.pk)
        if record.status == GameSmsInvite.Status.ACCEPTED:
            return record
        record.phone_hash, record.phone_tail, record.error = phone_hash, phone[-4:], ""
        try:
            record.provider_id, record.provider_status = _provider_send(phone, code)
            record.status = GameSmsInvite.Status.ACCEPTED
        except Exception as exc:  # pylint: disable=broad-except
            log.warning("Game Master SMS invite refused by the provider: %s", exc)
            record.error = str(exc)[:300]
        record.save(update_fields=["phone_hash", "phone_tail", "provider_id", "provider_status", "status", "error", "update_time"])
    s.audit(game, user, "sms_invite", status=record.status, phone_tail=record.phone_tail)
    return record


# ── the answers ──


def _kind(step) -> str | None:
    """What a stage's submission is for its creator: "answer", "reply" (to the invitation), or None
    (reading a card, opening a single reveal, a QR, a place, a staff code: not a personal answer)."""
    from apps.missions.models import MysteryStep  # pylint: disable=import-outside-toplevel

    Proof = MysteryStep.Proof
    reveal = step.reveal if isinstance(step.reveal, dict) else {}
    if step.proof in (Proof.ANSWER, Proof.CHOICE) or (step.proof == Proof.REVEAL and len(step.options or []) > 1):
        return "reply" if reveal.get("reply") else "answer"
    return None


def asks_answer(step) -> bool:
    return _kind(step) is not None


def responses(user, game_id) -> dict:
    """The game's playthroughs with what each player submitted (only the owner; private games only)."""
    from apps.missions.models import Mystery, MysteryRun  # pylint: disable=import-outside-toplevel

    s = _services()
    game = s.owned(user, game_id)
    mysteries = Mystery.objects.filter(series=game.pk, access=Mystery.Access.PRIVATE)
    runs = (
        MysteryRun.objects.filter(mystery__in=mysteries)
        .select_related("customer", "mystery")
        .prefetch_related("checkins__step")
        .order_by("-create_time")[:500]
    )
    out = []
    for run in runs:
        answers, reply = [], None
        checkins = sorted(run.checkins.all(), key=lambda c: c.step.order)
        for c in checkins:
            kind = _kind(c.step)
            if kind is None:
                continue
            title = c.step.clue.split("\n\n")[0] if c.step.clue else ""
            item = {
                "stage": c.step.order,
                "title": title,
                "question": c.step.question,
                # (a playthrough from before answers were kept: only what was recorded)
                "answer": c.choice or None,
                "at": c.create_time.isoformat(),
            }
            if kind == "reply":
                reply = item
            else:
                answers.append(item)
        last = checkins[-1].create_time if checkins else run.create_time
        name = (run.customer.username or "").strip() if run.show_identity else ""
        out.append(
            {
                "id": str(run.pk),
                "player": name or GUEST,
                "started_at": run.create_time.isoformat(),
                "last_at": last.isoformat(),
                "status": "finished" if run.status == MysteryRun.Status.COMPLETED else "playing",
                "edition": run.mystery.edition,
                "answers": answers,
                "invitation_reply": reply,
            }
        )
    return {"private": (game.draft or {}).get("access") == "private", "runs": out}
