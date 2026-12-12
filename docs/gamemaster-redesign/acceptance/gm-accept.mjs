// Game Master acceptance scenarios (brief §12). node gm-accept.mjs <scenario...>
import { browser, django, myGames, record, sleep } from './gmlib.mjs';

const scen = {};

// ── T1 entry points, T2 sample makes nothing / personalize makes exactly one, T7 (part) uncertain create ──
scen.entry = async () => {
  const b = await browser();
  await b.as('creator');
  // T1a dashboard: three creator types to start
  await b.go('/pwa/gm', 6000);
  const starts = await b.ev(`[...document.querySelectorAll('.gmb-hero a')].map(a=>a.getAttribute('href'))`);
  const order = await b.ev(`[...document.querySelectorAll('#main h2, #main h3')].map(h=>h.textContent.trim()).slice(0,8)`);
  console.log('dashboard starts', starts, order);
  // T1b direct template entry
  await b.go('/pwa/gm/new?template=maybe_you_dont_know', 6000);
  // (2026-12-12) step 1 is «یک قالب انتخاب کن»: the template's button is chosen and its demo plays
  await b.waitFor('.gmq-chips');
  const suggested = (await b.ev(`document.querySelector('.gmq-chip[aria-checked="true"]')?.textContent.trim()`))?.includes('شاید ندونی') ? 'maybe_you_dont_know' : null;
  const stepbar = await b.text('.gmq-count');
  await b.go('/pwa/gm/sample/maybe_you_dont_know', 5000);
  const sampleTitle = await b.text('h2');
  const t1 = starts?.length === 3 && ['personal', 'business', 'pro'].every((c) => starts.some((h) => h.includes('category=' + c))) && suggested === 'maybe_you_dont_know' && /نمونه/.test(await b.text('.env-banner') || '');
  record('T1', t1 ? 'Passed' : 'Failed', `dashboard start links ${JSON.stringify(starts)}; ?template=maybe_you_dont_know highlights «${suggested}»; step bar «${stepbar}»; sample opens «${sampleTitle}» with the sample banner`);

  // T2: play the whole question sample → no game; then personalize twice fast → one draft
  const before = (await myGames(b)).length;
  const sample = (await b.api('gm/templates/maybe_you_dont_know/sample/')).body.result.definition;
  await b.go('/pwa/gm/sample/maybe_you_dont_know', 5000);
  await b.click('.env button', sample.presentation?.start || 'شروع');
  await sleep(400);
  for (const s of sample.stages) {
    if (s.type === 'question') { await b.fill('.env-answer', s.answers[0]); await sleep(150); await b.click('.env button[type=submit]'); }
    else if (s.type === 'choice') { await b.click('.env-option', s.answers[0]); await sleep(150); await b.click('.env button[type=submit]'); }
    else await b.click('.env button', 'ادامه');
    await sleep(500);
  }
  const endText = await b.text('.env-note');
  const endPrompt = await b.text('.env-sample-end');
  const afterSample = (await myGames(b)).length;
  // the end screen's own «شخصی‌سازی این قالب», clicked three times in one go
  const clicked = await b.ev(`(()=>{const bs=[...document.querySelectorAll('.env-banner button')];const last=bs[bs.length-1];if(!last)return 'none';last.click();last.click();last.click();return bs.length})()`);
  await sleep(4000);
  const at = await b.path();
  const afterMake = await myGames(b);
  const made = afterMake.length - afterSample;
  // (2026-12-12) «همین را می‌خواهم» opens «برای کیه؟»: still nothing made (the game is made at «بساز»)
  record('T2', afterSample === before && made === 0 && at === '/pwa/gm/new/for?template=maybe_you_dont_know' ? 'Passed' : 'Failed',
    `games before ${before}, after playing all ${sample.stages.length} sample stages ${afterSample} (end «${(endText || '').slice(0, 60)}», prompt «${endPrompt}»); the sample's button clicked 3× (${clicked} buttons) → ${made} new games, opened ${at}`);

  // T7 (part): the create answer is lost after the server made the game → the list is read, that draft opens, no second one
  const n0 = (await myGames(b)).length;
  await b.go('/pwa/gm/new/for?template=birthday', 6000);
  for (const [id, v] of Object.entries({ to: 'سارا', place: 'کافه نادری', favorite: 'گل', gift: 'زیر بالش' })) await b.fill('#gmq-' + id, v);
  await b.click('.gmq-chip', 'دوست');
  await b.click('.gmq-go'); await sleep(900);
  await b.page.send('Fetch.enable', { patterns: [{ urlPattern: '*/api/v1/gm/games/', requestStage: 'Response' }] });
  let cut = 0;
  const h = (msg) => {
    if (msg.method !== 'Fetch.requestPaused') return;
    const { requestId, request } = msg.params;
    if (request.method === 'POST' && !cut) { cut++; void b.page.send('Fetch.failRequest', { requestId, errorReason: 'ConnectionReset' }); }
    else void b.page.send('Fetch.continueRequest', { requestId });
  };
  b.on(h);
  const r = await b.ev(`(()=>{const btn=document.querySelector('.gmq-go');btn.click();btn.click();return 'ok'})()`);
  await sleep(7000);
  b.off(h);
  await b.page.send('Fetch.disable');
  const at2 = await b.path();
  const games2 = await myGames(b);
  const newest = games2.filter((g) => g.template === 'birthday').sort((x, y) => y.create_time.localeCompare(x.create_time))[0];
  const ok7 = cut === 1 && games2.length - n0 === 1 && at2.includes(newest?.id);
  record('T7-create', ok7 ? 'Passed' : 'Failed', `create answer cut after the server made it (${cut} cut, click ${r}); games ${n0}→${games2.length}; opened ${at2} (newest birthday draft ${newest?.id})`);
  console.log('errors', b.errors);
  await b.close();
};

