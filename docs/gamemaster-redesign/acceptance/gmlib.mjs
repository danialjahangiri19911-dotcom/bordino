// Shared helpers for the Game Master acceptance run (2026-12-11). Test stack only (proxy 172.25.0.10).
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { connect, newPage } from '/opt/projects/caffemenu/docs/qa/lib/cdp.mjs';

export const ORIGIN = 'http://172.25.0.10';
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const T = JSON.parse(readFileSync(new URL('./tokens.json', import.meta.url)));
const RES = new URL('./gm-accept.json', import.meta.url);
export const results = existsSync(RES) ? JSON.parse(readFileSync(RES)) : {};
export function record(test, status, detail) {
  results[test] = { status, detail, at: new Date().toISOString() };
  writeFileSync(RES, JSON.stringify(results, null, 2));
  console.log(`\n=== ${test}: ${status} — ${detail}\n`);
}

/** Django shell in the test API; the script prints `OUT=<json>`. */
export function django(code) {
  const out = execFileSync('docker', ['exec', '-i', 'uitest-api', 'sh', '-c', 'cd /app && python manage.py shell 2>&1'], { input: code, encoding: 'utf8', maxBuffer: 1 << 24 });
  const line = out.split('\n').find((l) => l.startsWith('OUT='));
  if (!line) throw new Error('django: ' + out.slice(-1500));
  return JSON.parse(line.slice(4));
}

export async function browser({ width = 390, height = 844 } = {}) {
  const cdp = await connect('http://172.17.0.2:9223');
  const page = await newPage(cdp, { width, height, mobile: width < 700 });
  await page.send('Runtime.enable');
  const errors = [];
  const handlers = [];
  cdp.on((msg) => {
    if (msg.sessionId !== page.sessionId) return;
    if (msg.method === 'Runtime.exceptionThrown') errors.push((msg.params.exceptionDetails.exception?.description ?? msg.params.exceptionDetails.text).slice(0, 300));
    for (const h of handlers) h(msg);
  });
  const ev = async (e) => {
    const r = await page.send('Runtime.evaluate', { expression: e, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error('eval: ' + (r.exceptionDetails.exception?.description || r.exceptionDetails.text) + '\n' + e.slice(0, 200));
    return r.result.value;
  };
  const b = {
    cdp, page, ev, errors,
    on: (h) => handlers.push(h),
    off: (h) => handlers.splice(handlers.indexOf(h), 1),
    go: async (path, wait = 4500) => { await page.send('Page.navigate', { url: ORIGIN + path }); await sleep(wait); },
    path: () => ev('location.pathname+location.search'),
    as: async (who, look = 'neu', mode = 'light') => {
      await page.send('Page.navigate', { url: ORIGIN + '/pwa/rules' }); await sleep(1200);
      const a = who ? T[who] : null;
      await ev(`localStorage.clear();sessionStorage.clear();${a ? `localStorage.setItem('auth-storage', ${JSON.stringify(JSON.stringify({ state: { isLoggedIn: true, accessToken: a.access, refreshToken: a.refresh, userAlreadyExist: true }, version: 0 }))});` : ''}localStorage.setItem('bd-app-update-later', String(Date.now()));localStorage.setItem('lt-theme-store', ${JSON.stringify(JSON.stringify({ state: { style: look, mode }, version: 2 }))})`);
    },
    text: (sel) => ev(`(()=>{const s=document.querySelector(${JSON.stringify(sel)});return s?s.innerText.replace(/\\s+/g,' ').trim():null})()`),
    waitFor: async (sel, ms = 10000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await ev(`!!document.querySelector(${JSON.stringify(sel)})`)) return true; await sleep(250); } return false; },
    exists: (sel) => ev(`!!document.querySelector(${JSON.stringify(sel)})`),
    count: (sel) => ev(`document.querySelectorAll(${JSON.stringify(sel)}).length`),
    /** Clicks the first element matching sel whose text includes label (times: several clicks in one task). */
    click: (sel, label = '', times = 1) => ev(`(()=>{const b=[...document.querySelectorAll(${JSON.stringify(sel)})].find(x=>x.textContent.includes(${JSON.stringify(label)}));if(!b)return 'NO '+${JSON.stringify(sel + ' ' + label)};for(let i=0;i<${times};i++)b.click();return 'ok'})()`),
    /** Sets a React-controlled field like typing does. */
    fill: (sel, value) => ev(`(()=>{const el=document.querySelector(${JSON.stringify(sel)});if(!el)return 'NO FIELD '+${JSON.stringify(sel)};const proto=el.tagName==='TEXTAREA'?HTMLTextAreaElement.prototype:el.tagName==='SELECT'?HTMLSelectElement.prototype:HTMLInputElement.prototype;Object.getOwnPropertyDescriptor(proto,'value').set.call(el,${JSON.stringify(value)});el.dispatchEvent(new Event(el.tagName==='SELECT'?'change':'input',{bubbles:true}));return 'ok'})()`),
    fillFocused: (value) => ev(`(()=>{const el=document.activeElement;if(!el||!/INPUT|TEXTAREA/.test(el.tagName))return 'NO FOCUSED FIELD ('+(el&&el.tagName)+')';const proto=el.tagName==='TEXTAREA'?HTMLTextAreaElement.prototype:HTMLInputElement.prototype;Object.getOwnPropertyDescriptor(proto,'value').set.call(el,${JSON.stringify(value)});el.dispatchEvent(new Event('input',{bubbles:true}));return el.id||el.name||'ok'})()`),
    focused: () => ev(`(()=>{const a=document.activeElement;return a?(a.id||a.tagName+'.'+a.className+' '+(a.textContent||'').trim().slice(0,40)):null})()`),
    api: (path, method = 'GET', body) => ev(`(async()=>{const s=JSON.parse(localStorage.getItem('auth-storage')||'{}').state;const r=await fetch('/api/v1/'+${JSON.stringify(path)},{method:${JSON.stringify(method)},headers:{...(s&&s.accessToken?{'Authorization':'Bearer '+s.accessToken}:{}),'Content-Type':'application/json'},body:${body ? JSON.stringify(JSON.stringify(body)) : 'undefined'}});let j=null;try{j=await r.json()}catch{};return {status:r.status, body:j}})()`),
    key: async (key, code, keyCode, shift = false) => {
      const mod = shift ? 8 : 0;
      await page.send('Input.dispatchKeyEvent', { type: 'keyDown', key, code, windowsVirtualKeyCode: keyCode, modifiers: mod, text: key === 'Enter' ? '\r' : undefined });
      await page.send('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode: keyCode, modifiers: mod });
    },
    shot: async (name, full = false) => {
      let restore = null;
      if (full) {
        const h = Math.min(await ev('document.documentElement.scrollHeight'), 9000);
        const w = await ev('window.innerWidth');
        restore = { w, h: await ev('window.innerHeight') };
        await page.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: w < 700 });
        await sleep(700);
      }
      const { data } = await page.send('Page.captureScreenshot', { format: 'png' });
      writeFileSync(new URL(`./shots/${name}.png`, import.meta.url), Buffer.from(data, 'base64'));
      if (restore) await page.send('Emulation.setDeviceMetricsOverride', { width: restore.w, height: restore.h, deviceScaleFactor: 2, mobile: restore.w < 700 });
    },
    close: async () => { try { await cdp.send('Target.closeTarget', { targetId: page.targetId }); } catch {} },
  };
  return b;
}

/** The creator's games from the API (needs a signed-in page). */
export async function myGames(b) {
  const r = await b.api('gm/games/');
  return r.body?.result?.games ?? r.body?.games ?? [];
}
