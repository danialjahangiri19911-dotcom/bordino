from unittest import mock

from django.core.cache import cache
from django.test import TestCase, override_settings
from rest_framework.test import APIClient

from apps.coins import services
from apps.coins.models import CoinPackage, CoinPurchase
from apps.configuration.models.system_configuration import SystemConfiguration
from apps.gamemaster import zibal
from apps.wallet.models.transactions.activity import ActivityTransaction
from apps.wallet.tests import make_customer, points

LOCMEM = {"default": {"BACKEND": "django.core.cache.backends.locmem.LocMemCache"}}
C = "/api/v1/coins/"


def setting(key, value):
    SystemConfiguration.objects.update_or_create(key=key, defaults={"value": value})
    cache.clear()


def result(r):
    data = r.json()
    return data.get("result", data)


@override_settings(CACHES=LOCMEM)
class CoinTests(TestCase):
    def setUp(self):
        cache.clear()
        CoinPackage.objects.all().delete()
        self.small = CoinPackage.objects.create(coins=100, price_toman=10_000, sort_order=1)
        self.big = CoinPackage.objects.create(coins=1000, price_toman=80_000, original_price_toman=100_000, badge="پرفروش", sort_order=2)
        self.hidden = CoinPackage.objects.create(coins=5, price_toman=1_000, is_active=False)
        self.user = make_customer("9120002001", points=7)
        self.api = APIClient()
        self.api.force_authenticate(self.user)

    def buy(self, package):
        return self.api.post(C + "purchases/", {"package_id": str(package.pk)}, format="json")

    def verify(self, track, success=True, api=None):
        return (api or self.api).post(C + "purchases/verify/", {"trackId": track, "success": "1" if success else "0"}, format="json")

    def credits(self):
        return ActivityTransaction.objects.filter(section=services.SECTION).count()

    def test_packages_lists_the_active_ones_with_their_discount(self):
        r = self.api.get(C + "packages/")
        self.assertEqual(r.status_code, 200)
        body = result(r)
        self.assertEqual([p["coins"] for p in body["packages"]], [100, 1000])
        big = body["packages"][1]
        self.assertEqual((big["discount_percent"], big["original_price_toman"], big["discount_toman"]), (20, 100_000, 20_000))
        self.assertIsNone(body["packages"][0]["original_price_toman"])
        self.assertTrue(body["open"])
        self.assertEqual(body["mode"], "sandbox")
        self.assertEqual(body["balance"], 7)

    def test_sign_in_needed(self):
        self.assertEqual(APIClient().get(C + "packages/").status_code, 401)

    def test_a_sandbox_purchase_credits_its_coins_exactly_once(self):
        start = result(self.buy(self.big))
        self.assertIn("/pwa/coins/sandbox?trackId=sbx-", start["payment_url"])
        self.assertEqual((start["coins"], start["amount_toman"], start["status"]), (1000, 80_000, "pending"))
        self.assertEqual(points(self.user), 7)  # nothing before the payment is confirmed
        first = result(self.verify(start["track_id"]))
        self.assertEqual((first["status"], first["balance"]), ("paid", 1007))
        again = result(self.verify(start["track_id"]))  # a reload / a second tab
        self.assertEqual((again["status"], again["balance"]), ("paid", 1007))
        self.assertEqual(points(self.user), 1007)
        self.assertEqual(self.credits(), 1)
        purchase = CoinPurchase.objects.get(track_id=start["track_id"])
        self.assertIsNotNone(purchase.credit)
        self.assertTrue(purchase.ref_number.startswith("SANDBOX-"))

    def test_the_ledger_never_credits_one_purchase_twice(self):
        start = result(self.buy(self.small))
        purchase = CoinPurchase.objects.get(track_id=start["track_id"])
        services._credit(self.user, self.user.customer, purchase)  # pylint: disable=protected-access
        services._credit(self.user, self.user.customer, purchase)  # pylint: disable=protected-access
        self.assertEqual(self.credits(), 1)
        self.assertEqual(points(self.user), 107)

    def test_a_cancelled_payment_gives_nothing_and_stays_cancelled(self):
        start = result(self.buy(self.small))
        self.assertEqual(result(self.verify(start["track_id"], success=False))["status"], "cancelled")
        self.assertEqual(result(self.verify(start["track_id"], success=True))["status"], "cancelled")
        self.assertEqual(points(self.user), 7)
        self.assertEqual(self.credits(), 0)

    def test_an_open_purchase_is_reused_and_a_new_one_after_it_is_settled(self):
        a = result(self.buy(self.small))["track_id"]
        self.assertEqual(result(self.buy(self.small))["track_id"], a)
        self.assertNotEqual(result(self.buy(self.big))["track_id"], a)
        self.verify(a)
        self.assertNotEqual(result(self.buy(self.small))["track_id"], a)

    def test_another_players_payment_is_not_found(self):
        start = result(self.buy(self.small))
        other = make_customer("9120002002")
        api = APIClient()
        api.force_authenticate(other)
        self.assertEqual(self.verify(start["track_id"], api=api).status_code, 404)
        self.assertEqual(points(other), 0)
        self.assertEqual(self.verify("sbx-unknown").status_code, 404)

    def test_inactive_or_unknown_packages_cannot_be_bought(self):
        self.assertEqual(self.buy(self.hidden).status_code, 404)
        self.assertEqual(self.api.post(C + "purchases/", {"package_id": "nope"}, format="json").status_code, 404)

    def test_switched_off_shows_packages_but_does_not_sell(self):
        setting("COIN_ZIBAL_MODE", "off")
        self.assertFalse(result(self.api.get(C + "packages/"))["open"])
        self.assertEqual(self.buy(self.small).status_code, 409)

    def test_switching_off_after_starting_does_not_credit(self):
        start = result(self.buy(self.small))
        setting("COIN_ZIBAL_MODE", "off")
        self.assertEqual(self.verify(start["track_id"]).status_code, 502)
        self.assertEqual(points(self.user), 7)

    def test_a_package_edit_does_not_change_an_open_purchase(self):
        start = result(self.buy(self.small))
        CoinPackage.objects.filter(pk=self.small.pk).update(coins=999)
        self.assertEqual(result(self.verify(start["track_id"]))["balance"], 107)

    def test_live_mode_checks_the_amount_with_zibal(self):
        setting("COIN_ZIBAL_MODE", "live")
        setting("GM_ZIBAL_MERCHANT", "m-777")  # the coins fall back to the Game Master merchant
        with mock.patch.object(zibal, "_post") as post:
            post.return_value = {"result": 100, "trackId": 5551}
            start = result(self.buy(self.big))
            self.assertEqual(start["payment_url"], "https://gateway.zibal.ir/start/5551")
            sent = post.call_args.args[1]
            self.assertEqual((sent["merchant"], sent["amount"]), ("m-777", 800_000))
            self.assertTrue(sent["callbackUrl"].endswith("/pwa/coins/callback"))
            post.return_value = {"result": 100, "amount": 100, "refNumber": "R1"}  # a different amount
            self.assertEqual(result(self.verify("5551"))["status"], "failed")
            self.assertEqual(points(self.user), 7)
            post.return_value = {"result": 100, "trackId": 5552}
            start2 = result(self.buy(self.big))  # a new attempt
        with mock.patch.object(zibal, "_post", return_value={"result": 100, "amount": 800_000, "refNumber": "R2", "cardNumber": "6037**1234"}):
            r = result(self.verify(start2["track_id"]))
        self.assertEqual((r["status"], r["ref_number"], r["balance"]), ("paid", "R2", 1007))

    def test_live_mode_failed_payment_gives_nothing(self):
        setting("COIN_ZIBAL_MODE", "live")
        setting("COIN_ZIBAL_MERCHANT", "coin-m")
        with mock.patch.object(zibal, "_post", return_value={"result": 100, "trackId": 9001}):
            result(self.buy(self.small))
        with mock.patch.object(zibal, "_post", return_value={"result": 102}):
            self.assertEqual(result(self.verify("9001", success=False))["status"], "cancelled")
        self.assertEqual(points(self.user), 7)

    def test_package_rules(self):
        from django.core.exceptions import ValidationError  # pylint: disable=import-outside-toplevel

        for bad in (dict(coins=0, price_toman=10_000), dict(coins=10, price_toman=10), dict(coins=10, price_toman=10_000, original_price_toman=9_000), dict(coins=10, price_toman=10_000, badge="<b>")):
            with self.assertRaises(ValidationError):
                CoinPackage.objects.create(**bad)

    def test_history_names_the_purchase(self):
        start = result(self.buy(self.small))
        self.verify(start["track_id"])
        from apps.wallet.services.history import points_history  # pylint: disable=import-outside-toplevel

        rows = points_history(self.user)
        self.assertTrue(any(r["title"] == "خرید سکه" and r["amount"] == 100 for r in rows))


