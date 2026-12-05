"""Confirmation of creator games (the owner, 2026-12-05): automatic after GM_AUTO_APPROVE_MINUTES (1 by
default), skipped altogether (GM_REVIEW_MODE «skip»), or by a reviewer only («manual»); the admin
panel's owner (09128007728) confirms anyone's game, their own too; both settings are in «بردینو ادمین»."""
from datetime import timedelta
from unittest import mock

from django.contrib.auth import get_user_model
from django.core.cache import cache
from django.test import TestCase, override_settings
from django.utils import timezone
from rest_framework.test import APIClient

from apps.gamemaster import services
from apps.gamemaster.models import Game, GameReview, GameVersion
from apps.gamemaster.tasks import gamemaster_auto_review
from apps.gamemaster.tests import OPEN, body, quiz
from apps.missions.tests import make_player


def mode(value, minutes=1):
    return mock.patch.dict(services.DEFAULTS, {"GM_ACCESS": "all", "GM_REVIEW_MODE": value, "GM_AUTO_APPROVE_MINUTES": minutes})


class AutoReviewTests(TestCase):
    def setUp(self):
        cache.clear()
        OPEN.start()
        self.addCleanup(OPEN.stop)
        self.creator = make_player("9120009301", points=5000)
        self.api = APIClient()
        self.api.force_authenticate(self.creator)
        self.reviewer = get_user_model().objects.create_superuser(phone_number="9120009399", password="x-Pass-123")
        r = self.api.patch("/api/v1/gm/profile/", {"preferred_mode": "creator", "intent": "business", "accept_terms": True, "business_name": "کافه"}, format="json")
        self.assertEqual(r.status_code, 200, r.content)

    def sent(self, api=None):
        api = api or self.api
        r = api.post("/api/v1/gm/games/", {"category": "business"}, format="json")
        gid = body(r)["game"]["id"]
        self.assertEqual(api.patch(f"/api/v1/gm/games/{gid}/", {"draft": quiz()}, format="json").status_code, 200)
        r = api.post(f"/api/v1/gm/games/{gid}/submit/", {}, format="json")
        self.assertEqual(r.status_code, 200, r.content)
        return GameVersion.objects.get(game_id=gid)

    def age(self, version, minutes):
        GameVersion.objects.filter(pk=version.pk).update(submitted_at=timezone.now() - timedelta(minutes=minutes))

    def test_auto_after_one_minute_by_default(self):
        self.assertEqual((services.DEFAULTS["GM_REVIEW_MODE"], services.DEFAULTS["GM_AUTO_APPROVE_MINUTES"]), ("auto", 1))
        with mode("auto", 1):
            v = self.sent()
            self.assertEqual(GameVersion.objects.get(pk=v.pk).status, GameVersion.Status.SUBMITTED)
            # the creator sees when it will be confirmed
            g = body(self.api.get(f"/api/v1/gm/games/{v.game_id}/"))["game"]
            self.assertIsNotNone(g["latest_version"]["auto_approve_at"])
            self.assertEqual(gamemaster_auto_review(), 0)  # not yet
            self.age(v, 1.05)
            self.assertEqual(gamemaster_auto_review(), 1)  # the one-minute timer
            v.refresh_from_db()
            self.assertEqual((v.status, v.reviewer_id, v.review_note), (GameVersion.Status.APPROVED, None, services.AUTO_NOTE))
            self.assertEqual(Game.objects.get(pk=v.game_id).status, Game.Status.APPROVED)
            review = GameReview.objects.get(version=v)
            self.assertEqual((review.reviewer_id, review.decision), (None, "approve"))
            self.assertEqual(gamemaster_auto_review(), 0)  # once

    def test_due_games_are_confirmed_when_read_without_waiting_for_the_timer(self):
        with mode("auto", 3):
            v = self.sent()
            self.age(v, 3.1)
            g = body(self.api.get(f"/api/v1/gm/games/{v.game_id}/"))["game"]
            self.assertEqual(g["status"], "approved")

    def test_a_reviewer_still_decides_before_the_time_and_wins(self):
        with mode("auto", 5):
            v = self.sent()
            services.review(self.reviewer, v.pk, "changes", "عکس مرحلهٔ دوم را عوض کن.")
            self.age(v, 10)
            self.assertEqual(gamemaster_auto_review(), 0)
            self.assertEqual(GameVersion.objects.get(pk=v.pk).status, GameVersion.Status.CHANGES_REQUESTED)

    def test_minutes_are_configurable(self):
        with mode("auto", 30):
            v = self.sent()
            self.age(v, 29)
            self.assertEqual(gamemaster_auto_review(), 0)
            self.age(v, 31)
            self.assertEqual(gamemaster_auto_review(), 1)

    def test_skip_confirms_at_once(self):
        with mode("skip"):
            v = self.sent()
            self.assertEqual(GameVersion.objects.get(pk=v.pk).status, GameVersion.Status.APPROVED)
        with mode("auto", 0):  # (0 minutes is the same)
            v2 = self.sent()
            self.assertEqual(GameVersion.objects.get(pk=v2.pk).status, GameVersion.Status.APPROVED)

    def test_manual_never_confirms_by_itself(self):
        with mode("manual"):
            v = self.sent()
            self.age(v, 600)
            self.assertEqual(gamemaster_auto_review(), 0)
            self.assertEqual(GameVersion.objects.get(pk=v.pk).status, GameVersion.Status.SUBMITTED)

    @override_settings(OPS_OWNERS=["9128007728"])
    def test_the_panel_owner_confirms_their_own_game_and_others_cannot(self):
        with mode("manual"):
            owner = make_player("9128007728", points=5000)
            owner_api = APIClient()
            owner_api.force_authenticate(owner)
            owner_api.patch("/api/v1/gm/profile/", {"preferred_mode": "creator", "intent": "business", "accept_terms": True, "business_name": "بردینو"}, format="json")
            mine = self.sent(owner_api)
            services.review(owner, mine.pk, "approve")
            self.assertEqual(GameVersion.objects.get(pk=mine.pk).status, GameVersion.Status.APPROVED)
            # the owner confirms someone else's game too
            theirs = self.sent()
            services.review(owner, theirs.pk, "approve")
            self.assertEqual(GameVersion.objects.get(pk=theirs.pk).status, GameVersion.Status.APPROVED)
            # any other reviewer still may not decide on their own game
            reviewer_creator = get_user_model().objects.create_superuser(phone_number="9120009398", password="x-Pass-123")
            from apps.gamemaster.models import CreatorProfile  # pylint: disable=import-outside-toplevel

            own = self.sent()
            Game.objects.filter(pk=own.game_id).update(owner=CreatorProfile.objects.get_or_create(user=reviewer_creator)[0])
            with self.assertRaises(services.GameMasterError):
                services.review(reviewer_creator, own.pk, "approve")

    @override_settings(OPS_OWNERS=["9128007728"])
    def test_the_admin_panel_shows_and_changes_it(self):
        from apps.ops.auth import tokens_for  # pylint: disable=import-outside-toplevel

        with mode("auto", 1):
            owner = make_player("9128007728", points=0)
            api = APIClient()
            api.credentials(HTTP_AUTHORIZATION=f"Bearer {tokens_for(owner)['access']}")
            v = self.sent()
            q = body(api.get("/api/v1/ops/games/queue/"))
            self.assertEqual(q["review"], {"mode": "auto", "minutes": 1})
            row = next(r for r in q["versions"] if r["id"] == str(v.pk))
            self.assertIsNotNone(row["auto_approve_at"])
            keys = {s["key"] for s in body(api.get("/api/v1/ops/settings/"))["settings"]}
            self.assertTrue({"GM_REVIEW_MODE", "GM_AUTO_APPROVE_MINUTES"} <= keys)
