"""Buying coins: start a Zibal payment for a package, then confirm it once and credit the coins.

The payment switch is COIN_ZIBAL_MODE: "off" (the page shows the packages, buying is closed),
"sandbox" (Bordino's «پرداخت آزمایشی» page approves or cancels; NO MONEY MOVES, the coins are still
credited), "test" (Zibal's test merchant) or "live" (the real merchant, COIN_ZIBAL_MERCHANT or the
Game Master one).
"""

import base64
import binascii
import hashlib
import json
import os
import re
import uuid
from datetime import timedelta

from cryptography.exceptions import InvalidSignature
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import padding

from django.conf import settings
from django.core.exceptions import ValidationError
from django.db import IntegrityError, transaction
from django.utils import timezone

from apps.coins.models import CoinPackage, CoinPurchase
from apps.configuration.models.system_configuration import SystemConfiguration
from apps.gamemaster import zibal
from apps.wallet.models.transactions.activity import ActivityTransaction
from apps.wallet.repositories.token_wallet_account.query import TokenWalletAccountQueryRepository
from apps.wallet.services import balance

SECTION = "coin_purchase"
MODES = ("off", "sandbox", "test", "live")
DEFAULTS = {
    "COIN_ZIBAL_MODE": "sandbox",
    "COIN_ZIBAL_MERCHANT": "",
    # While the cash wallet is hidden: a toman prize (wheel, lottery) is paid as the same number of coins.
    "CASH_PRIZES_AS_COINS": True,
}
OPEN_MINUTES = 20

# Cafe Bazaar in-app payment (2026-12-08): the copy of the app installed from Bazaar pays for coins on
# Bazaar's page (Bazaar's rule for digital items). Its products are «coins_<n>» (n = the coins); Bazaar
# signs each purchase (SHA1withRSA) with the key behind this app's public key from its developer panel.
BAZAAR_PACKAGE = "co.bordino.lottery"
# (BAZAAR_RSA_PUBLIC_KEY in the environment replaces it: a new key from the panel, or a test stand-in)
BAZAAR_RSA_PUBLIC_KEY = os.environ.get("BAZAAR_RSA_PUBLIC_KEY") or "MIHNMA0GCSqGSIb3DQEBAQUAA4G7ADCBtwKBrwCo6YAhEty6OXWuL0q/08zpc/smetDbvp8qh2UW+75X/0mTi2Ab9S7gXXoAss363h5UIQRo0+Fu10+ioXrd5XEk7Lfp5poNJx1Y5/GTvr9JSQg36VsTquqIXvL5LDNUnb1fnuNgKEqpnarJ50SoU0Omw3Zt3J245f9tJ29n4qHPvzN3/XAaP9iDxrSl05sdhDdvlE/w/iJLPOX4HtNbmrYOUNL1QN8mpjqyWycFjQsCAwEAAQ=="
BAZAAR_PRODUCT = re.compile(r"^coins_(\d{1,9})$")


class CoinError(Exception):
    def __init__(self, message: str, code: str = "invalid"):
        super().__init__(message)
        self.message = message
        self.code = code


def setting(key: str):
    return SystemConfiguration.objects.get(key, DEFAULTS[key])


def cash_prizes_as_coins() -> bool:
    """1 coin = 1 toman: a toman prize is paid as that many coins while the cash wallet is hidden."""
    value = setting("CASH_PRIZES_AS_COINS")
    return value is True or str(value).strip().lower() in ("true", "1", "yes", "on")


def pay_mode() -> str:
    mode = str(setting("COIN_ZIBAL_MODE") or "sandbox").lower()
    return mode if mode in MODES else "sandbox"


def public_base() -> str:
    return getattr(settings, "MISSIONS_PUBLIC_URL", "").rstrip("/")


def packages():
    return CoinPackage.objects.filter(is_active=True).order_by("sort_order", "price_toman")


def package_payload(p: CoinPackage) -> dict:
    return {
        "id": str(p.pk),
        "coins": p.coins,
        "price_toman": p.price_toman,
        "original_price_toman": p.original_price_toman if p.discount_percent else None,
        "discount_percent": p.discount_percent,
        "discount_toman": (p.original_price_toman - p.price_toman) if p.discount_percent else 0,
        "badge": p.badge,
    }


def purchase_payload(purchase: CoinPurchase, user=None) -> dict:
    account = balance.points_account(user) if user is not None else None
    return {
        "track_id": purchase.track_id,
        "status": purchase.status,
        "coins": purchase.coins,
        "amount_toman": purchase.amount_toman,
        "original_toman": purchase.original_toman,
        "ref_number": purchase.ref_number,
        "mode": purchase.mode,
        "balance": int(account.amount) if account is not None else None,
    }


