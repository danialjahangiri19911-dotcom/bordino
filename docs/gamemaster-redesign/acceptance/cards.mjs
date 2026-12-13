// «کارت پستال» acceptance (2026-12-12): nav → occasion → template demo → details → photos → voice → card,
// receiver opens it without sign-in, maker edits / changes look / closes it. Test stack only.
import { browser, django, sleep } from './gmlib.mjs';

const out = [];
const ok = (name, cond, detail = '') => { out.push(`${cond ? 'PASS' : 'FAIL'} ${name}${detail ? ' :: ' + String(detail).slice(0, 500) : ''}`); console.log(out.at(-1)); };
const only = process.argv[2] ? process.argv[2].split(',') : null;
const run = (k) => !only || only.includes(k);

// fresh: the creator's cards closed (the open-cards cap)
django(`from apps.gamemaster.models import Card\nprint('OUT='+str(Card.objects.filter(owner__user__phone_number='9120000101').exclude(status='archived').update(status='archived')))`);
const cardRow = (id) => django(`from apps.gamemaster.models import Card\nimport json\nc=Card.objects.get(pk='${id}')\nprint('OUT='+json.dumps({'opens':c.opens,'first':bool(c.first_opened_at),'status':c.status,'look':c.look,'title':c.content.get('title'),'photos':len(c.content.get('photos',[])),'voice':bool(c.voice_id),'token':c.token}))`);

const b = await browser();
const overflow = () => b.ev('document.documentElement.scrollWidth - window.innerWidth');
const photo = (hue) => b.ev(`(async()=>{const c=document.createElement('canvas');c.width=800;c.height=1000;const x=c.getContext('2d');const g=x.createLinearGradient(0,0,800,1000);g.addColorStop(0,'hsl(${hue},70%,62%)');g.addColorStop(1,'hsl(${hue + 60},70%,40%)');x.fillStyle=g;x.fillRect(0,0,800,1000);x.fillStyle='#fff';x.font='160px sans-serif';x.fillText('★',320,560);const blob=await new Promise(r=>c.toBlob(r,'image/jpeg',.9));const inp=document.querySelector('.gmq-photos input[type=file]');const dt=new DataTransfer();dt.items.add(new File([blob],'p${hue}.jpg',{type:'image/jpeg'}));inp.files=dt.files;inp.dispatchEvent(new Event('change',{bubbles:true}));return 'sent'})()`);
// a 3-second WAV tone, picked through «فایل صوتی»
const voiceFile = () => b.ev(`(async()=>{const sr=8000,n=sr*3,buf=new ArrayBuffer(44+n*2),v=new DataView(buf);const w=(o,s)=>{for(let i=0;i<s.length;i++)v.setUint8(o+i,s.charCodeAt(i))};w(0,'RIFF');v.setUint32(4,36+n*2,true);w(8,'WAVE');w(12,'fmt ');v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true);v.setUint32(24,sr,true);v.setUint32(28,sr*2,true);v.setUint16(32,2,true);v.setUint16(34,16,true);w(36,'data');v.setUint32(40,n*2,true);for(let i=0;i<n;i++)v.setInt16(44+i*2,Math.sin(i/sr*2*Math.PI*440)*8000,true);const inp=document.querySelector('.gmc-rec input[type=file]');const dt=new DataTransfer();dt.items.add(new File([buf],'hello.wav',{type:'audio/wav'}));inp.files=dt.files;inp.dispatchEvent(new Event('change',{bubbles:true}));return 'sent'})()`);

await b.as('creator');
let cardId = null;
let token = null;

if (run('C1')) {
  await b.go('/pwa/gm', 6000);
  const nav = await b.ev(`[...document.querySelectorAll('a')].filter(a=>a.textContent.includes('کارت پستال')).map(a=>a.getAttribute('href')).join('|')`);
  await b.click('a', 'کارت پستال');
  await sleep(4000);
  const path = await b.path();
  const empty = await b.text('.gmc-empty');
  await b.shot('c1-home');
  ok('C1 «کارت پستال» in the Game Master menu → my cards (empty)', /\/pwa\/gm\/cards/.test(nav) && path === '/pwa/gm/cards' && /هنوز کارتی/.test(empty || ''), `nav=${nav} path=${path} empty=${empty}`);
}

