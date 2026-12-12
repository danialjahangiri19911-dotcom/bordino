// «برای کیه؟» flow (2026-12-12): pick with a live demo → questions → photos → full-screen preview.
import { browser, django, sleep } from './gmlib.mjs';

const out = [];
const ok = (name, cond, detail = '') => { out.push(`${cond ? 'PASS' : 'FAIL'} ${name}${detail ? ' :: ' + String(detail).slice(0, 400) : ''}`); console.log(out.at(-1)); };
const only = process.argv[2] ? process.argv[2].split(',') : null;
const run = (k) => !only || only.includes(k);

// fresh: the creator's open games archived (the open-games cap is 10)
django(`from django.contrib.auth import get_user_model\nfrom apps.gamemaster import services\nfrom apps.gamemaster.models import Game\nu=get_user_model().objects.get(phone_number='9120000101')\nn=0\nfor g in Game.objects.filter(owner__user=u).exclude(status='archived'):\n    services.archive(u, g.pk); n+=1\nprint('OUT='+str(n))`);
const games = (template) => django(`from apps.gamemaster.models import Game\nimport json\nprint('OUT='+json.dumps([{'id':str(g.pk),'d':g.draft} for g in Game.objects.filter(owner__user__phone_number='9120000101', template='${template}').exclude(status='archived').order_by('-create_time')]))`);

const b = await browser();
const overflow = () => b.ev('document.documentElement.scrollWidth - window.innerWidth');
const chip = (label) => b.click('.gmq-chip', label);
const checked = (sel = '.gmq-chip') => b.ev(`[...document.querySelectorAll('${sel}[aria-checked="true"]')].map(x=>x.textContent.trim()).join('|')`);
const photo = (hue) => b.ev(`(async()=>{const c=document.createElement('canvas');c.width=900;c.height=700;const x=c.getContext('2d');const g=x.createLinearGradient(0,0,900,700);g.addColorStop(0,'hsl(${hue},70%,60%)');g.addColorStop(1,'hsl(${hue + 60},70%,40%)');x.fillStyle=g;x.fillRect(0,0,900,700);x.fillStyle='#fff';x.font='120px sans-serif';x.fillText('♥',380,400);const blob=await new Promise(r=>c.toBlob(r,'image/jpeg',.9));const inp=document.querySelector('.gmq-photos input[type=file]');const dt=new DataTransfer();dt.items.add(new File([blob],'p${hue}.jpg',{type:'image/jpeg'}));inp.files=dt.files;inp.dispatchEvent(new Event('change',{bubbles:true}));return 'sent'})()`);
const fillQuick = async (vals) => { for (const [id, v] of Object.entries(vals)) await b.fill('#gmq-' + id, v); };

await b.as('creator');

if (run('Q1')) {
  await b.go('/pwa/gm/new', 6000);
  await b.waitFor('.gmq-chips');
  const chips = await b.count('.gmq-chip');
  const first = await checked();
  await b.waitFor('.gmq-phone-screen .env-card', 8000);
  const demo1 = await b.text('.gmq-phone-screen');
  await chip('شاید ندونی');
  await sleep(2500);
  const path = await b.path();
  const demo2 = await b.text('.gmq-phone-screen h2');
  await b.click('.gmq-phone-screen .env-go');
  await sleep(600);
  const q = await b.text('.gmq-phone-screen .env-question');
  await b.shot('q1-picker-phone');
  ok('Q1 picker: chips, live demo, one button', chips === 5 && first && demo1 && path.includes('template=maybe_you_dont_know') && /شاید ندونی/.test(demo2) && /اولین جایی/.test(q || '') && (await b.count('.gmq-go')) === 1,
    `chips=${chips} first=${first} path=${path} demoTitle=${demo2} q=${q} overflow=${await overflow()}`);
  await b.click('.gmq-other');
  await sleep(800);
  const cats = await b.count('.gmb-kinds .gm-choice');
  await b.click('.gmb-kinds .gm-choice', 'شخصی');
  await sleep(1200);
  ok('Q1 other kinds behind a link, back to personal', cats === 3 && (await b.exists('.gmq-chips')), `categories=${cats}`);
}

