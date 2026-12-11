"""The personal builder's server side (2026-12-11): a template's unfilled blanks stop submission, a
personal game with nothing to win may let its player skip a question after a hint (never a puzzle,
never paid), and a private game's invite link says what it is before anyone signs in."""
from django.contrib.auth import get_user_model
from django.core.cache import cache
from django.test import TestCase, override_settings
from rest_framework.test import APIClient

from apps.gamemaster import services, starters
from apps.gamemaster.models import Game, GameVersion
from apps.gamemaster.tests import OPEN, body
from apps.missions.models import Mystery, MysteryCheckin
from apps.missions.tests import make_player
from apps.wallet.models import ActivityTransaction

SITE = "https://lottery.example.test"

STAGES = [
    {"id": "q1", "type": "question", "title": "خاطره", "text": "اولین بار کجا دیدیم؟", "question": "اسمش؟",
     "answers": ["مهستان"], "hints": ["یه کافه بود"], "points": 0},
    {"id": "p1", "type": "puzzle", "title": "معما", "text": "دو به اضافهٔ دو", "question": "جواب؟",
     "answers": ["4"], "answer_type": "number", "hints": ["کمتر از پنج"], "points": 0},
    {"id": "m1", "type": "media", "title": "پیام", "text": "دوستت دارم", "points": 0},
]


def api_for(user):
    api = APIClient()
    api.force_authenticate(user)
    return api


