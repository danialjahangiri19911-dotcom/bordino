"""«پرداخت‌ها» and «کاربران» (2026-12-04, the owner): how many payments and how much users pay, every
user in a sortable list, and one user's whole picture (360°). Read-only.

Money counts only live payments (Zibal's real merchant): "sandbox" and "test" never move money and
are shown apart. A payment that was opened but never finished stays «در انتظار پرداخت» — Zibal says
the same (inquiry status -1) — so it is listed, never summed as income."""

from datetime import timedelta

from django.db.models import Count, IntegerField, OuterRef, Q, Subquery, Sum, Value
from django.db.models.functions import Coalesce, TruncDate
from django.utils import timezone
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.ops import roles
from apps.ops.auth import audit, role_permission
from apps.ops.views_dash import AnyRole, _day_start, user_card
from apps.wallet.services.ad_reward import DAY_ZONE

MoneyRole = role_permission("finance", "settings")
LIVE = "live"
PAGE = 50


def _sum_sub(qs, field):
    """A per-customer SUM as a subquery (0 when none)."""
    return Coalesce(Subquery(qs.values("customer").annotate(s=Sum(field)).values("s")[:1], output_field=IntegerField()), Value(0))


def _count_sub(qs):
    return Coalesce(Subquery(qs.values("customer").annotate(n=Count("pk")).values("n")[:1], output_field=IntegerField()), Value(0))


def _payment_rows(limit=200, customer=None):
    """Coin purchases and Game Master fees, newest first, as one list."""
    from apps.coins.models import CoinPurchase  # pylint: disable=import-outside-toplevel
    from apps.gamemaster.models import GamePayment  # pylint: disable=import-outside-toplevel

    coins = CoinPurchase.objects.select_related("customer__user").order_by("-create_time")
    gm = GamePayment.objects.select_related("creator__user", "game").order_by("-create_time")
    if customer is not None:
        coins = coins.filter(customer=customer)
        gm = gm.filter(creator__user=customer.user)
    rows = [
        {
            "kind": "coins",
            "id": str(p.pk),
            "user_id": str(p.customer.user_id),
            "phone": "0" + p.customer.user.phone_number,
            "name": p.customer.user.username or "",
            "what": "",
            "coins": p.coins,
            "amount_toman": p.amount_toman,
            "status": p.status,
            "status_label": p.get_status_display(),
            "mode": p.mode,
            "ref_number": p.ref_number,
            "time": p.create_time.isoformat(),
            "paid_at": p.verified_at.isoformat() if p.verified_at else None,
        }
        for p in coins[:limit]
    ] + [
        {
            "kind": "game_master",
            "id": str(p.pk),
            "user_id": str(p.creator.user_id),
            "phone": "0" + p.creator.user.phone_number,
            "name": p.creator.user.username or "",
            "what": f"{p.get_purpose_display()}: {p.game.title or 'بازی بی‌نام'}",
            "coins": None,
            "amount_toman": p.amount_toman,
            "status": p.status,
            "status_label": p.get_status_display(),
            "mode": p.mode,
            "ref_number": p.ref_number,
            "time": p.create_time.isoformat(),
            "paid_at": p.verified_at.isoformat() if p.verified_at else None,
        }
        for p in gm[:limit]
    ]
    rows.sort(key=lambda r: r["time"], reverse=True)
    return rows[:limit]