if (run('Q2')) {
  await b.go('/pwa/gm/new?template=maybe_you_dont_know', 6000);
  await b.click('.gmq-go');
  await sleep(4000);
  const path = await b.path();
  const count = await b.text('.gmq-count');
  await b.click('.gmq-go');
  await sleep(500);
  const errs = await b.count('.gmq-error');
  const focus = await b.focused();
  ok('Q2 «همین را می‌خواهم» → questions; empty «بعدی» names what is missing', path.startsWith('/pwa/gm/new/for?template=maybe_you_dont_know') && /۲ از ۳/.test(count) && errs >= 4 && focus === 'gmq-to', `path=${path} count=${count} errors=${errs} focus=${focus}`);
  await b.shot('q2-errors');
}

if (run('Q3')) {
  await fillQuick({ to: 'سارا', from: 'علی' });
  await chip('سالگرد'); await chip('عشقم'); await sleep(200);
  const romantic1 = await b.count('.gmq-chip:not([hidden])') && (await b.ev(`[...document.querySelectorAll('.gmq-chip')].some(x=>x.textContent.includes('عاشقانه'))`));
  await chip('عاشقانه'); await sleep(200);
  await chip('دوست'); await sleep(300);
  const romantic2 = await b.ev(`[...document.querySelectorAll('.gmq-chip')].some(x=>x.textContent.includes('عاشقانه'))`);
  const toneAfter = await b.ev(`[...document.querySelectorAll('fieldset')].find(f=>f.textContent.includes('لحن'))?.querySelector('[aria-checked="true"]')?.textContent.trim()`);
  await chip('عشقم'); await sleep(200); await chip('عاشقانه');
  await fillQuick({ place: 'کافه نارنج', hint: 'نزدیک دانشگاه' });
  await sleep(500);
  await b.go('/pwa/gm/new/for?template=maybe_you_dont_know', 5000); // (a reload keeps the answers)
  const kept = await b.ev(`[document.querySelector('#gmq-to')?.value, document.querySelector('#gmq-place')?.value].join('|')`);
  const keptChips = await checked();
  await b.click('.gmq-go'); await sleep(900);
  const h = await b.text('.gmq-title');
  const hf = await b.focused();
  await b.ev('history.back()'); await sleep(900);
  const backTo = await b.ev(`document.querySelector('#gmq-place')?.value`);
  ok('Q3 answers: romantic only for a partner, kept on reload, Back returns to the questions', romantic1 && !romantic2 && toneAfter === 'احساسی' && kept === 'سارا|کافه نارنج' && /سالگرد/.test(keptChips) && /عاشقانه/.test(keptChips) && /عکس/.test(h) && /gmq-title|H2/.test(hf) && backTo === 'کافه نارنج',
    `romantic shown for love=${romantic1}, for friend=${romantic2}, tone→${toneAfter}; reload kept ${kept} chips=${keptChips}; step3 «${h}» focus=${hf}; back→${backTo}`);
  await b.shot('q3-form-filled', true);
}

if (run('Q4')) {
  await b.click('.gmq-go'); await sleep(800);
  await photo(10); await b.waitFor('.gmq-photo img', 15000); await sleep(800);
  await photo(200); await sleep(5000);
  const n = await b.count('.gmq-photo img');
  const labels = await b.ev(`[...document.querySelectorAll('.gmq-photo small')].map(x=>x.textContent).join('|')`);
  const btn = await b.text('.gmq-go');
  await b.shot('q4-photos');
  ok('Q4 photos: up to three, first on the invitation', n === 2 && /روی دعوت/.test(labels) && /مرحلهٔ ۱/.test(labels) && /بساز و ببین/.test(btn), `photos=${n} labels=${labels} button=${btn}`);
}

