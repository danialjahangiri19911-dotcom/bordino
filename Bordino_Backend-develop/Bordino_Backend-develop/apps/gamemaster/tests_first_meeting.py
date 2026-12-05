"""«اولین دیدار، از اون طرف میز» (2026-12-05): the unscored «reveal» stage (any option opens the
creator's note; or each option its own), the template (sample with no draft, an independent copy, its
stages rebuilt from three choices, at least one invitation), and a recipient playing it through the
private invitation link to the birthday note."""
from django.contrib.auth import get_user_model
from django.core.cache import cache
from django.test import TestCase
from rest_framework.test import APIClient

from apps.gamemaster import first_meeting as fm
from apps.gamemaster import services
from apps.gamemaster.models import Game, GameVersion
from apps.gamemaster.tests import OPEN, body
from apps.missions.models import Mystery, MysteryCheckin
from apps.missions.tests import make_player


class FirstMeetingTests(TestCase):
    def setUp(self):
        cache.clear()
        OPEN.start()
        self.addCleanup(OPEN.stop)
        self.creator = make_player("9120009501", points=0)
        self.api = APIClient()
        self.api.force_authenticate(self.creator)
        self.friend = make_player("9120009502")
        self.friend_api = APIClient()
        self.friend_api.force_authenticate(self.friend)
        self.reviewer = get_user_model().objects.create_superuser(phone_number="9120009599", password="x-Pass-123")
        for api in (self.api, self.friend_api):
            r = api.patch("/api/v1/gm/profile/", {"preferred_mode": "creator", "intent": "personal", "accept_terms": True}, format="json")
            self.assertEqual(r.status_code, 200, r.content)

    def new(self, api=None):
        r = (api or self.api).post("/api/v1/gm/games/", {"category": "personal", "template": fm.KEY}, format="json")
        self.assertEqual(r.status_code, 201, r.content)
        return body(r)["game"]

    def save(self, gid, choices, api=None):
        game = body((api or self.api).get(f"/api/v1/gm/games/{gid}/"))["game"]
        draft = {**game["draft"], fm.KEY: choices}
        r = (api or self.api).patch(f"/api/v1/gm/games/{gid}/", {"draft": draft}, format="json")
        self.assertEqual(r.status_code, 200, r.content)
        return body(r)["game"]

    def publish(self, gid):
        self.assertEqual(self.api.post(f"/api/v1/gm/games/{gid}/submit/", {}, format="json").status_code, 200)
        version = GameVersion.objects.filter(game_id=gid).order_by("-number").first()
        if version.status == GameVersion.Status.SUBMITTED:
            services.review(self.reviewer, version.pk, "approve")
        r = self.api.post(f"/api/v1/gm/games/{gid}/publish/", {}, format="json")
        self.assertEqual(r.status_code, 200, r.content)
        return Mystery.objects.get(source_version__game_id=gid)

    def pick(self, m, step, answer):
        return self.friend_api.post(f"/api/v1/missions/mysteries/{m.pk}/steps/{step.pk}/checkin/", {"answer": answer}, format="json")

    def steps(self, m):
        return list(m.steps.order_by("order"))

    # ── the template ──

    def test_listed_with_a_sample_that_creates_nothing(self):
        t = next(t for t in body(self.api.get("/api/v1/gm/templates/"))["templates"] if t["id"] == fm.KEY)
        self.assertEqual((t["name"], t["category"], t["sample"], t["editor"]), (fm.TITLE, "personal", True, fm.KEY))
        before = Game.objects.count()
        d = body(self.api.get(f"/api/v1/gm/templates/{fm.KEY}/sample/"))["definition"]
        self.assertEqual(Game.objects.count(), before)  # (playing the sample creates no draft)
        self.assertEqual((d["title"], d["story"], d["presentation"]["start"]), (fm.TITLE, fm.STORY, fm.START))
        self.assertEqual([s["type"] for s in d["stages"]], ["reveal", "reveal", "reveal", "media"])
        self.assertEqual(d["stages"][0]["reveal"]["head"], "یه کم استرس داشتم")
        self.assertEqual(self.api.get("/api/v1/gm/templates/quiz/sample/").status_code, 404)  # (no sample)
        cat = body(self.api.get(f"/api/v1/gm/templates/{fm.KEY}/sample/"))["catalog"]
        self.assertEqual([f["key"] for f in cat["feelings"]], list(fm.FEELINGS))
        # the editor's «از نگاه بازیکن ببین»: built from unsaved choices, nothing stored
        r = self.api.post(f"/api/v1/gm/templates/{fm.KEY}/build/", {"choices": {**fm.defaults(), "feeling": "shy", "feeling_note": ""}}, format="json")
        self.assertEqual(body(r)["definition"]["stages"][0]["reveal"]["text"], fm.FEELINGS["shy"][1])
        self.assertEqual(Game.objects.count(), before)

    def test_customising_makes_an_independent_copy_rebuilt_from_the_choices(self):
        g = self.new()
        self.assertEqual(g["draft"]["title"], fm.TITLE)
        choices = {**fm.defaults(), "feeling": "excited", "feeling_note": "", "memory": "laugh", "memory_note": "", "secret": "می‌خواستم زمان وایسه."}
        g = self.save(g["id"], choices)
        s = g["draft"]["stages"]
        # a changed choice brings its own note (never the old one's)
        self.assertEqual((s[0]["reveal"]["head"], s[0]["reveal"]["text"]), fm.FEELINGS["excited"])
        self.assertEqual((s[1]["reveal"]["head"], s[1]["reveal"]["text"]), fm.MEMORIES["laugh"])
        self.assertIn("«می‌خواستم زمان وایسه.»", s[3]["text"])
        # reopened: the choices are there as saved
        again = body(self.api.get(f"/api/v1/gm/games/{g['id']}/"))["game"]["draft"][fm.KEY]
        self.assertEqual((again["feeling"], again["memory"], again["secret"]), ("excited", "laugh", "می‌خواستم زمان وایسه."))
        # someone else's copy (and the shared sample) keep the defaults: nothing of this one leaks
        other = self.new(self.friend_api)
        self.assertEqual(other["draft"][fm.KEY]["secret"], "")
        self.assertEqual(other["draft"]["stages"][0]["reveal"]["head"], "یه کم استرس داشتم")
        self.assertNotIn("زمان وایسه", str(body(self.api.get(f"/api/v1/gm/templates/{fm.KEY}/sample/"))["definition"]))

    def test_one_invitation_and_none(self):
        g = self.new()
        one = {**fm.defaults(), "invites": {"walk": {"on": False}, "drink": {"on": True, "text": "قهوه با من!"}, "talk": {"on": False}}}
        s3 = self.save(g["id"], one)["draft"]["stages"][2]
        self.assertEqual((s3["question"], s3["options"]), (fm.ONE_INVITE_PROMPT, [fm.ONE_INVITE_ACTION]))
        self.assertEqual(s3["reveal"]["items"], [{"head": "یه نوشیدنی دیگه", "text": "قهوه با من!"}])
        none = {**fm.defaults(), "invites": {k: {"on": False} for k in fm.INVITES}}
        g = self.save(g["id"], none)
        self.assertIn(f"{fm.KEY}.invites", g["problems"])
        r = self.api.post(f"/api/v1/gm/games/{g['id']}/submit/", {}, format="json")
        self.assertNotEqual(r.status_code, 200)

    # ── playing it through the invitation ──

    def test_the_recipient_plays_it_through_the_invite_link(self):
        g = self.new()
        self.save(g["id"], {**fm.defaults(), "memory": "talk", "secret": "دلم می‌خواست بیشتر بمونی."})
        m = self.publish(g["id"])
        self.assertEqual((m.access, m.presentation["kind"], m.presentation["start"], m.presentation["remix"]), (Mystery.Access.PRIVATE, "envelopes", fm.START, fm.KEY))
        r = self.friend_api.post(f"/api/v1/missions/mysteries/invite/{m.invite_token}/", {}, format="json")
        self.assertEqual(r.status_code, 200, r.content)
        detail = body(r)["mystery"]
        self.assertEqual((detail["story"], detail["presentation"]["kind"]), (fm.STORY, "envelopes"))
        s1, s2, s3, s4 = self.steps(m)
        cur = detail["step_list"][0]
        self.assertEqual((cur["proof"], cur["question"], cur["options"], cur["continue_label"]), ("reveal", s1.question, fm.PLAYER_FEELINGS, "پاکت دوم رو باز کنیم"))
        self.assertNotIn("reveal", cur)  # (the sender's side opens only after picking)
        # envelope 1: «یادم نیست، تو بگو!» opens the sender's feeling, without echoing the pick
        r = self.pick(m, s1, "یادم نیست، تو بگو!")
        self.assertEqual(r.status_code, 200, r.content)
        done = body(r)["mystery"]["step_list"][0]["reveal"]
        self.assertEqual((done["head"], done["echo"]), ("یه کم استرس داشتم", False))
        self.assertEqual(done["text"], fm.FEELINGS["stress"][1])
        # envelope 2: a guess that differs from the sender's still opens it (no wrong, no tries, no coins)
        r = self.pick(m, s2, "خنده‌ت")
        self.assertEqual(r.status_code, 200, r.content)
        done = body(r)["mystery"]["step_list"][1]["reveal"]
        self.assertEqual((done["choice"], done["head"], done["echo"]), ("خنده‌ت", "حرف زدنمون", True))
        # envelope 3: the picked invitation's own message
        r = self.pick(m, s3, "یه نوشیدنی دیگه")
        done = body(r)["mystery"]["step_list"][2]["reveal"]
        self.assertEqual((done["head"], done["text"]), ("یه نوشیدنی دیگه", fm.INVITES["drink"][1]))
        # the birthday note with the sender's private line, then done
        r = self.friend_api.post(f"/api/v1/missions/mysteries/{m.pk}/steps/{s4.pk}/checkin/", {}, format="json")
        final = body(r)["mystery"]
        self.assertEqual(final["run"]["status"], "completed")
        self.assertIn("«دلم می‌خواست بیشتر بمونی.»", final["step_list"][3]["clue"])
        self.assertEqual(final["run"]["points_earned"], 0)
        self.assertEqual(MysteryCheckin.objects.filter(run__customer=self.friend.customer).exclude(choice="").count(), 3)
        # reopened later: the same notes for the same picks
        again = body(self.friend_api.get(f"/api/v1/missions/mysteries/{m.pk}/"))["mystery"]["step_list"]
        self.assertEqual(again[2]["reveal"]["text"], fm.INVITES["drink"][1])

    def test_every_invitation_branch_and_an_unknown_option(self):
        g = self.new()
        m = self.publish(g["id"])
        s1, s2, s3, _s4 = self.steps(m)
        for key, (label, text) in fm.INVITES.items():
            player = make_player(f"912000961{list(fm.INVITES).index(key)}")
            api = APIClient()
            api.force_authenticate(player)
            api.post(f"/api/v1/missions/mysteries/invite/{m.invite_token}/", {}, format="json")
            for step, answer in ((s1, "۱"), (s2, "حرف زدنمون")):
                self.assertEqual(api.post(f"/api/v1/missions/mysteries/{m.pk}/steps/{step.pk}/checkin/", {"answer": answer}, format="json").status_code, 200)
            bad = api.post(f"/api/v1/missions/mysteries/{m.pk}/steps/{s3.pk}/checkin/", {"answer": "شام"}, format="json")
            self.assertEqual(bad.status_code, 400)  # (not one of the options: nothing recorded)
            r = api.post(f"/api/v1/missions/mysteries/{m.pk}/steps/{s3.pk}/checkin/", {"answer": label}, format="json")
            self.assertEqual(body(r)["mystery"]["step_list"][2]["reveal"]["text"], text)

    def test_a_single_invitation_opens_with_its_one_action(self):
        g = self.new()
        self.save(g["id"], {**fm.defaults(), "invites": {"walk": {"on": True}, "drink": {"on": False}, "talk": {"on": False}}})
        m = self.publish(g["id"])
        s1, s2, s3, _s4 = self.steps(m)
        self.friend_api.post(f"/api/v1/missions/mysteries/invite/{m.invite_token}/", {}, format="json")
        self.pick(m, s1, "زود احساس راحتی کردم")
        self.pick(m, s2, "حسی که کنارت داشتم")
        r = self.pick(m, s3, fm.ONE_INVITE_ACTION)
        done = body(r)["mystery"]["step_list"][2]["reveal"]
        self.assertEqual((done["head"], done["text"], done["echo"]), ("یه دور قدم زدن", fm.INVITES["walk"][1], False))

    def test_scored_choice_games_are_unchanged(self):
        # (a quiz's choice still has a right answer: a wrong pick is refused and costs the stage's coins)
        from apps.gamemaster import starters  # pylint: disable=import-outside-toplevel

        d = starters.definition("quiz")
        self.assertEqual(d["stages"][0]["type"], "choice")
        from apps.gamemaster import schema  # pylint: disable=import-outside-toplevel

        steps = schema.compile_steps(d)
        self.assertEqual(steps[0]["proof"], "choice")
        self.assertTrue(steps[0]["answers"])
        self.assertEqual(steps[0]["reveal"], {})


