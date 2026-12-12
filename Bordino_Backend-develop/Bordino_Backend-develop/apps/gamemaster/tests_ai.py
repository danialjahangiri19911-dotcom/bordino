"""«متن‌ها رو هوش مصنوعی بنویسه» (2026-12-12, ai_writer.py). The writer on the dev box is replaced by
a function here. What must hold: the option is offered only while the writer answers; the game is
made at once with the pre-written texts and only the good AI texts replace them (never one that
says an answer the player has to find, drops the gift's place, or is too long); a game the creator
changed meanwhile is left alone; every failure keeps the pre-written texts; the daily number holds."""
from unittest import mock

from django.core.cache import cache
from django.test import TestCase, override_settings

from apps.gamemaster import ai_writer, first_meeting, services, tasks
from apps.gamemaster.models import Game, GameAuditLog
from apps.gamemaster.tests import OPEN, body
from apps.gamemaster.tests_builder import api_for
from apps.gamemaster.tests_quick import ABOUT
from apps.missions.tests import make_player

WRITER = {"GM_AI_WRITER_URL": "http://writer.test", "GM_AI_WRITER_SECRET": "s3cret"}


class FakeWriter:
    """Stands in for ai_writer._call: /health ready, /write answers «✨ » + each current text."""

    def __init__(self):
        self.ready = True
        self.status = 200
        self.change = None  # (key → text) overrides in the answer
        self.calls = []

    def __call__(self, path, body=None, timeout=90.0):
        self.calls.append((path, body))
        if path == "/health":
            return 200, {"ok": True, "ready": self.ready}
        if self.status != 200:
            return self.status, {"error": "x"}
        texts = {f["key"]: "✨ " + f["now"] for f in body["fields"]}
        texts.update(self.change or {})
        return 200, {"texts": texts, "model": "claude-opus-5-5", "usage": {"input": 900, "output": 300}}

    def writes(self):
        return [b for p, b in self.calls if p == "/write"]


