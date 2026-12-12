# Game Master redesign: handoff (2026-12-11)

Development build only. Nothing here was deployed, no real game was published, no real coins were spent.
Everything ran on the private test stack (its own database, fake SMS).

## 1. Run it and where to look

**Code:** branch `feat/neobrutalism-ui` in `/opt/projects/bordino-lottery-dev/repo`, committed locally (not pushed).

**Backend**
- New migration: `missions.0010_checkin_skipped`. It adds one field, `MysteryCheckin.skipped`, default `false`, so old rows are unchanged.
- Apply it: `python manage.py migrate missions`.
- Tests: `python manage.py test apps.gamemaster apps.missions --noinput`.
  - Run them serially (`--parallel` hides failures).
  - Unset `GM_SMS_INVITE_SENDER`, or one old SMS-invite test reads the real setting.
  - Result: 150 tests, OK.

**Frontend**
- Type-check: `npx tsc --noEmit` (clean).
- Build: `next build`.
- The test stack ran image `bordino-lottery-front:gm4` behind `http://172.25.0.10`.

**Routes to review**

| Route | What |
|---|---|
| `/pwa/gm` | Dashboard: start (3 creator types) → continue a draft → games that need you → ready experiences |
| `/pwa/gm/new?category=personal` | Step 1 «انتخاب تجربه» |
| `/pwa/gm/new?template=maybe_you_dont_know` | Direct template entry (card highlighted) |
| `/pwa/gm/sample/maybe_you_dont_know` | Sample play (creates nothing) |
| `/pwa/gm/games/<id>` | Personal game: steps 2–4 (`?step=personalize\|share`; «امتحان» is opened from the step bar so the draft saves first) |
| `/pwa/gm/games/<id>?view=full` | The previous full editor, still available («ویرایشگر کامل») |
| `/pwa/play/<invite>` | Invitation page (signed out or in) |
| `/pwa/earn/mystery/<id>` | Player: «مرحلهٔ X از Y», skip after hint, ending first |

**Acceptance scripts**
- Scripts: `docs/gamemaster-redesign/acceptance/` (`gm-accept.mjs`, `gmlib.mjs`; CDP on the test Chromium, test stack only). They need a `tokens.json` of test logins next to them.
- Run: `node gm-accept.mjs entry life scratch mobile saves testmode legacy skip others looks`.
- Results are written to `gm-accept.json` (the final run is included).

## 2. Where each old part went (personal games)