@override_settings(CACHES=LOCMEM, OPS_OWNERS=["9128007728"])
class OpsCoinTests(TestCase):
    def setUp(self):
        from apps.ops import roles  # pylint: disable=import-outside-toplevel
        from apps.ops.models import OpsMember  # pylint: disable=import-outside-toplevel

        cache.clear()
        CoinPackage.objects.all().delete()
        self.owner = make_customer("9128007728")
        self.reviewer = make_customer("9120003001")
        OpsMember.objects.create(user=self.reviewer, added_by=None)
        roles.set_roles(self.reviewer, ["reviewer"])

    def ops(self, user):
        from apps.ops.auth import tokens_for  # pylint: disable=import-outside-toplevel

        c = APIClient()
        c.credentials(HTTP_AUTHORIZATION=f"Bearer {tokens_for(user)['access']}")
        return c

    def test_settings_role_manages_packages_with_an_audit_row(self):
        from apps.ops.models import OpsAuditLog  # pylint: disable=import-outside-toplevel

        api = self.ops(self.owner)
        r = api.post("/api/v1/ops/coins/packages/", {"coins": 500, "price_toman": 45_000, "original_price_toman": 50_000, "badge": "ویژه"}, format="json")
        self.assertEqual(r.status_code, 201, r.content)
        pid = result(r)["package"]["id"]
        self.assertEqual(result(r)["package"]["discount_percent"], 10)
        bad = api.put(f"/api/v1/ops/coins/packages/{pid}/", {"original_price_toman": 40_000}, format="json")
        self.assertEqual(bad.status_code, 400)
        ok = api.put(f"/api/v1/ops/coins/packages/{pid}/", {"is_active": False, "original_price_toman": ""}, format="json")
        self.assertEqual(ok.status_code, 200)
        p = CoinPackage.objects.get(pk=pid)
        self.assertEqual((p.is_active, p.original_price_toman, p.price_toman), (False, None, 45_000))
        self.assertEqual(OpsAuditLog.objects.filter(action__startswith="coin_package").count(), 2)
        self.assertEqual(api.get("/api/v1/ops/coins/purchases/").status_code, 200)

    def test_other_roles_and_players_cannot(self):
        self.assertEqual(self.ops(self.reviewer).post("/api/v1/ops/coins/packages/", {"coins": 1, "price_toman": 1000}, format="json").status_code, 403)
        player = APIClient()
        player.force_authenticate(make_customer("9120003009"))
        self.assertIn(player.get("/api/v1/ops/coins/packages/").status_code, (401, 403))

    def test_the_payment_switch_is_in_the_settings(self):
        r = self.ops(self.owner).get("/api/v1/ops/settings/")
        keys = {s["key"] for s in result(r)["settings"]}
        self.assertTrue({"COIN_ZIBAL_MODE", "COIN_ZIBAL_MERCHANT"} <= keys)

    def test_the_coin_settings_can_be_saved_and_reset(self):
        api = self.ops(self.owner)
        r = api.put("/api/v1/ops/settings/COIN_ZIBAL_MODE/", {"value": "test"}, format="json")
        self.assertEqual(r.status_code, 200, r.content)
        self.assertEqual(services.pay_mode(), "test")
        self.assertEqual(api.put("/api/v1/ops/settings/COIN_ZIBAL_MODE/", {"value": "nope"}, format="json").status_code, 400)
        self.assertEqual(api.put("/api/v1/ops/settings/COIN_ZIBAL_MERCHANT/", {"value": "m-1"}, format="json").status_code, 200)
        self.assertEqual(api.delete("/api/v1/ops/settings/COIN_ZIBAL_MODE/").status_code, 200)
        self.assertEqual(services.pay_mode(), "sandbox")