if (run('C2')) {
  await b.go('/pwa/gm/cards/new', 6000);
  await b.waitFor('.gmc-purpose');
  const purposes = await b.count('.gmc-purpose');
  await b.click('.gmc-purpose', 'تولد'); await sleep(400);
  const forBirthday = await b.ev(`[...document.querySelectorAll('.gmc-template')].map(x=>x.textContent.trim()).join('|')`);
  await b.click('.gmc-purpose', 'شب یلدا'); await sleep(400);
  const forYalda = await b.ev(`[...document.querySelectorAll('.gmc-template')].map(x=>x.textContent.trim()).join('|')`);
  await b.click('.gmc-purpose', 'تولد'); await sleep(300);
  await b.click('.gmc-template', 'جعبهٔ کادو'); await sleep(300);
  const before = await b.ev(`document.querySelector('.gmc-phone .gmc-gift')?.dataset.taps`);
  await sleep(3800);
  const after = await b.ev(`document.querySelector('.gmc-phone .gmc-gift')?.dataset.taps ?? (document.querySelector('.gmc-phone .gmc-big')?.textContent)`);
  const path = await b.path();
  await b.shot('c2-picker');
  ok('C2 occasion → its templates; the chosen one plays by itself; choice kept in the address',
    purposes === 10 && /کیک تولد/.test(forBirthday) && !/انار/.test(forBirthday) && /انار یلدا/.test(forYalda) && !/کیک/.test(forYalda) && before === '0' && after && after !== '0' && path.includes('template=gift') && path.includes('purpose=birthday'),
    `purposes=${purposes} birthday=[${forBirthday}] yalda=[${forYalda}] gift taps ${before}→${after} path=${path} overflow=${await overflow()}`);
  // every template's demo in the phone frame (one shot each)
  for (const [p, t] of [['birthday', 'envelope'], ['birthday', 'cake'], ['love', 'heart'], ['love', 'cassette'], ['thanks', 'scratch'], ['yalda', 'yalda']]) {
    await b.go(`/pwa/gm/cards/new?purpose=${p}&template=${t}`, 4500);
    await sleep(1500);
    await b.shot(`c2-demo-${t}`);
  }
  await b.go('/pwa/gm/cards/new?purpose=love&template=envelope', 5000);
  await b.click('.gmc-sticky .bd-action');
  await sleep(3500);
  ok('C2b «همین رو می‌خوام» → step 2 of 4', (await b.path()).startsWith('/pwa/gm/cards/new/for?template=envelope&purpose=love') && /۲ از ۴/.test(await b.text('.gmq-count')), await b.path());
}

if (run('C3')) {
  await b.go('/pwa/gm/cards/new/for?template=envelope&purpose=love', 6000);
  await b.waitFor('.gmq-card form, form.gmq-card');
  await b.click('.gmq-go'); await sleep(500);
  const errs = await b.count('.gmq-error');
  const focus = await b.focused();
  await b.fill('#gmc-f-to', 'سارا');
  await b.fill('#gmc-f-from', 'علی');
  await b.click('.gmq-chip', 'دوست'); await sleep(200);
  const romanticForFriend = await b.ev(`[...document.querySelectorAll('.gmq-chip')].some(x=>x.textContent.includes('عاشقانه'))`);
  await b.click('.gmq-chip', 'همسر'); await sleep(200);
  const labels = await b.ev(`[...document.querySelectorAll('.gmq-chip')].map(x=>x.textContent.trim()).join('|')`);
  const romanticForLove = await b.ev(`[...document.querySelectorAll('.gmq-chip')].some(x=>x.textContent.includes('عاشقانه'))`);
  await b.click('.gmq-chip', 'عاشقانه');
  await b.fill('#gmc-f-message', 'سارا جان،\nامروز یه سال شد که با هم آشنا شدیم. هر روزش رو دوست داشتم.\nمرسی که هستی.');
  await sleep(400);
  await b.go('/pwa/gm/cards/new/for?template=envelope&purpose=love', 5000); // a reload keeps the answers
  const kept = await b.ev(`document.querySelector('#gmc-f-to')?.value + '|' + document.querySelector('#gmc-f-from')?.value`);
  await b.shot('c3-form', true);
  await b.click('.gmq-go'); await sleep(900);
  const h = await b.text('.gmq-title');
  ok('C3 «برای کیه؟»: missing answers named, romantic only for a partner, kept on reload → photos',
    errs >= 2 && focus === 'gmc-f-to' && !romanticForFriend && romanticForLove && kept === 'سارا|علی' && /عکس/.test(h || ''),
    `errors=${errs} focus=${focus} romantic friend=${romanticForFriend} love=${romanticForLove} chips=${labels} kept=${kept} next=«${h}»`);
}

