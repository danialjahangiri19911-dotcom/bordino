# «کارت پستال» — Game Master digital greeting cards (2026-12-12)

Modelled on joygram.io's card **flow and structure**: occasion → template with a live animated
preview → details → photos → voice → a card that opens with a tap. The art, texts and looks are
our own. Joygram's pictures and copy were not reused. The card is drawn with CSS/SVG in our three
looks (اسمورفی / ماجراجویانه / نئونی).

## Maker (signed in, onboarded creator; same gate as Game Master, GM_ACCESS)
- Menu: «کارت پستال» in the Game Master navigation → `/pwa/gm/cards` (my cards: who for, opened or not).
- Step 1 `/pwa/gm/cards/new`: occasion chips (10), then the templates for it (7 in all). The chosen
  one's opening plays by itself in a phone frame. One button: «همین رو می‌خوام».
- Steps 2–4 `/pwa/gm/cards/new/for?template=&purpose=`:
  - «برای کیه؟»: the receiver's name, your name, relation, tone (romantic only for a partner) and
    your own letter (optional). Optional AI writing uses the same writer and daily allowance as
    games, and never rewrites your own letter.
  - Photos: up to 6, optional.
  - Voice: record up to 60 s here (MediaRecorder; needs HTTPS) or pick an audio file. Required
    for «نوار صدا», optional for the rest.
  - Drafts are kept in sessionStorage; Back works per step.
- `/pwa/gm/cards/<id>`: full screen, exactly as the receiver sees it. From here:
  - «ویرایش»: texts, captions, photos, voice, look.
  - «فرستادن»: copy, the phone's share sheet, WhatsApp, Telegram.
  - «بستن»: the link stops opening.
  - While the AI writes, the page waits for it.

## Receiver `/pwa/card/<token>` (no sign-in)
- The template's opening:
  - پاکت: tap the seal.
  - جعبهٔ کادو: tap 3 times.
  - کیک: blow out 3 candles.
  - نوار صدا: press play.
  - قلب: 4 taps.
  - کارت خراشی: scratch it (with a «can't scratch» button).
  - انار یلدا: break it open.
- Then: greeting → letter (typed out) → polaroids → voice on a cassette → sign-off, «دوباره ببین»
  and «تو هم یه کارت بساز».
- The card is always shown in its maker's look. The colours come from `.bd-look-<style>` in
  `palettes.ts`, whatever look the receiver's own app uses.
- Reduced motion is respected.
- A closed or unknown link shows «این کارت دیگه باز نمی‌شه».

## Rules (server, `apps/gamemaster/cards.py`)
- No links or bidi/control characters in any text.
- Photos must be the maker's own uploads; at most 6.
- Voice:
  - accepted only when the content sniffs as webm/ogg/mp4/mp3/wav;
  - at most 3 MB and 60 s (the seconds come from the phone; the size cap bounds it anyway);
  - 40 a day and 400 in all per maker.
- Card limits: 60 open cards per maker, 30 new ones a day.
- Not reviewed: a card is private by link.
- Openings:
  - Opening by link is rate-limited at 60/min per address.
  - The maker's own views don't count.
  - The same visitor (address + browser) counts once per 6 h.
  - The first opening sends the maker a notification («کارتت باز شد 💌»).
- Admin: Django admin «Card» list, with the action «close cards».

## Files
- **Backend:**
  - `apps/gamemaster/`: `models.py` (Card, CardVoice), `migrations/0009_cards.py`, `cards.py`, `views_cards.py`, `urls.py`, `tasks.py` (AI write), `admin.py`, `tests_cards.py` (16 tests).
  - `deploy/gm-writer/writer.py`: the system prompt now also covers cards.
- **Front:**
  - `src/bd/gm/cards/`: `api.ts`, `CardPlayer.tsx`, `CardPicker.tsx`, `CardMake.tsx`, `VoiceRecorder.tsx`, `CardStudio.tsx`, `CardOpen.tsx`, `CardsHome.tsx`, `cards.css`.
  - Routes `src/app/pwa/gm/cards/**` and `src/app/pwa/card/[token]`.
  - `CreatorShell.tsx` (menu and routes), `icons.ts` (mail, mic, square, send), `palettes.ts` + `appearance.ts` (`lookClass`), `api/games/request.ts` (`call` also does DELETE).
- **Browser acceptance:** `acceptance/cards.mjs` (16 checks); screenshots in `cards-shots/`.

## Deploy notes
- Run migration `gamemaster.0009_cards`.
- Deploy the backend and front images, then `sync-next-static.sh`.
- Reinstall `writer.py` on the dev box (`/opt/bordino-gm-writer/`) and restart `bordino-gm-writer`.
- Android app 1.5 may not have the RECORD_AUDIO permission. «فایل صوتی» covers that case;
  recording inside the app may need a new APK.
