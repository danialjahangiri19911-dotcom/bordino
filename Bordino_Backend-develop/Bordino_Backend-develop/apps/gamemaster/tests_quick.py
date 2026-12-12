"""«برای کیه؟» (2026-12-12): a personal game written from a few answers about the person. Each template's
form makes a complete game (nothing left to fill, submittable as it is), the answers end up where the
player meets them, a wrong or missing answer names its field, and photos must be the creator's own."""
from django.core.cache import cache
from django.test import TestCase

from apps.gamemaster import first_meeting, quick, services, starters
from apps.gamemaster.models import Game, GameAsset
from apps.gamemaster.tests import OPEN, body
from apps.gamemaster.tests_builder import api_for
from apps.missions.tests import make_player

ABOUT = {
    "maybe_you_dont_know": {"to": "سارا", "from": "علی", "occasion": "anniversary", "relation": "love", "tone": "romantic", "place": "کافه نارنج", "hint": "نزدیک دانشگاه"},
    "birthday": {"to": "سارا", "from": "علی", "relation": "friend", "tone": "fun", "place": "کتابخانه", "favorite": "قهوه", "gift": "زیر بالش"},
    "second_witness": {"to": "سارا", "cafe": "کافه لیمو", "when": "جمعه ساعت ۵"},
    first_meeting.KEY: {"to": "سارا", "feeling": "shy", "memory": "laugh", "invites": ["walk", "talk"], "secret": "همون روز فهمیدم"},
}


def texts(d):
    out = [d.get("title", ""), d.get("story", ""), d.get("completion_message", "")]
    for s in d["stages"]:
        out += [s.get("text", ""), s.get("question", "")] + list(s.get("answers") or []) + list(s.get("options") or [])
        out += [r.get("text", "") for r in (s.get("reveal") or {}).get("items", [])] + [(s.get("reveal") or {}).get("text", "")]
    return "\n".join(out)


class QuickTests(TestCase):
    def setUp(self):
        cache.clear()
        OPEN.start()
        self.addCleanup(OPEN.stop)
        self.creator = make_player("9120009801")
        self.api = api_for(self.creator)
        self.api.patch("/api/v1/gm/profile/", {"preferred_mode": "creator", "intent": "personal", "accept_terms": True}, format="json")

    def make(self, template, about, photos=None):
        data = {"category": "personal", "template": template, "about": about}
        if photos is not None:
            data["photos"] = photos
        return self.api.post("/api/v1/gm/games/", data, format="json")

    def test_every_personal_template_offers_a_form_and_its_sample_plays(self):
        templates = {t["id"]: t for t in body(self.api.get("/api/v1/gm/templates/"))["templates"]}
        for key in ABOUT:
            self.assertTrue(templates[key]["form"], key)
            self.assertTrue(templates[key]["sample"], key)
            r = self.api.get(f"/api/v1/gm/templates/{key}/sample/")
            self.assertEqual(r.status_code, 200, key)
            self.assertEqual(starters.blank_problems(body(r)["definition"]), {}, key)  # (no bracket left to read)
        self.assertIsNone(templates["store_qr"]["form"])

    def test_each_form_makes_a_complete_game_with_the_answers_in_it(self):
        for key, about in ABOUT.items():
            r = self.make(key, about)
            self.assertEqual(r.status_code, 201, (key, r.content))
            g = body(r)["game"]
            self.assertEqual(g["problems"], {}, key)
            d = Game.objects.get(pk=g["id"]).draft
            self.assertIn("سارا", texts(d), key)
            self.assertEqual(d["access"], "private")
            self.assertTrue(all(s["points"] == 0 for s in d["stages"]), key)
        d = Game.objects.get(owner__user=self.creator, template="maybe_you_dont_know").draft
        self.assertEqual((d["stages"][0]["answers"], d["stages"][0]["hints"], d["presenter"]), (["کافه نارنج"], ["نزدیک دانشگاه"], "علی"))
        self.assertIn("سالگردمون", d["story"])
        b = Game.objects.get(owner__user=self.creator, template="birthday").draft
        choice = b["stages"][1]
        self.assertEqual(choice["answers"], ["قهوه"])
        self.assertEqual(len(set(choice["options"])), 3)
        self.assertIn("زیر بالش", b["stages"][3]["text"])
        w = Game.objects.get(owner__user=self.creator, template="second_witness").draft
        self.assertIn("جمعه ساعت ۵، کافه لیمو؟", texts(w))

    def test_the_first_meeting_keeps_the_name_and_choices_when_saved_again(self):
        g = body(self.make(first_meeting.KEY, ABOUT[first_meeting.KEY]))["game"]
        d = Game.objects.get(pk=g["id"]).draft
        self.assertTrue(d["story"].startswith("سارا جان، "))
        self.assertEqual([i["head"] for i in d["stages"][2]["reveal"]["items"]], ["یه دور قدم زدن", "بیشتر حرف زدن"])
        self.assertIn("همون روز فهمیدم", d["stages"][3]["text"])
        saved = services.save_draft(self.creator, g["id"], d).draft  # (its stages are rebuilt on every save)
        self.assertTrue(saved["story"].startswith("سارا جان، "))

    def test_missing_or_wrong_answers_name_their_fields_and_make_nothing(self):
        r = self.make("birthday", {"to": "", "relation": "nope", "place": "x" * 61})
        self.assertEqual(r.status_code, 400)
        fields = body(r)["fields"]
        for f in ("about.to", "about.relation", "about.place", "about.favorite", "about.gift"):
            self.assertIn(f, fields)
        r = self.make("maybe_you_dont_know", {**ABOUT["maybe_you_dont_know"], "place": "(جواب را اینجا بنویسید)"})
        self.assertEqual(r.status_code, 400)
        self.assertEqual(self.make("store_qr", {"to": "x"}).status_code, 400)
        self.assertFalse(Game.objects.filter(owner__user=self.creator).exists())

    def test_romantic_is_only_for_a_partner(self):
        a = {**ABOUT["maybe_you_dont_know"], "relation": "work", "tone": "romantic"}
        d = quick.build("maybe_you_dont_know", a)
        self.assertNotIn("دوستت دارم", texts(d))

    def test_photos_must_be_the_creators_and_go_to_the_cover_then_the_stages(self):
        p = services.profile(self.creator)
        mine = [GameAsset.objects.create(owner=p, image=f"gm/{c * 32}.jpg").image.name for c in "abc"]
        theirs = GameAsset.objects.create(owner=services.profile(make_player("9120009802"), create=True), image="gm/" + "d" * 32 + ".jpg").image.name
        self.assertEqual(self.make("birthday", ABOUT["birthday"], [mine[0], theirs]).status_code, 400)
        self.assertEqual(self.make("birthday", ABOUT["birthday"], ["../etc/passwd"]).status_code, 400)
        g = body(self.make("birthday", ABOUT["birthday"], mine + ["gm/" + "e" * 32 + ".jpg"]))["game"]  # (a 4th is ignored)
        d = Game.objects.get(pk=g["id"]).draft
        self.assertEqual((d["cover"], d["stages"][0]["image"], d["stages"][1]["image"], d["stages"][2]["image"]), (mine[0], mine[1], mine[2], None))