if (run('C4')) {
  await photo(10); await b.waitFor('.gmq-photo img', 15000); await sleep(1200);
  await photo(210); await sleep(5000);
  const n = await b.count('.gmq-photo img');
  const boxes = await b.count('.gmc-captions input');
  const empty = await b.ev(`[...document.querySelectorAll('.gmc-captions input')].map(x=>x.value).join('|')`);
  await b.fill('.gmc-captions input', 'شمال، تابستون');
  await b.shot('c4-photos', true);
  await b.click('.gmq-go'); await sleep(900);
  const h = await b.text('.gmq-title');
  ok('C4 two photos, a caption box under each (empty: none written for them) → voice step', n === 2 && boxes === 2 && empty === '|' && /صدا/.test(h || ''), `photos=${n} captionBoxes=${boxes} prefilled=«${empty}» next=«${h}»`);
}

let voiceUx = '', voiceOk = true;
if (run('C5')) {
  const canRec = await b.exists('.gmc-rec-btn');
  // the record button never vanishes: on this plain-http test site it explains why it cannot record
  const recLabel = await b.text('.gmc-rec-btn'); const upLabel = await b.text('.gmc-rec .bd-secondary');
  await b.click('.gmc-rec-btn'); await sleep(400);
  const why = await b.text('.gmc-rec .rt-notice');
  // upload → preview → delete → upload again
  await voiceFile(); await b.waitFor('.gmc-rec audio', 15000); await sleep(600);
  const preview1 = await b.text('.gmc-rec-preview span');
  await b.click('.gmc-rec .bd-text-btn'); await sleep(300);
  const gone = !(await b.exists('.gmc-rec audio'));
  await voiceFile(); await b.waitFor('.gmc-rec audio', 15000); await sleep(800);
  voiceUx = `rec=«${recLabel}» upload=«${upLabel}» why=«${(why || '').slice(0, 60)}» preview=«${preview1}» deleted=${gone}`;
  voiceOk = /ضبط صدا/.test(recLabel || '') && /آپلود فایل صوتی/.test(upLabel || '') && /آدرس امن/.test(why || '') && /پیش‌نمایش/.test(preview1 || '') && gone;
  const audio = await b.ev(`document.querySelector('.gmc-rec audio')?.getAttribute('src')`);
  await b.shot('c5-voice');
  await b.click('.gmq-go', 'بساز'); await sleep(5000);
  const path = await b.path();
  cardId = path.split('/').pop().split('?')[0];
  await b.waitFor('.gmc-player', 8000);
  const row = cardId && cardId.length > 30 ? cardRow(cardId) : {};
  token = row.token;
  const badge = await b.text('.gmc-badge');
  await b.shot('c5-studio');
  ok('C5b voice step: «ضبط صدا» always there (says why where it cannot record), «آپلود فایل صوتی», preview, delete, again', voiceOk, voiceUx);
  ok('C5 voice picked as a file → «بساز» → the card full screen', /\/media\/gm\/voice\/.+\.wav$/.test(audio || '') && /^\/pwa\/gm\/cards\/[0-9a-f-]{36}$/.test(path) && row.photos === 2 && row.voice && row.look === 'neu' && /پیش‌نمایش/.test(badge || ''),
    `record button=${canRec} audio=${audio} path=${path} row=${JSON.stringify(row)} badge=${badge} overflow=${await overflow()}`);
}

if (run('C6') && token) {
  const g = await browser();
  await g.as(null, 'brutal');
  await g.go(`/pwa/card/${token}`, 6000);
  const login = await g.path();
  const forText = await g.text('.gmc-for');
  await g.shot('c6-opening');
  await g.click('.gmc-seal'); await sleep(2600);
  let title = await g.text('.gmc-big'); for (let i = 0; i < 20 && !title; i++) { await sleep(250); title = await g.text('.gmc-big'); }
  await g.shot('c6-title');
  await g.click('.gmc-next'); await sleep(900);
  await g.click('.gmc-next', 'همه'); await sleep(400);
  const letter = await g.text('.gmc-letter');
  const dear = await g.exists('.gmc-dear');
  await g.shot('c6-letter');
  await g.click('.gmc-next'); await sleep(900);
  const polaroids = await g.count('.gmc-polaroid');
  const cap1 = await g.text('.gmc-polaroid[data-top] figcaption');
  await g.click('.gmc-next', 'عکس بعدی'); await sleep(700);
  const cap2 = await g.text('.gmc-polaroid[data-top] figcaption');
  await g.shot('c6-photos');
  await g.click('.gmc-next'); await sleep(900);
  const voice = await g.ev(`document.querySelector('.gmc-voice-scene audio')?.getAttribute('src')`);
  const label = await g.text('.gmc-voice-label');
  await g.shot('c6-voice');
  await g.click('.gmc-next'); await sleep(900);
  const end = await g.text('.gmc-end');
  await g.shot('c6-end');
  const row = cardRow(cardId);
  ok('C6 the receiver opens it by link without signing in: seal → greeting → letter (own words kept) → polaroids → voice → sign-off; opening counted',
    login === `/pwa/card/${token}` && /سارا/.test(forText || '') && title && /یه سال شد/.test(letter || '') && !dear && cap1 === 'شمال، تابستون' && cap2 === '' && polaroids === 2 && /\.wav$/.test(voice || '') && label && /علی/.test(end || '') && /یه کارت بساز/.test(end || '') && row.opens === 1 && row.first,
    `path=${login} ourGreeting=${dear} captions=«${cap1}»/«${cap2}» for=${forText} title=${title} letter=${(letter || '').slice(0, 60)} polaroids=${polaroids} voice=${voice} label=${label} end=${end} opens=${row.opens} jsErrors=${g.errors.join(' / ')} overflow=${await g.ev('document.documentElement.scrollWidth - window.innerWidth')}`);
  await g.go(`/pwa/card/${token}`, 4000); await g.go(`/pwa/card/${token}`, 4000);
  await g.ev("window.dispatchEvent(new Event('focus'));document.dispatchEvent(new Event('visibilitychange'))"); await sleep(1500);
  const again = cardRow(cardId);
  ok('C6b reloading or coming back to the card is not another opening', again.opens === 1, `opens=${again.opens}`);
  await g.close();
}

