// The 14 drawn openings (2026-12-12): each opened with real pointer input on the receiver page. Test stack only.
import { browser, django, sleep } from './gmlib.mjs';
const LOOK = process.argv[2] || 'neu';
const ONLY = process.argv[3] ? process.argv[3].split(',') : null;
const b = await browser();
await b.as('creator', LOOK);
const photo = django(`from apps.gamemaster.models import GameAsset\nimport json\nprint('OUT='+json.dumps(GameAsset.objects.filter(owner__user__phone_number='9120000101').order_by('-id').values_list('image', flat=True).first()))`);
const cases = [['mistletoe', 'love'], ['snowglobe', 'love'], ['snowman', 'yalda'], ['rosecake', 'birthday'], ['camera', 'friend'], ['wakeup', 'miss'], ['penguins', 'anniversary'], ['dog', 'friend'], ['birthday-cake', 'birthday'], ['surprise', 'thanks'], ['gift', 'birthday'], ['slot', 'congrats'], ['heart', 'love'], ['bloom', 'parents'], ['envelope', 'thanks']];
const out = [];
const g = await browser();
await g.as(null, LOOK);
await g.page.send('Page.addScriptToEvaluateOnNewDocument', { source: `window.__snd=0; const AC=window.AudioContext; if(AC){ const o=AC.prototype.createOscillator, b=AC.prototype.createBufferSource; AC.prototype.createOscillator=function(){window.__snd++; return o.apply(this,arguments)}; AC.prototype.createBufferSource=function(){window.__snd++; return b.apply(this,arguments)}; }` });
const mouse = (type, x, y) => g.page.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1 });
const box = (sel) => g.ev(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});if(!e)return null;const r=e.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height}})()`);
const tap = async (sel) => { const r = await box(sel); if (!r) return 'NO ' + sel; await mouse('mousePressed', r.x + r.w / 2, r.y + r.h / 2); await mouse('mouseReleased', r.x + r.w / 2, r.y + r.h / 2); return 'ok'; };
const steps = {
  mistletoe: async () => { const s = await box('.gmc-sprig'); const st = await box('.gmc-o-mistletoe .gmc-stage'); let x = s.x + s.w / 2, y = s.y + s.h / 2; await mouse('mousePressed', x, y); const tx = st.x + st.w * .5, ty = st.y + st.h * .13; for (let i = 1; i <= 12; i++) { await mouse('mouseMoved', x + (tx - x) * i / 12, y + (ty - y) * i / 12); await sleep(30); } await mouse('mouseReleased', tx, ty); },
  snowglobe: async () => { const r = await box('.gmc-globe'); const cx = r.x + r.w / 2, cy = r.y + r.h / 2; await mouse('mousePressed', cx + 50, cy); for (let i = 0; i < 110; i++) { const a = i / 12 * Math.PI; await mouse('mouseMoved', cx + Math.cos(a) * 50, cy + Math.sin(a) * 50); await sleep(16); } await mouse('mouseReleased', cx, cy); },
  snowman: async () => { for (let i = 0; i < 3; i++) { await tap('.gmc-snow-stage'); await sleep(500); } },
  rosecake: () => tap('.gmc-rc'),
  camera: () => tap('.gmc-cam-stage'),
  wakeup: async () => { for (let i = 0; i < 4; i++) { await tap('.gmc-wk-b'); await sleep(350); } },
  penguins: () => tap('.gmc-curtains'),
  dog: async () => { const r = await box('.gmc-dog'); const cx = r.x + r.w / 2, cy = r.y + r.h / 2; await mouse('mousePressed', cx, cy); for (let i = 0; i < 60; i++) { await mouse('mouseMoved', cx + (i % 2 ? 35 : -35), cy); await sleep(50); } await mouse('mouseReleased', cx, cy); },
  'birthday-cake': async () => { for (let i = 0; i < 3; i++) { const r = await g.ev(`(()=>{const e=document.querySelectorAll('.gmc-candle')[${i}];const q=e.getBoundingClientRect();return {x:q.x+q.width/2,y:q.y+q.height/2}})()`); await mouse('mousePressed', r.x, r.y); await mouse('mouseReleased', r.x, r.y); await sleep(300); } },
  surprise: () => tap('.gmc-sb'),
  gift: async () => { for (let i = 0; i < 3; i++) { await tap('.gmc-gift'); await sleep(400); } },
  slot: () => tap('.gmc-lever'),
  heart: async () => { for (let i = 0; i < 4; i++) { await tap('.gmc-heart'); await sleep(350); } },
  bloom: () => tap('.gmc-bloom'),
  envelope: () => tap('.gmc-seal'),
};
for (const [name, p] of cases) {
  if (ONLY && !ONLY.includes(name)) continue;
  const t = name === 'birthday-cake' ? 'cake' : name;
  const r = await b.api('gm/cards/', 'POST', { template: t, purpose: p, about: { to: 'سارا', from: 'علی', relation: ['love', 'miss', 'anniversary'].includes(p) ? 'love' : 'friend', tone: 'warm' }, photos: ['rosecake', 'camera'].includes(t) && photo ? [{ name: photo, caption: 'شمال' }] : [], voice: null, look: LOOK, ai: false });
  const tk = r.body?.result?.card?.token;
  if (!tk) { out.push(`FAIL ${name}: create ${r.status} ${JSON.stringify(r.body).slice(0, 160)}`); continue; }
  g.errors.length = 0;
  await g.go(`/pwa/card/${tk}`, 4000);
  await g.shot(`op-${LOOK}-${name}-1`);
  const hint0 = await g.text('.gmc-hint');
  await steps[name]();
  await sleep(700);
  await g.shot(`op-${LOOK}-${name}-2`);
  await sleep(1300);
  await g.shot(`op-${LOOK}-${name}-3`);
  let title = null;
  for (let i = 0; i < 30 && !title; i++) { title = await g.text('.gmc-big'); if (!title) await sleep(250); }
  const over = await g.ev('document.documentElement.scrollWidth > innerWidth + 1');
  const snd = await g.ev('window.__snd');
  out.push(`${title && !g.errors.length && !over && snd > 0 ? 'PASS' : 'FAIL'} ${name}: hint=«${hint0}» → title=«${title}» sounds=${snd} overflow=${over} errors=${g.errors.join(' / ').slice(0, 200)}`);
}
django(`from apps.gamemaster.models import Card\nprint('OUT='+str(Card.objects.filter(owner__user__phone_number='9120000101').exclude(status='archived').update(status='archived')))`);
console.log(out.join('\n')); console.log(`${out.filter((x) => x.startsWith('PASS')).length}/${out.length} passed`);
await g.close(); await b.close(); process.exit(0);
