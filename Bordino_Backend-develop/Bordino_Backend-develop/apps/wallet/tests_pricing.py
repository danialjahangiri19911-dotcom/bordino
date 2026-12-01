"""The pricing of 2026-11-30: free 2048 / Sudoku / Dowr / Pantomime, a 20-coin 2048 undo, a 20-coin
rewarded video, and the paid host sessions — all through the existing ledger and configuration."""
from datetime import timedelta

from django.core.exceptions import ValidationError
from django.test import TestCase, override_settings
from django.utils import timezone
from rest_framework.test import APIClient

from apps.configuration.models import GameConfiguration, ScoreConfiguration
from apps.wallet.models import GamePlayCharge, HostSession
from apps.wallet.services import host_session
from apps.wallet.services.game_play.charge import GamePlayChargeService
from apps.wallet.services.history import GAME_TITLES
from apps.wallet.tests import LOCMEM, make_customer, points


def body(response):
    data = response.json()
    return data.get("result", data) if isinstance(data, dict) else data


def price(name, cost, difficulty=None):
    GameConfiguration.objects.update_or_create(
        game_name=name, difficulty_level=difficulty, defaults={"play_cost": cost, "is_active": True}
    )


@override_settings(CACHES=LOCMEM)
class MigratedPricesTests(TestCase):
    """What the data migration leaves in the configuration (the test database runs it)."""

    def test_free_games_and_new_prices(self):
        for game in ("game_2048", "dowr", "pantomime"):
            self.assertEqual(GamePlayChargeService.price(game), 0, game)
        for level in ("easy", "medium", "hard"):
            if GameConfiguration.objects.filter(game_name="sudoku", difficulty_level=level).exists():
                self.assertEqual(GamePlayChargeService.price("sudoku", level), 0, level)
        self.assertEqual(GamePlayChargeService.price("game_2048_undo"), 20)
        self.assertEqual(host_session.price("dowr"), 3000)
        self.assertEqual(host_session.price("pantomime"), 2000)

    def test_rewarded_video_pays_20(self):
        from django.core.cache import cache  # pylint: disable=import-outside-toplevel

        from apps.wallet.services import ad_reward  # pylint: disable=import-outside-toplevel

        cache.clear()
        self.assertEqual(int(ad_reward.setting("AD_REWARD_POINTS")), 20)


@override_settings(CACHES=LOCMEM)
class Free2048AndUndoTests(TestCase):
    def setUp(self):
        price("game_2048", 0)
        price("game_2048_undo", 20)
        self.api = APIClient()

    def charge(self, user, game, request_id):
        self.api.force_authenticate(user)
        return self.api.post("/api/v1/wallet/games/charge/", {"game_name": game, "request_id": request_id}, format="json")

    def test_zero_coins_can_start_resume_and_restart(self):
        user = make_customer("9120030001", points=0)
        for rid in ("start-1", "start-1", "restart-2"):  # a start, its retry (a resume), a restart
            r = self.charge(user, "game_2048", rid)
            self.assertEqual(r.status_code, 200, r.content)
            self.assertEqual(body(r)["cost"], 0)
        self.assertEqual(points(user), 0)
        # nothing in the wallet history for a free play
        self.assertFalse(GamePlayCharge.objects.filter(customer=user.customer, cost__gt=0).exists())

    def test_one_undo_costs_20_once(self):
        user = make_customer("9120030002", points=60)
        first = self.charge(user, "game_2048_undo", "undo-move-abc")
        self.assertEqual(first.status_code, 200, first.content)
        self.assertEqual(body(first)["new_amount"], 40)
        again = self.charge(user, "game_2048_undo", "undo-move-abc")  # retry / double tap / reload
        self.assertEqual(again.status_code, 200, again.content)
        self.assertEqual(body(again)["new_amount"], 40)
        self.assertEqual(points(user), 40)
        # the app asks before retrying an uncertain undo
        status = self.api.get("/api/v1/wallet/games/charge/status/", {"request_id": "undo-move-abc"})
        self.assertEqual(body(status)["charged"], True)
        self.assertEqual(body(status)["cost"], 20)
        unknown = self.api.get("/api/v1/wallet/games/charge/status/", {"request_id": "never-sent"})
        self.assertEqual(body(unknown)["charged"], False)
        # the wallet entry's title
        self.assertEqual(GAME_TITLES["game_2048_undo"], "برگشت یک حرکت در ۲۰۴۸")

    def test_not_enough_coins_charges_nothing(self):
        user = make_customer("9120030003", points=10)
        r = self.charge(user, "game_2048_undo", "undo-poor")
        self.assertEqual(r.status_code, 400, r.content)
        self.assertEqual(points(user), 10)
        self.assertFalse(GamePlayCharge.objects.filter(customer=user.customer, request_id="undo-poor").exists())

    def test_prices_endpoint_shows_the_undo_and_host_prices(self):
        price("dowr_host", 3000)
        price("pantomime_host", 2000)
        self.api.force_authenticate(make_customer("9120030004"))
        games = body(self.api.get("/api/v1/wallet/games/prices/"))["games"]
        self.assertEqual(games["game_2048"]["undo_cost"], 20)
        self.assertEqual(games["game_2048"]["fee_max"], 0)
        self.assertEqual((games["dowr"]["host_cost"], games["dowr"]["host_hours"]), (3000, 3))
        self.assertEqual(games["pantomime"]["host_cost"], 2000)

    def test_free_sudoku_advertises_no_reward(self):
        for level in ("easy", "medium", "hard"):
            price("sudoku", 0, level)
        ScoreConfiguration.objects.update_or_create(
            section="sudoku", action_type="easy_level_completed", defaults={"score_value": 500, "is_active": True}
        )
        self.api.force_authenticate(make_customer("9120030005"))
        sudoku = body(self.api.get("/api/v1/wallet/games/prices/"))["games"]["sudoku"]
        self.assertEqual(sudoku, {"fee_min": 0, "fee_max": 0, "reward_min": 0, "reward_max": 0})


