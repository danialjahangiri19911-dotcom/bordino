// The picker's live preview of each card type (demo mode) and the photos step's rules, in one look.
import { browser, sleep } from './gmlib.mjs';
const LOOK = process.argv[2] || 'neu';
const b = await browser(); await b.as('creator', LOOK);
const out = [];
for (const [t, p] of [['voicenote', 'love'], ['wheel', 'love'], ['story', 'anniversary'], ['scrapbook', 'birthday']]) {
  b.errors.length = 0;
  await b.go(`/pwa/gm/cards/new?purpose=${p}&template=${t}`, 5000);
  const has = await b.exists(`.gmc-demo.gmx-t-${t}`); await b.ev(`document.querySelector('.gmc-demo')?.scrollIntoView({block:'center'})`); await sleep(300);
  await b.shot(`kp-${LOOK}-${t}-a`); await sleep(2200); await b.shot(`kp-${LOOK}-${t}-b`);
  const over = await b.ev('document.documentElement.scrollWidth > innerWidth + 1');
  out.push(`${has && !over && !b.errors.length ? 'PASS' : 'FAIL'} picker ${t} demo=${has} over=${over} errors=${b.errors.join('/').slice(0, 200)}`);
}
// the photos step says how many a wheel needs and holds «next» until then
await b.go('/pwa/gm/cards/new/for?template=wheel&purpose=love', 6000);
out.push('for-page: ' + (await b.text('h1, h2')));
console.log(out.join('\n'));
await b.close(); process.exit(0);