def payments_summary() -> dict:
    from apps.coins.models import CoinPurchase  # pylint: disable=import-outside-toplevel
    from apps.gamemaster.models import GamePayment  # pylint: disable=import-outside-toplevel

    now = timezone.now()
    periods = {"today": _day_start(now), "days_7": _day_start(now, 6), "days_30": _day_start(now, 29), "all": None}
    month = periods["days_30"]

    def block(qs, payer_field):
        out = {}
        for key, since in periods.items():
            q = qs.filter(create_time__gte=since) if since else qs
            paid = q.filter(status="paid")
            agg = paid.aggregate(n=Count("pk"), toman=Sum("amount_toman"), payers=Count(payer_field, distinct=True))
            open_ = q.filter(status="pending").aggregate(n=Count("pk"), toman=Sum("amount_toman"))
            out[key] = {
                "paid": agg["n"],
                "toman": int(agg["toman"] or 0),
                "payers": agg["payers"],
                "unfinished": open_["n"],
                "unfinished_toman": int(open_["toman"] or 0),
                "failed": q.filter(status__in=("failed", "cancelled")).count(),
            }
        return out

    coins_live = CoinPurchase.objects.filter(mode=LIVE)
    gm_live = GamePayment.objects.filter(mode=LIVE)
    coins = block(coins_live, "customer")
    gm = block(gm_live, "creator")
    total = {k: {f: coins[k][f] + gm[k][f] for f in coins[k] if f != "payers"} for k in periods}
    payers_all = set(coins_live.filter(status="paid").values_list("customer__user_id", flat=True)) | set(
        gm_live.filter(status="paid").values_list("creator__user_id", flat=True)
    )
    for k, since in periods.items():
        c = coins_live.filter(status="paid")
        g = gm_live.filter(status="paid")
        if since:
            c, g = c.filter(create_time__gte=since), g.filter(create_time__gte=since)
        total[k]["payers"] = len(set(c.values_list("customer__user_id", flat=True)) | set(g.values_list("creator__user_id", flat=True)))

    def per_day(qs):
        return dict(
            qs.filter(status="paid", create_time__gte=month)
            .annotate(day=TruncDate("create_time", tzinfo=DAY_ZONE))
            .values_list("day")
            .annotate(t=Sum("amount_toman"))
            .values_list("day", "t")
        )

    c_day, g_day = per_day(coins_live), per_day(gm_live)
    days = [(month + timedelta(days=i)).date() for i in range(30)]
    packages = list(coins_live.filter(status="paid").values("coins").annotate(n=Count("pk"), toman=Sum("amount_toman")).order_by("-toman"))
    top = (
        coins_live.filter(status="paid")
        .values("customer__user_id", "customer__user__phone_number", "customer__user__username")
        .annotate(n=Count("pk"), toman=Sum("amount_toman"))
        .order_by("-toman")[:10]
    )
    return {
        "total": total,
        "coins": coins,
        "game_master": gm,
        "payers_ever": len(payers_all),
        "days": [d.isoformat() for d in days],
        "toman_per_day": [int((c_day.get(d) or 0) + (g_day.get(d) or 0)) for d in days],
        "packages": [{"coins": p["coins"], "paid": p["n"], "toman": int(p["toman"] or 0)} for p in packages],
        "top_payers": [
            {"user_id": str(t["customer__user_id"]), "phone": "0" + t["customer__user__phone_number"], "name": t["customer__user__username"] or "", "paid": t["n"], "toman": int(t["toman"] or 0)}
            for t in top
        ],
        "test_payments": CoinPurchase.objects.exclude(mode=LIVE).filter(status="paid").count() + GamePayment.objects.exclude(mode=LIVE).filter(status="paid").count(),
    }


class PaymentsView(APIView):
    """«پرداخت‌ها»: totals (today / 7 / 30 days / all), per day, per package, top payers and the list."""

    permission_classes = (MoneyRole,)

    def get(self, request):
        return Response({"summary": payments_summary(), "payments": _payment_rows(200)})


# ── users ──

SORTS = {
    "joined": "-create_time",
    "active": "-last_active_date",
    "paid": "-paid_toman",
    "coins": "-coins",
    "games": "-games",
}