let gid = null;
if (run('Q5')) {
  await b.click('.gmq-go');
  for (let i = 0; i < 30 && !(await b.path()).includes('/preview'); i++) await sleep(500);
  await sleep(3500);
  const path = await b.path();
  const [g] = games('maybe_you_dont_know');
  gid = g?.id;
  const d = g?.d ?? {};
  const focus = await b.focused();
  const intro = await b.text('.gmq-full-body .env-intro');
  const cover = await b.exists('.gmq-full-body .lp-cover');
  const bareNav = await b.count('.bd-sidebar, .bd-app-top');
  await b.shot('q5-preview-start');
  await b.click('.gmq-full-body .env-go'); await sleep(500);
  await b.fill('.gmq-full-body .env-answer', 'کافه لیمو'); await b.click('.gmq-full-body button[type=submit]'); await sleep(300);
  const wrong = await b.text('.gmq-full-body .env-problem');
  await b.fill('.gmq-full-body .env-answer', 'كافه  نارنج'); await b.click('.gmq-full-body button[type=submit]'); await sleep(600);
  const end = await b.text('.gmq-full-body .env-note');
  const actions = await b.ev(`[...document.querySelectorAll('.gmq-full-end a')].map(a=>a.textContent.trim()+'>'+a.getAttribute('href')).join(' | ')`);
  await b.shot('q5-preview-end', true);
  ok('Q5 «بساز و ببین» makes one written game and opens it full screen', path === `/pwa/gm/games/${gid}/preview?new=1` && d.stages?.[0]?.answers?.[0] === 'کافه نارنج' && /سالگردمون/.test(d.story) && d.presenter === 'علی' && d.cover && d.stages?.[0]?.image && String(focus).startsWith('H1') && /از طرف علی/.test(intro) && cover && bareNav === 0,
    `path=${path} answer=${d.stages?.[0]?.answers} story=«${d.story}» cover=${d.cover} img=${d.stages?.[0]?.image} focus=${focus} chrome=${bareNav}`);
  ok('Q5 play-through checks answers (Arabic letters/spaces too) and ends on edit / send', /نه، این نیست/.test(wrong || '') && /پیدا کردی/.test(end || '') && /عوض کن>.*step=personalize/.test(actions) && /بفرست>.*step=share/.test(actions), `wrong=${wrong} end=«${end}» actions=${actions}`);
  await b.click('.gmq-full-end a', 'بفرست'); await sleep(5000);
  ok('Q5 «بفرست» opens the share step', (await b.path()) === `/pwa/gm/games/${gid}?step=share` && /فعال/.test(await b.ev('document.body.innerText')), await b.path());
}

if (run('Q6')) {
  const before = games('birthday').length;
  await b.go('/pwa/gm/new/for?template=birthday', 6000);
  await fillQuick({ to: 'نیما', place: 'کتابخانه', favorite: 'قهوه', gift: 'زیر بالش' });
  await chip('دوست'); await chip('شوخ');
  await b.click('.gmq-go'); await sleep(900);
  await b.click('.gmq-go', '', 3); // three quick taps
  for (let i = 0; i < 30 && !(await b.path()).includes('/preview'); i++) await sleep(500);
  await sleep(2500);
  const after = games('birthday');
  const choice = after[0]?.d?.stages?.[1];
  ok('Q6 three taps on «بساز» make one game; the favourite becomes a 3-way choice', after.length === before + 1 && choice?.answers?.[0] === 'قهوه' && new Set(choice?.options).size === 3, `games ${before}→${after.length} options=${choice?.options}`);
  // play the birthday through in the preview
  await b.click('.gmq-full-body .env-go'); await sleep(400);
  await b.fill('.gmq-full-body .env-answer', 'کتابخانه'); await b.click('.gmq-full-body button[type=submit]'); await sleep(400);
  await b.click('.gmq-full-body .env-option', 'قهوه'); await b.click('.gmq-full-body button[type=submit]'); await sleep(400);
  const msg = await b.text('.gmq-full-body .env-card');
  await b.click('.gmq-full-body .env-go'); await sleep(400);
  const gift = await b.text('.gmq-full-body .env-card');
  ok('Q6 birthday plays: memory, choice, message, gift place', /شمع/.test(msg || '') && /زیر بالش/.test(gift || ''), `msg=«${msg}» gift=«${gift}»`);
}

if (run('Q7')) {
  await b.go('/pwa/gm/new/for?template=maybe_you_dont_know', 6000);
  await fillQuick({ to: 'سارا', place: '(جواب را اینجا بنویسید)' });
  await chip('تولد'); await chip('خانواده');
  await b.click('.gmq-go'); await sleep(800);
  await b.click('.gmq-go'); await sleep(4000);
  const step = await b.text('.gmq-count');
  const note = await b.ev(`[...document.querySelectorAll('.bd-notice, [role=alert]')].map(x=>x.textContent.trim()).join(' | ')`);
  ok('Q7 an answer the server refuses comes back to the questions with the reason', /۲ از ۳/.test(step) && /پرانتز/.test(note), `step=${step} note=${note}`);
}