// ── T3 birthday without advanced settings → review; T6 errors lead to the field; T10 review/activate;
//    T11 same invitation before/after; T12 guest → sign-in → back, returning, finished; T14 ending first ──
const FIX = (id) => (/answers/.test(id) ? 'کافه نادری' : /coupon/.test(id) ? 'GIFT-1' : /title$/.test(id) ? 'تولدت مبارک سارا' : 'کتاب‌فروشی سر کوچه، طبقهٔ دوم');
scen.life = async () => {
  const c = await browser({ width: 1280, height: 900 });
  await c.as('creator');
  // (2026-12-12) the template's draft with its blanks, as before «برای کیه؟» (the editor is the same)
  await c.go('/pwa/gm', 3000);
  const made0 = (await c.api('gm/games/', 'POST', { category: 'personal', template: 'birthday' })).body.result.game.id;
  await c.go(`/pwa/gm/games/${made0}`, 6000);
  const gid = (await c.path()).match(/games\/([0-9a-f-]{36})/)?.[1];
  console.log('game', gid, await c.text('.gmb-steps [aria-current=step]'));
  await c.shot('life-personalize-fresh', true);
  // straight to step 4 without testing
  await c.click('.gmb-step', 'آماده‌سازی'); await sleep(3500);
  const firstProblems = await c.ev(`[...document.querySelectorAll('.gmb-problem')].map(b=>b.innerText.replace(/\\s+/g,' '))`);
  console.log('problems', firstProblems);
  await c.shot('life-share-fix', true);
  const jumps = [];
  let extrasOpened = 0;
  for (let i = 0; i < 14; i++) {
    const n = await c.count('.gmb-problem');
    if (!n) break;
    const label = (await c.text('.gmb-problem')) || '';
    await c.click('.gmb-problem'); await sleep(1300);
    const f = await c.focused();
    const inStage = await c.ev(`!!document.activeElement?.closest('.gmb-stage-open')`);
    jumps.push({ label: label.slice(0, 70), focused: f, inOpenStage: inStage });
    if (!/^gmf-/.test(f || '')) { console.log('NOT A FIELD', f); break; }
    await c.fillFocused(FIX(f)); await sleep(2600);
    extrasOpened += await c.count('.gmb-extra-toggle[aria-expanded=true]');
    await c.click('.gmb-step', 'آماده‌سازی'); await sleep(2500);
  }
  console.log('jumps', jumps);
  const left = await c.count('.gmb-problem');
  const ready = await c.text('#gmb-ready-h');
  record('T6', jumps.length && jumps.every((j) => /^gmf-/.test(j.focused || '')) && jumps.some((j) => j.inOpenStage) ? 'Passed' : 'Failed',
    `${jumps.length} clickable errors, each opened its place and focused the field: ${jumps.map((j) => `«${j.label.split(' ').slice(0, 4).join(' ')}…»→${j.focused}${j.inOpenStage ? ' (stage opened)' : ''}`).join('; ')}`);
  // submit (double click)
  await c.click('.gmb-status button', 'فرستادن برای بررسی', 2); await sleep(4000);
  const g1 = (await c.api(`gm/games/${gid}/`)).body?.result?.game;
  const versions = django(`from apps.gamemaster.models import GameVersion\nimport json\nprint('OUT='+json.dumps(list(GameVersion.objects.filter(game_id='${gid}').values_list('status',flat=True))))`);
  await c.shot('life-share-review', true);
  record('T3', !left && ready && g1?.status === 'submitted' && versions.length === 1 && extrasOpened === 0 ? 'Passed' : 'Failed',
    `birthday personalized from step 4 without a playthrough and without opening «تنظیمات بیشتر» (${extrasOpened} opened); ${firstProblems.length} template blanks fixed; double-clicked send → status ${g1?.status}, versions ${JSON.stringify(versions)}`);

  // T11 before activation: a separate session (player2)
  const sh = (await c.api(`gm/games/${gid}/share/`)).body.result;
  const token = sh.url.split('/').filter(Boolean).pop();
  const qrSame = django(`import segno, json\nprint('OUT='+json.dumps(segno.make(${JSON.stringify(sh.url)}, error='m').svg_inline(scale=8, border=2) == ${JSON.stringify(sh.svg)}))`);
  const p2 = await browser();
  await p2.as('player2');
  await p2.go('/pwa/play/' + token, 5000);
  const beforeAct = { about: (await p2.api(`missions/mysteries/invite/${token}/about/`)).body?.result?.invite?.state, page: await p2.text('.gmb-invite h2') };
  await p2.shot('life-invite-before');

  // T10 correction: the reviewer (seeded superuser) asks for a change; the creator sees the note, edits, sends again
  django(`from django.contrib.auth import get_user_model\nfrom apps.gamemaster import services\nfrom apps.gamemaster.models import GameVersion\nimport json\nr=get_user_model().objects.get(phone_number='9120000199')\nv=GameVersion.objects.get(game_id='${gid}', status='submitted')\nservices.review(r, v.pk, 'changes', 'لطفاً پیام پایانی را گرم‌تر بنویس.')\nprint('OUT=1')`);
  await c.go(`/pwa/gm/games/${gid}?step=share`, 5000);
  const changes = { h: await c.text('#gmb-changes-h'), note: await c.text('.gmb-status .rt-notice'), track: await c.text('.gmb-track [aria-current=step]') };
  await c.shot('life-share-changes', true);
  await c.click('.gmb-status button', 'شخصی‌سازی'); await sleep(1500);
  const backTo = await c.text('.gmb-steps [aria-current=step]');
  await c.fill('#gmf-completion_message', 'تولدت مبارک سارا! هدیه‌ات زیر بالش است. دوستت دارم.'); await sleep(2600);
  await c.click('.gmb-step', 'آماده‌سازی'); await sleep(2500);
  await c.click('.gmb-status button', 'فرستادن', 2); await sleep(4000);
  const resent = (await c.api(`gm/games/${gid}/`)).body?.result?.game?.status;
  console.log('changes', changes, backTo, resent);
  // T10: review → approved (the test stack's automatic review, its minute moved back) → activate twice
  django(`from apps.gamemaster.models import GameVersion\nfrom apps.gamemaster import services\nfrom django.utils import timezone\nfrom datetime import timedelta\nimport json\nGameVersion.objects.filter(game_id='${gid}', status='submitted').update(submitted_at=timezone.now()-timedelta(minutes=5))\nprint('OUT='+json.dumps(services.auto_approve_due()))`);
  await c.go(`/pwa/gm/games/${gid}?step=share`, 5000);
  const approvedH = await c.text('#gmb-approved-h');
  const summary = await c.ev(`[...document.querySelectorAll('.gmb-summary > div')].map(x=>x.innerText.replace(/\\n/g,': '))`);
  await c.shot('life-share-approved', true);
  const actBtn = await c.ev(`[...document.querySelectorAll('.gmb-status button')].map(b=>b.textContent.trim())`);
  console.log('approved', approvedH, actBtn, summary);
  await c.ev(`(()=>{const b=[...document.querySelectorAll('.gmb-status button')].find(x=>/فعال|انتشار/.test(x.textContent));b.click();b.click();})()`);
  await sleep(1500);
  // a confirm step, if the editor asks
  await c.ev(`(()=>{const b=[...document.querySelectorAll('.gmb-status button, [role=dialog] button')].find(x=>/^(بله|فعال|انتشار|تأیید)/.test(x.textContent.trim()));if(b){b.click();b.click()}})()`);
  await sleep(5000);
  await c.go(`/pwa/gm/games/${gid}?step=share`, 5000);
  const db = django(`from apps.gamemaster.models import Game\nfrom apps.missions.models import Mystery\nimport json\ng=Game.objects.get(pk='${gid}')\nprint('OUT='+json.dumps({'status':g.status,'mysteries':Mystery.objects.filter(source_version__game=g).count()}))`);
  const liveH = await c.text('#gmb-live-h');
  const sh2 = (await c.api(`gm/games/${gid}/share/`)).body.result;
  await c.shot('life-share-live', true);
  record('T10', changes.h && /گرم‌تر/.test(changes.note || '') && resent === 'submitted' && approvedH && db.status === 'published' && db.mysteries === 1 && liveH ? 'Passed' : 'Failed',
    `sent → «در حال بررسی»; reviewer asked for changes → «${changes.h}» with «${changes.note}» (track at «${changes.track}»), «برگرد به شخصی‌سازی» → «${backTo}», edited the ending and sent again → ${resent}; approved → «${approvedH}» with ${JSON.stringify(actBtn)}; summary ${JSON.stringify(summary)}; activate double-clicked → status ${db.status}, ${db.mysteries} compiled game(s); share step now «${liveH}». Fee: personal games are free on the test stack (no payment step).`);

  await p2.go('/pwa/play/' + token, 5000);
  const afterAct = { about: (await p2.api(`missions/mysteries/invite/${token}/about/`)).body?.result?.invite?.state, page: await p2.text('.gmb-invite h2'), button: await p2.text('.gmb-invite-go') };
  await p2.shot('life-invite-after');
  record('T11', beforeAct.about === 'not_published' && afterAct.about === 'open' && sh2.url === sh.url && qrSame === true ? 'Passed' : 'Failed',
    `player2 (own browser session): before activation ${beforeAct.about} «${beforeAct.page}», after ${afterAct.about} «${afterAct.page}» + «${afterAct.button}»; link unchanged ${sh2.url === sh.url} (${sh.url}); the QR encodes exactly that link ${qrSame}`);

  // T12 guest → sign-in → back to the same invitation → into the game
  const gst = await browser();
  await gst.as(null);
  await gst.go('/pwa/play/' + token, 5000);
  const guestSees = { title: await gst.text('.gmb-invite h2'), account: await gst.text('.gmb-invite-account'), answersLeak: await gst.ev(`document.body.innerText.includes('کافه نادری')`) };
  await gst.shot('life-invite-guest');
  await gst.click('.gmb-invite-go'); await sleep(2500);
  const atLogin = await gst.path();
  const remembered = await gst.ev(`localStorage.getItem('bd-pending-invite')`);
  // the sign-in itself (OTP) is replaced by storing the player's session, as the login page does
  const P = (await import('./gmlib.mjs')).T.player;
  await gst.ev(`localStorage.setItem('auth-storage', ${JSON.stringify(JSON.stringify({ state: { isLoggedIn: true, accessToken: P.access, refreshToken: P.refresh, userAlreadyExist: true }, version: 0 }))})`);
  await gst.go('/pwa/gameNet', 9000);
  const landed = await gst.path();
  const progress = await gst.text('.my-progress-text');
  const head = await gst.text('.my-current, .my-step.my-current .my-step-head, .my-steps .my-current');
  await gst.shot('life-player-first');
  // returning player: the invitation goes straight back in
  await gst.go('/pwa/play/' + token, 7000);
  const returning = await gst.path();
  record('T12', guestSees.account && !guestSees.answersLeak && /register/.test(atLogin) && remembered && /\/pwa\/earn\/mystery\//.test(landed) && /\/pwa\/earn\/mystery\//.test(returning) ? 'Passed (finished-player part under T14)' : 'Failed',
    `guest sees «${guestSees.title}» and «${(guestSees.account || '').slice(0, 90)}…», no answers on the page; «ورود و شروع بازی» → ${atLogin} (invite kept: ${!!remembered}); after sign-in → ${landed} («${progress}»); opening the invitation again → ${returning}`);

  // T14: play it through; the ending message first
  const stepHead = () => gst.text('.my-steps li.my-current .my-step-head b');
  const played = [];
  for (let i = 0; i < 6; i++) {
    const h = await stepHead();
    if (!h) break;
    played.push(h);
    if (await gst.exists('.my-steps li.my-current .my-answer input')) { await gst.fill('.my-steps li.my-current .my-answer input', 'کافه نادری'); await sleep(150); await gst.click('.my-steps li.my-current .my-answer button[type=submit]'); }
    else if (await gst.exists('.my-steps li.my-current .my-choice')) { await gst.click('.my-steps li.my-current .my-choice', 'گل'); await sleep(150); await gst.click('.my-steps li.my-current .my-go', 'ثبت'); }
    else await gst.click('.my-steps li.my-current .my-go');
    await sleep(2500);
  }
  const ending = await gst.ev(`(()=>{const e=document.querySelector('.my-ending');if(!e)return null;const t=e.querySelector('.my-ending-text');const a=e.querySelector('.my-ending-make');const steps=document.querySelector('.my-steps');return {text:t&&t.textContent,link:a&&a.getAttribute('href'),textBeforeLink:!!(t&&a&&(t.compareDocumentPosition(a)&Node.DOCUMENT_POSITION_FOLLOWING)),beforeSteps:!!(steps&&(e.compareDocumentPosition(steps)&Node.DOCUMENT_POSITION_FOLLOWING)),linkIsSecondary:a&&!a.classList.contains('bd-action')}})()`);
  await gst.shot('life-player-ending');
  await gst.shot('life-player-ending-full', true);
  await gst.go('/pwa/play/' + token, 7000);
  const finishedBack = { at: await gst.path(), ending: await gst.exists('.my-ending') };
  record('T14', ending?.text && ending.textBeforeLink && ending.beforeSteps && ending.linkIsSecondary && /^\/pwa\/gm\/new\?category=personal(&template=[a-z_]+)?$/.test(ending.link || '') ? 'Passed' : 'Failed',
    `played ${played.length} stages (${played.join(' / ')}); ending «${(ending?.text || '').slice(0, 60)}» shown first (before the step list ${ending?.beforeSteps}, before the link ${ending?.textBeforeLink}); «تو هم برای دوستت بساز» is a text link to ${ending?.link} — only the public template key, nothing of this game; a finished player opening the invitation again → ${finishedBack.at} (ending shown ${finishedBack.ending})`);
  console.log('errors', c.errors, p2.errors, gst.errors);
  for (const x of [c, p2, gst]) await x.close();
};

