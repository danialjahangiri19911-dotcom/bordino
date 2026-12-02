from django.test import TestCase
from rest_framework.test import APIClient

from apps.entertainment.models.tarot_card import TarotCard
from apps.wallet.tests import make_customer

URL = "/api/v1/entertainment/tarot/"


class TarotDeckTests(TestCase):
    """The face-down deck (2026-12-02): ?count=all gives every card once, in a new order each time;
    the 3 / 5 card draws are unchanged."""

    def setUp(self):
        TarotCard.objects.all().delete()
        for i in range(22):
            TarotCard.objects.create(order=i, name=f"card {i}", symbol="*", interpretation=f"meaning {i}")
        self.api = APIClient()
        self.api.force_authenticate(make_customer("9120040001"))

    def get(self, count):
        r = self.api.get(URL, {"count": count})
        self.assertEqual(r.status_code, 200, r.content)
        data = r.json()
        return data.get("result", data) if isinstance(data, dict) else data

    def test_the_whole_deck_once_each_shuffled(self):
        orders = []
        for _ in range(6):
            deck = self.get("all")
            ids = [c["order"] for c in deck]
            self.assertEqual(sorted(ids), list(range(22)))  # every card, no duplicate, none invented
            self.assertTrue(all(c["name"] and c["interpretation"] for c in deck))
            orders.append(tuple(ids))
        self.assertGreater(len(set(orders)), 1)  # not one fixed order

    def test_three_and_five_card_draws_unchanged(self):
        for count, n in (("3", 3), ("5", 5), ("7", 3), ("x", 3)):
            cards = self.get(count)
            self.assertEqual(len(cards), n, count)
            self.assertEqual(len({c["order"] for c in cards}), n)

    def test_signed_in_only(self):
        self.assertEqual(APIClient().get(URL, {"count": "all"}).status_code, 401)
