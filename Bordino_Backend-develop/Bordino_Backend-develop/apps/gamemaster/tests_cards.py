"""«کارت پستال» (2026-12-12, cards.py). What must hold: a card is made at once from the occasion, the
template and the answers (a template only for its occasions; «نوار صدا» only with a voice); photos and
voices only the maker's own; no links in any text; anyone with the link opens it without signing in,
nobody can open a closed one, and the maker's own looks are not counted; only the maker edits it; voice
files are sniffed (a renamed file is refused); the AI writes only texts that pass the checks."""

import io
import math
import struct
import tempfile
import unittest
import wave
from unittest import mock

from django.core.cache import cache
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase, override_settings
from rest_framework.test import APIClient

from apps.gamemaster import ai_writer, audio, cards, services, tasks
from apps.gamemaster.models import Card, CardVoice, GameAsset
from apps.gamemaster.tests import OPEN, body
from apps.gamemaster.tests_ai import WRITER, FakeWriter
from apps.gamemaster.tests_builder import api_for
from apps.missions.tests import make_player

ABOUT = {"to": "سارا", "from": "علی", "relation": "friend", "tone": "warm"}
WEBM = b"\x1a\x45\xdf\xa3" + b"\x00" * 200
MEDIA = tempfile.mkdtemp()


