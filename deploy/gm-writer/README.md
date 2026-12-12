# Game Master AI text writer (`writer.py`)

The lottery backend runs in Iran and can't reach the Claude API. This service runs on the **dev box**
(France) and writes a personal game's texts with Claude when the creator turns on
«متن‌ها رو هوش مصنوعی بنویسه». The backend side, with the checks every text must pass, is
`apps/gamemaster/ai_writer.py`.

```
prod web/worker ── http://172.25.0.1:8151 ──(studio-tunnel, -L)──▶ dev 127.0.0.1:8150  bordino-gm-writer
```

## Install / update (dev box)

```sh
mkdir -p /opt/bordino-gm-writer
python3 -m venv /opt/bordino-gm-writer/.venv
/opt/bordino-gm-writer/.venv/bin/pip install anthropic
install -m 644 writer.py /opt/bordino-gm-writer/writer.py
install -m 644 bordino-gm-writer.service /etc/systemd/system/
# /etc/bordino-gm-writer.env (mode 600):
#   GM_WRITER_SECRET=<random; the same value is GM_AI_WRITER_SECRET in the prod backend .env>
#   ANTHROPIC_API_KEY=<the Claude API key>          ← without it the option stays hidden
#   GM_WRITER_MODEL=claude-haiku-5-5                (optional; the default, owner's choice 2026-12-12)
#   GM_WRITER_DAILY_CAP=300                         (optional)
systemctl daemon-reload && systemctl enable --now bordino-gm-writer
```

Prod backend `.env`: `GM_AI_WRITER_URL=http://172.25.0.1:8151` and `GM_AI_WRITER_SECRET=…`, then
recreate web + worker. The studio tunnel on prod carries one more forward
(`-L 172.25.0.1:8151:127.0.0.1:8150`), allowed on dev by `permitopen="127.0.0.1:8150"`.

Turning it off without a deploy: the setting `GM_AI_WRITER` = `off` (admin settings), or stop the
service: the backend asks `/health` at most once a minute and hides the option when it gets no answer.

## Tests (no key, no spending)

```sh
/opt/bordino-gm-writer/.venv/bin/python -m unittest -v test_writer   # against fake_claude.py
```
