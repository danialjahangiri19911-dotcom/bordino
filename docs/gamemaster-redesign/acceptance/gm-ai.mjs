// «متن‌ها رو هوش مصنوعی بنویسه» (2026-12-12): the switch in «برای کیه؟», the writing screen, the AI texts in
// the preview, «یه نسخهٔ دیگه بنویس», a failed writing keeps ours, «منتظر نمی‌مونم». The writer is the real
// deploy/gm-writer/writer.py on 172.25.0.1:8150 in front of fake_claude.py (FAKE_MODE_FILE switches it).
import { readFileSync, writeFileSync } from 'node:fs';
import { browser, django, sleep } from './gmlib.mjs';

const AI = '/root/.claude/jobs/6b3768ed/tmp/ai';
const mode = (m) => writeFileSync(`${AI}/mode`, m);
const writes = () => (readFileSync(`${AI}/writer.log`, 'utf8').match(/^INFO write /gm) || []).length;
const out = [];
const ok = (name, cond, detail = '') => { out.push(`${cond ? 'PASS' : 'FAIL'} ${name}${detail ? ' :: ' + String(detail).slice(0, 420) : ''}`); console.log(out.at(-1)); };

django(`from django.contrib.auth import get_user_model\nfrom django.core.cache import cache\nfrom apps.gamemaster import services\nfrom apps.gamemaster.models import Game\nu=get_user_model().objects.get(phone_number='9120000101')\nfor g in Game.objects.filter(owner__user=u).exclude(status='archived'):\n    services.archive(u, g.pk)\nfor k in cache.keys('gm-ai*'):\n    cache.delete(k)\nprint('OUT=1')`);
const latest = (template) => django(`from apps.gamemaster.models import Game\nimport json\ng=Game.objects.filter(owner__user__phone_number='9120000101', template='${template}').exclude(status='archived').order_by('-create_time').first()\nprint('OUT='+json.dumps({'id':str(g.pk),'d':g.draft} if g else None))`);

const b = await browser();
await b.as('creator');
const chip = (label) => b.click('.gmq-chip', label);
const birthdayForm = async () => {
  await b.go('/pwa/gm/new/for?template=birthday', 6000);
  await b.waitFor('#gmq-to');
  for (const [id, v] of Object.entries({ to: 'سارا', from: 'علی', place: 'کافه نادری', favorite: 'گل', gift: 'زیر بالش' })) await b.fill('#gmq-' + id, v);
  await chip('دوست');
};
const makeIt = async () => {
  await b.click('.gmq-go'); await sleep(900);
  await b.click('.gmq-go');
  for (let i = 0; i < 30 && !(await b.path()).includes('/preview'); i++) await sleep(400);
};
const switchState = () => b.ev(`document.querySelector('.gmq-ai-switch')?.getAttribute('aria-checked') ?? 'none'`);

// A1 the switch: there for a template the AI writes, on by default, remembered; not for the envelopes
{
  await b.go('/pwa/gm/new/for?template=first_meeting', 6000);
  await b.waitFor('#gmq-to');
  const envelopes = await switchState();
  await b.go('/pwa/gm/new/for?template=birthday', 6000);
  await b.waitFor('#gmq-to');
  const first = await switchState();
  const noteOn = await b.text('#gmq-ai-note');
  await b.fill('#gmq-to', 'سارا'); await sleep(200);
  const noteName = await b.text('#gmq-ai-note');
  await b.click('.gmq-ai-switch'); await sleep(200);
  const off = await switchState();
  const noteOff = await b.text('#gmq-ai-note');
  await b.go('/pwa/gm/new/for?template=birthday', 5000);
  await b.waitFor('#gmq-to');
  const kept = await switchState();
  await b.click('.gmq-ai-switch'); await sleep(200);
  const role = await b.ev(`document.querySelector('.gmq-ai-switch').getAttribute('role')`);
  ok('A1 switch: on by default, says what stays, remembered; not for «اولین دیدار»', envelopes === 'none' && first === 'true' && /جای هدیه/.test(noteOn) && /مخصوص سارا/.test(noteName) && off === 'false' && /آماده/.test(noteOff) && kept === 'false' && role === 'switch',
    `envelopes=${envelopes} first=${first} on=«${noteName}» off=${off} «${noteOff}» kept=${kept}`);
}

// A2 writing screen, then the AI texts; answers untouched
let gid = null;
{
  mode('slow');
  await birthdayForm();
  await b.shot('ai-switch-on', true);
  const n0 = writes();
  await makeIt();
  await sleep(1500);
  const screen = await b.text('.gmq-writing h2');
  const status = await b.ev(`document.querySelector('.gmq-writing')?.getAttribute('role')`);
  await b.shot('ai-writing');
  for (let i = 0; i < 30 && (await b.exists('.gmq-writing')); i++) await sleep(500);
  await sleep(800);
  const bar = await b.text('.gmq-ai-bar');
  const intro = await b.text('.gmq-full-body .env-intro, .gmq-full-body .lp');
  const g = latest('birthday'); gid = g.id;
  const s = Object.fromEntries(g.d.stages.map((x) => [x.id, x]));
  await b.shot('ai-done', true);
  ok('A2 «بساز و ببین» with AI: a writing screen, then the game with the AI texts; answers and the gift place kept',
    /دارم متن‌ها/.test(screen || '') && status === 'status' && /هوش مصنوعی نوشت/.test(bar || '') && /یه نسخهٔ دیگه/.test(bar || '') && g.d.story.startsWith('✨') && g.d.title.startsWith('✨') && /✨/.test(intro || '') &&
      s.s1.answers[0] === 'کافه نادری' && s.s2.answers[0] === 'گل' && s.s2.options.includes('گل') && s.s4.text.includes('زیر بالش') && writes() === n0 + 1,
    `screen=«${screen}» bar=«${bar}» title=«${g.d.title}» s4=«${s.s4.text}» writes ${n0}→${writes()}`);
}