@override_settings(CACHES=LOCMEM)
class EntryFeeTests(TestCase):
    """Every game's entry fee comes from GameConfiguration and is charged once per request id."""

    def setUp(self):
        from apps.configuration.models import GameConfiguration  # pylint: disable=import-outside-toplevel

        cache.clear()
        GameConfiguration.objects.update_or_create(game_name="dowr", difficulty_level=None, defaults={"play_cost": 5000})
        self.user = make_customer("9120004001", points=12_000)
        self.api = APIClient()
        self.api.force_authenticate(self.user)

    def charge(self, game="dowr", rid="g-1"):
        return self.api.post("/api/v1/wallet/games/charge/", {"game_name": game, "request_id": rid}, format="json")

    def test_the_fee_is_shown_and_charged_once_per_new_game(self):
        r = self.api.get("/api/v1/wallet/games/charge/", {"game_name": "dowr"})
        self.assertEqual((result(r)["play_cost"], result(r)["current_amount"]), (5000, 12_000))
        self.assertEqual(self.charge(rid="g-1").status_code, 200)
        self.assertEqual(self.charge(rid="g-1").status_code, 200)  # a double tap / retry of the same game
        self.assertEqual(points(self.user), 7000)
        self.assertEqual(self.charge(rid="g-2").status_code, 200)  # the next game
        self.assertEqual(points(self.user), 2000)

    def test_not_enough_coins_never_starts_or_goes_negative(self):
        self.charge(rid="a")
        self.charge(rid="b")
        r = self.charge(rid="c")
        self.assertEqual(r.status_code, 400)
        self.assertEqual(points(self.user), 2000)

    def test_each_charge_is_in_the_history(self):
        self.charge(rid="h-1")
        from apps.wallet.services.history import points_history  # pylint: disable=import-outside-toplevel

        self.assertTrue(any(r["title"] == "بازی دُور" and r["amount"] == 5000 and not r["is_positive"] for r in points_history(self.user)))

    def test_the_admin_edits_the_fees(self):
        from apps.configuration.models import GameConfiguration  # pylint: disable=import-outside-toplevel
        from apps.ops.auth import tokens_for  # pylint: disable=import-outside-toplevel
        from apps.ops.models import OpsAuditLog  # pylint: disable=import-outside-toplevel

        with override_settings(OPS_OWNERS=["9128007728"]):
            owner = make_customer("9128007728")
            api = APIClient()
            api.credentials(HTTP_AUTHORIZATION=f"Bearer {tokens_for(owner)['access']}")
            fees = result(api.get("/api/v1/ops/coins/fees/"))["fees"]
            dowr = next(f for f in fees if f["game"] == "dowr")
            self.assertEqual(dowr["fee"], 5000)
            self.assertEqual(api.put(f"/api/v1/ops/coins/fees/{dowr['id']}/", {"fee": "-1"}, format="json").status_code, 400)
            self.assertEqual(api.put(f"/api/v1/ops/coins/fees/{dowr['id']}/", {"fee": 3000}, format="json").status_code, 200)
            self.assertEqual(GameConfiguration.objects.get(pk=dowr["id"]).play_cost, 3000)
            self.assertTrue(OpsAuditLog.objects.filter(action="game_fee_change").exists())
            # «حکم» (2026-12-05): listed with its 20-coin fee, and editable like the others
            hokm = next(f for f in fees if f["game"] == "hokm")
            self.assertEqual((hokm["fee"], hokm["game_label"]), (20, "حکم"))
            self.assertEqual(api.put(f"/api/v1/ops/coins/fees/{hokm['id']}/", {"fee": 30}, format="json").status_code, 200)
            self.assertEqual(GameConfiguration.objects.get(pk=hokm["id"]).play_cost, 30)
            player = APIClient()
            player.force_authenticate(self.user)
            self.assertIn(player.get("/api/v1/ops/coins/fees/").status_code, (401, 403))