@override_settings(CACHES=LOCMEM)
class RewardedVideo20Tests(TestCase):
    START = "/api/v1/wallet/ad-reward/sessions/"

    def setUp(self):
        from django.core.cache import cache  # pylint: disable=import-outside-toplevel

        cache.clear()
        self.user = make_customer("9120030101", points=0)
        self.api = APIClient()
        self.api.force_authenticate(self.user)

    def watch(self):
        from apps.wallet.models import AdRewardSession  # pylint: disable=import-outside-toplevel

        r = self.api.post(self.START, {"placement": "game_2048_undo"}, format="json")
        if r.status_code != 201:
            return r, None
        sid = body(r)["session_id"]
        AdRewardSession.objects.filter(pk=sid).update(create_time=timezone.now() - timedelta(seconds=30))
        return self.api.post(f"{self.START}{sid}/complete/", {}, format="json"), sid

    def test_20_once_per_video_and_five_a_day(self):
        first, sid = self.watch()
        self.assertEqual(first.status_code, 200, first.content)
        self.assertEqual(points(self.user), 20)
        replay = self.api.post(f"{self.START}{sid}/complete/", {}, format="json")
        self.assertTrue(body(replay)["already_rewarded"])
        self.assertEqual(points(self.user), 20)
        for _ in range(4):
            r, _sid = self.watch()
            self.assertEqual(r.status_code, 200, r.content)
        self.assertEqual(points(self.user), 100)  # five videos
        sixth, _sid = self.watch()
        self.assertNotEqual(sixth.status_code, 200)
        self.assertEqual(points(self.user), 100)  # the sixth pays nothing


@override_settings(CACHES=LOCMEM)
class FreeSudokuTests(TestCase):
    SOLVED_ROW_ACTIONS = ("row_completed",)

    def setUp(self):
        ScoreConfiguration.objects.update_or_create(
            section="sudoku", action_type="row_completed", defaults={"score_value": 100, "is_active": True}
        )

    def board_with_first_row(self, round_):
        board = [[round_.puzzle[r * 9 + c] for c in range(9)] for r in range(9)]
        board[0] = [round_.solution[c] for c in range(9)]
        return board

    def test_free_round_pays_no_coins(self):
        from apps.crash.services import sudoku  # pylint: disable=import-outside-toplevel

        price("sudoku", 0, "easy")
        user = make_customer("9120030201", points=0)
        round_, _ = sudoku.start(user, "easy", "sd-free-1")
        self.assertEqual(round_.charge.cost, 0)
        _round, awarded, _note = sudoku.report(user, round_.pk, self.board_with_first_row(round_))
        self.assertEqual(awarded, [])
        self.assertEqual(points(user), 0)

    def test_old_paid_round_keeps_its_reward(self):
        from apps.crash.services import sudoku  # pylint: disable=import-outside-toplevel

        price("sudoku", 2000, "easy")  # the round is paid under the old price…
        user = make_customer("9120030202", points=2000)
        round_, _ = sudoku.start(user, "easy", "sd-paid-1")
        self.assertEqual(round_.charge.cost, 2000)
        price("sudoku", 0, "easy")  # …and the price changes before it is finished
        _round, awarded, _note = sudoku.report(user, round_.pk, self.board_with_first_row(round_))
        self.assertEqual([a.action for a in awarded], ["row_completed"])
        self.assertEqual(points(user), 100)


