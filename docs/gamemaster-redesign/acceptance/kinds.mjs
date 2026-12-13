// The four card types (2026-12-13): each made through the API and opened on the receiver's page with real
// pointer input (tap, drag the wheel, swipe the book). Test stack only. Arg: look (neu|brutal|neon), optional only-list.
import { browser, django, sleep } from './gmlib.mjs';
const LOOK = process.argv[2] || 'neu';
const ONLY = process.argv[3] ? process.argv[3].split(',') : null;
// 8 photos (copies of a real upload) and a 3-second voice for the test creator
const setup = django(`import json, io, math, struct, wave
from django.core.files.base import ContentFile
from django.core.files.storage import default_storage
from apps.gamemaster.models import GameAsset, CardVoice
from apps.gamemaster import services
from django.contrib.auth import get_user_model
u = get_user_model().objects.get(phone_number='9120000101')
p = services.profile(u)
src = GameAsset.objects.filter(owner=p).exclude(image__startswith='gm/kindtest').order_by('-id').first()
data = default_storage.open(src.image.name).read()
names = []
for i in range(8):
    n = f'gm/kindtest{i}.jpg'
    if not default_storage.exists(n):
        default_storage.save(n, ContentFile(data))
    GameAsset.objects.get_or_create(owner=p, image=n)
    names.append(n)
buf = io.BytesIO(); w = wave.open(buf, 'wb'); w.setnchannels(1); w.setsampwidth(2); w.setframerate(8000)
w.writeframes(b''.join(struct.pack('<h', int(6000*math.sin(i/8000*2*math.pi*440))) for i in range(8000*3))); w.close()
v = CardVoice(owner=p, kind='wav', seconds=3)
v.file.save('kindtest.wav', ContentFile(buf.getvalue()), save=True)
print('OUT='+json.dumps({'names': names, 'voice': str(v.pk)}))`);
const b = await browser();
await b.as('creator', LOOK);
const g = await browser();
await g.as(null, LOOK);
await g.page.send('Page.addScriptToEvaluateOnNewDocument', { source: `window.__snd=0; const AC=window.AudioContext; if(AC){ const o=AC.prototype.createOscillator, b=AC.prototype.createBufferSource; AC.prototype.createOscillator=function(){window.__snd++; return o.apply(this,arguments)}; AC.prototype.createBufferSource=function(){window.__snd++; return b.apply(this,arguments)}; }` });
const mouse = (type, x, y) => g.page.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1 });
const box = (sel, n = 0) => g.ev(`(()=>{const e=document.querySelectorAll(${JSON.stringify(sel)})[${n}];if(!e)return null;const r=e.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height}})()`);
const tap = async (sel, n = 0) => { const r = await box(sel, n); if (!r) return 'NO ' + sel; await mouse('mousePressed', r.x + r.w / 2, r.y + r.h / 2); await mouse('mouseReleased', r.x + r.w / 2, r.y + r.h / 2); return 'ok'; };
const drag = async (x0, y0, x1, y1, steps = 14) => { await mouse('mousePressed', x0, y0); for (let i = 1; i <= steps; i++) { await mouse('mouseMoved', x0 + (x1 - x0) * i / steps, y0 + (y1 - y0) * i / steps); await sleep(25); } await mouse('mouseReleased', x1, y1); };
const photos = (n, extra = {}) => setup.names.slice(0, n).map((name, i) => ({ name, caption: `جملهٔ پشت عکس ${i + 1}`, ...extra, ...(extra.date ? { date: `پاییز ۱۴۰${i}` } : {}) }));
const cases = {
  voicenote: { purpose: 'love', photos: photos(4), voice: true, run: async (o) => {
    o.pins = await g.ev(`document.querySelectorAll('.gmx-pin').length`);
    await tap('.gmx-pin', 1); await sleep(500); o.zoom = await g.exists('.gmx-zoom');
    await g.shot(`k-${LOOK}-voicenote-zoom`);
    await g.click('.gmx-zoom .bd-secondary'); await sleep(300);
    await tap('.gmx-vn-label'); await sleep(1400);
    o.open = await g.exists('.gmx-vn[data-open] .gmx-voice');
    o.sign = await g.text('.gmx-end .gmc-sign');
    o.pass = o.pins === 4 && o.zoom && o.open && !!o.sign;
  } },
  wheel: { purpose: 'love', photos: photos(5, { caption: 'یادته اون روز بارون گرفت و تا خونه دویدیم؟ هنوز صدای خنده‌هات یادمه.' }), voice: true, run: async (o) => {
    o.lockedBefore = await g.ev(`getComputedStyle(document.querySelector('.gmx-cabin')).pointerEvents`) === 'none';
    await tap('.gmx-wheel-board .bd-action'); await sleep(600);
    const st = await box('.gmx-wheel-stage');
    const rot0 = await g.ev(`getComputedStyle(document.querySelector('.gmx-wheel-stage')).getPropertyValue('--rot')`);
    // drag the wheel a quarter turn (from its right side down to its bottom), holding still at the end
    const cx = st.x + st.w / 2, cy = st.y + st.w / 2;
    await drag(cx + st.w * .38, cy, cx, cy + st.w * .38);
    const rot1 = await g.ev(`getComputedStyle(document.querySelector('.gmx-wheel-stage')).getPropertyValue('--rot')`);
    o.turned = `${rot0.trim()}→${rot1.trim()}`; o.dragged = Math.abs(parseFloat(rot1) - parseFloat(rot0)) > 30;
    const n = await g.ev(`document.querySelectorAll('.gmx-cabin').length`); o.cabins = n;
    o.backs = 0; o.voiceSeat = false;
    for (let k = 0; k < n; k++) {
      await tap('.gmx-cabin', k); await sleep(500);
      if (await g.exists('.gmx-flip')) { await tap('.gmx-flip'); await sleep(900); if (await g.exists('.gmx-flip[data-back]')) o.backs++; if (k === 1) await g.shot(`k-${LOOK}-wheel-back`); }
      else if (await g.exists('.gmx-seat-voice .gmx-voice')) o.voiceSeat = true;
      await g.click('.gmx-seat .bd-secondary'); await sleep(450);
    }
    o.seen = await g.ev(`document.querySelectorAll('.gmx-cabin[data-seen]').length`);
    await g.shot(`k-${LOOK}-wheel-all`);
    await g.click('.gmx-wheel-hint .bd-action'); await sleep(600);
    o.sign = await g.text('.gmx-wheel-done .gmc-sign');
    o.pass = o.lockedBefore && o.dragged && n === 6 && o.backs === 5 && o.voiceSeat && o.seen === 6 && !!o.sign;
  } },
  story: { purpose: 'anniversary', photos: photos(3, { date: true }), voice: true, run: async (o) => {
    await tap('.gmx-clap'); await sleep(1400);
    o.leader = await g.exists('.gmx-leader'); await g.shot(`k-${LOOK}-story-leader`);
    await g.waitFor('.gmx-frame[data-on]', 6000); await sleep(1000);
    o.date = await g.text('.gmx-frame[data-on] .gmx-frame-date'); o.sub = await g.text('.gmx-subtitle');
    await g.shot(`k-${LOOK}-story-reel`);
    await tap('.gmx-reel-nav .bd-text-btn', 2); await sleep(1100);
    o.date2 = await g.text('.gmx-frame[data-on] .gmx-frame-date');
    await tap('.gmx-reel-nav .bd-text-btn', 2); await sleep(900); await tap('.gmx-reel-nav .bd-text-btn', 2); await sleep(900);
    o.inter = await g.exists('.gmx-intertitle .gmx-voice'); await g.shot(`k-${LOOK}-story-letter`);
    await g.click('.gmx-intertitle .bd-action'); await sleep(1400);
    o.fin = await g.text('.gmx-fin'); o.sign = await g.text('.gmx-the-end .gmc-sign');
    o.pass = o.leader && o.date === 'پاییز ۱۴۰0' && o.date2 === 'پاییز ۱۴۰1' && /پشت عکس 1/.test(o.sub || '') && o.inter && o.fin === 'پایان' && !!o.sign;
  } },
  scrapbook: { purpose: 'birthday', photos: photos(5), voice: true, run: async (o) => {
    await tap('.gmx-cover'); await sleep(1100);
    o.page1 = await g.text('.gmx-leaf:not([data-turned]) .gmx-page-n'); // (the top unturned leaf is page 1)
    await g.shot(`k-${LOOK}-scrapbook-p1`);
    const bk = await box('.gmx-book');
    await drag(bk.x + bk.w * .2, bk.y + bk.h * .5, bk.x + bk.w * .8, bk.y + bk.h * .5, 8); await sleep(1100);
    o.afterSwipe = await g.text('.gmx-book-nav .gmx-reel-count');
    let guard = 0;
    while (!(await g.exists('.gmx-page-back .gmc-sign')) && guard++ < 12) { await tap('.gmx-book-nav .gmc-next'); await sleep(900); if (await g.exists('.gmx-leaf-voice:not([data-turned]) .gmx-voice')) o.voicePage = true; }
    o.sign = await g.text('.gmx-page-back .gmc-sign'); o.turned = await g.ev(`document.querySelectorAll('.gmx-leaf[data-turned]').length`);
    await g.shot(`k-${LOOK}-scrapbook-end`);
    o.pass = o.page1 === '۱' && /۲ از/.test(o.afterSwipe || '') && o.voicePage && !!o.sign && o.turned === 8;
  } },
};
const out = [];
for (const [t, c] of Object.entries(cases)) {
  if (ONLY && !ONLY.includes(t)) continue;
  const r = await b.api('gm/cards/', 'POST', { template: t, purpose: c.purpose, about: { to: 'سارا', from: 'علی', relation: 'love', tone: 'warm' }, photos: c.photos, voice: c.voice ? setup.voice : null, look: LOOK, ai: false });
  const tk = r.body?.result?.card?.token;
  if (!tk) { out.push(`FAIL ${t}: create ${r.status} ${JSON.stringify(r.body).slice(0, 200)}`); continue; }
  g.errors.length = 0;
  await g.go(`/pwa/card/${tk}`, 4500);
  await g.shot(`k-${LOOK}-${t}-1`);
  const o = {};
  try { await c.run(o); } catch (e) { o.err = String(e).slice(0, 200); }
  o.over = await g.ev('document.documentElement.scrollWidth > innerWidth + 1');
  o.snd = await g.ev('window.__snd');
  const ok = o.pass && !g.errors.length && !o.over && o.snd > 0;
  const { pass, ...rest } = o;
  out.push(`${ok ? 'PASS' : 'FAIL'} ${t}: ${JSON.stringify(rest)} errors=${g.errors.join(' / ').slice(0, 200)}`);
}
django(`from apps.gamemaster.models import Card\nprint('OUT='+str(Card.objects.filter(owner__user__phone_number='9120000101').exclude(status='archived').update(status='archived')))`);
console.log(out.join('\n')); console.log(`${out.filter((x) => x.startsWith('PASS')).length}/${out.length} passed`);
await g.close(); await b.close(); process.exit(0);
