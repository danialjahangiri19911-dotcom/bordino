'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const dist=path.join(__dirname,'../dist');
const read=name=>fs.readFileSync(path.join(dist,name),'utf8');
const html=read('index.html'),key='bordino-hokm.round.v1';
class Element {
  constructor(){this.innerHTML="";this.style={setProperty(name,value){this[name]=value}};this.dataset={};this.handlers={};this.parts={};this.classList={toggle(){}}}
  insertAdjacentHTML(where,html){assert.equal(where,'beforeend');this.innerHTML+=html}
  querySelector(name){return this.parts[name]??=new Element()}
  addEventListener(name,fn){this.handlers[name]=fn}
  getBoundingClientRect(){return {left:30,top:40,width:64,height:64}}
  focus(){}
  showModal(){this.open=true}
  close(){this.open=false;this.handlers.close?.()}
}
function mount(db={},reduced=false,now=1000000) {
  const nodes=Object.fromEntries([...html.matchAll(/\bid="([^"]+)"/g)].map(m=>[m[1],new Element()]));
  const doc=Object.assign(new Element(),{documentElement:new Element(),body:new Element(),getElementById:id=>nodes[id]});
  const timers=new Map();
  let id=0;
  const win=new Element();
  const ctx=vm.createContext({document:doc,window:win,Date:{now:()=>now},location:{search:''},URLSearchParams,Intl,
    localStorage:{getItem:k=>db[k],setItem:(k,v)=>{db[k]=v}},
    matchMedia:query=>({matches:reduced&&query.includes('reduced-motion'),addEventListener(){}}),
    getComputedStyle:()=>({getPropertyValue:()=>''}),
    setTimeout:(fn,delay)=>{timers.set(++id,{fn,at:now+delay});return id},clearTimeout:key=>timers.delete(key)});
  for(const name of ['bot.js','engine.js','players.js','ui.js'])vm.runInContext(read(name),ctx);
  const click=name=>nodes[name].onclick();
  function tick(){assert.equal(timers.size,1);const [key,task]=timers.entries().next().value;timers.delete(key);now=task.at;task.fn()}
  function advance(ms){
    const end=now+ms;
    while(timers.size&&timers.values().next().value.at<=end)tick();
    now=end;
  }
  function choose(suit){
    const button={dataset:{trump:String(suit)},getAttribute:()=>null,hasAttribute:key=>key==='data-trump'};
    nodes['trump-options'].handlers.click({target:{closest:()=>button}});
  }
  const nextDelay=()=>timers.values().next().value.at-now;
  return {nodes,doc,win,click,tick,advance,choose,timers,nextDelay,state:()=>JSON.parse(db[key])};
}

const H=require('../dist/engine.js');
const profiles=require('../dist/players.js');
const catalog=new Set();
for(let seed=0;seed<5000;seed++){
  const people=profiles.lineup(seed);
  assert.equal(new Set(people.map(p=>p.name)).size,4);
  assert.equal(new Set(people.map(p=>p.avatar)).size,4);
  for(const p of people){
    assert.ok(!['شما','یار شما','حریف'].includes(p.name));
    catalog.add(p.name);
  }
}
assert.equal([...catalog].filter(name=>/^[A-Za-z]+$/.test(name)).length,0); // Bordino: Persian spelling only
assert.equal([...catalog].filter(name=>/^[\u0600-\u06ff\u200c]+$/.test(name)).length,500);
const delays=[1000,1050,1100,1150,1200,1300,1450,1650,2100,3000];
for(const seed of [0,781,0xffffffff]){
  for(let block=0;block<15;block++){
    const cycle=Array.from({length:10},(_,i)=>profiles.moveDelay(seed,block*10+i));
    assert.deepEqual(cycle.sort((a,b)=>a-b),delays);
    assert.equal(cycle.reduce((sum,n)=>sum+n,0),15000);
  }
}
const positions=['south','east','top','west'];
const regexCount=(html,pattern)=>(html.match(pattern)||[]).length;
function visibleCounts(p){
  return positions.map((edge,seat)=>{
    if(seat===0)return regexCount(p.nodes.rack.innerHTML,/data-card=/g);
    const fan=p.nodes.seats.innerHTML.match(new RegExp('<div class="hidden-hand" data-edge="'+edge+'"[^>]*>(.*?)</div>'));
    if(fan)assert.doesNotMatch(fan[1],/data-card=|class="index"|class="pips"/);
    return fan?regexCount(fan[1],/class="card-back"/g):0;
  });
}
function checkPacketArrivals(p,hakim,stage){
  const first=stage==='first',count=first?5:4;
  const expected=Array(4).fill(first?0:5);
  const layer=p.nodes['deal-flight'];
  assert.equal(layer.dataset.dealer,positions[(hakim+3)%4]);
  const flights=[...layer.innerHTML.matchAll(/class="deal-card card-back deal-(\w+)"/g)];
  assert.equal(flights.length,first?20:32);
  for(const [i,flight] of flights.entries()){
    const seat=(hakim+Math.floor(i/count))%4;
    assert.equal(flight[1],positions[seat]);
    p.advance((i===0?255:90)-1);
    assert.deepEqual(visibleCounts(p),expected);
    assert.equal(p.state().turnClock,undefined);
    p.advance(1);
    expected[seat]++;
    assert.deepEqual(visibleCounts(p),expected);
  }
}
assert.doesNotMatch(html,/first-hakim|<select|نمایش اولین آس/);
assert.doesNotMatch(html,/rack-title|rack-count|کارت‌های شما/);

const fresh=mount();
fresh.click('start');
assert.equal(fresh.state().phase,'hakim');
assert.equal(fresh.nodes.piles.innerHTML,'');
assert.equal(fresh.nodes.actionbox.hidden,true);
assert.equal(fresh.nodes['team-draw'].hidden,false);
assert.equal(regexCount(fresh.nodes['team-draw'].innerHTML,/class="reel-window"/g),4);
assert.equal(fresh.nodes.center.innerHTML,'');
fresh.advance(2220);
assert.equal(fresh.nodes['team-draw'].dataset.stage,'seat');
fresh.advance(360);
assert.equal(fresh.nodes['team-draw'].hidden,true);
assert.ok(fresh.nodes.center.innerHTML.includes('draw-deck'));
const opening=fresh.state().opening;
fresh.click('help');assert.equal(fresh.timers.size,0);
fresh.click('dismiss');assert.equal(fresh.timers.size,1);
fresh.click('home');assert.equal(fresh.timers.size,1);
fresh.click('new-game');fresh.click('new-game');
assert.deepEqual(fresh.state().opening,opening);
fresh.click('action');assert.deepEqual(fresh.state().opening,opening);
fresh.click('home');fresh.click('new-game');fresh.click('start');
assert.equal(fresh.state().phase,'hakim');
assert.equal(fresh.state().opening.shown,1);
assert.equal(fresh.state().hakim,null);

for(const reduced of [false,true])for(let first=0;first<4;first++) {
  const s=H.newMatch();
  // Version before per-seat animation had no landed flag. Include a full lap and a repeat recipient.
  s.opening={firstSeat:first,cards:[0,13,26,39,1,25],shown:1};
  const db={[key]:JSON.stringify(s)};
  let p=mount(db,reduced);
  for(let i=0;i<s.opening.cards.length;i++) {
    const seat=(first+i)%4,position=positions[seat],last=i===5;
    assert.equal(p.nodes.actionbox.hidden,true);
    assert.equal(regexCount(p.nodes.center.innerHTML,/class="draw-slot /g),Math.min(i,4)+1);
    assert.match(p.nodes.center.innerHTML,new RegExp('draw-'+position+' dealing'));
    assert.doesNotMatch(p.nodes.center.innerHTML,/first-ace/);
    assert.match(p.nodes.msg.textContent,/تک‌اندازی/);
    assert.equal(p.nextDelay(),reduced?0:186);
    p.tick();
    assert.equal(p.state().opening.shown,i+1);
    assert.equal(p.state().opening.landed,true);
    assert.doesNotMatch(p.nodes.center.innerHTML,/draw-slot [^"]*dealing/);
    assert.equal(regexCount(p.nodes.center.innerHTML,/class="draw-slot /g),Math.min(i+1,4));
    if(i>=4)assert.match(p.nodes.center.innerHTML,new RegExp('draw-'+position+' stacked'));
    if(last){
      assert.match(p.nodes.center.innerHTML,new RegExp('draw-'+position+' stacked first-ace'));
      assert.match(p.nodes.msg.textContent,/اولین تک/);
    }
    if(i===2||last){p=mount(db,reduced);assert.equal(p.state().opening.shown,i+1)}
    assert.equal(p.nextDelay(),last?550:(reduced?165:74));
    p.tick();
  }
  const winner=(first+5)%4;
  assert.equal(p.state().phase,'trump');
  assert.equal(p.state().hakim,winner);
  assert.equal(p.state().hands[winner].length,5);
  if(!reduced){
    assert.equal(p.nodes.game.dataset.deal,'first');
    p.choose(2);
    assert.equal(p.state().trump,null);
    checkPacketArrivals(p,winner,'first');
  }
  assert.deepEqual(visibleCounts(p),[5,5,5,5]);
  assert.doesNotMatch(p.nodes.center.innerHTML,/draw-slot|draw-deck/);
  assert.equal(p.nodes['trump-options'].hidden,winner!==0);
  if(winner===0){
    const options=p.nodes['trump-options'].innerHTML;
    assert.equal(options.replace(/<[^>]+>/g,''),'');
    assert.deepEqual([...options.matchAll(/<button[^>]* aria-label="([^"]+)"/g)].map(m=>m[1]),['پیک','دل','خشت','گشنیز']);
    assert.deepEqual([...options.matchAll(/href="#trump-(\w+)"/g)].map(m=>m[1]),['spade','heart','diamond','club']);
    assert.equal(p.nextDelay(),15000);
    assert.match(p.nodes.center.innerHTML,/حکم چی باشه/);
    p.advance(14999);
    assert.equal(p.state().trump,null);
    if(reduced){
      p.advance(1);
      assert.ok([0,1,2,3].includes(p.state().trump));
    }else{
      p.choose(2);assert.equal(p.state().trump,2);
    }
  }else{
    p.choose(0);assert.equal(p.state().phase,'trump');
    assert.equal(p.nextDelay(),450);
    p.tick();
  }
  assert.equal(p.state().phase,'play');assert.equal(p.state().turn,winner);
  if(!reduced){
    assert.equal(p.state().turnClock,undefined);
    tap(p,p.state().hands[0][0]);
    assert.equal(p.state().trick.length,0);
    assert.equal(p.nodes.game.dataset.deal,'reveal');
    assert.equal(p.nodes['trump-options'].hidden,winner!==0);
    if(winner!==0){
      assert.equal(p.nodes['announced-trump'].hidden,false);
      const suit=['spade','heart','diamond','club'][p.state().trump];
      assert.deepEqual([...p.nodes['announced-trump'].innerHTML.matchAll(/href="#trump-(\w+)"/g)].map(m=>m[1]),[suit]);
    }
    p.advance(979);
    assert.deepEqual(visibleCounts(p),[5,5,5,5]);
    assert.equal(p.state().turnClock,undefined);
    p.advance(1);
    assert.equal(p.nodes['announced-trump'].hidden,true);
    checkPacketArrivals(p,winner,'rest');
  }
  assert.equal(p.nodes['deal-flight'].innerHTML,'');
  assert.equal(p.state().turnClock.remaining,15000);
  assert.equal(p.nodes['trump-options'].hidden,true);
  assert.deepEqual(p.state().hands.map(h=>h.length),[13,13,13,13]);
  for(const edge of ['top','east','west']){
    const fan=p.nodes.seats.innerHTML.match(new RegExp('<div class="hidden-hand" data-edge="'+edge+'"[^>]*>(.*?)</div>'))[1];
    assert.equal(regexCount(fan,/class="card-back"/g),13);
    assert.doesNotMatch(fan,/data-card=|class="index"|class="pips"/);
  }
}
console.log('Verified center deal, four destinations and retained piles, first Ace, uninterrupted automatic flow, reload, reduced motion and trump selection.');

// DOM order is physical left to right in the fan. The right edge of each suit holds its ace.
const handState=H.deal();
H.choose(handState,2);
handState.hands[0]=[25,11,0,23,13,9,24,12,22,10];
const sorted=[0,9,10,11,12,13,22,23,24,25];
function checkFan(turn,trick,expectedPlayable) {
  Object.assign(handState,{turn,trick});
  const p=mount({[key]:JSON.stringify(handState)});
  const rack=p.nodes.rack.innerHTML;
  const buttons=[...rack.matchAll(/<button\b[^>]*\bdata-card="(\d+)"[^>]*>/g)];
  assert.deepEqual(buttons.map(b=>Number(b[1])),sorted);
  assert.deepEqual(buttons.filter(b=>!b[0].includes('aria-disabled="true"')).map(b=>Number(b[1])),expectedPlayable);
  assert.equal(rack.includes('class="fan legal"'),turn===0);
}
checkFan(0,[],sorted);
checkFan(0,[{seat:3,card:14}],[13,22,23,24,25]);
checkFan(0,[{seat:3,card:26}],sorted);
checkFan(1,[],[]);
const style=read('style.css');
assert.match(style,/\.fan\.legal \.card:not\(\[aria-disabled="true"\]\)\s*\{\s*--lift:var\(--playable-lift\)/);
assert.match(style,/var\(--drop\) - var\(--lift,0px\)/);
console.log('Verified right-to-left ranks, grouped suits and turn-based lift eligibility for opening lead, following suit, void suit and waiting.');

// Live plays append one card. A saved partial trick is painted at rest.
const animationState=H.deal();
H.choose(animationState,1);
const savedMatch={[key]:JSON.stringify(animationState)};
const live=mount(savedMatch);
const firstCard=String(animationState.hands[0][0]);
const selected={dataset:{card:firstCard},getAttribute:()=>null,hasAttribute:k=>k==='data-card'};
// Bordino: the first tap only lifts the card (nothing is played), the second tap plays it.
live.nodes.rack.handlers.click({target:{closest:()=>selected}});
assert.doesNotMatch(live.nodes.center.innerHTML,/played p0/);
assert.match(live.nodes.rack.innerHTML,new RegExp('class="card[^"]*lifted[^"]*"[^>]*data-card="'+firstCard+'"'));
live.nodes.rack.handlers.click({target:{closest:()=>selected}});
const center=live.nodes.center;
assert.match(center.innerHTML,/played p0 arriving/);
assert.deepEqual(visibleCounts(live),[12,13,13,13]);
const restored=mount({...savedMatch});
assert.match(restored.nodes.center.innerHTML,/played p0 /);
assert.doesNotMatch(restored.nodes.center.innerHTML,/arriving/);

// ── Bordino (2026-12-05): the table tap, drag & drop and the card sound ──
{
  const cardEl=card=>({dataset:{card:String(card)},getAttribute:()=>null,hasAttribute:k=>k==='data-card',classList:{toggle(){}},style:{setProperty(){}}});
  const onTable=sel=>sel==='.table-frame'?{}:null; // a tap on the felt
  const onSeat=sel=>sel==='.table-region'||sel==='.nameplate'?{}:null; // a player's portrait beside the felt
  const onTableButton=()=>({}); // a button lying on the table (every closest() matches)
  const legal=H.legal(animationState).map(String);
  const illegal=animationState.hands[0].map(String).find(c=>!legal.includes(c));
  const sounds={n:0};
  const fakeAudio=()=>{
    const param=()=>({value:0,setValueAtTime(){},exponentialRampToValueAtTime(){}});
    const node=extra=>Object.assign({connect:next=>next,start(){},stop(){}},extra);
    return class{constructor(){this.state='running';this.currentTime=0;this.sampleRate=8000;this.destination={}}
      createBuffer(){return {getChannelData:()=>new Float32Array(720)}}
      createBufferSource(){sounds.n++;return node({buffer:null})}
      createBiquadFilter(){return node({type:'',frequency:param(),Q:param()})}
      createGain(){return node({gain:param()})}
      createOscillator(){return node({type:'',frequency:param()})}};
  };
  const fresh=(withSound=true)=>{
    const p=mount({[key]:JSON.stringify(animationState)}); // (savedMatch was played on above)
    if(withSound){p.win.AudioContext=fakeAudio();p.doc.handlers.pointerdown?.();}
    // the hand lies under the table (the test table is at x 30–94, y 40–104)
    p.doc.querySelector('.hand-area').getBoundingClientRect=()=>({left:0,top:130,width:400,height:120});
    return p;
  };
  // 1) lift, then a tap on the felt plays it (once, with one sound)
  let p=fresh();
  p.nodes.rack.handlers.click({target:{closest:()=>cardEl(legal[0])}});
  assert.doesNotMatch(p.nodes.center.innerHTML,/played p0/);
  p.nodes.game.handlers.click({target:{closest:onTable}});
  assert.match(p.nodes.center.innerHTML,/played p0 arriving/);
  assert.equal(sounds.n,1);
  p.nodes.game.handlers.click({target:{closest:onTable}}); // a second tap: nothing lifted, not our turn
  assert.equal(p.state().hands[0].length,12);
  assert.equal(sounds.n,1);
  // 2) a tap on a button on the table never plays
  p=fresh();sounds.n=0;
  p.nodes.rack.handlers.click({target:{closest:()=>cardEl(legal[0])}});
  p.nodes.game.handlers.click({target:{closest:onTableButton}});
  assert.doesNotMatch(p.nodes.center.innerHTML,/played p0/);
  assert.equal(sounds.n,0);
  // 2b) a tap on a player's portrait (beside the felt) never plays
  p=fresh();sounds.n=0;
  p.nodes.rack.handlers.click({target:{closest:()=>cardEl(legal[0])}});
  p.nodes.game.handlers.click({target:{closest:onSeat}});
  assert.doesNotMatch(p.nodes.center.innerHTML,/played p0/);
  assert.equal(sounds.n,0);
  // 3b) dropped over your own hand: back to its place, not played
  p=fresh();sounds.n=0;
  p.nodes.rack.handlers.pointerdown({pointerId:11,button:0,clientX:200,clientY:220,target:{closest:()=>cardEl(legal[0])}});
  p.win.handlers.pointermove({pointerId:11,clientX:180,clientY:160,preventDefault(){}});
  p.win.handlers.pointerup({pointerId:11,clientX:180,clientY:160});
  assert.doesNotMatch(p.nodes.center.innerHTML,/played p0/);
  assert.equal(sounds.n,0);
  // 3c) dropped just beside the table (within its 28 px margin, not over the hand): played
  p=fresh();sounds.n=0;
  p.nodes.rack.handlers.pointerdown({pointerId:12,button:0,clientX:200,clientY:220,target:{closest:()=>cardEl(legal[0])}});
  p.win.handlers.pointermove({pointerId:12,clientX:115,clientY:60,preventDefault(){}});
  p.win.handlers.pointerup({pointerId:12,clientX:115,clientY:60});
  assert.match(p.nodes.center.innerHTML,/played p0 arriving/);
  assert.equal(sounds.n,1);
  // 3) drag onto the table (the test table is at x 30–94, y 40–104) plays it
  p=fresh();sounds.n=0;
  p.nodes.rack.handlers.pointerdown({pointerId:7,button:0,clientX:200,clientY:400,target:{closest:()=>cardEl(legal[0])}});
  p.win.handlers.pointermove({pointerId:7,clientX:60,clientY:70,preventDefault(){}});
  p.win.handlers.pointerup({pointerId:7,clientX:60,clientY:70});
  assert.match(p.nodes.center.innerHTML,/played p0 arriving/);
  assert.equal(sounds.n,1);
  // 4) dropped beside the table: not played, no sound; and the click after the drag is ignored
  p=fresh();sounds.n=0;
  p.nodes.rack.handlers.pointerdown({pointerId:8,button:0,clientX:200,clientY:400,target:{closest:()=>cardEl(legal[0])}});
  p.win.handlers.pointermove({pointerId:8,clientX:500,clientY:500,preventDefault(){}});
  p.win.handlers.pointerup({pointerId:8,clientX:500,clientY:500});
  p.nodes.rack.handlers.click({target:{closest:()=>cardEl(legal[0])}});
  assert.doesNotMatch(p.nodes.center.innerHTML,/played p0/);
  assert.equal(sounds.n,0);
  // 5) a short press is a tap (no drag): it lifts, as before
  p=fresh();
  p.nodes.rack.handlers.pointerdown({pointerId:9,button:0,clientX:200,clientY:400,target:{closest:()=>cardEl(legal[0])}});
  p.win.handlers.pointermove({pointerId:9,clientX:204,clientY:403,preventDefault(){}});
  p.win.handlers.pointerup({pointerId:9,clientX:204,clientY:403});
  p.nodes.rack.handlers.click({target:{closest:()=>cardEl(legal[0])}});
  assert.match(p.nodes.rack.innerHTML,new RegExp('class="card[^"]*lifted[^"]*"[^>]*data-card="'+legal[0]+'"'));
  // 5b) a lifted card goes back down as soon as another card is dragged (2026-12-05, the owner)
  if(legal.length>1){
    p=fresh();
    p.nodes.rack.handlers.click({target:{closest:()=>cardEl(legal[0])}});
    assert.match(p.nodes.rack.innerHTML,/lifted/);
    p.nodes.rack.handlers.pointerdown({pointerId:13,button:0,clientX:200,clientY:220,target:{closest:()=>cardEl(legal[1])}});
    p.win.handlers.pointermove({pointerId:13,clientX:200,clientY:180,preventDefault(){}});
    p.win.handlers.pointerup({pointerId:13,clientX:200,clientY:180}); // over the hand: back, not played
    assert.equal(p.state().hands[0].length,13);
    // nothing is lifted any more: a tap on the table afterwards plays nothing
    p.advance(500);
    p.nodes.game.handlers.click({target:{closest:onTable}});
    assert.equal(p.state().hands[0].length,13);
    assert.doesNotMatch(p.nodes.center.innerHTML,/played p0/);
  }
  // 6) an illegal card is never played, whichever way (it is not even lifted; a drag of it is refused)
  if(illegal!==undefined){
    p=fresh();sounds.n=0;
    p.nodes.rack.handlers.pointerdown({pointerId:10,button:0,clientX:200,clientY:400,target:{closest:()=>cardEl(illegal)}});
    p.win.handlers.pointermove({pointerId:10,clientX:60,clientY:70,preventDefault(){}});
    p.win.handlers.pointerup({pointerId:10,clientX:60,clientY:70});
    assert.equal(p.state().hands[0].length,13);
    assert.equal(sounds.n,0);
  }
  // 7) sound switched off: the play happens, silently
  p=mount({[key]:JSON.stringify(animationState),'bordino-hokm.design.v1':JSON.stringify({theme:'classic',mode:'light',paletteVersion:2,sound:'off'})});
  p.win.AudioContext=fakeAudio();p.doc.handlers.pointerdown?.();sounds.n=0;
  p.nodes.rack.handlers.click({target:{closest:()=>cardEl(legal[0])}});
  p.nodes.rack.handlers.click({target:{closest:()=>cardEl(legal[0])}});
  assert.match(p.nodes.center.innerHTML,/played p0 arriving/);
  assert.equal(sounds.n,0);
  console.log('Verified table-tap play, buttons and portraits never playing, drag onto / near / beside the table and back over the hand, tap vs drag, illegal cards refused and one card sound per accepted play (none when off).');
}
// Bordino (2026-12-05): the match length (3, 5 or 7 points) from the lobby's cards, and you at the table.
{
  const lengthButton=n=>({dataset:{target:String(n)}});
  const tap=(p,n)=>p.nodes.lengths.handlers.click({target:{closest:()=>lengthButton(n)}});
  // no saved match: one tap starts a match of that length, and the choice is remembered
  const db={};let p=mount(db);
  tap(p,3);
  assert.equal(p.state().target,3);
  assert.equal(JSON.parse(db['bordino-hokm.design.v1']).target,3);
  assert.match(p.nodes.handcount.textContent,/تا ۳/);
  // a match being played is not replaced by one tap: the start button confirms it
  p.click('home');
  const before=JSON.stringify(p.state().opening);
  tap(p,5);
  assert.equal(JSON.stringify(p.state().opening),before);
  assert.equal(p.nodes['new-game'].hidden,false); // «برگشت به بازی قبلی»
  p.click('start');
  assert.equal(p.state().target,5);
  // a reload keeps the match's own length; old saves without one play to 7
  const again=mount(db);assert.equal(again.state().target,5);
  const old=JSON.parse(db[key]);delete old.target;
  const legacy=mount({[key]:JSON.stringify(old)});assert.equal(legacy.win.HokmApp.info().target,7);
  // the app's settings set the next match's length, never the running one's
  assert.equal(again.win.HokmApp.target(7),7);assert.equal(again.state().target,5);
  assert.equal(again.win.HokmApp.target(9),7); // only 3, 5 or 7
  // you: the app's name (escaped) and profile picture on your seat; the others keep the app avatars
  again.win.HokmApp.me({name:'<b>سارا</b>',photo:"/media/me's photo.png"});
  const self=again.nodes['self-seat'].innerHTML;
  assert.match(self,/&#60;b&#62;سارا&#60;\/b&#62;/);
  assert.doesNotMatch(self,/<b>سارا/);
  assert.match(self,/url\('\/media\/me%27s%20photo\.png'\),url\('\/bd\/avatars\/(male|female)_\d{3}\.webp'\)/);
  assert.match(again.nodes['east-seat'].innerHTML,/url\('\/bd\/avatars\/(male|female)_\d{3}\.webp'\)/);
  again.win.HokmApp.me({name:'x',photo:'javascript:alert(1)'});
  assert.doesNotMatch(again.nodes['self-seat'].innerHTML,/javascript/);
  console.log('Verified match length 3/5/7 from the lobby (one tap, confirm over a running match, remembered, saved with the match, old saves 7) and your name and photo at the table.');
}
// Detect replacement of the actual nodes even if their new markup would be identical.
let markup=center.innerHTML,writes=0,appends=0;
Object.defineProperty(center,'innerHTML',{get:()=>markup,set:value=>{writes++;markup=value}});
center.insertAdjacentHTML=(where,html)=>{assert.equal(where,'beforeend');appends++;markup+=html};
for(let seat=1;seat<4;seat++){
  const table=live.state().table;
  live.advance(profiles.moveDelay(table.seed,table.plays));
  assert.match(markup,new RegExp('played p'+seat+' arriving'));
  assert.equal(appends,seat);
  assert.equal(writes,0);
  assert.deepEqual(visibleCounts(live),positions.map((_,i)=>i<=seat?12:13));
}
assert.equal(live.state().phase,'collect');
assert.equal(live.nextDelay(),1520);
assert.equal(regexCount(live.nodes.piles.innerHTML,/packet card-back landing/g),1);
const takingTeam=H.team(live.state().win);
assert.equal(center.dataset.taker,['ours','theirs'][takingTeam]);
assert.equal(live.nodes.msg.textContent,'');
assert.equal(live.nodes['phase-status'].hidden,true);
assert.equal((markup.match(/class="card played /g)||[]).length,4);
live.tick();
assert.equal(writes,1);
assert.equal(markup,'');
assert.deepEqual(visibleCounts(live),[12,12,12,12]);
assert.equal(live.nodes.msg.textContent,'');
assert.equal(live.state().won[takingTeam],1);
assert.match(live.nodes.piles.innerHTML,/packet card-back"><b>۱/);
assert.equal(regexCount(live.nodes.piles.innerHTML,/class="captured /g),1);
console.log('Verified four live seat arrivals, stationary restored cards and collection after the fourth landing.');

// The turn deadline is independent of re-rendering and a late timer never plays twice.
function timedHand(){
  const s=H.deal([0,0],3);
  H.choose(s,1);
  s.hands=[0,1,2,3].map(seat=>Array.from({length:13},(_,i)=>4*i+seat));
  H.play(s,3,3);
  return s;
}
function tap(p,card){
  const button={dataset:{card:String(card)},getAttribute:()=>null,hasAttribute:k=>k==='data-card'};
  // (Bordino: lift, then play)
  p.nodes.rack.handlers.click({target:{closest:()=>button}});
  p.nodes.rack.handlers.click({target:{closest:()=>button}});
}
const timed=timedHand(),allowed=H.legal(timed),reminder='turn-reminder';
for(const reduced of [false,true]){
  const p=mount({[key]:JSON.stringify(timed)},reduced);
  assert.match(p.nodes['self-seat'].innerHTML,/nameplate timed/);
  for(const id of ['self-seat','seats','west-seat','east-seat'])assert.doesNotMatch(p.nodes[id].innerHTML,/seconds-left/);
  assert.equal(p.nodes.game.style['--clock-duration'],'15000ms');
  for(const id of ['seats','west-seat','east-seat'])assert.doesNotMatch(p.nodes[id].innerHTML,/nameplate timed/);
  assert.equal(p.nodes.msg.textContent,'');
  p.advance(4999);assert.equal(p.nodes[reminder].textContent,'');
  p.advance(1);assert.equal(p.nodes[reminder].textContent,'نوبت شماست');
  p.advance(9999);assert.equal(p.state().trick.length,1);
  p.advance(1);assert.equal(p.state().trick.length,2);
  assert.equal(p.state().trick[1].seat,0);
  assert.ok(allowed.includes(p.state().trick[1].card));
  assert.equal(p.nodes[reminder].textContent,'');
  assert.doesNotMatch(p.nodes['self-seat'].innerHTML,/nameplate timed/);
  assert.match(p.nodes['east-seat'].innerHTML,/nameplate timed/);
  const table=p.state().table;
  p.advance(profiles.moveDelay(table.seed,table.plays)-1);assert.equal(p.state().trick.length,2);
  p.advance(1);assert.equal(p.state().trick.length,3);
}
const manual=mount({[key]:JSON.stringify(timed)});
manual.advance(14999);
const staleCallback=manual.timers.values().next().value.fn;
tap(manual,16);assert.equal(manual.state().trick.length,1); // Must follow spades.
tap(manual,allowed[0]);staleCallback();manual.advance(1);
assert.deepEqual(manual.state().trick[1],{seat:0,card:allowed[0]});
assert.equal(manual.state().trick.length,2);
assert.equal(manual.nodes[reminder].textContent,'');
const pausedDb={[key]:JSON.stringify(timed)};
const paused=mount(pausedDb);
paused.advance(4200);paused.click('help');paused.advance(30000);
assert.equal(paused.state().turnClock.remaining,10800);
paused.click('dismiss');paused.advance(800);
assert.equal(paused.nodes[reminder].textContent,'نوبت شماست');
paused.click('home');paused.advance(1000);paused.click('start');
assert.equal(paused.nodes.game.style['--clock-duration'],'9000ms');
// Bordino (2026-12-05, the owner): the match no longer waits while you are away. Nothing runs while
// the page is hidden; on your return the time away is played at the table's own timings.
const handBefore=paused.state().hands[0].length;
paused.doc.hidden=true;paused.doc.handlers.visibilitychange();
assert.equal(paused.state().awayAt,1000000+4200+30000+800+1000); // (the moment you left)
paused.advance(20000);
assert.equal(paused.timers.size,0);
paused.doc.hidden=false;paused.doc.handlers.visibilitychange();
// 20 s away, 9 s left on your clock: your card was played for you, and the others went on after it
assert.equal(paused.state().hands[0].length,handBefore-1);
assert.equal(paused.state().awayAt,undefined);
assert.ok(paused.state().trick.length>=2||paused.state().phase!=='play');
// away for less than your clock: nothing is played, the clock has run down by that much
{
  const short=mount({[key]:JSON.stringify(timed)});
  short.advance(1000);
  short.doc.hidden=true;short.doc.handlers.visibilitychange();short.advance(5000);
  short.doc.hidden=false;short.doc.handlers.visibilitychange();
  assert.equal(short.state().trick.length,1);
  assert.equal(short.nodes.game.style['--clock-duration'],'9000ms');
}
// closed for days: the match went on to its end without you, and it shows as over
paused.advance(2500);paused.win.handlers.pagehide();
const resumed=mount(pausedDb,false,1000000+3*24*3600*1000); // (days away: any match has ended, however its deals fall)
assert.equal(resumed.state().phase,'finished');
assert.equal(resumed.state().endedAway,true);
assert.ok(Math.max(...resumed.state().score)>=7);
assert.match(resumed.nodes.center.innerHTML,/در نبودِ تو تمام شد/);
assert.equal(resumed.nodes.actionbox.hidden,false); // «بازی دوباره»
// If the page closed without a pause event the saved deadline still applies.
const expired=timedHand();
expired.turnClock={seat:0,remaining:15000,deadline:999999};
const late=mount({[key]:JSON.stringify(expired)});
assert.equal(late.state().trick[1].seat,0);
console.log('Verified 5-second reminder, 15-second legal autoplay, manual play, fast bot turns, the rules sheet pausing, time away replayed (short, past your clock, a whole match), reload and stale callbacks.');

// Exercise all ten move delays against the same visible 15-second turn clock.
for(let plays=0;plays<10;plays++){
  const seat=1+plays%3;
  const s=H.deal([0,0],seat);
  H.choose(s,0);
  s.table={seed:0,plays};
  const wait=profiles.moveDelay(0,plays);
  const p=mount({[key]:JSON.stringify(s)});
  const style=p.nodes.game.style;
  assert.equal(style['--clock-duration'],'15000ms');
  p.advance(500);
  p.click('help');p.advance(4000);p.click('dismiss');
  assert.equal(style['--clock-duration'],'14500ms');
  assert.equal(Number(style['--clock-start']),500/15000);
  p.advance(499);
  if(wait>1000){
    p.advance(1);
    assert.equal(Number(style['--clock-progress']),1000/15000);
    p.advance(wait-1001);
  }
  assert.equal(p.state().trick.length,0);
  p.advance(1);
  assert.equal(p.state().trick.length,1);
  assert.equal(p.state().trick[0].seat,seat);
  assert.equal(style['--clock-duration'],'15000ms');
}
console.log('Verified identical 15-second clocks, fractional progress on resume and exact play at all ten move delays.');

// An old save receives a roster once. Pausing mid-delay or moving to the next hand keeps it.
const cpu=H.deal([0,0],1);
H.choose(cpu,0);
const db={[key]:JSON.stringify(cpu)};
let match=mount(db);
const seed=match.state().table.seed;
const wait=profiles.moveDelay(seed,0);
const seatMarkup=()=>['self-seat','seats','east-seat','west-seat'].map(id=>match.nodes[id].innerHTML).join('');
const names=()=>[...seatMarkup().matchAll(/class="seat-name" title="([^"]+)"/g)].map(m=>m[1]);
const originalNames=names();
const roster=profiles.lineup(seed);
assert.match(match.nodes['east-seat'].innerHTML,/class="seat east/);
assert.match(match.nodes['west-seat'].innerHTML,/class="seat west/);
assert.doesNotMatch(match.nodes.seats.innerHTML,/class="seat (east|west)/);
assert.equal(originalNames[0],roster[0].name);
assert.deepEqual(new Set(originalNames),new Set(roster.map(p=>p.name)));
assert.equal(regexCount(seatMarkup(),/class="avatar[ "]/g),4); // (Bordino: "avatar app-avatar", the app's portraits)
assert.doesNotMatch(seatMarkup(),/ربات|یار شما|حریف|شما/);
for(const id of ['our-wins','their-wins']){
  assert.equal(match.nodes[id].innerHTML.replace(/<[^>]+>/g,''),'۰');
}
match.advance(400);match.click('help');match.advance(10000);match.click('dismiss');
match=mount(db,false,1010400);
assert.deepEqual(names(),originalNames);
match.advance(wait-401);assert.equal(match.state().trick.length,0);
match.advance(1);assert.equal(match.state().trick.length,1);
assert.equal(match.state().table.plays,1);
const result=match.state();
Object.assign(result,{phase:'handOver',win:1,award:1,won:[0,7]});
const resultDb={[key]:JSON.stringify(result)};
match=mount(resultDb);
assert.doesNotMatch(match.nodes.center.innerHTML,/برنده شد|پایان دست/);
const round=match.state().round;
assert.equal(match.nodes.actionbox.hidden,true);
match.advance(900);
match.click('help');match.advance(8500);match.click('dismiss');
match=mount(resultDb,false,1009400);
assert.equal(match.nextDelay(),2100);
match.advance(2099);assert.equal(match.state().round,round);
match.advance(1);assert.equal(match.state().round,round+1);
assert.equal(match.nodes.game.dataset.deal,'first');
assert.equal(match.state().phase,'trump');
assert.deepEqual(match.state().score,result.score);
assert.deepEqual(names(),originalNames);
assert.deepEqual(match.state().table,{seed,plays:1});
// Reloading a live deal skips its visual, and never repeats the award or the deal.
const rejoined=mount(resultDb);
assert.deepEqual(rejoined.state().hands,match.state().hands);
assert.equal(rejoined.nodes['deal-flight'].innerHTML,'');
const final=mount({[key]:JSON.stringify({...result,score:[0,7],phase:'finished'})});
final.advance(9000);
assert.equal(final.state().phase,'finished');
assert.equal(final.nodes.actionbox.hidden,false);
assert.equal(final.timers.size,0);
console.log('Verified fast staged dealing, full decision time and automatic hand progression at 3000 ms.');
console.log('Verified 500 names in both scripts, four avatars, ten paced moves averaging 1500 ms and stable match identities.');

const away=mount({[key]:JSON.stringify(timed)});
away.click('home');
away.advance(14999);
assert.equal(away.state().trick.length,1);
away.advance(1);
assert.equal(away.state().trick[1].seat,0);
while(away.state().phase!=='finished')away.tick();
assert.equal(away.nodes.lobby.hidden,false);
const finalScore=away.state().score;
away.click('start');
assert.equal(away.state().phase,'finished');
assert.deepEqual(away.state().score,finalScore);
assert.equal(away.nodes.game.hidden,false);
console.log('Verified an entire match in the menu, automatic legal play and return to the final score.');
// Bordino (2026-12-05): a new match is paid for first (the app's entry fee), a continued one never.
(async()=>{
  const settle=()=>new Promise(r=>setImmediate(r));
  const db={};const p=mount(db);
  let asked=0,answer=false;
  p.win.HokmApp.beforeNewMatch=()=>{asked++;return Promise.resolve(answer);};
  p.nodes.lengths.handlers.click({target:{closest:()=>({dataset:{target:'3'}})}});
  await settle();
  assert.equal(asked,1);assert.equal(db[key],undefined); // refused (no coins): no match
  answer=true;
  p.nodes.lengths.handlers.click({target:{closest:()=>({dataset:{target:'3'}})}});
  p.nodes.lengths.handlers.click({target:{closest:()=>({dataset:{target:'3'}})}}); // a double tap
  await settle();
  assert.equal(asked,2);assert.equal(p.state().target,3);
  p.click('home');p.click('start'); // continuing: free, nobody asked
  await settle();
  assert.equal(asked,2);
  p.win.HokmApp.fee(20);
  assert.equal(p.nodes['lengths-fee'].hidden,false);assert.match(p.nodes['lengths-fee'].textContent,/۲۰ سکه/);
  assert.match(p.nodes.action.textContent,/بازی دوباره · ۲۰ سکه/);
  p.win.HokmApp.fee(0);assert.equal(p.nodes['lengths-fee'].hidden,true);
  console.log('Verified the entry fee: a new match only once paid (refused → none, a double tap pays once), continuing free, the fee shown.');
})().catch(e=>{console.error(e);process.exit(1);});
// Bordino (2026-12-06): «بریدن» cracks the glass under the cutting trump, and again under each higher
// trump after it; a lower trump, or trumps led, crack nothing. ♣ is green; J/Q/K carry «س»/«ب»/«ش».
{
  const card=(suit,rank)=>suit*13+rank-2; // (♠0 ♥1 ♦2 ♣3)
  const table=(trump,trick)=>{
    const s=H.deal([0,0],1);H.choose(s,trump);
    s.trick=trick.map(([seat,c])=>({seat,card:c}));
    for(const {card:c} of s.trick)for(const h of s.hands){const i=h.indexOf(c);if(i>=0)h.splice(i,1);}
    s.turn=(trick[trick.length-1][0]+1)%4;s.phase='play';s.table={seed:5,plays:0};
    return s;
  };
  const cracks=s=>{const p=mount({[key]:JSON.stringify(s)});return [...p.nodes.center.innerHTML.matchAll(/class="crack p(\d)[^"]*" style="--crack:(\d)"/g)].map(m=>[Number(m[1]),Number(m[2])]);};
  // hearts led, ♠ trump: seat 2 cuts (crack 1), seat 3 under-trumps lower (none)
  assert.deepEqual(cracks(table(0,[[1,card(1,5)],[2,card(0,9)],[3,card(0,4)]])),[[2,1]]);
  // and seat 3 over-cuts higher: a second, bigger crack
  assert.deepEqual(cracks(table(0,[[1,card(1,5)],[2,card(0,9)],[3,card(0,12)]])),[[2,1],[3,2]]);
  // trumps led: nothing cracks
  assert.deepEqual(cracks(table(0,[[1,card(0,5)],[2,card(0,9)]])),[]);
  // following suit: nothing
  assert.deepEqual(cracks(table(0,[[1,card(1,5)],[2,card(1,9)]])),[]);
  // the card that cracks it is named so for screen readers
  const p=mount({[key]:JSON.stringify(table(0,[[1,card(1,5)],[2,card(0,9)]]))});
  assert.match(p.nodes.center.innerHTML,/class="card played p2 cut[^"]*"[^>]*aria-label="[^"]*، بُرید"/);
  // ♣ green; the court cards' Persian initials
  const clubs=mount({[key]:JSON.stringify(table(0,[[1,card(3,11)],[2,card(3,12)],[3,card(3,13)]]))}).nodes.center.innerHTML;
  assert.equal((clubs.match(/class="card played p\d green"/g)||[]).length,3);
  for(const fa of ['س','ب','ش'])assert.match(clubs,new RegExp('<small class="rank-fa" aria-hidden="true">'+fa+'</small>'));
  console.log('Verified the glass crack (cut, over-cut, lower trump, trumps led, following suit), green clubs and the J/Q/K Persian initials.');
}