// ── T4 from scratch: all 8 stage types reachable; add / copy / move / delete keep identity and content ──
scen.scratch = async () => {
  const c = await browser({ width: 1280, height: 900 });
  await c.as('creator');
  await c.go('/pwa/gm/new?category=personal', 6000);
  await c.click('.gmq-chip', 'از صفر'); await sleep(300); await c.click('.gmq-go'); await sleep(5000);
  const gid = (await c.path()).match(/games\/([0-9a-f-]{36})/)?.[1];
  const quick = await c.ev(`[...document.querySelectorAll('.gmb-add > .gmb-add-grid .gmb-add-btn b')].map(b=>b.textContent)`);
  await c.click('.gmb-more'); await sleep(300);
  const moreT = await c.ev(`[...document.querySelectorAll('#gmb-more-types .gmb-add-btn b')].map(b=>b.textContent)`);
  // add one of each (the quick three, then the five others)
  for (let i = 0; i < 3; i++) { await c.ev(`document.querySelectorAll('.gmb-add > .gmb-add-grid .gmb-add-btn')[${i}].click()`); await sleep(400); }
  for (let i = 0; i < 5; i++) {
    if (!(await c.exists('#gmb-more-types'))) { await c.click('.gmb-more'); await sleep(250); }
    await c.ev(`document.querySelectorAll('#gmb-more-types .gmb-add-btn')[${i}].click()`); await sleep(400);
  }
  const typeOptions = await c.ev(`[...(document.querySelector('[id$="-type"]')?.options||[])].map(o=>o.value)`);
  await sleep(2500);
  const def0 = (await c.api(`gm/games/${gid}/`)).body.result.game.draft;
  const types0 = def0.stages.map((x) => x.type);
  // write something in stage 1's question, then copy stage 1, move the copy down, delete stage 3
  await c.ev(`document.querySelectorAll('.gmb-stage-toggle')[0].click()`); await sleep(400);
  const open0 = await c.ev(`document.querySelectorAll('.gmb-stage-toggle')[0].getAttribute('aria-expanded')`);
  await c.fill('#gmf-stages-0-question', 'رنگ مورد علاقه‌ام؟'); await c.fill('#gmf-stages-0-answers', 'آبی'); await sleep(300);
  await c.click('.gmb-stage-open .gmb-stage-tools button', 'کپی'); await sleep(600);
  const afterCopyOpen = await c.ev(`[...document.querySelectorAll('.gmb-stage')].findIndex(x=>x.classList.contains('gmb-stage-open'))`);
  await c.click('.gmb-stage-open .gmb-stage-tools button', 'پایین‌تر'); await sleep(600);
  const afterMoveOpen = await c.ev(`[...document.querySelectorAll('.gmb-stage')].findIndex(x=>x.classList.contains('gmb-stage-open'))`);
  const focusAfterMove = await c.focused();
  // delete stage 4 (asks first)
  await c.ev(`document.querySelectorAll('.gmb-stage-toggle')[3].click()`); await sleep(400);
  await c.click('.gmb-stage-open .gmb-stage-tools button', 'حذف'); await sleep(300);
  const asked = await c.text('.gmb-confirm');
  await c.click('.gmb-confirm button', 'حذف'); await sleep(3000);
  const def1 = (await c.api(`gm/games/${gid}/`)).body.result.game.draft;
  const ids = def1.stages.map((x) => x.id);
  const st = def1.stages;
  const ok = quick.length === 3 && moreT.length === 5 && types0.length === 8 && new Set(types0).size === 8 &&
    st[0].question === 'رنگ مورد علاقه‌ام؟' && st[2].question === 'رنگ مورد علاقه‌ام؟' && st[2].id !== st[0].id && new Set(ids).size === ids.length && st.length === 8 && asked;
  await c.shot('scratch-eight', true);
  record('T4', ok ? 'Passed' : 'Failed',
    `quick: ${quick.join('، ')}; «انواع دیگر»: ${moreT.join('، ')}; added all → saved types ${types0.join(',')}; type list offers ${typeOptions.join(',')}; copy of stage 1 got its own id (${st[0].id.slice(0, 8)} vs ${st[2]?.id.slice(0, 8)}) and the same question/answers, selected after copy #${afterCopyOpen + 1}, after move #${afterMoveOpen + 1} (focus ${focusAfterMove}); delete asked «${asked}» → ${st.length} stages, ids unique ${new Set(ids).size === ids.length}`);
  console.log('errors', c.errors);
  await c.close();
  return gid;
};

