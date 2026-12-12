"""writer.py end to end against fake_claude.py (no key, no spending):
    .venv/bin/python -m unittest -v test_writer      (from this folder)
"""

from __future__ import annotations

import json
import os
import socket
import subprocess
import sys
import tempfile
import time
import unittest
import urllib.error
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))


def free_port() -> int:
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


def wait(port: int):
    for _ in range(100):
        try:
            socket.create_connection(("127.0.0.1", port), timeout=0.2).close()
            return
        except OSError:
            time.sleep(0.05)
    raise RuntimeError(f"nothing on {port}")


REQ = {
    "template": "birthday",
    "form": {"اسمش": "سارا", "اسم تو": "علی", "نسبت": "دوست", "لحن": "شوخ"},
    "secrets": ["کافه نادری", "گل"],
    "fields": [
        {"key": "title", "job": "عنوان بازی", "now": "یه معما برای تولدت، سارا", "max": 80},
        {"key": "s4_text", "job": "جای هدیه", "now": "هدیه‌ت اینجاست: زیر بالش 🎁", "max": 300, "keep": ["زیر بالش"]},
    ],
}


class WriterTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.mkdtemp()
        cls.mode_file = os.path.join(cls.tmp, "mode")
        cls.record = os.path.join(cls.tmp, "record.json")
        cls.fake_port, cls.port = free_port(), free_port()
        env = dict(os.environ, FAKE_RECORD=cls.record, FAKE_MODE_FILE=cls.mode_file, FAKE_SLOW="3")
        cls.fake = subprocess.Popen([sys.executable, os.path.join(HERE, "fake_claude.py"), f"127.0.0.1:{cls.fake_port}"], env=env)
        env = dict(
            os.environ,
            ANTHROPIC_BASE_URL=f"http://127.0.0.1:{cls.fake_port}", ANTHROPIC_API_KEY="test-key",
            GM_WRITER_SECRET="s3cret", GM_WRITER_BIND=f"127.0.0.1:{cls.port}",
            GM_WRITER_STATE=os.path.join(cls.tmp, "state.json"), GM_WRITER_DAILY_CAP="6",
        )
        cls.writer = subprocess.Popen([sys.executable, os.path.join(HERE, "writer.py")], env=env)
        wait(cls.fake_port)
        wait(cls.port)

    @classmethod
    def tearDownClass(cls):
        for p in (cls.writer, cls.fake):
            p.terminate()
            p.wait(5)

    def setUp(self):
        with open(self.mode_file, "w", encoding="utf-8") as f:
            f.write("ok")

    def call(self, path="/write", body=None, secret="s3cret", raw=None):
        data = raw if raw is not None else (json.dumps(body).encode() if body is not None else None)
        req = urllib.request.Request(f"http://127.0.0.1:{self.port}{path}", data=data, method="POST" if data is not None else "GET")
        if secret:
            req.add_header("Authorization", f"Bearer {secret}")
        req.add_header("Content-Type", "application/json")
        try:
            with urllib.request.urlopen(req, timeout=30) as r:
                return r.status, json.loads(r.read())
        except urllib.error.HTTPError as e:
            return e.code, json.loads(e.read() or b"{}")

    def test_1_health_needs_the_secret(self):
        self.assertEqual(self.call("/health", secret=None)[0], 401)
        self.assertEqual(self.call("/health", secret="wrong")[0], 401)
        status, body = self.call("/health")
        self.assertEqual(status, 200)
        self.assertEqual(body, {"ok": True, "ready": True, "model": "claude-haiku-5-5"})

    def test_2_write_sends_the_right_request_and_returns_the_texts(self):
        status, body = self.call(body=REQ)
        self.assertEqual(status, 200, body)
        self.assertEqual(body["texts"], {"title": "✨ یه معما برای تولدت، سارا", "s4_text": "✨ هدیه‌ت اینجاست: زیر بالش 🎁"})
        self.assertEqual(body["model"], "claude-haiku-5-5")
        sent = json.load(open(self.record, encoding="utf-8"))
        self.assertTrue(sent["path"].startswith("/v1/messages"))
        self.assertNotIn("server-side-fallback", sent["beta"] or "")  # (Haiku has no fallback model)
        b = sent["body"]
        self.assertEqual(b["model"], "claude-haiku-5-5")
        self.assertNotIn("fallbacks", b)
        self.assertEqual(b["output_config"]["effort"], "medium")
        schema = b["output_config"]["format"]["schema"]
        self.assertEqual(schema["required"], ["title", "s4_text"])
        self.assertFalse(schema["additionalProperties"])
        self.assertNotIn("thinking", b)  # (Haiku 5.5: adaptive by default)
        user = b["messages"][0]["content"]
        for part in ("اسمش: سارا", "- کافه نادری", "<keep>زیر بالش</keep>", 'max_chars="300"'):
            self.assertIn(part, user)
        self.assertIn("never", b["system"].lower())

    def test_3_bad_requests(self):
        self.assertEqual(self.call(body={**REQ, "template": "../x"})[0], 400)
        self.assertEqual(self.call(body={**REQ, "fields": []})[0], 400)
        self.assertEqual(self.call(body={**REQ, "fields": [REQ["fields"][0], REQ["fields"][0]]})[0], 400)
        self.assertEqual(self.call(body={**REQ, "fields": [{**REQ["fields"][0], "key": "Title!"}]})[0], 400)
        self.assertEqual(self.call(raw=b"not json")[0], 400)
        self.assertEqual(self.call(raw=b"x" * (33 * 1024))[0], 413)
        self.assertEqual(self.call(body=REQ, secret="wrong")[0], 401)

    def test_4_refusal_and_broken_replies(self):
        with open(self.mode_file, "w", encoding="utf-8") as f:
            f.write("refusal")
        self.assertEqual(self.call(body=REQ), (422, {"error": "refused"}))
        with open(self.mode_file, "w", encoding="utf-8") as f:
            f.write("broken")
        self.assertEqual(self.call(body=REQ), (502, {"error": "bad_reply"}))

    def test_5_daily_cap(self):
        # (cap 6: earlier tests used up to 3; the rest go until refused)
        codes = [self.call(body=REQ)[0] for _ in range(6)]
        self.assertIn(429, codes)
        self.assertEqual(codes[codes.index(429):], [429] * (len(codes) - codes.index(429)))


if __name__ == "__main__":
    unittest.main()