def song(seconds=20, rate=8000) -> bytes:
    """A real little song (a WAV tone) ffprobe can measure and ffmpeg can cut."""
    buf = io.BytesIO()
    with wave.open(buf, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(rate)
        w.writeframes(b"".join(struct.pack("<h", int(6000 * math.sin(i / rate * 2 * math.pi * 440))) for i in range(rate * seconds)))
    return buf.getvalue()


@override_settings(MEDIA_ROOT=MEDIA, **WRITER)
class CardBase(TestCase):
    def setUp(self):
        cache.clear()
        OPEN.start()
        self.addCleanup(OPEN.stop)
        self.writer = FakeWriter()
        self.writer.ready = False  # (on only in the AI tests)
        patcher = mock.patch.object(ai_writer, "_call", self.writer)
        patcher.start()
        self.addCleanup(patcher.stop)
        delay = mock.patch.object(tasks.gamemaster_card_ai_write, "delay", side_effect=lambda cid: cards.run_ai(cid))
        delay.start()
        self.addCleanup(delay.stop)
        self.maker = make_player("9120009901")
        self.api = self.onboard(self.maker)

    def onboard(self, user):
        api = api_for(user)
        api.patch("/api/v1/gm/profile/", {"preferred_mode": "creator", "intent": "personal", "accept_terms": True}, format="json")
        return api

    def make(self, api=None, **over):
        data = {"template": "envelope", "purpose": "birthday", "about": ABOUT, "photos": [], "look": "neon"}
        data.update(over)
        with self.captureOnCommitCallbacks(execute=True):
            return (api or self.api).post("/api/v1/gm/cards/", data, format="json")

    def voice(self, api=None, data=WEBM, name="v.webm", seconds=12):
        f = SimpleUploadedFile(name, data, content_type="audio/webm")
        return (api or self.api).post("/api/v1/gm/cards/voice/", {"audio": f, "seconds": seconds}, format="multipart")


@override_settings(MEDIA_ROOT=MEDIA, **WRITER)
class CardTests(CardBase):
    def test_catalog_lists_occasions_templates_and_questions(self):
        r = body(self.api.get("/api/v1/gm/cards/catalog/"))
        self.assertIn("birthday", [p["id"] for p in r["purposes"]])
        by = {t["id"]: t for t in r["templates"]}
        self.assertEqual(by["cake"]["purposes"], ["birthday"])
        self.assertEqual(by["cassette"]["voice"], "required")
        self.assertFalse(r["ai"])
        self.assertNotIn("mention", [f["id"] for f in r["form"]])  # (an AI-only question while there is no writer)

    def test_made_at_once_with_written_texts(self):
        r = self.make()
        self.assertEqual(r.status_code, 201, r.content)
        c = body(r)["card"]
        self.assertEqual(c["card"]["title"], "تولدت مبارک سارا 🎂")
        self.assertTrue(c["card"]["sign_off"].endswith("علی"))
        self.assertEqual(c["look"], "neon")
        self.assertGreaterEqual(len(c["token"]), 16)
        self.assertIsNone(c["ai"])

    def test_own_letter_is_kept_word_for_word(self):
        c = body(self.make(about=dict(ABOUT, message="سلام سارا جان\nتولدت مبارک")))["card"]
        self.assertEqual(c["card"]["letter"], "سلام سارا جان\nتولدت مبارک")
        self.assertTrue(c["card"]["own_letter"])  # (no greeting line of ours above it)

    def test_our_letter_is_not_theirs_until_they_rewrite_it(self):
        c = body(self.make())["card"]
        self.assertFalse(c["card"]["own_letter"])
        same = self.api.patch(f"/api/v1/gm/cards/{c['id']}/", {"letter": c["card"]["letter"], "title": "سلام"}, format="json")
        self.assertFalse(body(same)["card"]["card"]["own_letter"])
        mine = self.api.patch(f"/api/v1/gm/cards/{c['id']}/", {"letter": "سارا جان، اینو خودم نوشتم."}, format="json")
        self.assertTrue(body(mine)["card"]["card"]["own_letter"])
        seen = body(APIClient().get(f"/api/v1/gm/cards/open/{c['token']}/"))["card"]
        self.assertTrue(seen["own_letter"])

    def test_template_must_fit_the_occasion(self):
        r = self.make(template="cake", purpose="thanks")
        self.assertEqual(r.status_code, 400)
        self.assertIn("purpose", body(r)["fields"])

    def test_romantic_only_for_a_partner(self):
        c = body(self.make(purpose="thanks", about=dict(ABOUT, tone="romantic")))["card"]
        self.assertEqual(c["about"]["tone"], "warm")

    def test_missing_name_and_links_are_refused(self):
        r = self.make(about=dict(ABOUT, to=""))
        self.assertIn("about.to", body(r)["fields"])
        r = self.make(about=dict(ABOUT, message="بیا اینجا: bit.ly/abc"))
        self.assertIn("about.message", body(r)["fields"])
        self.assertEqual(Card.objects.count(), 0)

    def test_only_my_own_photos(self):
        p = services.profile(self.maker)
        mine = GameAsset.objects.create(owner=p, image="gm/" + "a" * 32 + ".jpg").image.name
        theirs = GameAsset.objects.create(owner=services.profile(make_player("9120009902"), create=True), image="gm/" + "b" * 32 + ".jpg").image.name
        self.assertEqual(self.make(photos=[mine, theirs]).status_code, 400)
        c = body(self.make(photos=[mine]))["card"]
        self.assertEqual([ph["name"] for ph in c["card"]["photos"]], [mine])
        self.assertEqual(c["card"]["photos"][0]["caption"], "")  # (no caption of ours)

    def test_captions_only_as_the_maker_wrote_them(self):
        p = services.profile(self.maker)
        a = GameAsset.objects.create(owner=p, image="gm/" + "c" * 32 + ".jpg").image.name
        b = GameAsset.objects.create(owner=p, image="gm/" + "d" * 32 + ".jpg").image.name
        c = body(self.make(photos=[{"name": a, "caption": "شمال، تابستون"}, {"name": b, "caption": ""}]))["card"]
        self.assertEqual([(ph["name"], ph["caption"]) for ph in c["card"]["photos"]], [(a, "شمال، تابستون"), (b, "")])
        r = self.make(photos=[{"name": a, "caption": "ببین: example.com"}])
        self.assertEqual(r.status_code, 400)
        self.assertIn("photos.0", body(r)["fields"])

    def test_card_types_keep_their_own_photo_rules(self):
        """2026-12-13: the wheel needs 4-6 photos with a longer note «on the back», the story a «when»
        per photo, the scrapbook up to 12; a classic card stays at 6 short captions and keeps no date."""
        p = services.profile(self.maker)
        names = [GameAsset.objects.create(owner=p, image=f"gm/{i:032d}.jpg").image.name for i in range(13)]
        note = "یادته اون روز بارون گرفت و تا خونه دویدیم؟ " * 2
        self.assertLess(len(note), 121)
        r = self.make(template="wheel", purpose="love", photos=names[:3])
        self.assertEqual(r.status_code, 400)
        self.assertIn("photos", body(r)["fields"])
        c = body(self.make(template="wheel", purpose="love", photos=[{"name": n, "caption": note} for n in names[:4]]))["card"]
        self.assertEqual(c["card"]["photos"][0]["caption"], note.strip())
        self.assertEqual(self.make(template="wheel", purpose="love", photos=names[:7]).status_code, 400)
        self.assertEqual(self.make(photos=[{"name": names[0], "caption": note}]).status_code, 400)  # (a classic card: 80)
        self.assertEqual(self.make(photos=names[:7]).status_code, 400)
        s = body(self.make(template="story", purpose="love", photos=[{"name": n, "caption": "اولین سفر", "date": f"تابستون ۱۴۰{i}"} for i, n in enumerate(names[:3])]))["card"]
        self.assertEqual([ph["date"] for ph in s["card"]["photos"]], ["تابستون ۱۴۰0", "تابستون ۱۴۰1", "تابستون ۱۴۰2"])
        r = self.make(template="story", purpose="love", photos=[{"name": n, "date": "ببین example.com"} for n in names[:3]])
        self.assertIn("photos.0.date", body(r)["fields"])
        plain = body(self.make(photos=[{"name": names[0], "date": "دیروز"}]))["card"]
        self.assertNotIn("date", plain["card"]["photos"][0])
        self.assertEqual(self.make(template="scrapbook", purpose="love", photos=names[:4]).status_code, 400)
        book = body(self.make(template="scrapbook", purpose="love", photos=names[:12]))["card"]
        self.assertEqual(len(book["card"]["photos"]), 12)
        self.assertEqual(self.make(template="scrapbook", purpose="love", photos=names[:13]).status_code, 400)
        self.assertEqual(self.make(template="voicenote", purpose="love").status_code, 400)  # (a voice note needs the voice)
        kinds = {t["id"]: t for t in body(self.api.get("/api/v1/gm/cards/catalog/"))["templates"]}
        self.assertEqual((kinds["wheel"]["kind"], kinds["wheel"]["photos_min"], kinds["story"]["dates"]), ("wheel", 4, True))

    def test_voice_is_sniffed_and_cassette_needs_one(self):
        self.assertEqual(self.make(template="cassette").status_code, 400)
        self.assertEqual(self.voice(data=b"<html>not audio</html>", name="v.webm").status_code, 400)
        self.assertEqual(self.voice(seconds=300).status_code, 400)
        r = self.voice()
        self.assertEqual(r.status_code, 201, r.content)
        v = body(r)
        self.assertTrue(v["url"].endswith(".webm"))
        c = body(self.make(template="cassette", voice=v["id"]))["card"]
        self.assertEqual(c["card"]["voice"]["seconds"], 12)
        other = self.onboard(make_player("9120009903"))
        self.assertEqual(self.make(api=other, template="cassette", voice=v["id"]).status_code, 400)  # (someone else's voice)

    def test_open_by_link_without_sign_in(self):
        c = body(self.make())["card"]
        guest = APIClient()
        r = guest.get(f"/api/v1/gm/cards/open/{c['token']}/")
        self.assertEqual(r.status_code, 200, r.content)
        seen = body(r)["card"]
        self.assertEqual(seen["to"], "سارا")
        self.assertNotIn("about", seen)
        self.assertNotIn("token", seen)
        guest.get(f"/api/v1/gm/cards/open/{c['token']}/")  # (the same person again: a reload)
        self.assertEqual(Card.objects.get(pk=c["id"]).opens, 1)
        APIClient(HTTP_USER_AGENT="another phone").get(f"/api/v1/gm/cards/open/{c['token']}/")
        card = Card.objects.get(pk=c["id"])
        self.assertEqual(card.opens, 2)
        self.assertIsNotNone(card.first_opened_at)
        self.api.get(f"/api/v1/gm/cards/open/{c['token']}/")  # (the maker's own look)
        self.assertEqual(Card.objects.get(pk=c["id"]).opens, 2)
        self.assertEqual(guest.get("/api/v1/gm/cards/open/nope-nope-nope/").status_code, 404)

    def test_maker_is_told_once_when_it_is_first_opened(self):
        from apps.notifications import services as notifications  # pylint: disable=import-outside-toplevel

        c = body(self.make())["card"]
        guest = APIClient()
        with mock.patch.object(notifications, "queue") as queue:
            self.api.get(f"/api/v1/gm/cards/open/{c['token']}/")  # (the maker's own look: not an opening)
            queue.assert_not_called()
            guest.get(f"/api/v1/gm/cards/open/{c['token']}/")
            APIClient(HTTP_USER_AGENT="another phone").get(f"/api/v1/gm/cards/open/{c['token']}/")
        self.assertEqual(queue.call_count, 1)
        args, kwargs = queue.call_args
        self.assertEqual(args[0], self.maker.customer)
        self.assertIn("باز شد", args[2])
        self.assertEqual(kwargs["url"], f"/pwa/gm/cards/{c['id']}")

    def test_closed_card_does_not_open(self):
        c = body(self.make())["card"]
        self.assertEqual(self.api.delete(f"/api/v1/gm/cards/{c['id']}/").status_code, 204)
        self.assertEqual(APIClient().get(f"/api/v1/gm/cards/open/{c['token']}/").status_code, 404)
        self.assertEqual(body(self.api.get("/api/v1/gm/cards/"))["cards"], [])

    def test_only_the_maker_edits(self):
        c = body(self.make())["card"]
        other = self.onboard(make_player("9120009904"))
        self.assertEqual(other.patch(f"/api/v1/gm/cards/{c['id']}/", {"title": "x"}, format="json").status_code, 404)
        r = self.api.patch(f"/api/v1/gm/cards/{c['id']}/", {"title": "سلام", "letter": "یه متن تازه", "look": "brutal"}, format="json")
        self.assertEqual(r.status_code, 200, r.content)
        self.assertEqual(body(r)["card"]["card"]["title"], "سلام")
        self.assertEqual(body(r)["card"]["look"], "brutal")
        r = self.api.patch(f"/api/v1/gm/cards/{c['id']}/", {"letter": "https://evil.example"}, format="json")
        self.assertEqual(r.status_code, 400)
        r = self.api.patch(f"/api/v1/gm/cards/{c['id']}/", {"title": "‮abc"}, format="json")
        self.assertEqual(body(r)["card"]["card"]["title"], "abc")  # (direction tricks are dropped)

    def test_ai_writes_only_texts_that_pass(self):
        self.writer.ready = True
        cache.clear()
        self.assertTrue(body(self.api.get("/api/v1/gm/cards/catalog/"))["ai"])
        self.writer.change = {"sign_off": "بدون اسم"}  # (drops the maker's name: refused)
        c = body(self.make(ai=True))["card"]
        got = body(self.api.get(f"/api/v1/gm/cards/{c['id']}/"))["card"]
        self.assertEqual(got["ai"]["state"], "done")
        self.assertTrue(got["card"]["title"].startswith("✨ "))
        self.assertTrue(got["card"]["letter"].startswith("✨ "))
        self.assertTrue(got["card"]["sign_off"].endswith("علی"))
        self.assertFalse(got["card"]["sign_off"].startswith("✨"))
        sent = self.writer.writes()[0]
        self.assertEqual(sent["template"], "card_envelope")
        self.assertEqual(sent["secrets"], [])

    def test_ai_never_rewrites_their_own_letter(self):
        self.writer.ready = True
        cache.clear()
        c = body(self.make(ai=True, about=dict(ABOUT, message="نامهٔ خودم")))["card"]
        got = body(self.api.get(f"/api/v1/gm/cards/{c['id']}/"))["card"]
        self.assertEqual(got["card"]["letter"], "نامهٔ خودم")
        self.assertNotIn("letter", [f["key"] for f in self.writer.writes()[0]["fields"]])

    def test_ai_failure_keeps_the_written_texts(self):
        self.writer.ready = True
        cache.clear()
        self.writer.status = 422
        c = body(self.make(ai=True))["card"]
        got = body(self.api.get(f"/api/v1/gm/cards/{c['id']}/"))["card"]
        self.assertEqual(got["ai"]["state"], "failed")
        self.assertEqual(got["card"]["title"], "تولدت مبارک سارا 🎂")

    def test_sniffing(self):
        self.assertEqual(cards.sniff_audio(b"OggS\x00\x02"), "ogg")
        self.assertEqual(cards.sniff_audio(b"\x00\x00\x00\x20ftypM4A "), "mp4")
        self.assertEqual(cards.sniff_audio(b"ID3\x04"), "mp3")
        self.assertEqual(cards.sniff_audio(b"RIFF\x00\x00\x00\x00WAVEfmt "), "wav")
        self.assertIsNone(cards.sniff_audio(b"\x89PNG\r\n\x1a\n"))
        self.assertEqual(CardVoice.objects.count(), 0)


@override_settings(MEDIA_ROOT=MEDIA, **WRITER)
class CardChangesTests(CardBase):
    """2026-12-14: no limit on cards per person, texts twice as long, and music: a song kept whole, the
    piece the maker picked cut by the server, and voice and music each at its own place (steps / end)."""

    def music(self, api=None, data=None, name="song.wav"):
        f = SimpleUploadedFile(name, song() if data is None else data, content_type="audio/wav")
        return (api or self.api).post("/api/v1/gm/cards/voice/", {"audio": f, "role": "music"}, format="multipart")

    def test_no_limit_on_cards_per_person(self):
        for _ in range(cards.VOICES_PER_DAY):  # (once 30 a day and 60 open)
            self.assertEqual(self.make().status_code, 201)

    def test_texts_may_be_twice_as_long(self):
        c = body(self.make())["card"]
        ok = self.api.patch(f"/api/v1/gm/cards/{c['id']}/", {"title": "س" * 140, "letter": "ن" * 1000, "sign_off": "ا" * 120}, format="json")
        self.assertEqual(ok.status_code, 200, ok.content)
        self.assertEqual(len(body(ok)["card"]["card"]["letter"]), 1000)
        self.assertEqual(self.api.patch(f"/api/v1/gm/cards/{c['id']}/", {"title": "س" * 141}, format="json").status_code, 400)
        self.assertEqual(self.api.patch(f"/api/v1/gm/cards/{c['id']}/", {"letter": "ن" * 1001}, format="json").status_code, 400)
        p = services.profile(self.maker)
        name = GameAsset.objects.create(owner=p, image="gm/" + "e" * 32 + ".jpg").image.name
        self.assertEqual(self.make(photos=[{"name": name, "caption": "ع" * 80}]).status_code, 201)
        self.assertEqual(self.make(photos=[{"name": name, "caption": "ع" * 81}]).status_code, 400)

    def test_an_old_card_plays_as_before(self):
        v = body(self.voice())
        c = body(self.make(template="cassette", voice=v["id"]))["card"]
        Card.objects.filter(pk=c["id"]).update(sound={})  # (a card made before music)
        seen = body(APIClient().get(f"/api/v1/gm/cards/open/{c['token']}/"))["card"]
        self.assertEqual(seen["voice"]["at"], "end")
        self.assertIsNone(seen["music"])

    @unittest.skipUnless(audio.available(), "ffmpeg is not installed here")
    def test_music_is_measured_trimmed_and_placed(self):
        self.assertEqual(self.music(data=b"<html>not a song</html>").status_code, 400)
        self.assertEqual(self.music(data=song(3)).status_code, 400)  # (shorter than a piece may be)
        r = self.music()
        self.assertEqual(r.status_code, 201, r.content)
        m = body(r)
        self.assertEqual((m["seconds"], m["role"]), (20, "music"))
        c = body(self.make(music={"id": m["id"], "start": 2, "end": 12.5, "fade": True}))["card"]
        self.assertEqual((c["music"]["start"], c["music"]["end"], c["music"]["seconds"]), (2, 12.5, 20))
        played = c["card"]["music"]
        self.assertEqual((played["seconds"], played["at"]), (10.5, "steps"))
        self.assertTrue(played["url"].endswith(".m4a"))
        clip = Card.objects.get(pk=c["id"]).music_clip
        self.assertAlmostEqual(audio.duration(clip), 10.5, delta=0.3)  # (the receiver gets the piece, not the song)
        # the piece must be 5 s to 2 min, inside the song, and the song the maker's own
        self.assertEqual(self.make(music={"id": m["id"], "start": 2, "end": 5}).status_code, 400)
        self.assertEqual(self.make(music={"id": m["id"], "start": 30, "end": 50}).status_code, 400)
        other = self.onboard(make_player("9120009904"))
        self.assertEqual(self.make(api=other, music={"id": m["id"], "start": 0, "end": 10}).status_code, 400)
        v = body(self.voice())
        self.assertEqual(self.make(music={"id": v["id"], "start": 0, "end": 10}).status_code, 400)  # (a voice is not a song)
        # voice and music never at the same place; moving one moves the other
        both = body(self.make(voice=v["id"], music={"id": m["id"], "start": 0, "end": 10}, sound={"voice_at": "steps", "music_at": "steps"}))["card"]["card"]
        self.assertNotEqual(both["voice"]["at"], both["music"]["at"])
        c = body(self.make(voice=v["id"], music={"id": m["id"], "start": 0, "end": 10}))["card"]
        self.assertEqual((c["card"]["voice"]["at"], c["card"]["music"]["at"]), ("end", "steps"))
        moved = body(self.api.patch(f"/api/v1/gm/cards/{c['id']}/", {"sound": {"music_at": "end"}}, format="json"))["card"]["card"]
        self.assertEqual((moved["voice"]["at"], moved["music"]["at"]), ("steps", "end"))
        # a voice-built card keeps its voice at the end; trimming again cuts a new piece; music can go
        cas = body(self.make(template="cassette", voice=v["id"], music={"id": m["id"], "start": 0, "end": 10}, sound={"voice_at": "steps"}))["card"]
        self.assertEqual((cas["card"]["voice"]["at"], cas["card"]["music"]["at"]), ("end", "steps"))
        first = Card.objects.get(pk=c["id"]).music_clip
        storage = first.storage
        with self.captureOnCommitCallbacks(execute=True):
            again = body(self.api.patch(f"/api/v1/gm/cards/{c['id']}/", {"music": {"id": m["id"], "start": 5, "end": 20, "fade": False}}, format="json"))["card"]
        self.assertEqual(again["card"]["music"]["seconds"], 15)
        self.assertNotEqual(again["card"]["music"]["url"], c["card"]["music"]["url"])
        self.assertFalse(storage.exists(first.name))  # (the piece it replaced is not left behind)
        second = Card.objects.get(pk=c["id"]).music_clip.name
        self.assertTrue(storage.exists(second))
        with self.captureOnCommitCallbacks(execute=True):
            same = self.api.patch(f"/api/v1/gm/cards/{c['id']}/", {"music": {"id": m["id"], "start": 5, "end": 20, "fade": False}}, format="json")
        self.assertEqual(same.status_code, 200)
        self.assertEqual(Card.objects.get(pk=c["id"]).music_clip.name, second)  # (unchanged range: not cut again, kept)
        self.assertTrue(storage.exists(second))
        with self.captureOnCommitCallbacks(execute=True):
            gone = body(self.api.patch(f"/api/v1/gm/cards/{c['id']}/", {"music": None}, format="json"))["card"]
        self.assertFalse(storage.exists(second))
        self.assertIsNone(gone["card"]["music"])
        self.assertEqual(gone["card"]["voice"]["at"], "steps")


@override_settings(MEDIA_ROOT=MEDIA, **WRITER)
class CardLifeTests(CardBase):
    """2026-12-14: a card's link opens for 3 months, the maker can turn it off and on, and deleting a
    card deletes it and everything only it used (files too); what another card or game uses stays."""

    def photo(self, letter: str) -> str:
        from django.core.files.base import ContentFile  # pylint: disable=import-outside-toplevel
        from django.core.files.storage import default_storage  # pylint: disable=import-outside-toplevel

        name = default_storage.save(f"gm/{letter * 32}.jpg", ContentFile(b"\xff\xd8\xff" + b"0" * 64))
        return GameAsset.objects.create(owner=services.profile(self.maker), image=name).image.name

    def open(self, token):
        return APIClient().get(f"/api/v1/gm/cards/open/{token}/")

    def test_the_link_opens_three_months_and_then_never(self):
        from datetime import timedelta  # pylint: disable=import-outside-toplevel

        from django.utils import timezone  # pylint: disable=import-outside-toplevel

        c = body(self.make())["card"]
        card = Card.objects.get(pk=c["id"])
        self.assertAlmostEqual((card.expires_at - card.create_time).total_seconds(), 90 * 86400, delta=60)
        self.assertEqual(c["link"], "on")
        self.assertEqual(self.open(c["token"]).status_code, 200)
        Card.objects.filter(pk=c["id"]).update(expires_at=timezone.now() - timedelta(minutes=1))
        r = self.open(c["token"])
        self.assertEqual((r.status_code, body(r)["code"]), (410, "expired"))
        self.assertEqual(r["Cache-Control"], "no-store, private")
        mine = body(self.api.get(f"/api/v1/gm/cards/{c['id']}/"))["card"]
        self.assertEqual(mine["link"], "expired")  # (the maker still sees it, and may delete it)
        r = self.api.patch(f"/api/v1/gm/cards/{c['id']}/", {"link": "on"}, format="json")
        self.assertEqual((r.status_code, body(r)["code"]), (410, "expired"))  # (no switching it on again)

    def test_the_maker_turns_the_link_off_and_on(self):
        c = body(self.make())["card"]
        r = self.api.patch(f"/api/v1/gm/cards/{c['id']}/", {"link": "off"}, format="json")
        self.assertEqual(body(r)["card"]["link"], "off")
        r = self.open(c["token"])
        self.assertEqual((r.status_code, body(r)["code"]), (403, "closed"))
        listed = body(self.api.get("/api/v1/gm/cards/"))
        listed = listed.get("cards", listed) if isinstance(listed, dict) else listed
        self.assertIn(c["id"], [x["id"] for x in listed])  # (still in their list, switched off)
        self.assertEqual(self.api.patch(f"/api/v1/gm/cards/{c['id']}/", {"title": "هنوز می‌شه ویرایشش کرد"}, format="json").status_code, 200)
        self.api.patch(f"/api/v1/gm/cards/{c['id']}/", {"link": "on"}, format="json")
        self.assertEqual(self.open(c["token"]).status_code, 200)
        other = self.onboard(make_player("9120009903"))
        self.assertEqual(other.patch(f"/api/v1/gm/cards/{c['id']}/", {"link": "off"}, format="json").status_code, 404)

    def test_deleting_a_card_deletes_everything_only_it_used(self):
        from django.core.files.storage import default_storage  # pylint: disable=import-outside-toplevel

        from apps.gamemaster.models import Game  # pylint: disable=import-outside-toplevel
        from apps.notifications.models import NotificationLog  # pylint: disable=import-outside-toplevel

        only, shared, in_game = self.photo("a"), self.photo("b"), self.photo("c")
        Game.objects.create(owner=services.profile(self.maker), category="personal", draft={"cover": in_game, "stages": []})
        v = body(self.voice())
        c = body(self.make(template="cassette", voice=v["id"], photos=[only, shared, in_game]))["card"]
        keep = body(self.make(photos=[shared]))["card"]
        voice_file = CardVoice.objects.get(pk=v["id"]).file.name
        log = NotificationLog.objects.create(customer=self.maker.customer, key=f"card-open:{c['id']}", category="account", title="کارتت باز شد 💌", body="سارا کارت رو باز کرد.", url=f"/pwa/gm/cards/{c['id']}")
        stranger = self.onboard(make_player("9120009904"))
        self.assertEqual(stranger.delete(f"/api/v1/gm/cards/{c['id']}/").status_code, 404)
        with self.captureOnCommitCallbacks(execute=True):
            self.assertEqual(self.api.delete(f"/api/v1/gm/cards/{c['id']}/").status_code, 204)
        self.assertFalse(Card.objects.filter(pk=c["id"]).exists())
        self.assertEqual(self.open(c["token"]).status_code, 404)
        self.assertFalse(GameAsset.objects.filter(image=only).exists())
        self.assertFalse(default_storage.exists(only))
        for name in (shared, in_game):  # (another card and a game still show these)
            self.assertTrue(GameAsset.objects.filter(image=name).exists() and default_storage.exists(name), name)
        self.assertFalse(CardVoice.objects.filter(pk=v["id"]).exists())
        self.assertFalse(default_storage.exists(voice_file))
        self.assertFalse(NotificationLog.objects.filter(pk=log.pk).exists())
        self.assertEqual(self.open(keep["token"]).status_code, 200)

    @unittest.skipUnless(audio.available(), "ffmpeg is not installed here")
    def test_deleting_removes_the_song_and_its_cut_piece(self):
        from django.core.files.storage import default_storage  # pylint: disable=import-outside-toplevel

        f = SimpleUploadedFile("song.wav", song(), content_type="audio/wav")
        m = body(self.api.post("/api/v1/gm/cards/voice/", {"audio": f, "role": "music"}, format="multipart"))
        c = body(self.make(music={"id": m["id"], "start": 1, "end": 9, "fade": True}))["card"]
        card = Card.objects.get(pk=c["id"])
        clip, whole = card.music_clip.name, card.music.file.name
        self.assertTrue(default_storage.exists(clip) and default_storage.exists(whole))
        with self.captureOnCommitCallbacks(execute=True):
            self.assertEqual(self.api.delete(f"/api/v1/gm/cards/{c['id']}/").status_code, 204)
        self.assertFalse(default_storage.exists(clip) or default_storage.exists(whole))
        self.assertFalse(CardVoice.objects.filter(pk=m["id"]).exists())