| Before | Now |
|---|---|
| «ساخت بازی»: category choice, then a template list | Dashboard hero: «یک چالش تازه بساز» with 3 entries (personal / business / pro). Personal → step 1 «انتخاب تجربه» cards: kind tag (هدیهٔ تعاملی / چالش معمایی), stage count, «فقط با لینک خصوصی», existing draft link, «اول خودت بازی کن» (only where the server has a sample), «شخصی‌سازی این قالب», and «از صفر بساز». Business / pro: same list as before. |
| Sample: «برای خودمون بساز» | «شخصی‌سازی این قالب», on the banner and again at the sample's end. It uses the same one-draft guard as the cards. |
| One long editor page | Steps 2–4 with a step bar. The long editor stays behind «ویرایشگر کامل» (`?view=full`), and the steps are one link back («حالت قدم‌به‌قدم»). |
| Title / summary / story / presenter | Step 2 › «شروع داستان» (presenter = «از طرف»). |
| Stage list + stage editor | Step 2 › «مرحله‌ها» (one open stage at a time). Each stage has: «امتحان همین مرحله», ↑ / ↓, copy, delete with confirm. |
| Adding a stage (8 types in one list) | Quick: پرسش، چندگزینه‌ای، متن یا تصویر. «انواع دیگر مرحله»: معما، اسکن QR محل، موقعیت گوشی، کد کارکنان، جایزه / کد تخفیف. |
| A stage's points, time limit, location check | Inside the stage: «تنظیمات بیشتر این مرحله». Values are never cleared. |
| Completion message (was among rewards) | Step 2 › «پیام پایانی», right after the stages. |
| Leaderboard | «تنظیمات بیشتر › رقابت و جدول» (folded, with a summary line) |
| Start / end / grace / capacity | «تنظیمات بیشتر › زمان‌بندی» (capacity stays inside the shared availability form) |
| Audience / access | «تنظیمات بیشتر › مخاطب» |
| Coins per stage, finish bonus, budget, hint cost | «تنظیمات بیشتر › جایزه و بودجه» |
| «از نگاه بازیکن ببین» | Live preview beside the editor (desktop). On phones, «نمای مخاطب» opens a sheet. |
| — (no test mode) | Step 3 «امتحان»: from the start or from one stage. Answers are checked by the server's own rules, and nothing is recorded. Creator-only tools: show the answer, «رد شدن (امتحانی)», edit this stage. |
| Submit / review status / publish / share box | Step 4 «آماده‌سازی برای ارسال». It shows a summary (title, stages, access, time, fee row, budget row) and a 4-stage track (کامل کردن › بررسی بردینو › فعال کردن › باز برای دوستت). Problems are a clickable list. Then send, review, changes with the reviewer's note, «فعال کردن بازی», live, paused, ended, archived. |
| Invite link + QR (only meaningful after publish) | Same link and QR, shown from the first draft: «بعد از فعال شدن بازی قابل بازی می‌شود (همین لینک و همین QR)». |
| Live tools, SMS invite, players' answers, copy, archive | Step 4 once the game is live (unchanged components). |
| Player: `/pwa/play/<token>` went straight to sign-in or join | Invitation page first: what, from whom, how many stages, time, what the phone will need. Signed out: why an account is needed, then «ورود و شروع بازی» (comes back and starts). Already playing: straight in. Closed states each have their own message. |
| Player: clue list | «مرحلهٔ X از Y». Skip after a hint where allowed. «رد شد» marks a skipped stage. Ending: the creator's message first, then the text link «تو هم برای دوستت بساز». |

## 3. Acceptance results (final build gm4, 2026-12-11)

All 16 scenarios ran on the test stack against the real API and database. They were driven in headless Chromium over CDP, and each result below is what the script measured.