def _customer(user):
    customer = getattr(user, "customer", None)
    if customer is None:
        raise CoinError("این حساب کیف سکه ندارد.", "not_found")
    return customer


def start(user, package_id) -> tuple[CoinPurchase, str]:
    """A Zibal transaction for the package (an open one of the same package is reused) and where to
    pay it."""
    mode = pay_mode()
    if mode == "off":
        raise CoinError("خرید سکه فعلاً بسته است؛ کمی بعد دوباره سر بزن.", "closed")
    customer = _customer(user)
    try:
        package = packages().get(pk=package_id)
    except (CoinPackage.DoesNotExist, ValidationError, ValueError):  # (a malformed id too)
        raise CoinError("این بسته پیدا نشد.", "not_found") from None
    base = public_base()
    with transaction.atomic():
        open_one = (
            CoinPurchase.objects.select_for_update()
            .filter(
                customer=customer,
                package=package,
                status=CoinPurchase.Status.PENDING,
                mode=mode,
                coins=package.coins,
                amount_toman=package.price_toman,
                create_time__gte=timezone.now() - timedelta(minutes=OPEN_MINUTES),
            )
            .first()
        )
        if open_one is None:
            order = uuid.uuid4()
            try:
                track = zibal.request(
                    package.price_toman,
                    f"خرید {package.coins} سکه در بردینو",
                    f"{base}/pwa/coins/callback",
                    str(order),
                    user.phone_number or "",
                    prefix="COIN",
                )
            except zibal.ZibalError as exc:
                raise CoinError(str(exc), "gateway") from exc
            open_one = CoinPurchase.objects.create(
                id=order,
                customer=customer,
                package=package,
                coins=package.coins,
                amount_toman=package.price_toman,
                original_toman=package.original_price_toman if package.discount_percent else None,
                track_id=track,
                mode=mode,
            )
    sandbox = f"{base}/pwa/coins/sandbox?trackId={open_one.track_id}&amount={open_one.amount_toman}"
    return open_one, zibal.pay_url(open_one.track_id, sandbox, prefix="COIN")


def _credit(user, customer, purchase: CoinPurchase, extra: dict | None = None) -> ActivityTransaction:
    # The coins account must exist before the ledger row: the signal skips a customer without one.
    if balance.points_account(user) is None:
        TokenWalletAccountQueryRepository.get_last_active_for_customer(customer)
        if balance.points_account(user) is None:
            raise CoinError("کیف سکهٔ این حساب پیدا نشد؛ با پشتیبانی تماس بگیر.", "no_account")
    try:
        with transaction.atomic():  # (a savepoint: a duplicate leaves the outer transaction usable)
            return ActivityTransaction.objects.create(
                customer=customer,
                section=SECTION,
                action_type=f"purchase:{purchase.pk}",
                score_value=purchase.coins,
                reward_data={"coins": purchase.coins},
                metadata={"track": purchase.track_id, "ref": purchase.ref_number, "package": str(purchase.package_id), "mode": purchase.mode, **(extra or {})},
                status=ActivityTransaction.Status.COMPLETED,
                description=f"Coin purchase {purchase.coins}",
            )
    except (IntegrityError, ValidationError):
        # Already credited (the unique ledger key; AbstractBaseModel.save runs full_clean, so it arrives
        # as a ValidationError, or as an IntegrityError from a race): that row, never a second credit.
        return ActivityTransaction.objects.get(customer=customer, section=SECTION, action_type=f"purchase:{purchase.pk}")


def confirm(user, track_id: str, success: bool) -> CoinPurchase:
    """The payer is back from Zibal (or the sandbox page): asks Zibal, and only a verified payment of
    exactly this amount credits the coins, once."""
    customer = _customer(user)
    with transaction.atomic():
        purchase = CoinPurchase.objects.select_for_update().filter(track_id=str(track_id or "")[:64]).first()
        if purchase is None or purchase.customer_id != customer.pk:
            raise CoinError("این پرداخت پیدا نشد.", "not_found")
        if purchase.status == CoinPurchase.Status.PAID:
            return purchase  # again (a reload, a second tab): already credited
        if purchase.mode == "sandbox" and purchase.status != CoinPurchase.Status.PENDING:
            return purchase  # a cancelled sandbox payment stays cancelled
        if purchase.mode != zibal.mode("COIN") or pay_mode() == "off":
            raise CoinError("حالت درگاه عوض شده؛ دوباره خرید کن.", "gateway")
        if not success and purchase.mode == "sandbox":
            purchase.status = CoinPurchase.Status.CANCELLED
            purchase.verified_at = timezone.now()
            purchase.save(update_fields=["status", "verified_at", "update_time"])
            return purchase
        try:
            result = zibal.verify(purchase.track_id, sandbox_success=success, prefix="COIN")
        except zibal.ZibalError as exc:
            raise CoinError(str(exc), "gateway") from exc
        ok = result.ok
        if ok and purchase.mode != "sandbox" and result.amount_rial != purchase.amount_toman * 10:
            ok = False  # no verified amount, or a different one: not this purchase
        purchase.ref_number, purchase.card = (result.ref_number or "")[:64], (result.card or "")[:32]
        purchase.verified_at = timezone.now()
        if ok:
            purchase.credit = _credit(user, customer, purchase)
            purchase.status = CoinPurchase.Status.PAID
        else:
            purchase.status = CoinPurchase.Status.FAILED if success else CoinPurchase.Status.CANCELLED
        purchase.save(update_fields=["status", "ref_number", "card", "verified_at", "credit", "update_time"])
    return purchase