@override_settings(**WRITER)
class AiWriterTests(TestCase):
    def setUp(self):
        cache.clear()
        OPEN.start()
        self.addCleanup(OPEN.stop)
        self.writer = FakeWriter()
        patcher = mock.patch.object(ai_writer, "_call", self.writer)
        patcher.start()
        self.addCleanup(patcher.stop)
        # (the background job runs in place of Celery, when the transaction commits)
        delay = mock.patch.object(tasks.gamemaster_ai_write, "delay", side_effect=lambda gid: ai_writer.run(gid))
        delay.start()
        self.addCleanup(delay.stop)
        self.creator = make_player("9120009811")
        self.api = api_for(self.creator)
        self.api.patch("/api/v1/gm/profile/", {"preferred_mode": "creator", "intent": "personal", "accept_terms": True}, format="json")

    def make(self, template="birthday", about=None, ai=True):
        with self.captureOnCommitCallbacks(execute=True):
            r = self.api.post("/api/v1/gm/games/", {"category": "personal", "template": template, "about": about or ABOUT[template], "ai": ai}, format="json")
        self.assertEqual(r.status_code, 201, r.content)
        return body(r)["game"]["id"]

    def game(self, gid):
        return body(self.api.get(f"/api/v1/gm/games/{gid}/"))["game"]

    def test_offered_only_while_the_writer_answers(self):
        listed = {t["id"]: t["ai"] for t in body(self.api.get("/api/v1/gm/templates/"))["templates"]}
        self.assertEqual({k for k, v in listed.items() if v}, {"maybe_you_dont_know", "birthday", "second_witness"})
        self.assertFalse(listed[first_meeting.KEY])  # (its envelopes are rebuilt from its choices on every save)
        cache.clear()
        self.writer.ready = False
        self.assertFalse(any(t["ai"] for t in body(self.api.get("/api/v1/gm/templates/"))["templates"]))
        cache.clear()
        with override_settings(GM_AI_WRITER_URL=""):
            self.assertFalse(ai_writer.available())
        with mock.patch.object(services, "setting", side_effect=lambda k: "off" if k == "GM_AI_WRITER" else services.DEFAULTS.get(k)):
            self.assertFalse(ai_writer.available())

    def test_the_game_is_written_again_and_the_answers_stay(self):
        gid = self.make()
        sent = self.writer.writes()[0]
        self.assertEqual(sent["template"], "birthday")
        self.assertEqual(sent["form"]["اسمش"], "سارا")
        self.assertEqual(sent["form"]["لحن"], "شوخ")  # (choices by their label, not their code)
        self.assertEqual(set(sent["secrets"]), {"کتابخانه", "قهوه"})
        keys = [f["key"] for f in sent["fields"]]
        self.assertIn("s3_text", keys)  # (no message of their own: ours may be written again)
        self.assertEqual(next(f for f in sent["fields"] if f["key"] == "s4_text")["keep"], ["زیر بالش"])
        g = self.game(gid)
        self.assertEqual(g["ai"]["state"], "done")
        self.assertEqual(g["ai"]["kept"], len(keys))
        d = g["draft"]
        self.assertTrue(d["title"].startswith("✨ "))
        self.assertTrue(d["story"].startswith("✨ "))
        by_id = {s["id"]: s for s in d["stages"]}
        self.assertEqual(by_id["s1"]["answers"], ["کتابخانه"])  # (answers, options, hints never touched)
        self.assertIn("قهوه", by_id["s2"]["options"])
        self.assertIn("زیر بالش", by_id["s4"]["text"])
        self.assertEqual(g["problems"], {})
        log = GameAuditLog.objects.get(game_id=gid, action="ai_write")
        self.assertEqual(log.data["kept"], len(keys))
        self.assertEqual(log.data["model"], "claude-opus-5-5")

    def test_a_text_that_gives_away_an_answer_or_drops_the_gift_keeps_ours(self):
        self.writer.change = {
            "story": "سلام سارا! یادته توی کتابخانه همو دیدیم؟",   # the first answer, before it is asked
            "s2_question": "قهوه رو بیشتر دوست داری یا نه؟",         # the choice's answer in its question
            "s4_text": "هدیه‌ت یه جای خوبه 🎁",                     # the gift's place dropped
            "s1_text": "خ" * 151,                                   # too long
            "title": "تولدت مبارک [اسم]",                            # a bracket
            "completion_message": "تولدت مبارک! همون کتابخانه رو یادت باشه 🎉",  # the ending may name it
        }
        gid = self.make()
        d = Game.objects.get(pk=gid).draft
        by_id = {s["id"]: s for s in d["stages"]}
        self.assertNotIn("کتابخانه", d["story"])
        self.assertTrue(d["title"].startswith("یه معما برای تولدت"))
        self.assertEqual(by_id["s2"]["question"], "کدوم رو بیشتر از همه دوست داری؟")
        self.assertIn("زیر بالش", by_id["s4"]["text"])
        self.assertEqual(by_id["s1"]["text"], "بریم سراغ اولین سرنخ.")
        self.assertIn("کتابخانه", d["completion_message"])
        self.assertTrue(by_id["s3"]["text"].startswith("✨ "))
        state = self.game(gid)["ai"]
        self.assertEqual((state["state"], state["kept"]), ("done", state["total"] - 5))

    def test_a_word_inside_another_word_is_not_the_answer(self):
        self.assertFalse(ai_writer._names("گلدون", "گل"))
        self.assertFalse(ai_writer._names("کتابخانه‌ای", "کتاب"))
        # (a joined part counts as said: «قهوه‌ی داغ», «قهوه‌خونه» → kept out, to be safe)
        self.assertTrue(ai_writer._names("یه فنجون قهوه‌ی داغ", "قهوه"))
        self.assertTrue(ai_writer._names("قهوه‌خونه‌ها", "خونه"))
        self.assertTrue(ai_writer._names("يه گل", "گل"))

    def test_the_creators_own_words_are_not_written_again(self):
        self.make(about={**ABOUT["birthday"], "message": "این پیام خودمه"})
        keys = [f["key"] for f in self.writer.writes()[0]["fields"]]
        self.assertNotIn("s3_text", keys)
        self.make("maybe_you_dont_know", about={**ABOUT["maybe_you_dont_know"], "ending": "پایان خودم"})
        keys = [f["key"] for f in self.writer.writes()[1]["fields"]]
        self.assertNotIn("completion_message", keys)
        self.make("second_witness")
        sw = self.writer.writes()[2]
        self.assertEqual(next(f for f in sw["fields"] if f["key"] == "s5_text")["keep"], ["کافه لیمو", "جمعه ساعت ۵"])

    def test_a_game_changed_meanwhile_is_left_alone(self):
        real_run = ai_writer.run

        def edit_then_run(gid):
            d = Game.objects.get(pk=gid).draft
            d["story"] = "خودم عوضش کردم"
            services.save_draft(self.creator, gid, d)
            return real_run(gid)

        with mock.patch.object(tasks.gamemaster_ai_write, "delay", side_effect=edit_then_run):
            gid = self.make()
        g = self.game(gid)
        self.assertEqual((g["ai"]["state"], g["ai"]["reason"]), ("failed", "edited"))
        self.assertEqual(g["draft"]["story"], "خودم عوضش کردم")
        self.assertFalse(g["draft"]["title"].startswith("✨"))

    def test_when_the_writer_fails_the_pre_written_texts_stay(self):
        for status, reason in ((503, "busy"), (422, "refused"), (0, "writer"), (429, "busy")):
            self.writer.status = status
            gid = self.make()
            g = self.game(gid)
            self.assertEqual((g["ai"]["state"], g["ai"]["reason"]), ("failed", reason), status)
            self.assertTrue(g["draft"]["title"].startswith("یه معما برای تولدت"), status)
            self.assertEqual(g["problems"], {})
            Game.objects.filter(pk=gid).update(status="archived")

    def test_no_ai_without_asking_and_not_for_the_envelopes(self):
        gid = self.make(ai=False)
        self.assertIsNone(self.game(gid)["ai"])
        self.assertEqual(self.writer.writes(), [])
        gid = self.make(first_meeting.KEY)
        self.assertEqual((self.game(gid)["ai"]["state"], self.game(gid)["ai"]["reason"]), ("failed", "unavailable"))
        self.assertEqual(self.writer.writes(), [])

    def test_another_version_and_the_daily_number(self):
        with mock.patch.object(services, "setting", side_effect=lambda k: 2 if k == "GM_AI_PER_DAY" else services.DEFAULTS.get(k) if k != "GM_ACCESS" else "all"):
            gid = self.make()
            self.assertTrue(self.game(gid)["ai"]["again"])
            with self.captureOnCommitCallbacks(execute=True):
                r = self.api.post(f"/api/v1/gm/games/{gid}/ai-write/", {}, format="json")
            self.assertEqual(r.status_code, 200, r.content)
            self.assertEqual(body(r)["game"]["ai"]["state"], "writing")
            self.assertIs(self.writer.writes()[1]["again"], True)
            g = self.game(gid)
            self.assertTrue(g["draft"]["title"].startswith("✨ ✨ "))  # (written from the AI version)
            self.assertEqual(g["ai"]["state"], "done")
            self.assertFalse(g["ai"]["again"])  # (2 a day: both used)
            r = self.api.post(f"/api/v1/gm/games/{gid}/ai-write/", {}, format="json")
            self.assertEqual((r.status_code, body(r)["code"]), (409, "limit"))
            gid2 = self.make()
            self.assertEqual((self.game(gid2)["ai"]["state"], self.game(gid2)["ai"]["reason"]), ("failed", "limit"))
            self.assertEqual(len(self.writer.writes()), 2)

    def test_another_version_needs_the_answers_and_the_owner(self):
        gid = self.make(ai=False)
        r = self.api.post(f"/api/v1/gm/games/{gid}/ai-write/", {}, format="json")
        self.assertEqual(r.status_code, 400)
        other = api_for(make_player("9120009812"))
        other.patch("/api/v1/gm/profile/", {"preferred_mode": "creator", "intent": "personal", "accept_terms": True}, format="json")
        gid = self.make()
        self.assertEqual(other.post(f"/api/v1/gm/games/{gid}/ai-write/", {}, format="json").status_code, 404)

    def test_a_writing_that_never_finished_shows_as_failed(self):
        with mock.patch.object(tasks.gamemaster_ai_write, "delay", side_effect=lambda gid: None):
            gid = self.make()
        self.assertEqual(self.game(gid)["ai"]["state"], "writing")
        entry = cache.get(f"gm-ai:{gid}")
        cache.set(f"gm-ai:{gid}", {**entry, "at": entry["at"] - ai_writer.STALE_SECONDS - 1}, 60)
        g = self.game(gid)
        self.assertEqual((g["ai"]["state"], g["ai"]["reason"]), ("failed", "timeout"))
