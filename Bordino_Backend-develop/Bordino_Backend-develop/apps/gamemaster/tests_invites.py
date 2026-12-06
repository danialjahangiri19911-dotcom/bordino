"""A private game's SMS invitation and game code, and its players' answers for the creator
(2026-12-05). The SMS provider is mocked: nothing is ever sent."""
from unittest import mock

from django.contrib.auth import get_user_model
from django.core.cache import cache
from django.test import TestCase, override_settings
from rest_framework.test import APIClient

from apps.gamemaster import invites, services, starters
from apps.gamemaster.models import Game, GameSmsInvite, GameVersion
from apps.gamemaster.tests import OPEN, body
from apps.missions.models import Mystery, MysteryCheckin
from apps.missions.tests import make_player

SITE = "https://lottery.example.test"
SENDER = mock.patch.dict(services.DEFAULTS, {"GM_ACCESS": "all", "GM_SMS_INVITE_SENDER": "10008663", "GM_SMS_INVITE_TEMPLATE": "", "GM_SMS_INVITES_PER_DAY": 20})


def api_for(user):
    api = APIClient()
    api.force_authenticate(user)
    return api


@override_settings(MISSIONS_PUBLIC_URL=SITE, KAVENEGAR_API_KEY="test-key")
class InviteTests(TestCase):
    def setUp(self):
        cache.clear()
        OPEN.start()
        self.addCleanup(OPEN.stop)
        SENDER.start()
        self.addCleanup(SENDER.stop)
        self.creator = make_player("9120009801")
        self.api = api_for(self.creator)
        self.api.patch("/api/v1/gm/profile/", {"preferred_mode": "creator", "intent": "personal", "accept_terms": True}, format="json")
        self.reviewer = get_user_model().objects.create_superuser(phone_number="9120009899", password="x-Pass-123")
        self.guest = make_player("9120009802")
        self.guest_api = api_for(self.guest)

    def publish(self, template="second_witness", api=None, edit=None):
        api = api or self.api
        g = body(api.post("/api/v1/gm/games/", {"category": "personal", "template": template}, format="json"))["game"]
        if edit:
            draft = g["draft"]
            edit(draft)
            self.assertEqual(api.patch(f"/api/v1/gm/games/{g['id']}/", {"draft": draft}, format="json").status_code, 200)
        self.assertEqual(api.post(f"/api/v1/gm/games/{g['id']}/submit/", {}, format="json").status_code, 200)
        v = GameVersion.objects.filter(game_id=g["id"]).order_by("-number").first()
        if v.status == GameVersion.Status.SUBMITTED:
            services.review(self.reviewer, v.pk, "approve")
        self.assertEqual(api.post(f"/api/v1/gm/games/{g['id']}/publish/", {}, format="json").status_code, 200)
        return Game.objects.get(pk=g["id"]), Mystery.objects.get(source_version__game_id=g["id"])

    def sms(self, game, phone="۰۹۱۲ ۳۴۵ ۶۷۸۹", rid="r1", api=None):
        return (api or self.api).post(f"/api/v1/gm/games/{game.pk}/sms-invite/", {"phone": phone, "request_id": rid}, format="json")

    # ── 1, 2: the link still works; the SMS ──

    def test_the_original_link_still_opens_and_the_sms_says_only_the_address_and_the_code(self):
        game, m = self.publish()
        r = self.guest_api.post(f"/api/v1/missions/mysteries/invite/{m.invite_token}/", {}, format="json")
        self.assertEqual(r.status_code, 200)
        info = body(self.api.get(f"/api/v1/gm/games/{game.pk}/sms-invite/"))
        self.assertTrue(info["available"] and info["configured"])
        code = info["code"]
        self.assertEqual((len(code), code.isdigit()), (10, True))
        self.assertEqual(info["message"], f"بردینو | یه بازی خصوصی برات آماده‌ست.\nورود به بازی: {SITE}/pwa/play\nکد بازی: {code}")
        for private in (game.title, "شاهد", self.creator.phone_number, str(self.creator.pk)):
            self.assertNotIn(private, info["message"])
        with mock.patch("kavenegar.KavenegarAPI") as api:
            api.return_value.sms_send.return_value = [{"messageid": 77, "status": 1, "statustext": "در صف ارسال"}]
            r = self.sms(game)
            self.assertEqual(r.status_code, 200, r.content)
            self.assertEqual(body(r)["status"], "accepted")
            sent = api.return_value.sms_send.call_args[0][0]
            self.assertEqual(sent, {"sender": "10008663", "receptor": "09123456789", "message": info["message"]})
            # a double tap / a retry: the same request, nothing sent again
            self.assertEqual(self.sms(game).status_code, 200)
            self.assertEqual(api.return_value.sms_send.call_count, 1)
            self.sms(game, rid="r2")
            self.assertEqual(api.return_value.sms_send.call_count, 2)
        row = GameSmsInvite.objects.get(request_id="r1")
        self.assertEqual((row.phone_tail, row.provider_id, row.status), ("6789", "77", "accepted"))
        self.assertNotIn("0912", row.phone_hash)

    # ── 6: failures and missing configuration, truthfully ──

    def test_failure_and_missing_configuration_are_said_as_they_are(self):
        game, _m = self.publish()
        with mock.patch("kavenegar.KavenegarAPI") as api:
            api.return_value.sms_send.side_effect = RuntimeError("APIException 411 receptor invalid")
            r = self.sms(game, rid="f1")
            self.assertEqual((r.status_code, r.json()["errors"]["code"] if "errors" in r.json() else r.json().get("code")), (502, "sms_failed"))
        self.assertEqual(GameSmsInvite.objects.get(request_id="f1").status, "failed")
        # the same request tried again once the provider takes it: sent once, the row reused
        with mock.patch("kavenegar.KavenegarAPI") as api:
            api.return_value.sms_send.return_value = [{"messageid": 5, "status": 1}]
            self.assertEqual(self.sms(game, rid="f1").status_code, 200)
            self.assertEqual(self.sms(game, rid="f1").status_code, 200)
            self.assertEqual(api.return_value.sms_send.call_count, 1)
        self.assertEqual((GameSmsInvite.objects.filter(request_id="f1").count(), GameSmsInvite.objects.get(request_id="f1").status), (1, "accepted"))
        self.assertEqual(self.sms(game, phone="12345", rid="f2").status_code, 400)  # (not a mobile number)
        with mock.patch.dict(services.DEFAULTS, {"GM_SMS_INVITE_SENDER": "", "GM_SMS_INVITE_TEMPLATE": ""}), mock.patch("kavenegar.KavenegarAPI") as api:
            r = self.sms(game, rid="f3")
            self.assertEqual(r.status_code, 409)
            self.assertIn("not_configured", r.content.decode())
            api.return_value.sms_send.assert_not_called()
            self.assertFalse(body(self.api.get(f"/api/v1/gm/games/{game.pk}/sms-invite/"))["configured"])
            self.assertIn("GM_SMS_INVITE_SENDER (شمارهٔ فرستندهٔ بردینو در کاوه‌نگار) یا GM_SMS_INVITE_TEMPLATE (قالب تأییدشده)", invites.missing_config())
        # an approved template instead of a sender line: the code is its token
        text = "یه دوست میخواد به صورت ناشناس سورپرایزت کنه روی لینک کلیک کن و کد %token را وارد کن.\nhttps://lottery.bordino.co/pwa/play"
        with mock.patch.dict(services.DEFAULTS, {"GM_SMS_INVITE_SENDER": "", "GM_SMS_INVITE_TEMPLATE": "gmInvite", "GM_SMS_INVITE_TEMPLATE_TEXT": ""}):
            self.assertIn("GM_SMS_INVITE_TEMPLATE_TEXT", " ".join(invites.missing_config()))  # (a preview would not match)
        with mock.patch.dict(services.DEFAULTS, {"GM_SMS_INVITE_SENDER": "", "GM_SMS_INVITE_TEMPLATE": "gmInvite", "GM_SMS_INVITE_TEMPLATE_TEXT": text}), mock.patch("kavenegar.KavenegarAPI") as api:
            api.return_value.verify_lookup.return_value = {"messageid": 9, "status": 5}
            code = invites.invite_code(game)
            preview = body(self.api.get(f"/api/v1/gm/games/{game.pk}/sms-invite/"))["message"]
            self.assertEqual(preview, text.replace("%token", code))  # (the template's own words, the code in place)
            self.assertEqual(self.sms(game, rid="f4").status_code, 200)
            self.assertEqual(api.return_value.verify_lookup.call_args[0][0], {"receptor": "09123456789", "template": "gmInvite", "token": code, "type": "sms"})

    # ── 3: the code ──

    def test_the_code_opens_the_right_game_and_only_while_its_link_does(self):
        game, m = self.publish()
        other, _m2 = self.publish()
        code = invites.invite_code(game)
        fa = code.translate(str.maketrans("0123456789", "۰۱۲۳۴۵۶۷۸۹"))
        r = self.guest_api.post("/api/v1/missions/mysteries/code/", {"code": f" {fa[:5]}-{fa[5:]} "}, format="json")
        self.assertEqual(r.status_code, 200, r.content)
        self.assertEqual(body(r)["mystery"]["id"], str(m.pk))
        self.assertTrue(body(r)["mystery"]["answers_shared"])
        bad = self.guest_api.post("/api/v1/missions/mysteries/code/", {"code": "1234567890"}, format="json")
        self.assertNotEqual(bad.status_code, 200)
        self.assertIn(invites.INVALID_CODE, bad.content.decode())
        # archived: the code no longer opens it (as its link)
        self.assertEqual(self.api.post(f"/api/v1/gm/games/{other.pk}/archive/", {}, format="json").status_code, 200)
        closed = make_player("9120009803")
        r = api_for(closed).post("/api/v1/missions/mysteries/code/", {"code": invites.invite_code(other)}, format="json")
        self.assertIn(invites.INVALID_CODE, r.content.decode())

    # ── 4, 5: answers for the creator only ──

    def play(self, api, m, answers):
        steps = list(m.steps.order_by("order"))
        for step, given in zip(steps, answers):
            r = api.post(f"/api/v1/missions/mysteries/{m.pk}/steps/{step.pk}/checkin/", {} if given is None else {"answer": given}, format="json")
            self.assertEqual(r.status_code, 200, (step.order, r.content))

    def test_the_creator_reads_each_players_own_answers_and_no_one_else_can(self):
        def written(draft):  # (a written answer first: a question the player types)
            draft["stages"].insert(0, {"id": "s0", "type": "question", "title": "اسم رمز", "text": "", "question": "اسم کافه‌ی همیشگی‌مون چیه؟", "answers": ["نارنج"], "points": 0})

        game, m = self.publish(edit=written)
        self.guest_api.post("/api/v1/missions/mysteries/code/", {"code": invites.invite_code(game)}, format="json")
        self.play(self.guest_api, m, ["نارنج", "دو تا چنگال", None, None, "تا خودم نخورم، قبول نیست.", None, "پایه‌ام"])
        # a retry of an answered stage: no second row
        s1 = m.steps.get(order=1)
        self.guest_api.post(f"/api/v1/missions/mysteries/{m.pk}/steps/{s1.pk}/checkin/", {"answer": "نارنج"}, format="json")
        self.assertEqual(MysteryCheckin.objects.filter(step=s1).count(), 1)
        # a second guest, part way
        second = make_player("9120009804")
        api2 = api_for(second)
        api2.post(f"/api/v1/missions/mysteries/invite/{m.invite_token}/", {}, format="json")
        self.play(api2, m, ["نارنج", "دو تا چنگال"])
        res = body(self.api.get(f"/api/v1/gm/games/{game.pk}/responses/"))
        self.assertTrue(res["private"])
        self.assertEqual(len(res["runs"]), 2)
        done, part = sorted(res["runs"], key=lambda r: r["status"])
        self.assertEqual((done["status"], part["status"]), ("finished", "playing"))
        self.assertEqual(done["player"], invites.GUEST)
        self.assertEqual([(a["question"], a["answer"]) for a in done["answers"]], [
            ("اسم کافه‌ی همیشگی‌مون چیه؟", "نارنج"),
            ("من تنها رفتم کافه. کدوم خط این رسید لو می‌ده که کل داستان رو نگفتم؟", "دو تا چنگال"),
            ("من می‌گم این بهترین کیک شکلاتی شهره. حرفمو همین‌جوری قبول می‌کنی؟", "تا خودم نخورم، قبول نیست."),
        ])  # (the cards read and the note opened are not answers)
        self.assertEqual(done["invitation_reply"]["answer"], "پایه‌ام")
        self.assertIsNone(part["invitation_reply"])
        self.assertEqual(len(part["answers"]), 2)
        # nobody else: another creator, a player holding the code
        stranger = make_player("9120009805")
        api_for(stranger).patch("/api/v1/gm/profile/", {"preferred_mode": "creator", "intent": "personal", "accept_terms": True}, format="json")
        for who in (api_for(stranger), self.guest_api):  # (another creator; a player holding the code)
            for path in ("responses", "sms-invite"):
                r = who.get(f"/api/v1/gm/games/{game.pk}/{path}/")
                self.assertNotEqual(r.status_code, 200)
                self.assertNotIn("پایه‌ام", r.content.decode())
                self.assertNotIn("runs", r.content.decode())

    def test_first_meeting_picks_are_answers_and_a_single_invitation_is_not_a_reply(self):
        from apps.gamemaster import first_meeting as fm  # pylint: disable=import-outside-toplevel

        def one(draft):
            draft[fm.KEY] = {**fm.defaults(), "invites": {"walk": {"on": True}, "drink": {"on": False}, "talk": {"on": False}}}

        game, m = self.publish(template=fm.KEY, edit=one)
        self.guest_api.post("/api/v1/missions/mysteries/code/", {"code": invites.invite_code(game)}, format="json")
        self.play(self.guest_api, m, ["یادم نیست، تو بگو!", "خنده‌ت", fm.ONE_INVITE_ACTION, None])
        run = body(self.api.get(f"/api/v1/gm/games/{game.pk}/responses/"))["runs"][0]
        self.assertEqual([a["answer"] for a in run["answers"]], ["یادم نیست، تو بگو!", "خنده‌ت"])
        self.assertIsNone(run["invitation_reply"])  # (opening the one invitation is not an acceptance)