if (run('C7') && cardId) {
  await b.go(`/pwa/gm/cards/${cardId}`, 6000);
  await b.click('.gmc-studio-actions button', 'ویرایش'); await sleep(800);
  await b.fill('#gmc-e-title', 'یک سالگی‌مون مبارک 💍');
  await b.click('.gmc-sheet .gmq-chip', 'نئونی');
  const cap = await b.ev(`(()=>{const el=document.querySelector('.gmc-edit-photo input');const s=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set;s.call(el,'کافه نارنج');el.dispatchEvent(new Event('input',{bubbles:true}));return 'ok'})()`);
  await b.shot('c7-edit', false);
  await b.click('.gmc-sheet .bd-action', 'ذخیره'); await sleep(2500);
  const row = cardRow(cardId);
  const cls = await b.ev(`document.querySelector('.gmc-page')?.className`);
  await b.click('.gmc-studio-actions button', 'فرستادن'); await sleep(600);
  const link = await b.text('.gmc-link');
  const wa = await b.ev(`document.querySelector('.gmc-share-row a[href*="wa.me"]')?.href`);
  await b.shot('c7-share');
  // links in the texts are refused
  const bad = await b.api(`gm/cards/${cardId}/`, 'PATCH', { letter: 'برو به example.com' });
  ok('C7 edit (title, caption, look → neon) saved and shown; share sheet has the link; a link in the letter is refused',
    cap === 'ok' && row.title === 'یک سالگی‌مون مبارک 💍' && row.look === 'neon' && /st-neon/.test(cls || '') && link?.includes(`/pwa/card/${token}`) && /wa\.me/.test(wa || '') && bad.status === 400,
    `row=${JSON.stringify(row)} class=${cls} link=${link} wa=${(wa || '').slice(0, 80)} badLink=${bad.status} ${JSON.stringify(bad.body).slice(0, 160)}`);
  await b.key('Escape', 'Escape', 27); await sleep(300);
}

if (run('C8')) {
  const r = await b.api('gm/cards/', 'POST', { template: 'cassette', purpose: 'love', about: { to: 'مینا', relation: 'love' }, photos: [], voice: null, look: 'neu', ai: false });
  const r2 = await b.api('gm/cards/', 'POST', { template: 'cake', purpose: 'love', about: { to: 'مینا', relation: 'love' }, photos: [], voice: null, look: 'neu', ai: false });
  const other = await browser();
  await other.as('player');
  const peek = cardId ? await other.api(`gm/cards/${cardId}/`) : { status: 0 };
  await other.close();
  ok('C8 server rules: «نوار صدا» needs a voice, cake is only for birthdays, someone else cannot see my card', r.status === 400 && r2.status === 400 && peek.status === 404, `cassette=${r.status} ${JSON.stringify(r.body).slice(0, 120)} cake=${r2.status} other=${peek.status}`);
}

