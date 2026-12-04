// Frontend metrics in real Chromium (CDP, no extra dependencies): TTFB, FCP, LCP, CLS, TBT, an INP
// probe (one tap), requests, JS/CSS/image bytes — cold (cache off) and warm (cache on) visits.
//   node vitals.mjs <base> <profile: desktop|mobile4g|mobile3g> <out.json> [token]
import { writeFileSync } from 'node:fs';
import { connect, newPage } from '/opt/projects/caffemenu/docs/qa/lib/cdp.mjs';
const [BASE, PROFILE, OUT, TOKEN] = process.argv.slice(2);
const PAGES = process.env.PAGES ? process.env.PAGES.split(',') : ['/', '/pwa/gameNet', '/pwa/wallet', '/pwa/profile', '/pwa/earn', '/pwa/tarot', '/pwa/spy', '/pwa/2048'];
const PROFILES = {
  desktop: { w: 1366, h: 768, mobile: false, cpu: 1, net: null },
  // Lighthouse's mobile defaults: 150 ms RTT, 1.6 Mb/s down, 750 kb/s up, CPU 4× slower
  mobile4g: { w: 390, h: 844, mobile: true, cpu: 4, net: { latency: 150, downloadThroughput: 1.6e6 / 8, uploadThroughput: 750e3 / 8 } },
  mobile3g: { w: 390, h: 844, mobile: true, cpu: 4, net: { latency: 400, downloadThroughput: 400e3 / 8, uploadThroughput: 400e3 / 8 } },
};
const P = PROFILES[PROFILE];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const cdp = await connect('http://172.17.0.2:9223');
const page = await newPage(cdp, { width: P.w, height: P.h, mobile: P.mobile });
const ev = async (e) => (await page.send('Runtime.evaluate', { expression: e, returnByValue: true, awaitPromise: true })).result.value;
await page.send('Network.enable');
if (P.net) await page.send('Network.emulateNetworkConditions', { offline: false, ...P.net });
if (P.cpu > 1) await page.send('Emulation.setCPUThrottlingRate', { rate: P.cpu });
// observers installed before any page script runs
await page.send('Page.addScriptToEvaluateOnNewDocument', { source: `
  window.__v = { lcp: 0, cls: 0, tbt: 0, longtasks: 0, inp: 0 };
  new PerformanceObserver((l) => { for (const e of l.getEntries()) __v.lcp = e.startTime; }).observe({ type: 'largest-contentful-paint', buffered: true });
  new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) __v.cls += e.value; }).observe({ type: 'layout-shift', buffered: true });
  new PerformanceObserver((l) => { for (const e of l.getEntries()) { __v.longtasks++; __v.tbt += Math.max(0, e.duration - 50); } }).observe({ type: 'longtask', buffered: true });
  new PerformanceObserver((l) => { for (const e of l.getEntries()) if (e.interactionId) __v.inp = Math.max(__v.inp, e.duration); }).observe({ type: 'event', buffered: true, durationThreshold: 16 });
` });
const reqs = new Map();
cdp.on((m) => {
  if (m.sessionId !== page.sessionId) return;
  if (m.method === 'Network.requestWillBeSent') reqs.set(m.params.requestId, { url: m.params.request.url });
  if (m.method === 'Network.responseReceived') { const r = reqs.get(m.params.requestId); if (r) Object.assign(r, { status: m.params.response.status, type: m.params.type }); }
  if (m.method === 'Network.loadingFinished') { const r = reqs.get(m.params.requestId); if (r) r.bytes = m.params.encodedDataLength; }
});
if (TOKEN) {
  await page.send('Page.navigate', { url: BASE + '/pwa/rules' }); await sleep(2500);
  await ev(`localStorage.setItem('auth-storage', ${JSON.stringify(JSON.stringify({ state: { isLoggedIn: true, accessToken: TOKEN, refreshToken: TOKEN, userAlreadyExist: true }, version: 0 }))});localStorage.setItem('bd-app-update-later', String(Date.now()))`);
}
async function measure(path, cold) {
  await page.send('Network.setCacheDisabled', { cacheDisabled: cold });
  reqs.clear();
  await page.send('Page.navigate', { url: BASE + path });
  // settle: load event + 3 s of network quiet (max 60 s)
  let quietSince = Date.now(), last = 0;
  for (let i = 0; i < 240; i++) {
    await sleep(250);
    if (reqs.size !== last) { last = reqs.size; quietSince = Date.now(); }
    if ((await ev('document.readyState')) === 'complete' && Date.now() - quietSince > 3000) break;
  }
  // INP probe: tap the first visible, non-navigating button
  const box = await ev(`(()=>{const b=[...document.querySelectorAll('button')].find(b=>b.offsetParent&&!b.closest('a,form')&&b.getBoundingClientRect().top>60&&b.getBoundingClientRect().bottom<innerHeight);if(!b)return null;const r=b.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2,t:(b.innerText||b.ariaLabel||'').trim().slice(0,30)}})()`);
  if (box) {
    for (const type of ['mousePressed', 'mouseReleased']) await page.send('Input.dispatchMouseEvent', { type, x: box.x, y: box.y, button: 'left', clickCount: 1 });
    await sleep(1200);
    await page.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
    await sleep(300);
  }
  const nav = await ev(`(()=>{const n=performance.getEntriesByType('navigation')[0];const f=performance.getEntriesByType('paint').find(x=>x.name==='first-contentful-paint');return {ttfb:n?Math.round(n.responseStart):null,fcp:f?Math.round(f.startTime):null,dcl:n?Math.round(n.domContentLoadedEventEnd):null,load:n?Math.round(n.loadEventEnd):null,heapMB:performance.memory?Math.round(performance.memory.usedJSHeapSize/1048576):null,dom:document.getElementsByTagName('*').length}})()`);
  const v = await ev('window.__v');
  const all = [...reqs.values()];
  const kb = (f) => Math.round(all.filter(f).reduce((s, r) => s + (r.bytes || 0), 0) / 1024);
  return { path, visit: cold ? 'cold' : 'warm', ...nav, lcp: Math.round(v.lcp), cls: +v.cls.toFixed(3), tbt: Math.round(v.tbt), longtasks: v.longtasks, inp: Math.round(v.inp), inpTarget: box?.t ?? null,
    requests: all.length, kbTotal: kb(() => true), kbJs: kb((r) => r.type === 'Script'), kbCss: kb((r) => r.type === 'Stylesheet'), kbImg: kb((r) => r.type === 'Image'), kbFont: kb((r) => r.type === 'Font'),
    api: all.filter((r) => r.url.includes('/api/')).length, errors: all.filter((r) => r.status >= 400).map((r) => r.status + ' ' + r.url.replace(/^https?:\/\/[^/]+/, '')).slice(0, 5) };
}
const rows = [];
const save = () => writeFileSync(OUT, JSON.stringify({ base: BASE, profile: PROFILE, settings: P, measured: new Date().toISOString(), rows }, null, 1));
process.on('exit', (c) => console.error('exit', c, 'rows', rows.length));
for (const p of PAGES) {
  for (const cold of [true, false]) {
    try { rows.push(await measure(p, cold)); console.log(JSON.stringify(rows.at(-1))); } catch (e) { console.error('FAILED', p, cold, String(e).slice(0, 200)); }
    save();
  }
}
process.exit(0);