// ── T5 phone: edit, open «نمای مخاطب», close, continue: text, place and focus kept ──
scen.mobile = async () => {
  const c = await browser({ width: 390, height: 844 });
  await c.as('creator');
  const games = await (async () => { await c.go('/pwa/gm', 3000); return myGames(c); })();
  const g = games.find((x) => x.category === 'personal' && x.status === 'draft' && x.template === 'birthday');
  await c.go(`/pwa/gm/games/${g.id}?step=personalize`, 6000);
  await c.ev(`document.getElementById('gmf-story').scrollIntoView({block:'center'})`);
  await c.ev(`document.getElementById('gmf-story').focus()`);
  await c.fill('#gmf-story', 'سارا جان، این بازی را برای تولدت ساختم. هر مرحله یک خاطره است.');
  await sleep(300);
  const y0 = await c.ev('Math.round(scrollY)');
  await c.click('.gmb-preview-fab'); await sleep(800);
  const dialog = await c.ev(`(()=>{const d=document.querySelector('[role=dialog]');return d?{label:d.getAttribute('aria-label')||d.getAttribute('aria-labelledby'),story:d.innerText.includes('هر مرحله یک خاطره')}:null})()`);
  const focusIn = await c.focused();
  await c.shot('mobile-preview-open');
  await c.key('Escape', 'Escape', 27); await sleep(600);
  const y1 = await c.ev('Math.round(scrollY)');
  const focusBack = await c.focused();
  const value = await c.ev(`document.getElementById('gmf-story').value`);
  // and once more, closed with its button
  await c.click('.gmb-preview-fab'); await sleep(600);
  await c.click('.gmb-sheet-close'); await sleep(600);
  const y2 = await c.ev('Math.round(scrollY)');
  await c.ev(`document.getElementById('gmf-story').focus()`);
  await c.fill('#gmf-story', value + ' ادامه‌اش را بعداً می‌نویسم.'); await sleep(2600);
  const saved = (await c.api(`gm/games/${g.id}/`)).body.result.game.draft.story;
  await c.shot('mobile-personalize');
  record('T5', dialog?.story && value.includes('هر مرحله یک خاطره') && Math.abs(y1 - y0) < 4 && Math.abs(y2 - y0) < 4 && focusBack === 'gmf-story' && saved.endsWith('بعداً می‌نویسم.') ? 'Passed' : 'Failed',
    `390×844 phone emulation: preview dialog (${JSON.stringify(dialog)}) shows the new story; focus inside «${focusIn}»; Escape → scroll ${y0}→${y1}, focus back on «${focusBack}»; «بستن» → scroll ${y2}; text kept and the continued text saved («…${saved.slice(-25)}»)`);
  console.log('errors', c.errors);
  await c.close();
};

