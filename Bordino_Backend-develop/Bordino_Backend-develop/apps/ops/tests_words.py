"""«بردینو ادمین»: the words of «پانتومیم» and «دُور» (2026-12-06): settings, topics, cards — edit, move,
difficulty, on/off, add one or many, delete; the settings role only; every change audited."""
from django.core.cache import cache
from django.test import TestCase, override_settings
from rest_framework.test import APIClient

from apps.dowr.models import DowrCard, DowrCategory, DowrSettings
from apps.ops.auth import tokens_for
from apps.ops.models import OpsAuditLog
from apps.pantomime.models import PantomimeCard, PantomimeCategory, PantomimeSettings
from apps.wallet.tests import make_customer

LOCMEM = {"default": {"BACKEND": "django.core.cache.backends.locmem.LocMemCache"}}


def body(r):
    data = r.json()
    return data.get("result", data)


@override_settings(OPS_OWNERS=["9128007728"], CACHES=LOCMEM)
class WordsTests(TestCase):
    def setUp(self):
        cache.clear()
        self.api = APIClient()
        self.api.credentials(HTTP_AUTHORIZATION=f"Bearer {tokens_for(make_customer('9128007728'))['access']}")
        self.food = PantomimeCategory.objects.create(slug="food-x", name="خوراکی")
        self.jobs = PantomimeCategory.objects.create(slug="jobs-x", name="شغل‌ها")
        self.card = PantomimeCard.objects.create(category=self.food, text="پیتزا", difficulty=1)
        self.dcat = DowrCategory.objects.create(slug="home-x", name="خانه")

    def test_overview_and_settings(self):
        d = body(self.api.get("/api/v1/ops/words/pantomime/"))
        self.assertEqual(d["label"], "پانتومیم")
        food = next(c for c in d["categories"] if c["slug"] == "food-x")
        self.assertEqual(food["cards"], {"all": 1, "active": 1})
        self.assertIn("max_rounds", [f["name"] for f in d["settings_fields"]])
        r = self.api.put("/api/v1/ops/words/pantomime/settings/", {"max_rounds": 5, "enabled": False}, format="json")
        self.assertEqual(r.status_code, 200, r.content)
        s = PantomimeSettings.current()
        self.assertEqual((s.max_rounds, s.enabled), (5, False))
        bad = self.api.put("/api/v1/ops/words/pantomime/settings/", {"min_turn_seconds": 600, "max_turn_seconds": 60}, format="json")
        self.assertEqual(bad.status_code, 400)
        d = body(self.api.get("/api/v1/ops/words/dowr/"))
        self.assertEqual(next(f for f in d["settings_fields"] if f["name"] == "max_rounds")["choices"][0], ["1", "1"])
        self.assertEqual(self.api.put("/api/v1/ops/words/dowr/settings/", {"max_rounds": 4}, format="json").status_code, 400)
        self.assertEqual(self.api.put("/api/v1/ops/words/dowr/settings/", {"max_rounds": 7, "bomb_allowed": False}, format="json").status_code, 200)
        self.assertEqual((DowrSettings.current().max_rounds, DowrSettings.current().bomb_allowed), (7, False))

    def test_cards_edit_move_difficulty_off_delete(self):
        url = f"/api/v1/ops/words/pantomime/cards/{self.card.pk}/"
        r = self.api.put(url, {"text": "  پیتزا   پپرونی ", "difficulty": 3, "category": str(self.jobs.pk), "is_active": False}, format="json")
        self.assertEqual(r.status_code, 200, r.content)
        self.card.refresh_from_db()
        self.assertEqual((self.card.text, self.card.difficulty, self.card.category_id, self.card.is_active), ("پیتزا پپرونی", 3, self.jobs.pk, False))
        listed = body(self.api.get("/api/v1/ops/words/pantomime/cards/", {"category": str(self.jobs.pk), "difficulty": 3, "q": "پپرونی"}))
        self.assertEqual([c["text"] for c in listed["cards"]], ["پیتزا پپرونی"])
        self.assertEqual(self.api.delete(url).status_code, 200)
        self.assertFalse(PantomimeCard.objects.filter(pk=self.card.pk).exists())
        self.assertTrue(OpsAuditLog.objects.filter(action="words_card_edit").exists() and OpsAuditLog.objects.filter(action="words_card_delete").exists())

    def test_adding_many_at_once_with_their_problems(self):
        r = self.api.post("/api/v1/ops/words/pantomime/cards/", {"category": str(self.food.pk), "difficulty": 2, "lines": "قورمه‌سبزی\nپیتزا\n\nکباب"}, format="json")
        d = body(r)
        self.assertEqual([c["text"] for c in d["added"]], ["قورمه‌سبزی", "کباب"])
        self.assertEqual(len(d["problems"]), 1)  # («پیتزا» is already there)
        self.assertEqual(PantomimeCard.objects.get(text="کباب", category=self.food).difficulty, 2)
        # Dowr: the word and its three forbidden words
        r = self.api.post("/api/v1/ops/words/dowr/cards/", {"category": str(self.dcat.pk), "lines": "یخچال | سرد، آشپزخانه، برق\nمبل | نشستن"}, format="json")
        d = body(r)
        self.assertEqual([c["text"] for c in d["added"]], ["یخچال"])
        self.assertIn("سه", d["problems"][0])
        self.assertEqual(DowrCard.objects.get(text="یخچال", category=self.dcat).forbidden_list(), ["سرد", "آشپزخانه", "برق"])

    def test_topics_add_edit_and_delete_only_when_empty(self):
        r = self.api.post("/api/v1/ops/words/pantomime/categories/", {"name": "ورزش", "slug": "sport-x", "icon": "bike", "weight": "1.5", "order": 3}, format="json")
        self.assertEqual(r.status_code, 201, r.content)
        cid = body(r)["category"]["id"]
        self.assertEqual(self.api.put(f"/api/v1/ops/words/pantomime/categories/{cid}/", {"name": "ورزشی", "is_active": False}, format="json").status_code, 200)
        self.assertEqual(PantomimeCategory.objects.get(pk=cid).name, "ورزشی")
        self.assertEqual(self.api.put(f"/api/v1/ops/words/pantomime/categories/{cid}/", {"weight": "9"}, format="json").status_code, 400)
        self.assertEqual(self.api.delete(f"/api/v1/ops/words/pantomime/categories/{self.food.pk}/").status_code, 409)  # (it has cards)
        self.assertEqual(self.api.delete(f"/api/v1/ops/words/pantomime/categories/{cid}/").status_code, 200)

    def test_only_the_settings_role(self):
        player = APIClient()
        player.force_authenticate(make_customer("9120007999"))
        self.assertIn(player.get("/api/v1/ops/words/pantomime/").status_code, (401, 403))
        self.assertIn(player.put(f"/api/v1/ops/words/pantomime/cards/{self.card.pk}/", {"text": "x"}, format="json").status_code, (401, 403))
        self.assertEqual(self.api.get("/api/v1/ops/words/spy/").status_code, 404)