// A3 another version
{
  mode('ok');
  await b.click('.gmq-ai-again'); await sleep(600);
  for (let i = 0; i < 20 && !(await b.exists('.gmq-writing')) && !(latest('birthday').d.title.startsWith('✨ ✨')); i++) await sleep(300);
  for (let i = 0; i < 30 && (await b.exists('.gmq-writing')); i++) await sleep(400);
  await sleep(1000);
  const g = latest('birthday');
  const shown = await b.text('.gmq-full-body .lp');
  const req = JSON.parse(readFileSync(`${AI}/record.json`, 'utf8')).body.messages[0].content;
  ok('A3 «یه نسخهٔ دیگه بنویس» writes again (asking for a different take) and the preview shows it', g.id === gid && g.d.title.startsWith('✨ ✨') && /✨ ✨/.test(shown || '') && /different take/.test(req),
    `title=«${g.d.title}»`);
}

// A4 a refused writing keeps our texts and says so; «دوباره امتحان کن»
{
  mode('refusal');
  await birthdayForm();
  await makeIt();
  for (let i = 0; i < 30 && (await b.exists('.gmq-writing')); i++) await sleep(400);
  await sleep(800);
  const bar = await b.text('.gmq-ai-bar');
  const g = latest('birthday');
  const btn = await b.text('.gmq-ai-again');
  await b.shot('ai-failed', true);
  ok('A4 a refused writing: our texts stay, a sentence says so, «دوباره امتحان کن»', g.id !== gid && /یه معما برای تولدت/.test(g.d.title) && /متن‌های آمادهٔ ما/.test(bar || '') && /دوباره امتحان کن/.test(btn || ''), `bar=«${bar}» title=«${g.d.title}»`);
  mode('ok');
  await b.click('.gmq-ai-again'); await sleep(800);
  for (let i = 0; i < 30 && (await b.exists('.gmq-writing')); i++) await sleep(400);
  await sleep(800);
  ok('A4 … and trying again writes it', latest('birthday').d.title.startsWith('✨') && /هوش مصنوعی نوشت/.test((await b.text('.gmq-ai-bar')) || ''));
}

// A5 switched off: no writing, no call
{
  const n0 = writes();
  await birthdayForm();
  await b.click('.gmq-ai-switch'); await sleep(200);
  await makeIt();
  await sleep(2500);
  const g = latest('birthday');
  ok('A5 switched off: the game opens at once with our texts, the writer is not asked', !(await b.exists('.gmq-writing')) && !(await b.exists('.gmq-ai-bar')) && !g.d.title.startsWith('✨') && writes() === n0 && (await b.exists('.gmq-full-body .lp')), `writes ${n0}→${writes()}`);
}

// A6 «منتظر نمی‌مونم»: the game at once, replaced when the writing is done
{
  mode('slow');
  await birthdayForm();
  if ((await switchState()) !== 'true') { await b.click('.gmq-ai-switch'); await sleep(200); } // (a made game forgets the answers: on again)
  await makeIt();
  await sleep(1200);
  await b.click('.gmq-writing button'); await sleep(500);
  const early = await b.text('.gmq-ai-bar');
  const earlyTitle = await b.text('.gmq-full-body .lp');
  for (let i = 0; i < 30 && /هنوز داره/.test((await b.text('.gmq-ai-bar')) || ''); i++) await sleep(500);
  await sleep(800);
  const later = await b.text('.gmq-ai-bar');
  const laterText = await b.text('.gmq-full-body .lp');
  ok('A6 «منتظر نمی‌مونم» shows our texts at once, then the AI ones when ready', /هنوز داره می‌نویسه/.test(early || '') && !/✨/.test(earlyTitle || '') && /هوش مصنوعی نوشت/.test(later || '') && /✨/.test(laterText || ''), `early=«${early}» later=«${later}»`);
  mode('ok');
}

// A7 every look, light/dark, 390 and 320: the switch and the writing screen fit
{
  const notes = [];
  for (const look of ['neu', 'brutal', 'neon']) for (const theme of ['light', 'dark']) for (const w of [390, 320]) {
    const c = await browser({ width: w, height: 800 });
    await c.as('creator', look, theme);
    await c.go('/pwa/gm/new/for?template=birthday', 5000);
    await c.waitFor('.gmq-ai');
    const o = await c.ev('document.documentElement.scrollWidth - window.innerWidth');
    const sw = await c.ev(`(()=>{const r=document.querySelector('.gmq-ai-switch').getBoundingClientRect();const t=document.querySelector('.gmq-ai-track').getBoundingClientRect();return r.height>=44 && t.left>=r.left-1 && t.right<=r.right+1})()`);
    if (o > 1 || !sw) notes.push(`${look}/${theme}/${w}: overflow ${o}, switch ok ${sw}`);
    if (w === 390) await c.shot(`ai-switch-${look}-${theme}`);
    await c.close();
  }
  ok('A7 the switch in 3 looks × light/dark × 390/320: no sideways scroll, 44 px target', notes.length === 0, notes.join('; '));
}

console.log('errors', b.errors);
ok('A8 no page errors', b.errors.length === 0, JSON.stringify(b.errors).slice(0, 300));
await b.close();
console.log(`${out.filter((x) => x.startsWith('FAIL')).length} failed of ${out.length}`);
process.exit(0);
