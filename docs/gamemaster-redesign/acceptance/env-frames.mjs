// The envelope, frame by frame after one tap on the seal (2026-12-13). Test stack only.
import { browser, django, sleep } from './gmlib.mjs';
const LOOK = process.argv[2] || 'neu';
const b = await browser(); await b.as('creator', LOOK);
const r = await b.api('gm/cards/', 'POST', { template: 'envelope', purpose: 'thanks', about: { to: 'سارا', from: 'علی', relation: 'friend', tone: 'warm' }, photos: [], voice: null, look: LOOK, ai: false });
const tk = r.body?.result?.card?.token; if (!tk) { console.log('create failed', r.status, JSON.stringify(r.body).slice(0, 200)); process.exit(1); }
const g = await browser(); await g.as(null, LOOK);
await g.go(`/pwa/card/${tk}`, 4000);
const e = await g.ev(`(()=>{const q=document.querySelector('.gmc-seal').getBoundingClientRect();return {x:q.x+q.width/2,y:q.y+q.height/2}})()`);
await g.shot(`env-${LOOK}-0`);
await g.page.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: e.x, y: e.y, button: 'left', buttons: 1, clickCount: 1 });
await g.page.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: e.x, y: e.y, button: 'left', buttons: 0, clickCount: 1 });
const t0 = Date.now(); const at = [300, 800, 1150, 1500, 1900, 2350, 2750];
for (const ms of at) { const w = ms - (Date.now() - t0); if (w > 0) await sleep(w); await g.shot(`env-${LOOK}-${ms}`); }
console.log('frames', at.join(','), 'errors', g.errors.join(' / ') || 'none');
await g.close(); await b.close(); process.exit(0);