if (run('Q8')) {
  await b.go('/pwa/gm/new/for?template=first_meeting', 6000);
  await fillQuick({ to: 'مریم', secret: 'همون روز فهمیدم' });
  await chip('ذوق داشتم'); await chip('خنده‌ت'); await chip('یه دور قدم زدن'); await chip('بیشتر حرف زدن');
  const multi = await b.ev(`[...document.querySelectorAll('.gmq-chip[role=checkbox][aria-checked="true"]')].length`);
  await b.click('.gmq-go'); await sleep(800); await b.click('.gmq-go');
  for (let i = 0; i < 30 && !(await b.path()).includes('/preview'); i++) await sleep(500);
  await sleep(3000);
  const story = await b.text('.gmq-full-body .env');
  await b.shot('q8-envelopes');
  ok('Q8 «اولین دیدار»: chips and several invitations, the envelopes open with the name', multi === 2 && /مریم جان/.test(story || ''), `multi=${multi} story=«${(story || '').slice(0, 120)}»`);
}

if (run('Q9')) {
  const d = await browser({ width: 1280, height: 860 });
  await d.as('creator');
  await d.go('/pwa/gm/new?template=birthday', 7000);
  await d.waitFor('.gmq-phone-screen .env-card', 8000);
  const box = await d.ev(`(()=>{const r=document.querySelector('.gmq-demo').getBoundingClientRect(), c=document.querySelector('.gmq-chips').getBoundingClientRect();return {demoTop:Math.round(r.top), demoBottom:Math.round(r.bottom), side: r.left < c.left ? 'left' : 'right', vh: innerHeight}})()`);
  await d.shot('q9-picker-desktop');
  ok('Q9 desktop: the demo sits beside the choices, in view', box.side === 'left' && box.demoTop < 300 && box.demoBottom <= box.vh + 40, JSON.stringify(box));
  if (gid) { await d.go(`/pwa/gm/games/${gid}/preview`, 6000); await d.shot('q9-preview-desktop'); }
  await d.go('/pwa/gm/new/for?template=birthday', 6000); await d.shot('q9-form-desktop');
  ok('Q9 desktop pages without errors', d.errors.length === 0, d.errors.join(' | '));
  await d.close();
}

if (run('Q10')) {
  const res = [];
  for (const [look, mode] of [['brutal', 'light'], ['neon', 'dark'], ['neu', 'dark']]) {
    for (const w of [390, 320]) {
      const p = await browser({ width: w, height: 760 });
      await p.as('creator', look, mode);
      await p.go('/pwa/gm/new?template=second_witness', 6500);
      await p.waitFor('.gmq-phone-screen .env-card', 8000);
      const o1 = await p.ev('document.documentElement.scrollWidth - window.innerWidth');
      const cta = await p.ev(`(()=>{const r=document.querySelector('.gmq-go').getBoundingClientRect();return r.bottom<=innerHeight && r.top>=0})()`);
      if (w === 390) await p.shot(`q10-pick-${look}-${mode}`);
      await p.go('/pwa/gm/new/for?template=second_witness', 5000);
      const o2 = await p.ev('document.documentElement.scrollWidth - window.innerWidth');
      if (w === 390) await p.shot(`q10-form-${look}-${mode}`, true);
      res.push({ look, mode, w, o1, o2, cta, errors: p.errors.length });
      await p.close();
    }
  }
  ok('Q10 three looks, light/dark, 390 and 320: no sideways scroll, button in reach', res.every((r) => r.o1 <= 0 && r.o2 <= 0 && r.cta && r.errors === 0), JSON.stringify(res));
}

if (run('Q11')) {
  await b.go('/pwa/gm', 6000);
  const card = await b.ev(`(()=>{const x=[...document.querySelectorAll('.gmb-template .bd-action')].find(e=>e.textContent.includes('همین را می‌خواهم'));if(!x)return 'none';x.click();return 'ok'})()`);
  await sleep(4000);
  const p1 = await b.path();
  await b.go('/pwa/gm/sample/birthday', 6000);
  await b.click('.env-banner .bd-action'); await sleep(4000);
  const p2 = await b.path();
  ok('Q11 dashboard cards and the sample page lead to «برای کیه؟»', card === 'ok' && p1.startsWith('/pwa/gm/new/for?template=') && p2 === '/pwa/gm/new/for?template=birthday', `card=${card} → ${p1}; sample → ${p2}`);
}

ok('Q12 no page errors (phone run)', b.errors.length === 0, b.errors.join(' | '));
await b.close();
console.log('\n' + out.filter((l) => l.startsWith('FAIL')).length + ' failed of ' + out.length);
process.exit(0);
