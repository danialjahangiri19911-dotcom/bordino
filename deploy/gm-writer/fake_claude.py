"""A stand-in for the Claude Messages API, for testing writer.py and the backend without a key or
any spending. Answers POST /v1/messages like the real API: the JSON keys the request's schema asks
for, each built from that text's current version («✨ » + it). Records the last request body to
FAKE_RECORD (if set) so tests can check what was sent.

FAKE_MODE: ok (default) | refusal | leak (writes the first secret answer into every text) |
           slow (waits FAKE_SLOW seconds first) | broken (not JSON)

    ANTHROPIC_BASE_URL=http://127.0.0.1:8159 ANTHROPIC_API_KEY=test python writer.py
"""

from __future__ import annotations

import json
import os
import re
import sys
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer


def reply(body: dict, mode: str) -> dict:
    schema = body["output_config"]["format"]["schema"]
    keys = list(schema["properties"])
    user = body["messages"][0]["content"]
    now = dict(re.findall(r'<text key="([a-z0-9_]+)"[^>]*>.*?<now>(.*?)</now>', user, re.S))
    secrets = re.findall(r"^- (.+)$", user.split("<secret_answers>")[1].split("</secret_answers>")[0], re.M)
    texts = {k: "✨ " + (now.get(k) or "متن") for k in keys}
    if mode == "leak" and secrets:
        texts = {k: f"{v} ({secrets[0]})" for k, v in texts.items()}
    message = {
        "id": "msg_fake", "type": "message", "role": "assistant", "model": body["model"],
        "content": [{"type": "text", "text": "not json" if mode == "broken" else json.dumps(texts, ensure_ascii=False)}],
        "stop_reason": "end_turn", "stop_sequence": None,
        "usage": {"input_tokens": len(user) // 3, "output_tokens": 100},
    }
    if mode == "refusal":
        message["content"] = []
        message["stop_reason"] = "refusal"
        message["stop_details"] = {"type": "refusal", "category": None, "explanation": None}
    return message


class Handler(BaseHTTPRequestHandler):
    def log_message(self, format, *args):  # pylint: disable=redefined-builtin
        pass

    def do_POST(self):  # noqa: N802
        if not self.path.startswith("/v1/messages"):
            self.send_response(404)
            self.end_headers()
            return
        body = json.loads(self.rfile.read(int(self.headers.get("Content-Length") or 0)))
        record = os.environ.get("FAKE_RECORD")
        if record:
            with open(record, "w", encoding="utf-8") as f:
                json.dump({"path": self.path, "beta": self.headers.get("anthropic-beta"), "body": body}, f, ensure_ascii=False)
        mode = os.environ.get("FAKE_MODE") or "ok"
        try:
            mode = open(os.environ["FAKE_MODE_FILE"], encoding="utf-8").read().strip() or mode
        except (KeyError, OSError):
            pass
        if mode == "slow":
            time.sleep(float(os.environ.get("FAKE_SLOW") or 8))
        data = json.dumps(reply(body, mode), ensure_ascii=False).encode()
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)


if __name__ == "__main__":
    host, _, port = (sys.argv[1] if len(sys.argv) > 1 else "127.0.0.1:8159").rpartition(":")
    ThreadingHTTPServer((host, int(port)), Handler).serve_forever()