class AnyOptionTests(TestCase):
    def test_a_choice_where_every_option_goes_on_has_no_answer_to_show(self):
        from apps.missions import mystery  # pylint: disable=import-outside-toplevel
        from apps.missions.models import MysteryStep  # pylint: disable=import-outside-toplevel

        banter = MysteryStep(proof=MysteryStep.Proof.CHOICE, options=["الف", "ب"], answers="الف|ب", is_place=False)
        quiz = MysteryStep(proof=MysteryStep.Proof.CHOICE, options=["الف", "ب"], answers="الف", is_place=False)
        self.assertEqual((mystery.any_option(banter), mystery.hint_levels(banter)), (True, []))
        self.assertEqual((mystery.any_option(quiz), mystery.hint_levels(quiz)), (False, ["answer"]))


@override_settings(MISSIONS_PUBLIC_URL=SITE)
class PrivateByDefaultTests(TestCase):
    """(2026-12-06, the owner) every creator game is private through its invitation; listed for everyone
    (and in «گیمنت») only when Bordino allows it from «بردینو ادمین»."""

    def setUp(self):
        cache.clear()
        OPEN.start()
        self.addCleanup(OPEN.stop)
        self.creator = make_player("9120009901", points=5000)
        self.api = api_for(self.creator)
        self.api.patch("/api/v1/gm/profile/", {"preferred_mode": "creator", "intent": "business", "accept_terms": True, "business_name": "کافه"}, format="json")
        self.reviewer = get_user_model().objects.create_superuser(phone_number="9120009999", password="x-Pass-123")
        self.player = make_player("9120009902")

    def test_a_business_game_is_private_until_bordino_allows_it(self):
        from apps.gamemaster.tests import quiz  # pylint: disable=import-outside-toplevel

        g = body(self.api.post("/api/v1/gm/games/", {"category": "business"}, format="json"))["game"]
        self.assertEqual((g["draft"]["access"], g["public_allowed"]), ("private", False))
        # the creator cannot make it public
        r = self.api.patch(f"/api/v1/gm/games/{g['id']}/", {"draft": quiz(access="public")}, format="json")
        self.assertEqual(body(r)["game"]["draft"]["access"], "private")
        self.assertEqual(self.api.post(f"/api/v1/gm/games/{g['id']}/submit/", {}, format="json").status_code, 200)
        v = GameVersion.objects.get(game_id=g["id"])
        if v.status == GameVersion.Status.SUBMITTED:
            services.review(self.reviewer, v.pk, "approve")
        GameVersion.objects.filter(pk=v.pk).update(fee_paid=True)  # (the publishing fee is not this test's subject)
        r = self.api.post(f"/api/v1/gm/games/{g['id']}/publish/", {}, format="json")
        self.assertEqual(r.status_code, 200, r.content)
        m = Mystery.objects.get(source_version__game_id=g["id"])
        self.assertEqual((m.access, m.is_visible, bool(m.invite_token)), (Mystery.Access.PRIVATE, False, True))
        listed = lambda: [x["id"] for x in body(api_for(self.player).get("/api/v1/missions/"))["mysteries"]]  # noqa: E731
        self.assertNotIn(str(m.pk), listed())
        # Bordino allows it: public, listed for everyone; and back
        services.set_public(self.reviewer, g["id"], True)
        m.refresh_from_db()
        self.assertEqual((m.access, m.is_visible), (Mystery.Access.PUBLIC, True))
        self.assertIn(str(m.pk), listed())
        services.set_public(self.reviewer, g["id"], False)
        m.refresh_from_db()
        self.assertEqual((m.access, m.is_visible, bool(m.invite_token)), (Mystery.Access.PRIVATE, False, True))
        with self.assertRaises(services.GameMasterError):
            services.set_public(self.creator, g["id"], True)  # (only Bordino)

    def test_the_template_from_the_owners_game_is_offered_without_its_answer(self):
        t = next(t for t in body(self.api.get("/api/v1/gm/templates/"))["templates"] if t["id"] == "maybe_you_dont_know")
        self.assertEqual((t["name"], t["category"]), ("شاید ندونی چقدر دوستت دارم", "personal"))
        g = body(self.api.post("/api/v1/gm/games/", {"category": "personal", "template": "maybe_you_dont_know"}, format="json"))["game"]
        self.assertNotIn("مهستان", str(g["draft"]))
        self.assertEqual(g["draft"]["stages"][0]["question"], "اولین جایی که همو دیدیم کجا بود")
        self.assertTrue(t["sample"])
        s = body(self.api.get("/api/v1/gm/templates/maybe_you_dont_know/sample/"))["definition"]
        self.assertEqual(s["stages"][0]["answers"], ["مهستان"])  # (the sample plays as it was)
        self.assertNotIn("مهستان", str(starters.definition("maybe_you_dont_know")))  # (never into a copy)