@override_settings(MISSIONS_PUBLIC_URL=SITE)
class BuilderServerTests(TestCase):
    def setUp(self):
        cache.clear()
        OPEN.start()
        self.addCleanup(OPEN.stop)
        self.creator = make_player("9120009701")
        self.api = api_for(self.creator)
        self.api.patch("/api/v1/gm/profile/", {"preferred_mode": "creator", "intent": "personal", "accept_terms": True}, format="json")
        self.reviewer = get_user_model().objects.create_superuser(phone_number="9120009799", password="x-Pass-123")
        self.player = make_player("9120009702")
        self.player_api = api_for(self.player)

    def game(self, template="birthday", category="personal"):
        return body(self.api.post("/api/v1/gm/games/", {"category": category, "template": template}, format="json"))["game"]

    def save(self, g, draft):
        r = self.api.patch(f"/api/v1/gm/games/{g['id']}/", {"draft": draft}, format="json")
        self.assertEqual(r.status_code, 200, r.content)
        return body(r)["game"]

    def publish(self, gid):
        r = self.api.post(f"/api/v1/gm/games/{gid}/submit/", {}, format="json")
        self.assertEqual(r.status_code, 200, r.content)
        v = GameVersion.objects.filter(game_id=gid).order_by("-number").first()
        if v.status == GameVersion.Status.SUBMITTED:
            services.review(self.reviewer, v.pk, "approve")
        self.assertEqual(self.api.post(f"/api/v1/gm/games/{gid}/publish/", {}, format="json").status_code, 200)
        return Mystery.objects.get(source_version__game_id=gid, source_version__status=GameVersion.Status.PUBLISHED)

    def skip_game(self, **extra):
        g = self.game()
        draft = {**g["draft"], "stages": STAGES, "skip_after_hint": True, "completion_message": "تولدت مبارک", **extra}
        return g, self.save(g, draft)

    # ── a template's blanks ──

    def test_the_blanks_are_found_in_the_templates(self):
        self.assertIn("(جواب را اینجا بنویسید)", starters.BLANKS)
        self.assertIn("(جای هدیه)", starters.BLANKS)
        self.assertEqual(starters.unfilled("هدیه‌ات در (جای هدیه) منتظر توست."), "(جای هدیه)")
        self.assertEqual(starters.unfilled("سه (۳) تا شمع"), "")  # (a creator's own brackets are theirs)

    def test_a_template_with_its_blanks_is_not_sent_and_says_where(self):
        g = self.game()
        self.assertIn("stages.0.answers", g["problems"])
        self.assertIn("(جواب را اینجا بنویسید)", g["problems"]["stages.0.answers"])
        self.assertIn("stages.3.text", g["problems"])
        r = self.api.post(f"/api/v1/gm/games/{g['id']}/submit/", {}, format="json")
        self.assertEqual(r.status_code, 400)
        self.assertIn("stages.0.answers", body(r)["fields"])
        draft = g["draft"]
        draft["stages"][0]["answers"] = ["کافه نادری"]
        draft["stages"][2]["text"] = "این را از ته دل نوشتم."
        draft["stages"][3]["text"] = "هدیه‌ات زیر بالش است."
        g = self.save(g, draft)
        self.assertEqual({k: v for k, v in g["problems"].items() if "قالب" in v}, {})
        self.assertEqual(self.api.post(f"/api/v1/gm/games/{g['id']}/submit/", {}, format="json").status_code, 200)

    # ── skip after a hint ──

    def test_the_flag_is_kept_and_defaults_off(self):
        g = self.game()
        self.assertFalse(g["draft"]["skip_after_hint"])
        g, saved = self.skip_game()
        self.assertTrue(saved["draft"]["skip_after_hint"])
        self.assertNotIn("skip_after_hint", saved["problems"])

    def test_skip_is_refused_when_something_can_be_won(self):
        g, saved = self.skip_game(finish_points=100)
        self.assertIn("skip_after_hint", saved["problems"])
        draft = {**saved["draft"], "finish_points": 0, "leaderboard": {"preset": "score"}}
        self.assertIn("skip_after_hint", self.save(g, draft)["problems"])
        stages = [dict(s) for s in STAGES]
        stages[0]["points"] = 10
        self.assertIn("skip_after_hint", self.save(g, {**draft, "leaderboard": {"preset": "none"}, "stages": stages})["problems"])
        biz = self.game("store_qr", "business")
        self.assertIn("skip_after_hint", self.save(biz, {**biz["draft"], "skip_after_hint": True})["problems"])

    def test_a_question_is_skipped_after_a_hint_never_paid_and_a_puzzle_is_not(self):
        g, _ = self.skip_game()
        m = self.publish(g["id"])
        detail = body(self.player_api.post(f"/api/v1/missions/mysteries/invite/{m.invite_token}/", {}, format="json"))["mystery"]
        q = detail["step_list"][0]
        self.assertEqual((q["state"], q["skip_after_hint"], q["can_skip"]), ("current", True, False))
        base = f"/api/v1/missions/mysteries/{m.pk}/steps"
        r = self.player_api.post(f"{base}/{q['id']}/skip/", {}, format="json")
        self.assertEqual(r.status_code, 409, r.content)
        self.assertIn("hint_first", r.content.decode())
        detail = body(self.player_api.post(f"{base}/{q['id']}/hint/", {}, format="json"))["mystery"]
        self.assertTrue(detail["step_list"][0]["can_skip"])
        detail = body(self.player_api.post(f"{base}/{q['id']}/skip/", {}, format="json"))["mystery"]
        self.assertEqual((detail["step_list"][0]["state"], detail["step_list"][0]["skipped"]), ("done", True))
        visit = MysteryCheckin.objects.get(step_id=q["id"])
        self.assertEqual((visit.skipped, visit.points, visit.activity_transaction_id), (True, 0, None))
        # the puzzle: a hint opens, no skip
        p = detail["step_list"][1]
        self.assertEqual((p["state"], p["skip_after_hint"]), ("current", False))
        self.player_api.post(f"{base}/{p['id']}/hint/", {}, format="json")
        r = self.player_api.post(f"{base}/{p['id']}/skip/", {}, format="json")
        self.assertEqual(r.status_code, 409)
        self.assertIn("no_skip", r.content.decode())
        self.assertFalse(ActivityTransaction.objects.filter(customer=self.player.customer).filter(action_type__startswith="mystery").exists())

    def test_a_game_without_the_flag_has_no_skip(self):
        g = self.game()
        g = self.save(g, {**g["draft"], "stages": STAGES, "completion_message": "تمام"})
        m = self.publish(g["id"])
        detail = body(self.player_api.post(f"/api/v1/missions/mysteries/invite/{m.invite_token}/", {}, format="json"))["mystery"]
        q = detail["step_list"][0]
        self.player_api.post(f"/api/v1/missions/mysteries/{m.pk}/steps/{q['id']}/hint/", {}, format="json")
        r = self.player_api.post(f"/api/v1/missions/mysteries/{m.pk}/steps/{q['id']}/skip/", {}, format="json")
        self.assertEqual(r.status_code, 409)
        self.assertFalse(MysteryCheckin.objects.filter(step_id=q["id"]).exists())

    # ── the invite link before sign-in ──

    def test_the_invite_says_what_it_is_without_sign_in_and_nothing_of_its_stages(self):
        g, _ = self.skip_game()
        anon = APIClient()
        token = Game.objects.get(pk=g["id"]).invite_token or services.invite_token(Game.objects.get(pk=g["id"]))
        r = anon.get(f"/api/v1/missions/mysteries/invite/{token}/about/")
        self.assertEqual((r.status_code, r.json()["result"]["invite"]), (200, {"state": "not_published"}))
        m = self.publish(g["id"])
        self.assertEqual(m.invite_token, token)
        r = anon.get(f"/api/v1/missions/mysteries/invite/{token}/about/")
        self.assertEqual(r.status_code, 200)
        info = r.json()["result"]["invite"]
        self.assertEqual((info["state"], info["steps"], info["coins"], info["playing"], info["needs"]), ("open", 3, False, False, []))
        self.assertEqual(info["title"], m.title)
        text = r.content.decode()
        for secret in ("مهستان", "یه کافه بود", "دوستت دارم", "اسمش", str(self.creator.phone_number)):
            self.assertNotIn(secret, text)
        self.assertEqual(r["Cache-Control"], "no-store")
        # signed in and playing: said so
        self.player_api.post(f"/api/v1/missions/mysteries/invite/{token}/", {}, format="json")
        self.assertTrue(body(self.player_api.get(f"/api/v1/missions/mysteries/invite/{token}/about/"))["invite"]["playing"])
        # paused, archived, unknown
        self.api.post(f"/api/v1/gm/games/{g['id']}/pause/", {}, format="json")
        self.assertEqual(anon.get(f"/api/v1/missions/mysteries/invite/{token}/about/").json()["result"]["invite"]["state"], "paused")
        self.api.post(f"/api/v1/gm/games/{g['id']}/archive/", {}, format="json")
        self.assertEqual(anon.get(f"/api/v1/missions/mysteries/invite/{token}/about/").json()["result"]["invite"]["state"], "archived")
        self.assertEqual(anon.get("/api/v1/missions/mysteries/invite/not-a-real-token/about/").status_code, 404)