@override_settings(CACHES=LOCMEM)
class HostSessionTests(TestCase):
    def setUp(self):
        price("dowr", 0)
        price("pantomime", 0)
        price("dowr_host", 3000)
        price("pantomime_host", 2000)
        self.host = make_customer("9120030301", points=10000)
        self.api = APIClient()
        self.api.force_authenticate(self.host)

    def buy(self, game, rid, api=None):
        return (api or self.api).post(f"/api/v1/wallet/host-sessions/{game}/", {"request_id": rid}, format="json")

    def test_classic_rounds_are_free(self):
        for rid in ("round-1", "round-2", "round-3"):
            result = GamePlayChargeService().charge(self.host, "dowr", request_id=rid)
            self.assertEqual(result.cost, 0)
        self.assertEqual(points(self.host), 10000)

    def test_one_charge_survives_refresh_and_retries(self):
        offer = body(self.api.get("/api/v1/wallet/host-sessions/dowr/"))
        self.assertEqual((offer["active"], offer["price"], offer["hours"]), (False, 3000, 3))
        self.assertEqual(points(self.host), 10000)  # looking at the offer costs nothing
        first = self.buy("dowr", "host-a")
        self.assertEqual(first.status_code, 200, first.content)
        self.assertTrue(body(first)["charged"])
        self.assertEqual(points(self.host), 7000)
        ends = body(first)["expires_at"]
        # the same tap again, a second tap with a new id, a refresh: no charge, the same end
        self.assertFalse(body(self.buy("dowr", "host-a"))["charged"])
        self.assertFalse(body(self.buy("dowr", "host-b"))["charged"])
        status = body(self.api.get("/api/v1/wallet/host-sessions/dowr/"))
        self.assertEqual((status["active"], status["expires_at"]), (True, ends))
        self.assertEqual(points(self.host), 7000)
        self.assertEqual(HostSession.objects.filter(customer=self.host.customer).count(), 1)
        self.assertEqual(GAME_TITLES["dowr_host"], "جلسهٔ میزبان دُور (۳ ساعت)")

    def test_expiry_and_separate_games(self):
        self.buy("dowr", "host-c")
        self.assertFalse(body(self.api.get("/api/v1/wallet/host-sessions/pantomime/"))["active"])  # Dowr ≠ Pantomime
        HostSession.objects.filter(customer=self.host.customer, game="dowr").update(expires_at=timezone.now() - timedelta(seconds=1))
        self.assertFalse(body(self.api.get("/api/v1/wallet/host-sessions/dowr/"))["active"])
        renewed = self.buy("dowr", "host-d")  # never renewed by itself: a new purchase is a new charge
        self.assertTrue(body(renewed)["charged"])
        self.assertEqual(points(self.host), 4000)

    def test_never_charges_another_player(self):
        guest = make_customer("9120030302", points=500)
        self.buy("pantomime", "host-e")
        self.assertEqual(points(guest), 500)
        guest_api = APIClient()
        guest_api.force_authenticate(guest)
        self.assertFalse(body(guest_api.get("/api/v1/wallet/host-sessions/pantomime/"))["active"])
        poor = self.buy("pantomime", "guest-try", api=guest_api)
        self.assertEqual(poor.status_code, 400)
        self.assertEqual(points(guest), 500)
        self.assertFalse(HostSession.objects.filter(customer=guest.customer).exists())

    def test_no_price_no_free_session(self):
        GameConfiguration.objects.filter(game_name="pantomime_host").update(play_cost=0)
        with self.assertRaises(ValidationError):
            host_session.purchase(self.host, "pantomime", "free-try")
        self.assertFalse(HostSession.objects.exists())