// ── T7 saves: failed save keeps text + retry; a slow save does not overwrite newer typing; failed upload keeps text ──
scen.saves = async () => {
  const c = await browser({ width: 1280, height: 900 });
  await c.as('creator');
  await c.go('/pwa/gm', 3000);
  const g = (await myGames(c)).find((x) => x.category === 'personal' && x.status === 'draft');
  await c.go(`/pwa/gm/games/${g.id}?step=personalize`, 6000);
  const url = `*/api/v1/gm/games/${g.id}/`;
  // 1) the save fails (connection lost)
  await c.page.send('Fetch.enable', { patterns: [{ urlPattern: url, requestStage: 'Request' }, { urlPattern: '*/api/v1/gm/uploads/*', requestStage: 'Request' }] });
  let mode = 'fail'; const held = [];
  const h = (msg) => {
    if (msg.method !== 'Fetch.requestPaused') return;
    const { requestId, request } = msg.params;
    if (request.method === 'GET') return void c.page.send('Fetch.continueRequest', { requestId });
    if (mode === 'fail') return void c.page.send('Fetch.failRequest', { requestId, errorReason: 'InternetDisconnected' });
    if (mode === 'hold') { held.push(requestId); return; }
    void c.page.send('Fetch.continueRequest', { requestId });
  };
  c.on(h);
  await c.fill('#gmf-title', 'عنوان در حالت آفلاین'); await sleep(300);
  const pendingText = await c.text('.gm-save');
  await sleep(2500);
  const failedText = await c.text('.gm-save');
  const retry = await c.text('.gmb-save-failed, [role=alert]');
  const kept1 = await c.ev(`document.getElementById('gmf-title').value`);
  await c.shot('saves-failed');
  // 2) back online: retry
  mode = 'pass';
  const r1 = await c.click('button', 'دوباره');
  await sleep(2500);
  const afterRetry = await c.text('.gm-save');
  const server1 = (await c.api(`gm/games/${g.id}/`)).body.result.game.draft.title;
  // 3) a slow save: typing goes on while the first save is held; the late answer must not undo it
  mode = 'hold';
  await c.fill('#gmf-title', 'نسخهٔ اول'); await sleep(1700);
  await c.fill('#gmf-title', 'نسخهٔ دوم که بعداً تایپ شد'); await sleep(400);
  mode = 'pass';
  for (const id of held.splice(0)) await c.page.send('Fetch.continueRequest', { requestId: id });
  await sleep(4000);
  const field3 = await c.ev(`document.getElementById('gmf-title').value`);
  const server3 = (await c.api(`gm/games/${g.id}/`)).body.result.game.draft.title;
  // 4) a failed picture upload keeps the text around it
  mode = 'fail';
  await c.fill('#gmf-summary', 'خلاصه‌ای که نباید گم شود'); await sleep(2000);
  mode = 'pass'; await sleep(2000);
  mode = 'fail';
  // the picture field of a text/image stage
  await c.ev(`(()=>{const t=[...document.querySelectorAll('.gmb-stage-toggle')].find(b=>b.closest('.gmb-stage')&&b.closest('.gmb-stage').querySelector('svg')&&/پیام|متن|تصویر/.test(b.textContent));if(t&&t.getAttribute('aria-expanded')!=='true')t.click()})()`);
  await sleep(500);
  const upl = await c.ev(`(async()=>{const inp=document.querySelector('.gmb-stage-open input[type=file]')||document.querySelector('input[type=file]');if(!inp)return 'no file input';const png=Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='),c=>c.charCodeAt(0));const dt=new DataTransfer();dt.items.add(new File([png],'a.png',{type:'image/png'}));inp.files=dt.files;inp.dispatchEvent(new Event('change',{bubbles:true}));return 'sent'})()`);
  await sleep(3000);
  const uploadMsg = await c.ev(`[...document.querySelectorAll('[role=alert], .bd-notice, .gm-field-problem')].map(x=>x.textContent.trim()).filter(Boolean).slice(0,3)`);
  const kept4 = await c.ev(`document.getElementById('gmf-summary').value`);
  c.off(h); await c.page.send('Fetch.disable');
  const ok = /ذخیره‌نشده|در حال ذخیره/.test(pendingText || '') && /ذخیره نشد/.test(failedText || '') && kept1 === 'عنوان در حالت آفلاین' && server1 === 'عنوان در حالت آفلاین' && field3 === 'نسخهٔ دوم که بعداً تایپ شد' && server3 === field3 && kept4 === 'خلاصه‌ای که نباید گم شود';
  record('T7-saves', ok ? 'Passed' : 'Failed',
    `typing → «${pendingText}»; connection cut → «${failedText}» (retry: ${r1}), field kept «${kept1}»; back online + retry → «${afterRetry}», server has «${server1}»; first save held while typing more, then released → field «${field3}», server «${server3}»; upload with the connection cut (${upl}) → ${JSON.stringify(uploadMsg)}, summary kept «${kept4}»`);
  console.log('errors', c.errors);
  await c.close();
};