def _customers_annotated():
    from apps.coins.models import CoinPurchase  # pylint: disable=import-outside-toplevel
    from apps.crash.models import ChickenRound, CrashRound, SudokuRound  # pylint: disable=import-outside-toplevel
    from apps.dowr.models import DowrGame  # pylint: disable=import-outside-toplevel
    from apps.pantomime.models import PantomimeGame  # pylint: disable=import-outside-toplevel
    from apps.users.models.customer import Customer  # pylint: disable=import-outside-toplevel
    from apps.wallet.models import TokenWalletAccount  # pylint: disable=import-outside-toplevel
    from apps.wallet.services.balance import POINTS_SYMBOL  # pylint: disable=import-outside-toplevel

    ref = OuterRef("pk")
    coins = TokenWalletAccount.objects.filter(wallet__owner=OuterRef("user_id"), wallet__wallet_type="customer", token__symbol=POINTS_SYMBOL).order_by("create_time")
    games = (
        _count_sub(CrashRound.objects.filter(customer=ref))
        + _count_sub(ChickenRound.objects.filter(customer=ref))
        + _count_sub(SudokuRound.objects.filter(customer=ref))
        + _count_sub(PantomimeGame.objects.filter(customer=ref))
        + _count_sub(DowrGame.objects.filter(customer=ref))
    )
    return Customer.objects.select_related("user").annotate(
        paid_toman=_sum_sub(CoinPurchase.objects.filter(customer=ref, status="paid", mode=LIVE), "amount_toman"),
        payments=_count_sub(CoinPurchase.objects.filter(customer=ref, status="paid", mode=LIVE)),
        coins=Coalesce(Subquery(coins.values("amount")[:1]), Value(0)),
        games=games,
    )


def _list_row(c) -> dict:
    u = c.user
    return {
        "id": str(u.pk),
        "phone": "0" + u.phone_number if u.phone_number else "",
        "name": u.username or "",
        "gender": c.gender or "",
        "joined": u.create_time.isoformat(),
        "last_active": c.last_active_date.isoformat() if c.last_active_date else None,
        "coins": int(c.coins or 0),
        "paid_toman": int(c.paid_toman or 0),
        "payments": c.payments,
        "games": c.games,
        "active": u.is_active,
    }