# ── Cafe Bazaar (the Bazaar copy of the app) ──


def bazaar_payload(user) -> str:
    """What the app hands Bazaar with a purchase (signed back by Bazaar): whose coins they are."""
    return str(_customer(user).pk)


def _bazaar_signed(original: str, signature: str) -> bool:
    try:
        key = serialization.load_der_public_key(base64.b64decode(BAZAAR_RSA_PUBLIC_KEY))
        key.verify(base64.b64decode(signature, validate=True), original.encode("utf-8"), padding.PKCS1v15(), hashes.SHA1())  # noqa: S303 (Bazaar's scheme)
    except (InvalidSignature, ValueError, TypeError, binascii.Error):
        return False
    return True


def bazaar_confirm(user, original_json: str, signature: str) -> CoinPurchase:
    """A purchase paid on Bazaar's page: only one Bazaar signed, for this app, for this player and a
    coin product, credits its coins — once (the same purchase again returns the same record)."""
    customer = _customer(user)
    original_json, signature = str(original_json or ""), str(signature or "")
    if not original_json or not signature or len(original_json) > 8000 or len(signature) > 2000 or not _bazaar_signed(original_json, signature):
        raise CoinError("این خرید از طرف بازار تأیید نشد.", "invalid_purchase")
    try:
        data = json.loads(original_json)
    except ValueError:
        raise CoinError("این خرید از طرف بازار تأیید نشد.", "invalid_purchase") from None
    if not isinstance(data, dict) or data.get("packageName") != BAZAAR_PACKAGE or data.get("purchaseState", 0) != 0:
        raise CoinError("این خرید از طرف بازار تأیید نشد.", "invalid_purchase")
    if str(data.get("developerPayload") or "") != str(customer.pk):
        raise CoinError("این خرید مال حساب دیگری است.", "not_found")
    token, order = str(data.get("purchaseToken") or ""), str(data.get("orderId") or "")
    match = BAZAAR_PRODUCT.match(str(data.get("productId") or ""))
    if not token or match is None:
        raise CoinError("این محصول بازار، بستهٔ سکه نیست.", "invalid_purchase")
    coins = int(match.group(1))
    # (the package of that many coins: a later price change or switching it off does not undo a payment)
    package = CoinPackage.objects.filter(coins=coins).order_by("-is_active", "sort_order").first()
    if package is None:
        raise CoinError("بستهٔ این خرید پیدا نشد؛ با پشتیبانی تماس بگیر.", "not_found")
    track = "bz-" + hashlib.sha256(token.encode("utf-8")).hexdigest()[:61]
    for _attempt in range(2):
        try:
            with transaction.atomic():
                purchase = CoinPurchase.objects.select_for_update().filter(track_id=track).first()
                if purchase is not None:
                    if purchase.customer_id != customer.pk:
                        raise CoinError("این خرید مال حساب دیگری است.", "not_found")
                    return purchase  # (again: the app retrying before it consumed)
                purchase = CoinPurchase.objects.create(
                    customer=customer,
                    package=package,
                    coins=coins,
                    amount_toman=package.price_toman,
                    track_id=track,
                    mode="bazaar",
                    ref_number=order[:64],
                    verified_at=timezone.now(),
                )
                purchase.credit = _credit(user, customer, purchase, {"bazaar_order": order[:100], "bazaar_product": f"coins_{coins}"})
                purchase.status = CoinPurchase.Status.PAID
                purchase.save(update_fields=["status", "credit", "update_time"])
                return purchase
        except IntegrityError:
            continue  # (the same purchase confirmed at the same moment: the other one wins; read it)
    raise CoinError("خرید در حال ثبت است؛ چند لحظه بعد دوباره امتحان کن.", "busy")