if (run('C9') && cardId) {
  await b.go(`/pwa/gm/cards/${cardId}`, 6000);
  await b.ev('window.confirm = () => true');
  await b.click('.gmc-studio-actions button[aria-label="بستن کارت"]'); await sleep(3000);
  const path = await b.path();
  const g = await browser();
  await g.as(null);
  await g.go(`/pwa/card/${token}`, 6000);
  const closed = await g.text('.gmc-closed');
  await g.shot('c9-closed');
  await g.close();
  ok('C9 «بستن» → back to my cards; the link no longer opens', path === '/pwa/gm/cards' && /دیگه باز نمی‌شه/.test(closed || ''), `path=${path} closed=${closed}`);
}

// a card always opens in its maker's look, whatever look the receiver's own app uses
if (run('C11')) {
  const vars = `(()=>{const cs=getComputedStyle(document.querySelector('.gmc-page'));return ['--bd-accent','--bd-bg','--bd-surface'].map(v=>cs.getPropertyValue(v).trim()).join(',')})()`;
  const res = [];
  for (const card of ['neu', 'brutal', 'neon']) {
    const r = await b.api('gm/cards/', 'POST', { template: 'envelope', purpose: 'love', about: { to: 'سارا', relation: 'love' }, photos: [], voice: null, look: card, ai: false });
    const tk = r.body?.result?.card?.token;
    const seen = {};
    for (const viewer of ['neu', 'brutal', 'neon']) {
      const g = await browser(); await g.as(null, viewer);
      await g.go(`/pwa/card/${tk}`, 4500);
      seen[viewer] = await g.ev(vars);
      await g.close();
    }
    res.push({ card, same: new Set(Object.values(seen)).size === 1, seen });
  }
  const distinct = new Set(res.map((x) => x.seen.neu)).size;
  ok('C11 each card keeps its own look in every receiver look', res.every((x) => x.same) && distinct === 3, JSON.stringify(res));
}

// every template's opening and greeting in each look, through the public page
if (run('C10')) {
  const cases = [['envelope', 'love'], ['gift', 'birthday'], ['cake', 'birthday'], ['heart', 'love'], ['scratch', 'thanks'], ['yalda', 'yalda'], ['cassette', 'miss']];
  const voice = django(`from apps.gamemaster.models import CardVoice\nprint('OUT='+json.dumps(str(CardVoice.objects.filter(owner__user__phone_number='9120000101').order_by('-create_time').first().pk)))`.replace('print', 'import json\nprint'));
  const opens = { envelope: ['.gmc-seal', 1], gift: ['.gmc-gift', 3], cake: ['.gmc-candle', 0], heart: ['.gmc-heart', 4], scratch: ['.gmc-skip', 1], yalda: ['.gmc-pom', 1], cassette: ['.gmc-play-big', 1] };
  const res = [];
  for (const look of ['neu', 'brutal', 'neon']) {
    const g = await browser();
    await g.as(null, look);
    for (const [t, p] of cases) {
      const r = await b.api('gm/cards/', 'POST', { template: t, purpose: p, about: { to: 'سارا', from: 'علی', relation: p === 'love' || p === 'miss' ? 'love' : 'friend', tone: 'warm' }, photos: [], voice: t === 'cassette' ? voice : null, look, ai: false });
      const tk = r.body?.result?.card?.token;
      if (!tk) { res.push(`${look}/${t}: create ${r.status} ${JSON.stringify(r.body).slice(0, 100)}`); continue; }
      await g.go(`/pwa/card/${tk}`, 4500);
      await g.shot(`c10-${look}-${t}-open`);
      const [sel, times] = opens[t];
      if (t === 'cake') { for (let i = 0; i < 3; i++) { await g.ev(`document.querySelectorAll('.gmc-candle')[${i}]?.click()`); await sleep(250); } }
      else for (let i = 0; i < times; i++) { await g.click(sel); await sleep(250); }
      let title = null;
      for (let i = 0; i < 28 && !title; i++) { await sleep(250); title = await g.text('.gmc-big'); }
      await g.shot(`c10-${look}-${t}-title`);
      res.push(`${look}/${t}:${title ? 'ok' : 'STUCK'}`);
    }
    ok(`C10 ${look}: every template opens to its greeting`, !res.some((x) => x.startsWith(look) && !x.endsWith(':ok')) && !g.errors.length, res.filter((x) => x.startsWith(look)).join(' ') + ' errors=' + g.errors.join(' / '));
    await g.close();
  }
  django(`from apps.gamemaster.models import Card\nprint('OUT='+str(Card.objects.filter(owner__user__phone_number='9120000101').exclude(status='archived').update(status='archived')))`);
}

ok('JS errors on the maker page', !b.errors.length, b.errors.join(' / '));
await b.close();
console.log('\n' + out.join('\n'));
console.log(`\n${out.filter((x) => x.startsWith('PASS')).length}/${out.length} passed`);
process.exit(0);
