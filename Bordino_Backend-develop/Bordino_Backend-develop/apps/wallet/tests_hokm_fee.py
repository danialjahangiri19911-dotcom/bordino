"""«حکم» costs 20 coins a match (2026-12-05): the price comes from its configuration row (seeded by
configuration/0008), is charged once per request id, is refused without enough coins, shows on the
game cards' prices, and can be changed in the admin panel's entry fees."""
from django.test import TestCase
from rest_framework.test import APIClient

from apps.configuration.models import GameConfiguration
from apps.wallet.services import balance
from apps.wallet.tests import make_customer


class HokmFeeTests(TestCase):
    def setUp(self):
        self.user = make_customer("9120007101")
        self.api = APIClient()
        self.api.force_authenticate(self.user)

    def coins(self):
        return int(balance.points_account(self.user).amount)

    def give(self, n):
        account = balance.points_account(self.user)
        account.amount = n
        account.save(update_fields=["amount"])

    def test_the_migration_prices_hokm_at_20(self):
        row = GameConfiguration.objects.get(game_name="hokm")
        self.assertEqual((row.play_cost, row.difficulty_level, row.is_active), (20, None, True))

    def test_one_match_costs_20_once_per_request(self):
        self.give(50)
        r = self.api.get("/api/v1/wallet/games/charge/", {"game_name": "hokm"})
        self.assertEqual(r.status_code, 200, r.content)
        self.assertEqual(r.json()["result"]["play_cost"], 20)
        body = {"game_name": "hokm", "request_id": "hokm-test-1"}
        self.assertEqual(self.api.post("/api/v1/wallet/games/charge/", body, format="json").status_code, 200)
        self.assertEqual(self.coins(), 30)
        # the same request again (a double tap, a retry): no second charge
        self.assertEqual(self.api.post("/api/v1/wallet/games/charge/", body, format="json").status_code, 200)
        self.assertEqual(self.coins(), 30)
        self.api.post("/api/v1/wallet/games/charge/", {"game_name": "hokm", "request_id": "hokm-test-2"}, format="json")
        self.assertEqual(self.coins(), 10)

    def test_not_enough_coins_is_refused_and_takes_nothing(self):
        self.give(19)
        r = self.api.post("/api/v1/wallet/games/charge/", {"game_name": "hokm", "request_id": "hokm-poor"}, format="json")
        self.assertNotEqual(r.status_code, 200)
        self.assertEqual(self.coins(), 19)

    def test_on_the_game_cards_prices(self):
        games = self.api.get("/api/v1/wallet/games/prices/").json()["result"]["games"]
        self.assertEqual(games["hokm"], {"fee_min": 20, "fee_max": 20})