| # | Scenario | Result | Evidence (measured) |
|---|---|---|---|
| 1 | Direct template entry opens the intended sample; dashboard offers the three creator types | **Passed** | dashboard start links ["/pwa/gm/new?category=personal","/pwa/gm/new?category=business","/pwa/gm/new?category=pro"]; ?template=maybe_you_dont_know highlights «maybe_you_dont_know»; step bar «۱ مرحلهٔ ۱ از ۴: انتخاب تجربه ۲ مرحلهٔ ۲ از ۴: شخصی‌سازی ۳ مرحلهٔ ۳ از ۴: امتحان ۴ مرحلهٔ ۴ از ۴: آماده‌سازی برای ارسال»; sample opens «شاید ندونی چقدر دوستت دارم» with the sample banner |
| 2 | A sample creates no draft; personalizing creates exactly one | **Passed** | games before 40, after playing all 1 sample stages 40 (end «پیدا کردی! همون‌جایی که اولین بار دیدمت؛ هنوزم عزیزترین جای », prompt «نمونه تمام شد. می‌خواهی همین را برای دوستت شخصی کنی؟»); «شخصی‌سازی این قالب» clicked 3× (2 buttons) → 1 new draft, opened /pwa/gm/games/38f672eb-bdd3-4267-bb5c-cdd5e3929c82 |
| 3 | Personal birthday challenge without advanced settings, submitted without a full playthrough | **Passed** | birthday personalized from step 4 without a playthrough and without opening «تنظیمات بیشتر» (0 opened); 3 template blanks fixed; double-clicked send → status submitted, versions ["submitted"] |
| 4 | From scratch: all eight stage types; add / copy / move / delete keep identity and content | **Passed** | quick: پرسش، چندگزینه‌ای، متن یا تصویر; «انواع دیگر»: معما، اسکن QR محل، موقعیت گوشی، کد کارکنان، جایزه / کد تخفیف; added all → saved types question,choice,media,puzzle,qr,location,staff,reward; type list offers question,choice,media,puzzle,qr,location,staff,reward; copy of stage 1 got its own id (smxjjr7l vs smxjjrcs) and the same question/answers, selected after copy #2, after move #3 (focus gmb-down-smxjjrcss0); delete asked «مرحلهٔ ۴ حذف شود؟ حذف نه» → 8 stages, ids unique true |
| 5 | Mobile: edit, open the player preview, close, continue (text, position, focus) | **Passed** | 390×844 phone emulation: preview dialog ({"label":"پیش‌نمایش","story":true}) shows the new story; focus inside «BUTTON.bd-secondary gmb-sheet-close بستن پیش‌نمایش»; Escape → scroll 302→302, focus back on «gmf-story»; «بستن» → scroll 302; text kept and the continued text saved («…امه‌اش را بعداً می‌نویسم.») |
| 6 | An error inside a collapsed stage or section leads to the field | **Passed** | 3 clickable errors, each opened its place and focused the field: «مرحلهٔ ۱ · جواب…»→gmf-stages-0-answers (stage opened); «مرحلهٔ ۳ · متن…»→gmf-stages-2-text (stage opened); «مرحلهٔ ۴ · متن…»→gmf-stages-3-text (stage opened) |
| 7 | Slow saves, lost connection, failed upload, retries: no lost text, no overwrite, no duplicates | **Passed** | Create: create answer cut after the server made it (1 cut, click ok); games 41→42; opened /pwa/gm/games/cd0a34e0-37d0-4e16-b614-01489483440b (newest birthday draft cd0a34e0-37d0-4e16-b614-01489483440b) Saves: typing → «تغییرات ذخیره‌نشده»; connection cut → «ذخیره نشد: ارتباط با سرور برقرار نشد.» (retry: ok), field kept «عنوان در حالت آفلاین»; back online + retry → «ذخیره شد (۲۳:۱۸)», server has «عنوان در حالت آفلاین»; first save held while typing more, then released → field «نسخهٔ دوم که بعداً تایپ شد», server «نسخهٔ دوم که بعداً تایپ شد»; upload with the connection cut (sent) → ["ذخیره نشد: ارتباط با سرور برقرار نشد. دوباره امتحان کن","این جای خالیِ قالب هنوز پر نشده: «(پیام خودتان را بنویسید)»","ارتباط با سرور برقرار نشد."], summary kept «خلاصه‌ای که نباید گم شود» |
| 8 | Creator test, answer reveal and test skip affect nothing real | **Passed** | tested the live birthday game from the start with «نشان دادن جواب» and «رد شدن (امتحانی)» on every stage (خاطرهٔ اول / answer shown: جواب: کافه نادری / یک انتخاب / یک پیام / هدیه); ending «پایان تولدت مبارک سارا! هدیه‌ات زیر بالش است. دوست»; check-ins/runs/coin transactions {"checkins":49,"runs":20,"tx":21} → {"checkins":49,"runs":20,"tx":21}; analytics unchanged true; a player's view of the game carries no answer (true) |
| 9 | Editing one field of an old game keeps its advanced settings | **Passed** | old personal game with audience, capacity, leaderboard, end + grace, a location-checked question with separate title/clue/question and a phone-location stage; folded sections say ["رقابت و جدول جدول رده‌بندی روشن است","زمان‌بندی از لحظهٔ فعال شدن، ۳ روز باز می‌ماند، حداکثر ۱۲ نفر","مخاطب خصوصی؛ فقط با لینک، سن ۱۸ تا ۴۰، خانم‌ها","جایزه و بودجه بدون سکه؛ یک هدیه است"]; after editing the title only «title» changed on the server |
| 10 | Review, correction, approval, activation follow real states; double clicks / refresh do not republish | **Passed** | sent → «در حال بررسی»; reviewer asked for changes → «بردینو چند اصلاح خواسته» with «پیام بردینو: لطفاً پیام پایانی را گرم‌تر بنویس.» (track at «کامل کردن (همین حالا)»), «برگرد به شخصی‌سازی» → «۲ مرحلهٔ ۲ از ۴: شخصی‌سازی», edited the ending and sent again → submitted; approved → «تأیید شد؛ هر وقت آماده بودی فعالش کن» with ["فعال کردن بازی","کپی لینک دعوت"]; summary ["عنوان: یک معما برای تولدت","مرحله‌ها: ۴ مرحله","دسترسی: خصوصی؛ فقط با لینک دعوت","زمان: از لحظهٔ فعال شدن، ۳۰ روز باز می‌ماند","هزینهٔ انتشار: رایگان","بودجهٔ جایزه: بدون جایزهٔ سکه‌ای"]; activate double-clicked → status published, 1 compiled game(s); share step now «فعال است؛ لینک را بفرست». Fee: personal games are free on the test stack (no payment step). |
| 11 | Same invitation before and after activation, separate session; QR = that link | **Passed** | player2 (own browser session): before activation not_published «هنوز آماده نیست», after open «یک معما برای تولدت» + «شروع بازی»; link unchanged true (https://lottery.bordino.co/pwa/play/wS6l1XEYXYINrIi3FlNYrFnXUnq_atXS); the QR encodes exactly that link true |
| 12 | Guests, sign-in needed, returning players, finished players | **Passed** | guest sees «یک معما برای تولدت» and «برای بازی کردن به یک حساب بردینو نیاز داری: با شمارهٔ موبایلت وارد شو (اگر حساب نداری، هما…», no answers on the page; «ورود و شروع بازی» → /pwa/register (invite kept: true); after sign-in → /pwa/earn/mystery/5f19099a-519d-4ca6-a9b6-53474df7e9d2 («۰ از ۴ مرحله»); opening the invitation again → /pwa/earn/mystery/5f19099a-519d-4ca6-a9b6-53474df7e9d2 |
| 13 | Skip only when allowed and after a hint; puzzles and old games unchanged | **Passed** | gift with «رد شدن بعد از راهنما»: no skip before the hint (note «اگر گیر کردی، بعد از دیدن یک راهنمایی می‌توانی از این سؤال رد شوی.»), after «راهنمایی ۱ رنگ آسمان» the skip shows → stage marked «رد شد», now at «مرحلهٔ ۲ از ۲», server check-in [{"skipped":true,"points":0}]; puzzle stage in a game with the switch on: skip after hint false; game without the switch: skip after hint false |
| 14 | Ending message first; «build one» copies nothing private | **Passed** | played 4 stages (مرحلهٔ ۱ از ۴ / مرحلهٔ ۲ از ۴ / مرحلهٔ ۳ از ۴ / مرحلهٔ ۴ از ۴); ending «تولدت مبارک سارا! هدیه‌ات زیر بالش است. دوستت دارم.» shown first (before the step list true, before the link true); «تو هم برای دوستت بساز» is a text link to /pwa/gm/new?category=personal — only the public template key, nothing of this game; a finished player opening the invitation again → /pwa/earn/mystery/5f19099a-519d-4ca6-a9b6-53474df7e9d2 (ending shown true) |
| 15 | Every look × phone/desktop; 320 px; a keyboard-only flow | **Passed** | 8 screens × 3 looks × phone (390×844, emulated) + desktop (1280×900) shot under shots/look-*; preview sheet in each look; 320 px pass on 7 screens; keyboard only: Tab reached «شروع بازی» true, Enter started it, Tab reached the answer true, typed + Enter → now «مرحلهٔ ۲ از ۴» (focus outline «none»). Problems: none |
| 16 | Business, professional and legacy management still work | **Passed** | {"business":{"stepbar":false,"cards":2,"h":"ساخت چالش"},"pro":{"stepbar":false,"cards":4,"h":"ساخت چالش"},"list":48,"biz":{"stepbar":false,"sections":1,"title":"مسابقهٔ آزمایشی"},"full":{"stepbar":false,"back":"حالت قدم‌به‌قدم"},"analytics":200,"responses":200,"board":200} |

Notes on what "Passed" covers:
- **T7**: the "slow" save was a real save held mid-flight while newer text was typed, then released. A lost answer was simulated by failing the browser request after the server had already handled it.
- **T12**: the SMS sign-in was replaced by storing the player's session (no SMS on the test stack). Everything after it is the real flow (pending invite → back to the same invitation → into the game).
- **T15**: emulated viewports, not a real phone. The script checked the active look class, sideways overflow, a visible focus ring on the builder, and page errors (none).
- **Backend**: `apps.gamemaster` + `apps.missions`, 150 tests, OK. New `tests_builder.py`: template blanks, the skip rules, the invitation endpoint (no secrets, `no-store`, states).

## 4. Screenshots (`shots/`)

The same screen in all three looks («اسمورفی» neu, «ماجراجویانه» brutal, «نئونی» neon), side by side:

- **Phone, 390×844 emulated:** `sheet-phone-*.jpg`. Screens: dashboard, choose, personalize, test, share-fix, share-live, invite-guest, player, preview-sheet.
- **Desktop, 1280×900:** `sheet-desktop-*.jpg`, the same screens.
- **Flow shots:** `flow-*.jpg`. Fresh personalize, step 4 with problems, changes requested, approved, live, the invitation before / after / as a guest, the player's first stage and ending, all 8 stage types, the mobile preview, a failed save, the creator's answer reveal, an old game's summaries, skip after hint, keyboard play, and the 320 px pages.

## 5. What changed

**Backend** (one additive migration; no existing field or behaviour changed):
- `missions`: `MysteryCheckin.skipped` (migration 0010).
- `mystery.skippable()` / `skip()`: 0 points, only after a hint on the current stage, re-checked on the server.
- `invite_summary()` plus `GET /api/v1/missions/mysteries/invite/<token>/about/`. This is public, throttled 60/min, `no-store`, and returns no stage text, answers, places or codes.
- `POST …/mysteries/<id>/steps/<id>/skip/`.
- The player's detail now includes `skipped`, `skip_after_hint` and `can_skip`.
- `gamemaster`: `skip_after_hint` in the game definition (off by default; refused with coins, a leaderboard or a business game).
- Template blanks such as «(جای هدیه)» block submission with a message per field. Text is never erased.

**Frontend:**
- New `gm/builder/`: StepBar, TemplatePicker (one-draft guard + reconcile), Personalize, StageEditor, Preview (+ mobile sheet), TestStep, ShareStep, flow helpers, `builder.css` (theme variables + per-look touches).
- `gm/fields.tsx`: shared fields moved out of the editor, with an error-beside-field prop.
- `gm/Editor.tsx`: personal games use the steps.
  - The full editor is unchanged for business / pro and behind «ویرایشگر کامل».
  - Save states: «تغییرات ذخیره‌نشده» / «در حال ذخیره…» / «ذخیره شد (ساعت)» / «ذخیره نشد: … دوباره امتحان کن».
  - The review status refreshes every 15 s while waiting.
- `gm/pages.tsx`: the dashboard order. The «منتظر توست» list no longer shows archived games (it did before).
- `gm/envelopes/Sample.tsx`: «شخصی‌سازی این قالب» (one-draft guard) and an end-of-sample prompt. A template without a sample now says so at once instead of retrying.
- `pages/Play.tsx`: the invitation page.
- `pages/Mystery.tsx`: «مرحلهٔ X از Y», skip after hint, «رد شد», ending first + «تو هم برای دوستت بساز».

## 6. Real limitations

- **Guest play.** Full play without an account is not built (your decision: invitation page only). A guest sees what the game is and why an account is needed. «ورود و شروع بازی» keeps the invitation through the SMS sign-in and starts the game afterwards. The test stack has no real SMS, so the sign-in was simulated by storing the player's session the way the login page does. The OTP screen itself was not exercised.
- **Publication fee before approval.** The server sets the fee when the version is approved, at that day's prices. Before approval, step 4 says «بعد از تأیید بردینو معلوم می‌شود؛ پیش از فعال کردن آن را می‌بینی» rather than guessing. Personal games are free on the test stack, so the paid path (Zibal) was not exercised, by design: no real money.
- **Ineligible audience.** The invitation page is anonymous, so it cannot pre-check age or gender. A signed-in player outside the audience gets the server's own refusal when starting.
- **Capacity.** It is edited in «زمان‌بندی» (inside the shared availability form also used by business games), not in «مخاطب». The summary line sits with the field.
- **Gift vs puzzle.** Which template is which is a small map on the front (`builder/flow.ts`). A new template needs an entry. An unknown template is treated like a gift, so the skip switch is offered; the server still allows skipping only on question / multiple-choice stages of coin-free, board-free personal games.
- **Reveal stages.** «اولین دیدار» envelope stages are not offered as a new type. That template keeps its own focused editor.
- **Uploads.** A picture upload shows busy and failure, with text kept, but no percentage (the existing image field).
- **Stage QR codes.** A stage's printable QR exists only once the game is live (unchanged). The invitation QR exists from the first draft. They are labelled separately.
- **Uncertain create.** If the answer to «شخصی‌سازی» is lost, the newest draft of that template from the last 2 minutes is opened instead of creating another. No server change was needed.
- **Preview vs test.** The live preview shows what you are typing. «امتحان» first saves, then checks answers on the server against the saved draft. Both screens say so.
- **Keyboard on the player page.** After a correct answer, focus returns to the page instead of the next stage. This predates the redesign; noted, not changed.
- **Pre-existing «·».** Older full-editor text still uses «·» between numbers, which reads like the Persian zero «۰» («۳۰ روز» looked like «۳۰۰ روز»). All new text and the shared screens now use «،» or parentheses.
- **Review.** The Codex CLI is not signed in on this box, so the review was a self-review, not the usual second model.
- **Screenshots.** Taken in headless Chromium with emulated viewports: 390×844 (mobile flag), 1280×900 and 320×640. No real phone was used. Broken avatar pictures in the player header are the test stack's missing media.

## 7. Decisions I need from you

1. **Deploy.** This is a development build only. Shipping it needs the additive migration `missions.0010_checkin_skipped` on production, then the usual front + API deploy with rollback tags. Say when.
2. **Full guest play (later).** Today a run belongs to an account. Real guest play needs a run without a customer, which is a data model change (migration) plus a claim-on-sign-in step. Build it, or keep the invitation page as the guest experience?
3. **Fee estimate before review.** Add a read-only "estimated fee" to the game API (no model change), so step 4 can show a number before approval with «ممکن است تا تأیید تغییر کند»?
4. **Audience check on the invitation.** For signed-in players, add an `eligible` flag to the invitation endpoint, so an ineligible player sees why before pressing start? This is an API addition only.
5. **Template kind on the server.** Move gift/puzzle into the templates list (API addition), so a new template needs no front change?
6. **Replace the old «·» separators** across the rest of Game Master (wording only)?

---

## 8. Phase 1 of the Joygram-style flow (2026-12-12)

The owner liked joygram.io's creation flow. Phase 1 brings its shape to personal games: **pick → about them → photos → see it**. Sign-in, the Bordino review and the fee are unchanged; those are the open Phase 2 decisions.

### The flow
1. **«یک قالب انتخاب کن»** (`/pwa/gm/new`, `builder/QuickPicker.tsx`).
   - One button per personal template, plus «از صفر».
   - The chosen template's sample plays in a phone frame on the same screen (nothing is created).
   - One button: «همین را می‌خواهم».
   - کسب‌وکار / حرفه‌ای sit behind a link under it and are unchanged.
2. **«برای کیه؟»** (`/pwa/gm/new/for?template=…`, `builder/QuickMake.tsx`).
   - Questions about the person, not the game.
   - Common to every template: name, your name, occasion, relationship, tone. «عاشقانه» is offered only for «عشقم / همسرم».
   - Each template adds its own plain-words questions, e.g. «اولین بار کجا همدیگه رو دیدید؟» or «هدیه‌ش کجاست؟».
   - Answers are kept in the tab (sessionStorage) until the game is made.
3. **Photos (optional, up to 3).** The first is the invitation's picture; the others go next to the stages. Any phone format works; each is shrunk and sent as JPEG.
4. **«بساز و ببین»** makes the game and opens **«ببین دوستت چه می‌بیند»** (`/pwa/gm/games/<id>/preview`, `builder/FullPreview.tsx`).
   - Full screen, playable, with nothing recorded.
   - Answers are checked as the real game does (Arabic letters and extra spaces too).
   - It ends with «یه چیزی رو عوض کن» (the existing editor) or «بفرست» (the existing share step).

### The server writes the game
`apps/gamemaster/quick.py`:
- Holds one form per personal template (sent with `GET gm/templates/` as `form`).
- Holds the wording per occasion × tone.
- `POST gm/games/` takes `about` and `photos`.
- Missing or wrong answers come back as `about.<field>`, and nothing is created.
- Photos must be the creator's own uploads.
- «اولین دیدار» keeps the name in its choices (`to`), so its rebuild-on-save keeps it.
- «تولد معمایی» and «شاهد دوم» now have playable samples too.

Tests: `apps/gamemaster/tests_quick.py`, 6 of them. The gamemaster + missions suite: 156 OK.

### Browser checks
- `acceptance/gm-quick.mjs`: 17 checks, all passing on build gm9. It covers:
  - the picker and its live demo
  - errors and focus
  - romantic-for-partner-only
  - reload and Back
  - photos
  - one game from three taps
  - a server refusal returning to the questions
  - the envelopes template
  - desktop
  - 3 looks × light/dark × 390 and 320 px
  - the dashboard cards and sample page leading in
- The earlier 16 scenarios (`gm-accept.mjs`) still pass. T1, T2, T7-create and the scratch/life starts were updated to the new first step.

Screenshots: `shots/quick-*.jpg`.

### Still the same (Phase 2 decisions)
- Sign-in comes before creating.
- Free personal games still go through the one-minute review.
- Friends need an account to play.
- No AI writing: the texts are pre-written variants.

## 9. Phase 2: AI writing of the texts (2026-12-12)

The owner chose only this from Phase 2 («only AI if it is available, put its option»). Sign-in before making a game, the review and player accounts are unchanged.

### What the creator gets
- **Switch:** «برای کیه؟» has a «متن‌ها رو هوش مصنوعی بنویسه» switch, on by default.
  - It is offered only while the writer answers.
  - It covers birthday, «شاید ندونی…» and «شاهد دوم», not «اولین دیدار», because that game rewrites its texts on every save.
- **Preview:** the preview waits on «دارم متن‌ها رو برات می‌نویسم…», or shows our texts at once with «منتظر نمی‌مونم».
  - After the writing, a line says the AI wrote the texts and offers «یه نسخهٔ دیگه بنویس».
  - If the writing fails, a sentence says so and our pre-written texts stay.

### How it works
- **The game is never at risk.** The game is always made first with the pre-written texts. The background task `gamemaster_ai_write` then asks the writer.
- **Every text is checked.** `ai_writer.check()` keeps our text whenever the new one:
  - names an answer the player hasn't found yet,
  - drops the gift's place or the café and time,
  - is too long,
  - or has brackets or links.
- **Answers, options and hints are never touched.** A game changed meanwhile is left alone.

### Where the writer runs
The writer is `deploy/gm-writer/writer.py`, using Claude Haiku 5.5 on the dev box in France. Prod reaches it through the studio tunnel; setup is in `deploy/gm-writer/README.md`.

### Limits and off switch
- 10 writes per creator per day (`GM_AI_PER_DAY`).
- 300 writes a day in total (the writer's own cap).
- Turn it off with `GM_AI_WRITER` = off.

### Tests
- `apps/gamemaster/tests_ai.py`: 11 tests.
- `deploy/gm-writer/test_writer.py`: 5 tests, run against `fake_claude.py`.
- `acceptance/gm-ai.mjs`: 9 browser checks.