@override_settings(CACHES=LOCMEM)
class CashPrizesAsCoinsTests(TestCase):
    def setUp(self):
        from apps.lottery.models import LotteryWheel, LotteryWheelPrize  # pylint: disable=import-outside-toplevel
        from apps.users.models import Sponsor  # pylint: disable=import-outside-toplevel

        cache.clear()
        self.user = make_customer("9120004101", points=1000, rial=0)
        sponsor = Sponsor.objects.create(user=make_customer("9120004102"))
        self.wheel = LotteryWheel.objects.create(name="w", owner=sponsor, cost_per_spin=100, max_spins=100, max_spins_per_customer=10)
        LotteryWheelPrize.objects.create(lottery_wheel=self.wheel, name="پوچ", prize_amount=0, probability=50, prize_type=LotteryWheelPrize.PrizeType.EMPTY)
        LotteryWheelPrize.objects.create(lottery_wheel=self.wheel, name="۵۰۰ ت", prize_amount=500, probability=50, prize_type=LotteryWheelPrize.PrizeType.CASH)
        self.api = APIClient()
        self.api.force_authenticate(self.user)

    def spin(self, rid):
        from apps.lottery.services.lottery.lottery_wheel import LotteryWheelService  # pylint: disable=import-outside-toplevel
        from apps.wallet.services import balance  # pylint: disable=import-outside-toplevel

        account = balance.points_account(self.user)
        # (the draw itself is random: here it always lands on the toman prize)
        with mock.patch.object(LotteryWheelService, "select_prize", lambda _self, prizes, multiplier=1: next(p for p in prizes if p.prize_type == "cash")):
            return self.post_spin(rid, account)

    def post_spin(self, rid, account):
        return self.api.post("/api/v1/lotteries/lottery-wheel/spin/", {"request_id": rid, "lottery_wheel": str(self.wheel.pk), "token_wallet_account": str(account.pk)}, format="json")

    def test_a_toman_wheel_prize_is_paid_as_the_same_number_of_coins(self):
        from apps.wallet.tests import rial  # pylint: disable=import-outside-toplevel

        r = self.spin("w-1")
        self.assertIn(r.status_code, (200, 201), r.content)
        self.assertEqual(points(self.user), 1000 - 100 + 500)
        self.assertEqual(rial(self.user), 0)
        self.assertIn("recharge", r.content.decode())
        self.spin("w-1")  # a retry of the same spin
        self.assertEqual(points(self.user), 1400)

    def test_with_the_switch_off_it_is_cash_again(self):
        from apps.wallet.tests import rial  # pylint: disable=import-outside-toplevel

        setting("CASH_PRIZES_AS_COINS", "false")
        r = self.spin("w-2")
        self.assertIn(r.status_code, (200, 201), r.content)
        self.assertEqual((points(self.user), rial(self.user)), (900, 500))

    def test_a_lottery_prize_as_coins_is_paid_once(self):
        from apps.lottery.services.lottery.lottery_winner import pay_prize_as_coins  # pylint: disable=import-outside-toplevel

        ticket = mock.Mock(pk="t-1", lottery_id="l-1", customer=self.user.customer)
        pay_prize_as_coins(ticket, 7000)
        pay_prize_as_coins(ticket, 7000)
        self.assertEqual(points(self.user), 8000)


