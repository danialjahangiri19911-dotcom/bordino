from django.test import TestCase
from rest_framework.test import APIClient

from apps.entertainment.models.fortune_reading import FortuneReading, FortuneSeen
from apps.entertainment.views.fortune_reading import RandomFortuneReadingView
from apps.wallet.tests import make_customer

URL = "/api/v1/entertainment/fortune-reading/"


class HafezDeckTests(TestCase):
    """(2026-12-10) A player gets every ghazal once before any comes back."""

    def setUp(self):
        self.readings = [FortuneReading.objects.create(question=f"غزل {i}", result=f"تعبیر {i}") for i in range(1, 6)]
        self.user = make_customer("9120007001", points=0)
        self.customer = self.user.customer

    def draw(self, customer=None):
        return RandomFortuneReadingView.pick(customer or self.customer)

    def test_no_repeat_until_all_have_been_given_then_a_new_round_not_starting_with_the_last(self):
        for _round in range(4):
            got = [self.draw().id for _ in range(5)]
            self.assertEqual(len(set(got)), 5, got)  # (all five, each once)
            nxt = self.draw()
            self.assertNotEqual(nxt.id, got[-1])  # (a new round never opens with the one just shown)
            self.assertEqual(FortuneSeen.objects.filter(customer=self.customer).count(), 1)
            FortuneSeen.objects.filter(customer=self.customer).delete()

    def test_each_player_has_their_own_deck(self):
        other = make_customer("9120007002", points=0).customer
        mine = {self.draw().id for _ in range(5)}
        self.assertEqual(len(mine), 5)
        self.assertEqual(FortuneSeen.objects.filter(customer=other).count(), 0)
        self.assertEqual(len({self.draw(other).id for _ in range(5)}), 5)

    def test_the_endpoint_answers_a_fortune_and_needs_sign_in(self):
        api = APIClient()
        self.assertEqual(api.get(URL).status_code, 401)
        api.force_authenticate(self.user)
        seen = set()
        for _ in range(5):
            r = api.get(URL)
            self.assertEqual(r.status_code, 200, r.content)
            body = r.json()
            seen.add((body.get("result") or body)["question"])
        self.assertEqual(len(seen), 5)