// ── T8 creator test, reveal, test-skip: nothing real recorded ──
scen.testmode = async () => {
  const c = await browser({ width: 1280, height: 900 });
  await c.as('creator');
  await c.go('/pwa/gm', 3000);
  const g = (await myGames(c)).find((x) => x.category === 'personal' && x.status === 'published' && x.template === 'birthday');
  const count = () => django(`from apps.missions.models import MysteryCheckin, MysteryRun\nfrom apps.wallet.models.transactions.activity import ActivityTransaction\nimport json\nprint('OUT='+json.dumps({'checkins':MysteryCheckin.objects.count(),'runs':MysteryRun.objects.count(),'tx':ActivityTransaction.objects.count()}))`);
  const before = count();
  const analytics0 = (await c.api(`gm/games/${g.id}/analytics/`)).body;
  await c.go(`/pwa/gm/games/${g.id}?step=share`, 6000);
  await c.click('.gmb-step', 'امتحان'); await sleep(2500);
  await c.click('.gmb-test button', 'شروع'); await sleep(800);
  const seen = [];
  for (let i = 0; i < 6; i++) {
    const h = await c.text('.gmb-play h2');
    if (!h || (await c.exists('.gmb-play-end'))) break;
    seen.push(h);
    if (await c.exists('.gmb-creator-tools')) {
      const rev = await c.click('.gmb-creator-tools button', 'نشان دادن جواب'); await sleep(300);
      const ans = await c.text('.gmb-answer');
      if (i === 0) seen.push('answer shown: ' + ans);
      if (i === 0 && rev === 'ok') await c.shot('test-reveal', true);
      await c.click('.gmb-creator-tools button', 'رد شدن'); await sleep(700);
    } else break;
  }
  const end = await c.text('.gmb-play-end');
  await c.shot('test-end', true);
  const after = count();
  const analytics1 = (await c.api(`gm/games/${g.id}/analytics/`)).body;
  // the player's view of the same game has no creator tools and no answers
  const P = await browser(); await P.as('player2');
  const mid = django(`from apps.missions.models import Mystery\nimport json\nm=Mystery.objects.filter(source_version__game_id='${g.id}').first()\nprint('OUT='+json.dumps(str(m.pk)))`);
  const view = (await P.api(`missions/mysteries/${mid}/`)).body;
  const leaks = JSON.stringify(view).includes('کافه نادری');
  record('T8', JSON.stringify(before) === JSON.stringify(after) && JSON.stringify(analytics0) === JSON.stringify(analytics1) && !leaks && end ? 'Passed' : 'Failed',
    `tested the live birthday game from the start with «نشان دادن جواب» and «رد شدن (امتحانی)» on every stage (${seen.join(' / ')}); ending «${(end || '').slice(0, 50)}»; check-ins/runs/coin transactions ${JSON.stringify(before)} → ${JSON.stringify(after)}; analytics unchanged ${JSON.stringify(analytics0) === JSON.stringify(analytics1)}; a player's view of the game carries no answer (${!leaks})`);
  console.log('errors', c.errors);
  await c.close(); await P.close();
};

// ── T9 an old game with advanced settings: one text edit keeps everything else ──
scen.legacy = async () => {
  const made = django(`
import json
from django.contrib.auth import get_user_model
from apps.gamemaster import services
from apps.gamemaster.models import Game
u = get_user_model().objects.get(phone_number='9120000101')
g = services.create_game(u, 'personal')
d = dict(g.draft)
d.update({'title':'بازی قدیمی','summary':'خلاصه','story':'داستان قدیمی','completion_message':'پایان قدیمی','presenter':'علی',
  'audience':{'age_min':18,'age_max':40,'gender':'F'},'capacity':12,'hint_penalty':2,'finish_points':0,'budget_points':0,
  'leaderboard':{'preset':'speed'},
  'availability':{**(d.get('availability') or {}),'expiry':'duration','duration_value':3,'duration_unit':'days','after':'finish','grace_hours':24},
  'stages':[{'id':'old-1','type':'question','title':'عنوان داخلی','text':'سرنخ جدا','question':'سؤال جدا','answers':['الف','ب'],'hints':['راهنما'],'points':0,'time_limit_minutes':15,'check_location':True,'lat':35.7,'lng':51.4,'radius_m':80,'place':{'name':'میدان','address':'خیابان'}},
            {'id':'old-2','type':'location','title':'برو آنجا','text':'به میدان برو','lat':35.71,'lng':51.41,'radius_m':60,'place':{'name':'پارک','address':''},'points':0}]})
services.save_draft(u, g.pk, d)
print('OUT='+json.dumps(str(g.pk)))`);
  const c = await browser({ width: 1280, height: 900 });
  await c.as('creator');
  await c.go(`/pwa/gm/games/${made}`, 6000);
  const before = (await c.api(`gm/games/${made}/`)).body.result.game.draft;
  const summaries = await c.ev(`[...document.querySelectorAll('.gmb-extra-toggle')].map(b=>b.innerText.replace(/\\s+/g,' '))`);
  await c.fill('#gmf-title', 'بازی قدیمی (ویرایش‌شده)'); await sleep(3000);
  const after = (await c.api(`gm/games/${made}/`)).body.result.game.draft;
  const diff = Object.keys({ ...before, ...after }).filter((k) => JSON.stringify(before[k]) !== JSON.stringify(after[k]));
  await c.shot('legacy-summaries', true);
  record('T9', diff.length === 1 && diff[0] === 'title' ? 'Passed' : 'Failed',
    `old personal game with audience, capacity, leaderboard, end + grace, a location-checked question with separate title/clue/question and a phone-location stage; folded sections say ${JSON.stringify(summaries)}; after editing the title only «${diff.join(', ')}» changed on the server`);
  console.log('errors', c.errors);
  await c.close();
};