class BazaarTests(TestCase):
    """The Bazaar copy of the app (2026-12-08): a purchase Bazaar signed credits its coins once."""

    @classmethod
    def setUpClass(cls):
        super().setUpClass()
        import base64  # pylint: disable=import-outside-toplevel

        from cryptography.hazmat.primitives import serialization  # pylint: disable=import-outside-toplevel
        from cryptography.hazmat.primitives.asymmetric import rsa  # pylint: disable=import-outside-toplevel

        cls.key = rsa.generate_private_key(public_exponent=65537, key_size=1024)
        public = cls.key.public_key().public_bytes(serialization.Encoding.DER, serialization.PublicFormat.SubjectPublicKeyInfo)
        cls.patch = mock.patch.object(services, "BAZAAR_RSA_PUBLIC_KEY", base64.b64encode(public).decode())
        cls.patch.start()

    @classmethod
    def tearDownClass(cls):
        cls.patch.stop()
        super().tearDownClass()

    def setUp(self):
        cache.clear()
        CoinPackage.objects.all().delete()
        self.pack = CoinPackage.objects.create(coins=50_000, price_toman=45_000, sort_order=1)
        self.user = make_customer("9120002101", points=7)
        self.api = APIClient()
        self.api.force_authenticate(self.user)
        self.payload = result(self.api.get(C + "packages/"))["bazaar_payload"]

    def receipt(self, token="tok-1", product="coins_50000", payload=None, package="co.bordino.lottery", state=0, key=None):
        import base64  # pylint: disable=import-outside-toplevel
        import json  # pylint: disable=import-outside-toplevel

        from cryptography.hazmat.primitives import hashes  # pylint: disable=import-outside-toplevel
        from cryptography.hazmat.primitives.asymmetric import padding  # pylint: disable=import-outside-toplevel

        original = json.dumps({"orderId": "ord-" + token, "purchaseToken": token, "productId": product, "packageName": package,
                               "purchaseState": state, "purchaseTime": 1765200000000, "developerPayload": self.payload if payload is None else payload})
        sig = (key or self.key).sign(original.encode(), padding.PKCS1v15(), hashes.SHA1())
        return {"original_json": original, "signature": base64.b64encode(sig).decode()}

    def confirm(self, body, api=None):
        return (api or self.api).post(C + "bazaar/verify/", body, format="json")

    def test_a_signed_purchase_credits_once_and_shows_like_any_purchase(self):
        body = self.receipt()
        first = result(self.confirm(body))
        self.assertEqual((first["status"], first["coins"], first["balance"], first["mode"], first["ref_number"]), ("paid", 50_000, 50_007, "bazaar", "ord-tok-1"))
        again = result(self.confirm(body))  # the app retrying before it consumed
        self.assertEqual((again["track_id"], again["balance"]), (first["track_id"], 50_007))
        self.assertEqual(points(self.user), 50_007)
        self.assertEqual(ActivityTransaction.objects.filter(section=services.SECTION).count(), 1)
        # the result page (the Zibal confirmation) answers «paid» for it too
        self.assertEqual(result(self.api.post(C + "purchases/verify/", {"trackId": first["track_id"], "success": "1"}, format="json"))["status"], "paid")

    def test_nothing_is_credited_without_bazaars_signature_or_for_the_wrong_thing(self):
        from cryptography.hazmat.primitives.asymmetric import rsa  # pylint: disable=import-outside-toplevel

        forged = self.receipt(key=rsa.generate_private_key(public_exponent=65537, key_size=1024))
        tampered = self.receipt()
        tampered["original_json"] = tampered["original_json"].replace("coins_50000", "coins_99999")
        for body, code in (
            (forged, 400),
            (tampered, 400),
            ({"original_json": "", "signature": ""}, 400),
            (self.receipt(package="com.other.app"), 400),
            (self.receipt(state=1), 400),  # refunded / not purchased
            (self.receipt(product="gems_10"), 400),
            (self.receipt(product="coins_123"), 404),  # no package of that many coins
            (self.receipt(payload="someone-else"), 404),
        ):
            r = self.confirm(body)
            self.assertEqual(r.status_code, code, r.content)
        self.assertEqual(points(self.user), 7)
        self.assertFalse(CoinPurchase.objects.exists())

    def test_another_player_cannot_use_my_receipt(self):
        body = self.receipt()
        self.assertEqual(self.confirm(body).status_code, 200)
        other = make_customer("9120002102", points=0)
        api = APIClient()
        api.force_authenticate(other)
        self.assertEqual(self.confirm(body, api).status_code, 404)
        self.assertEqual(points(other), 0)

    def test_a_package_switched_off_after_paying_still_credits(self):
        CoinPackage.objects.filter(pk=self.pack.pk).update(is_active=False)
        self.assertEqual(result(self.confirm(self.receipt(token="tok-2")))["coins"], 50_000)
