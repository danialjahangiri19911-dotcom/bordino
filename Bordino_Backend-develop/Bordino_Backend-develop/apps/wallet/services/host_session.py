"""Host sessions (2026-11-30 pricing): Dowr and Pantomime are free to play; the host may buy a three-hour
session that unlocks the extra features for the whole group on their account.

- The price is each game's own entry in the existing play-price configuration («dowr_host»,
  «pantomime_host»: GameConfiguration.play_cost), charged through GamePlayChargeService — the same
  ledger, the same idempotency by `request_id`.
- One active session per game and host: a purchase while one is active returns it and charges nothing
  (another round, editing teams, a refresh or a second tap never pays again or restarts the clock).
- The clock starts at activation and the end is the server's (`expires_at`); nothing renews by itself.
"""
from dataclasses import dataclass
from datetime import timedelta

from django.core.exceptions import ValidationError
from django.db import transaction
from django.utils import timezone
from django.utils.translation import gettext_lazy as _

from apps.wallet.models import GamePlayCharge, HostSession
from apps.wallet.services import balance
from apps.wallet.services.game_play.charge import GamePlayChargeService

HOURS = 3
# The game → its price's name in the play-price configuration.
PRICE_NAMES = {"dowr": "dowr_host", "pantomime": "pantomime_host"}


def price(game: str) -> int:
    return GamePlayChargeService.price(PRICE_NAMES[game]) if game in PRICE_NAMES else 0


def active(customer, game: str) -> HostSession | None:
    return HostSession.objects.filter(customer=customer, game=game, expires_at__gt=timezone.now()).order_by("-expires_at").first()


@dataclass
class Purchase:
    session: HostSession
    charged: bool  # False: an active session (or this same request) already covered it — nothing paid now
    new_amount: int


@transaction.atomic
def purchase(user, game: str, request_id: str) -> Purchase:
    if game not in PRICE_NAMES:
        raise ValidationError(_("این بازی جلسهٔ میزبان ندارد."))
    if not request_id:
        raise ValidationError(_("شناسهٔ درخواست لازم است."))
    customer = user.customer
    # The points account, locked first: two taps (or two devices) at once are served one after the other.
    account = balance.points_account(user, lock=True)
    if account is None:
        raise ValidationError(_("کیفی برای کاربر یافت نشد."))
    # The same request again (a retry after a lost answer): its own session.
    earlier = HostSession.objects.filter(customer=customer, charge__request_id=request_id).first()
    if earlier:
        return Purchase(earlier, charged=False, new_amount=int(account.amount))
    # Already active for this game: nothing to pay, the same end time.
    current = active(customer, game)
    if current:
        return Purchase(current, charged=False, new_amount=int(account.amount))
    cost = price(game)
    if cost <= 0:
        # Never a free session by accident (a missing or zero price): not on offer.
        raise ValidationError(_("جلسهٔ میزبان فعلاً در دسترس نیست."))
    result = GamePlayChargeService().charge(user, PRICE_NAMES[game], request_id=request_id)
    charge = GamePlayCharge.objects.get(customer=customer, request_id=request_id)
    if result.repeated:
        # The id paid for something else before: it never buys a session.
        raise ValidationError(_("این درخواست قبلاً برای پرداخت دیگری ثبت شده است."))
    session = HostSession.objects.create(customer=customer, game=game, charge=charge, expires_at=timezone.now() + timedelta(hours=HOURS))
    return Purchase(session, charged=True, new_amount=result.new_amount)


def payload(customer, game: str) -> dict:
    """What the app shows: whether a session is on, its trusted end, and the offer (price, hours)."""
    session = active(customer, game)
    return {
        "game": game,
        "active": bool(session),
        "expires_at": session.expires_at.isoformat() if session else None,
        "price": price(game),
        "hours": HOURS,
        "server_time": timezone.now().isoformat(),
    }