// ── T13 skip after hint: only when allowed and after a hint; puzzles / old games keep their rules ──
scen.skip = async () => {
  const mk = (flag, stageType) => django(`
import json
from django.contrib.auth import get_user_model
from django.utils import timezone
from datetime import timedelta
from apps.gamemaster import services
from apps.gamemaster.models import GameVersion
u = get_user_model().objects.get(phone_number='9120000101')
g = services.create_game(u, 'personal')
d = dict(g.draft)
d.update({'title':'هدیهٔ ${flag ? 'با' : 'بی'} رد شدن ${stageType}','story':'یک هدیه','completion_message':'دوستت دارم','skip_after_hint':${flag ? 'True' : 'False'},
  'stages':[{'id':'s1','type':'${stageType}','title':'اول','text':'','question':'رنگ؟','answers':['آبی'],'hints':['رنگ آسمان'],'points':0},
            {'id':'s2','type':'media','title':'دوم','text':'پیام','points':0}]})
services.save_draft(u, g.pk, d)
services.submit(u, g.pk)
GameVersion.objects.filter(game=g, status='submitted').update(submitted_at=timezone.now()-timedelta(minutes=5))
services.auto_approve_due()
services.publish(u, g.pk)
g.refresh_from_db()
print('OUT='+json.dumps({'game':str(g.pk),'token':g.invite_token}))`);
  // fresh games each run (a player who already skipped has nothing left to skip): the previous ones are archived
  django(`from django.contrib.auth import get_user_model\nfrom apps.gamemaster import services\nfrom apps.gamemaster.models import Game\nu=get_user_model().objects.get(phone_number='9120000101')\nfor g in Game.objects.filter(owner__user=u, draft__title__startswith='هدیهٔ').exclude(status='archived'):\n    services.archive(u, g.pk)\nprint('OUT=1')`);
  const gift = mk(true, 'question');
  const puzzle = mk(true, 'puzzle');
  const old = mk(false, 'question');
  const P = await browser(); await P.as('player2');
  const look = async (x, name) => {
    await P.go('/pwa/play/' + x.token, 1500);
    await P.waitFor('.gmb-invite-go, .my-hint-button', 12000);
    if (await P.exists('.gmb-invite-go')) await P.click('.gmb-invite-go');
    const got = await P.waitFor('.my-hint-button', 12000);
    console.log('look', name, x.token, got, await P.path(), (await P.text('#main'))?.slice(0, 160));
    const r = { beforeHint: await P.exists('.my-skip'), note: await P.text('.my-skip-note') };
    await P.click('.my-hint-button'); await P.waitFor('.my-hint-ask button', 3000);
    await P.click('.my-hint-ask button', ''); await P.waitFor('.my-hint', 6000); await sleep(600);
    r.hint = await P.text('.my-hint');
    r.afterHint = await P.exists('.my-skip');
    if (name === 'gift') await P.shot('skip-after-hint');
    if (r.afterHint) {
      await P.click('.my-skip'); await sleep(300);
      await P.click('.my-hint-ask button', 'رد شو'); await sleep(2500);
      r.marked = await P.text('.my-skipped');
      r.now = await P.text('.my-steps li.my-current .my-step-head b');
      await P.shot('skip-marked');
    }
    return r;
  };
  const a = await look(gift, 'gift'), b2 = await look(puzzle, 'puzzle'), o = await look(old, 'old');
  const db = django(`from apps.missions.models import MysteryCheckin\nimport json\nc=MysteryCheckin.objects.filter(step__mystery__source_version__game_id='${gift.game}').values('skipped','points')\nprint('OUT='+json.dumps(list(c)))`);
  record('T13', !a.beforeHint && a.afterHint && a.marked && !b2.afterHint && !o.afterHint && db[0]?.skipped === true && db[0]?.points === 0 ? 'Passed' : 'Failed',
    `gift with «رد شدن بعد از راهنما»: no skip before the hint (note «${a.note}»), after «${(a.hint || '').slice(0, 30)}» the skip shows → stage marked «${a.marked}», now at «${a.now}», server check-in ${JSON.stringify(db)}; puzzle stage in a game with the switch on: skip after hint ${b2.afterHint}; game without the switch: skip after hint ${o.afterHint}`);
  console.log('errors', P.errors);
  await P.close();
};

// ── T16 business, professional and the full editor still work through their entries ──
scen.others = async () => {
  const c = await browser({ width: 1280, height: 900 });
  await c.as('creator');
  const out = {};
  for (const cat of ['business', 'pro']) {
    await c.go(`/pwa/gm/new?category=${cat}`, 6000);
    out[cat] = { stepbar: await c.exists('.gmb-steps'), cards: await c.count('#main .bd-step, #main .gm-template'), h: await c.text('#main h2') };
  }
  await c.go('/pwa/gm/games', 5000);
  out.list = await c.count('#main a[href*="/pwa/gm/games/"]');
  const games = await myGames(c);
  const biz = games.find((g) => g.category !== 'personal');
  if (biz) {
    await c.go(`/pwa/gm/games/${biz.id}`, 6000);
    out.biz = { stepbar: await c.exists('.gmb-steps'), sections: await c.count('.gm-section, .bd-panel'), title: await c.text('#main h2') };
    await c.shot('others-business-editor');
  }
  const pers = games.find((g) => g.category === 'personal' && g.status === 'published');
  await c.go(`/pwa/gm/games/${pers.id}?view=full`, 6000);
  out.full = { stepbar: await c.exists('.gmb-steps'), back: await c.text('a[href*="step"], a[href$="' + pers.id + '"]') };
  out.analytics = (await c.api(`gm/games/${pers.id}/analytics/`)).status;
  out.responses = (await c.api(`gm/games/${pers.id}/responses/`)).status;
  out.board = (await c.api(`gm/games/${pers.id}/leaderboard/`)).status;
  record('T16', !out.business.stepbar && !out.pro.stepbar && out.list > 0 && (!biz || !out.biz.stepbar) && !out.full.stepbar && out.analytics === 200 && out.responses === 200 ? 'Passed' : 'Failed', JSON.stringify(out));
  console.log('errors', c.errors);
  await c.close();
};