class UsersListView(APIView):
    """Every user, 50 a page, sortable (joined / last active / paid / coins / games), with a filter."""

    permission_classes = (AnyRole,)

    def get(self, request):
        sort = request.query_params.get("sort") or "joined"
        order = SORTS.get(sort, SORTS["joined"])
        try:
            page = max(1, int(request.query_params.get("page") or 1))
        except ValueError:
            page = 1
        qs = _customers_annotated()
        q = (request.query_params.get("q") or "").strip()
        if q:
            digits = "".join(ch for ch in q.translate(str.maketrans("۰۱۲۳۴۵۶۷۸۹", "0123456789")) if ch.isdigit())
            phone = digits[1:] if digits.startswith("0") else digits
            qs = qs.filter(Q(user__username__icontains=q) | (Q(user__phone_number__contains=phone) if len(phone) >= 3 else Q(pk__in=[])))
        total = qs.count()
        nulls_last = order.lstrip("-")
        from django.db.models import F  # pylint: disable=import-outside-toplevel

        rows = qs.order_by(F(nulls_last).desc(nulls_last=True), "-create_time")[(page - 1) * PAGE : page * PAGE]
        return Response({"total": total, "page": page, "pages": max(1, -(-total // PAGE)), "sort": sort if sort in SORTS else "joined", "users": [_list_row(c) for c in rows]})


def user_360(u, banking=False) -> dict:
    """Everything about one user, by area — profile, money, play, rewards, creator, devices."""
    from apps.crash.models import ChickenRound, CrashRound, SudokuRound  # pylint: disable=import-outside-toplevel
    from apps.dowr.models import DowrGame  # pylint: disable=import-outside-toplevel
    from apps.gamemaster.models import Game  # pylint: disable=import-outside-toplevel
    from apps.lottery.models import Ticket  # pylint: disable=import-outside-toplevel
    from apps.missions.models import MissionAttempt  # pylint: disable=import-outside-toplevel
    from apps.notifications.models import AppDevice, PushSubscription  # pylint: disable=import-outside-toplevel
    from apps.pantomime.models import PantomimeGame  # pylint: disable=import-outside-toplevel
    from apps.users.models.customer import Customer  # pylint: disable=import-outside-toplevel
    from apps.wallet.models import AdRewardSession, GamePlayCharge, HostSession  # pylint: disable=import-outside-toplevel

    card = user_card(u, banking=banking)
    c = getattr(u, "customer", None)
    if c is None:
        return card

    def last(qs):
        t = qs.order_by("-create_time").values_list("create_time", flat=True).first()
        return t.isoformat() if t else None

    def bets(model):
        qs = model.objects.filter(customer=c)
        a = qs.aggregate(n=Count("pk"), bet=Sum("bet"), payout=Sum("payout"), won=Count("pk", filter=Q(status="won")))
        return {"rounds": a["n"], "won": a["won"], "staked": int(a["bet"] or 0), "paid_out": int(a["payout"] or 0), "last": last(qs)}

    sudoku = SudokuRound.objects.filter(customer=c)
    play = {
        "crash": bets(CrashRound),
        "chicken": bets(ChickenRound),
        "sudoku": {"rounds": sudoku.count(), "won": sudoku.filter(status="won").count(), "last": last(sudoku)},
        "pantomime": {"rounds": PantomimeGame.objects.filter(customer=c).count(), "last": last(PantomimeGame.objects.filter(customer=c))},
        "dowr": {"rounds": DowrGame.objects.filter(customer=c).count(), "last": last(DowrGame.objects.filter(customer=c))},
    }
    charges = list(GamePlayCharge.objects.filter(customer=c).values("game_name").annotate(n=Count("pk"), coins=Sum("cost")).order_by("-coins"))
    ads = AdRewardSession.objects.filter(customer=c)
    missions = dict(MissionAttempt.objects.filter(customer=c).values_list("status").annotate(n=Count("pk")).values_list("status", "n"))
    tickets = Ticket.objects.filter(customer=c)
    creator_games = dict(Game.objects.filter(owner__user=u).values_list("status").annotate(n=Count("pk")).values_list("status", "n"))
    payments = _payment_rows(50, customer=c)
    live_paid = [p for p in payments if p["status"] == "paid" and p["mode"] == LIVE]
    card.update(
        profile={
            "gender": c.gender or "",
            "birthdate": c.birthdate.isoformat() if c.birthdate else None,
            "avatar": c.avatar or "",
            "has_photo": bool(c.image_id),
            "registration_step": c.registration_step or "",
            "referral_code": c.referral_code or "",
            "invited_by": ("0" + c.invited_by.phone_number) if c.invited_by_id else None,
            "invited": Customer.objects.filter(invited_by=u).count(),
            "best_streak": c.max_consecutive_days,
            "signup_reasons": list(c.signup_reasons.values_list("reason", flat=True)),
            "interests": list(c.favorite_categories.values_list("name", flat=True)),
        },
        money={
            "paid_toman": sum(p["amount_toman"] for p in live_paid),
            "payments": len(live_paid),
            "first_paid": min((p["time"] for p in live_paid), default=None),
            "last_paid": max((p["time"] for p in live_paid), default=None),
            "unfinished": sum(1 for p in payments if p["status"] == "pending"),
            "list": payments,
            "coins_spent_on_games": [{"game": r["game_name"], "times": r["n"], "coins": int(r["coins"] or 0)} for r in charges],
            "host_sessions": HostSession.objects.filter(customer=c).count(),
        },
        play=play,
        rewards={
            "videos": ads.filter(status="rewarded").count(),
            "video_coins": int(ads.filter(status="rewarded").aggregate(s=Sum("reward_points"))["s"] or 0),
            "videos_unconfirmed": ads.exclude(status="rewarded").count(),
            "missions": missions,
            "tickets": tickets.count(),
            "tickets_won": tickets.filter(status="winner").count(),
        },
        creator={"games": creator_games, "blocked": bool(getattr(getattr(u, "creator_profile", None), "is_blocked", False))} if creator_games else None,
        devices={
            "web_push": list(PushSubscription.objects.filter(customer=c).values_list("user_agent", flat=True)[:5]),
            "app": list(AppDevice.objects.filter(customer=c).values_list("provider", flat=True)),
        },
    )
    return card


class User360View(APIView):
    """One user's whole picture (read-only). Bank details only for the finance role (as the card)."""

    permission_classes = (AnyRole,)

    def get(self, request, user_id):
        from django.contrib.auth import get_user_model  # pylint: disable=import-outside-toplevel

        u = get_user_model().objects.select_related("customer").filter(pk=user_id).first()
        if u is None:
            return Response({"detail": "کاربر پیدا نشد."}, status=404)
        audit(request, "user_view", "user", str(u.pk))
        return Response({"user": user_360(u, banking=roles.has_role(request.user, "finance"))})