class SecondWitnessTests(TestCase):
    """«شاهد دوم لازم است» (2026-12-05): a template of existing stage types only — the receipt (a choice:
    a wrong pick says look again, nothing about coins), two read-only cards with their own button
    words, the banter (a choice whose two replies both go on) and the invitation card (editable)."""

    def setUp(self):
        cache.clear()
        OPEN.start()
        self.addCleanup(OPEN.stop)
        self.creator = make_player("9120009701", points=0)
        self.api = APIClient()
        self.api.force_authenticate(self.creator)
        self.friend = make_player("9120009702")
        self.friend_api = APIClient()
        self.friend_api.force_authenticate(self.friend)
        self.reviewer = get_user_model().objects.create_superuser(phone_number="9120009799", password="x-Pass-123")
        self.api.patch("/api/v1/gm/profile/", {"preferred_mode": "creator", "intent": "personal", "accept_terms": True}, format="json")

    def test_the_sample_plays_and_a_copy_carries_the_creators_own_joke_and_invitation(self):
        t = next(t for t in body(self.api.get("/api/v1/gm/templates/"))["templates"] if t["id"] == "second_witness")
        self.assertEqual((t["name"], t["category"], t["stages"], t["sample"]), ("شاهد دوم لازم است", "personal", 6, False))
        g = body(self.api.post("/api/v1/gm/games/", {"category": "personal", "template": "second_witness"}, format="json"))["game"]
        self.assertEqual(g["problems"], {})
        draft = g["draft"]
        draft["stages"][2]["text"] = "دنبال کسی‌ام که همیشه می‌گه «فقط یه قاشق»!"
        draft["stages"][4]["text"] = draft["stages"][4]["text"].replace("پنجشنبه ساعت ۶، کافه‌ی نارنج؟", "جمعه ساعت ۵، کافه‌ی لیمو؟")
        self.assertEqual(self.api.patch(f"/api/v1/gm/games/{g['id']}/", {"draft": draft}, format="json").status_code, 200)
        self.assertEqual(self.api.post(f"/api/v1/gm/games/{g['id']}/submit/", {}, format="json").status_code, 200)
        v = GameVersion.objects.get(game_id=g["id"])
        if v.status == GameVersion.Status.SUBMITTED:
            services.review(self.reviewer, v.pk, "approve")
        self.assertEqual(self.api.post(f"/api/v1/gm/games/{g['id']}/publish/", {}, format="json").status_code, 200)
        m = Mystery.objects.get(source_version__game_id=g["id"])
        self.assertEqual((m.access, m.presentation), (Mystery.Access.PRIVATE, {}))  # (the usual player page)
        r = self.friend_api.post(f"/api/v1/missions/mysteries/invite/{m.invite_token}/", {}, format="json")
        self.assertEqual(body(r)["mystery"]["story"], "یه پرونده دارم که تنهایی نمی‌تونم ببندمش. سه دقیقه وقت داری، کارآگاه؟")
        s1, s2, s3, s4, s5, s6 = list(m.steps.order_by("order"))
        url = lambda s: f"/api/v1/missions/mysteries/{m.pk}/steps/{s.pk}/checkin/"  # noqa: E731
        # the receipt: a wrong line says look again (no coins mentioned), the forks go on
        wrong = self.friend_api.post(url(s1), {"answer": "یه قهوه"}, format="json")
        self.assertEqual(wrong.status_code, 409)  # (the app's usual «wrong» answer)
        self.assertIn("یه بار دیگه نگاه کن", str(wrong.content.decode()))
        self.assertNotIn("سکه", wrong.content.decode())
        self.assertEqual(self.friend_api.post(url(s1), {"answer": "دو تا چنگال"}, format="json").status_code, 200)
        # the cards' own buttons; the edited joke
        d = body(self.friend_api.get(f"/api/v1/missions/mysteries/{m.pk}/"))["mystery"]["step_list"]
        self.assertEqual((d[1]["continue_label"], d[1]["proof"]), ("بازش کن، فضول 😄", "info"))
        self.friend_api.post(url(s2), {}, format="json")
        d = body(self.friend_api.get(f"/api/v1/missions/mysteries/{m.pk}/"))["mystery"]["step_list"]
        self.assertIn("فقط یه قاشق", d[2]["clue"])
        self.assertEqual(d[2]["continue_label"], "خیلی خب، گرفتم منظورت کیه 😂")
        self.friend_api.post(url(s3), {}, format="json")
        # the banter: either reply goes on
        self.assertEqual(self.friend_api.post(url(s4), {"answer": "تو؟ دفعهٔ پیشم همینو گفتی 😂"}, format="json").status_code, 200)
        d = body(self.friend_api.get(f"/api/v1/missions/mysteries/{m.pk}/"))["mystery"]["step_list"]
        self.assertIn("جمعه ساعت ۵، کافه‌ی لیمو؟", d[4]["clue"])
        self.assertEqual(d[4]["continue_label"], "جواب بدم")  # (opening the card is not a reply)
        self.friend_api.post(url(s5), {}, format="json")
        r = self.friend_api.post(url(s6), {"answer": "یه روز دیگه بریم؟"}, format="json")
        self.assertEqual(body(r)["mystery"]["run"]["status"], "completed")
        self.assertTrue(s6.reveal.get("reply"))
        # the shared sample keeps its defaults
        from apps.gamemaster import starters  # pylint: disable=import-outside-toplevel

        sample = starters.definition("second_witness")
        self.assertIn("پنجشنبه ساعت ۶، کافه‌ی نارنج؟", sample["stages"][4]["text"])
        self.assertNotIn("فقط یه قاشق»!", sample["stages"][2]["text"])