// ── T15 every look × phone/desktop: forms, cards, focus, errors, previews, invitation; 320 px; a keyboard flow ──
scen.looks = async () => {
  const ids = django(`from apps.gamemaster.models import Game\nimport json\nb=Game.objects.filter(owner__user__phone_number='9120000101',category='personal')\nlive=b.filter(status='published',template='birthday').order_by('-create_time').first()\ndraft=b.filter(status='draft',template='birthday').order_by('-create_time').first()\nprint('OUT='+json.dumps({'live':str(live.pk),'token':live.invite_token,'draft':str(draft.pk)}))`);
  const notes = [];
  const screens = [
    ['dashboard', 'creator', '/pwa/gm'],
    ['choose', 'creator', '/pwa/gm/new?category=personal'],
    ['personalize', 'creator', `/pwa/gm/games/${ids.draft}?step=personalize`],
    ['test', 'creator', `/pwa/gm/games/${ids.draft}?step=share`, async (b) => { await b.click('.gmb-step', 'امتحان'); await sleep(2500); await b.click('.gmb-test button', 'شروع'); await sleep(900); }],
    ['share-fix', 'creator', `/pwa/gm/games/${ids.draft}?step=share`],
    ['share-live', 'creator', `/pwa/gm/games/${ids.live}?step=share`],
    ['invite-guest', null, `/pwa/play/${ids.token}`],
    ['player', 'player', `/pwa/play/${ids.token}`],
  ];
  for (const [w, h, tag] of [[390, 844, 'phone'], [1280, 900, 'desktop']]) {
    const b = await browser({ width: w, height: h });
    for (const look of ['neu', 'brutal', 'neon']) {
      for (const [name, who, path, extra] of screens) {
        await b.as(who, look);
        await b.go(path, 5500);
        if (extra) await extra(b);
        const m = await b.ev(`(()=>{const r=document.querySelector('.bd-product, .bd-app, article');return {look:[...document.querySelectorAll('[class*="st-"]')].map(e=>[...e.classList].find(c=>/^st-(neu|brutal|neon)$/.test(c))).find(Boolean)||null, overflow:document.documentElement.scrollWidth-innerWidth, h1:(document.querySelector('#main h2')||{}).textContent}})()`);
        if (m.look !== 'st-' + look) notes.push(`${tag}/${look}/${name}: look class ${m.look}`);
        if (m.overflow > 1) notes.push(`${tag}/${look}/${name}: ${m.overflow}px sideways overflow`);
        await b.shot(`look-${tag}-${look}-${name}`, tag === 'phone');
      }
      // the mobile preview sheet in each look
      if (tag === 'phone') {
        await b.as('creator', look); await b.go(`/pwa/gm/games/${ids.draft}?step=personalize`, 5500);
        await b.click('.gmb-preview-fab'); await sleep(700); await b.shot(`look-phone-${look}-preview-sheet`);
      }
      // focus is visible: the outline on a focused stage toggle
      await b.as('creator', look); await b.go(`/pwa/gm/games/${ids.draft}?step=personalize`, 5500);
      const ring = await b.ev(`(()=>{const t=document.querySelector('.gmb-stage-toggle');t.focus({focusVisible:true});const cs=getComputedStyle(t);return cs.outlineStyle+' '+cs.outlineWidth})()`);
      if (/none|0px/.test(ring)) notes.push(`${tag}/${look}: focus ring on a stage toggle is «${ring}»`);
    }
    console.log('errors', tag, b.errors);
    if (b.errors.length) notes.push(`${tag}: page errors ${b.errors.length}`);
    await b.close();
  }
  // 320 px
  const n = await browser({ width: 320, height: 640 });
  for (const [name, who, path] of screens.filter((x) => !x[3])) {
    await n.as(who, 'brutal'); await n.go(path, 5000);
    const o = await n.ev('document.documentElement.scrollWidth-innerWidth');
    if (o > 1) notes.push(`320px/${name}: ${o}px sideways overflow`);
    await n.shot(`narrow-320-${name}`, true);
  }
  await n.close();
  // keyboard only: player2 opens the invitation, starts with Tab + Enter, answers stage 1 with the keyboard
  const k = await browser({ width: 390, height: 844 });
  await k.as('player2', 'neon');
  await k.go(`/pwa/play/${ids.token}`, 5500);
  let reached = false;
  for (let i = 0; i < 40 && !reached; i++) { await k.key('Tab', 'Tab', 9); await sleep(80); reached = await k.ev(`document.activeElement?.classList.contains('gmb-invite-go')`); }
  const tabs1 = reached;
  await k.key('Enter', 'Enter', 13);
  await k.waitFor('.my-answer input', 12000);
  let onInput = false;
  for (let i = 0; i < 60 && !onInput; i++) { await k.key('Tab', 'Tab', 9); await sleep(60); onInput = await k.ev(`document.activeElement?.matches('.my-answer input')`); }
  if (onInput) { await k.page.send('Input.insertText', { text: 'کافه نادری' }); await k.key('Enter', 'Enter', 13); await sleep(2500); }
  const kbAt = await k.text('.my-steps li.my-current .my-step-head b');
  const ringNow = await k.ev(`getComputedStyle(document.activeElement).outlineStyle`);
  await k.shot('keyboard-player');
  await k.close();
  const kb = tabs1 && onInput && /مرحلهٔ ۲/.test(kbAt || '');
  record('T15', !notes.length && kb ? 'Passed' : notes.length ? 'Failed' : 'Failed',
    `8 screens × 3 looks × phone (390×844, emulated) + desktop (1280×900) shot under shots/look-*; preview sheet in each look; 320 px pass on 7 screens; keyboard only: Tab reached «شروع بازی» ${tabs1}, Enter started it, Tab reached the answer ${onInput}, typed + Enter → now «${kbAt}» (focus outline «${ringNow}»). Problems: ${notes.length ? notes.join(' | ') : 'none'}`);
};

const which = process.argv.slice(2);
for (const w of which) {
  try { await scen[w](); } catch (e) { console.error(w, 'CRASH', e); record('crash-' + w, 'Failed', String(e).slice(0, 300)); }
}
process.exit(0);
