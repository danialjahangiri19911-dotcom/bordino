'use strict';
const el=id=>document.getElementById(id);
const suits=['پیک','دل','خشت','گشنیز'], symbols=['♠','♥','♦','♣'];
const fa=n=>new Intl.NumberFormat('fa-IR').format(n);
// Bordino (2026-12-06, the owner): ♣ in green, so it is never taken for ♠ in a fanned hand.
const ink=i=>i===1||i===2?'red':i===3?'green':'';
const face=c=>({11:'J',12:'Q',13:'K',14:'A'}[Hokm.rank(c)]||String(Hokm.rank(c)));
const nameCard=c=>(['سرباز','بی‌بی','شاه','آس'][Hokm.rank(c)-11]||fa(Hokm.rank(c)))+' '+suits[Hokm.suit(c)];
// The fan places its first card on the left. Ascending ranks put each ace on the right.
// Bordino (2026-12-04): suits alternate black, red, black, red (♠ ♥ ♣ ♦) so two suits of one colour
// never touch; with three suits the lone colour sits in the middle. Only two suits of one colour cannot
// be separated: fan() then leaves a wider gap between them.
const suitOrder=present=>{
  const black=[0,3].filter(s=>present.has(s)),red=[1,2].filter(s=>present.has(s));
  const [more,less]=black.length>=red.length?[black,red]:[red,black];
  const out=[];for(let i=0;i<more.length;i++){out.push(more[i]);if(i<less.length)out.push(less[i]);}
  return out;
};
const orderCards=cards=>{const order=suitOrder(new Set(cards.map(Hokm.suit)));return [...cards].sort((a,b)=>order.indexOf(Hokm.suit(a))-order.indexOf(Hokm.suit(b))||Hokm.rank(a)-Hokm.rank(b));};
// Bordino (2026-12-04): a playable card is lifted by the first tap and played by a second tap on it.
let liftedCard=null;
// (Bordino: the player's reduced-motion setting, for the drag return and the sound's timing)
const reduceMotion=typeof matchMedia==='function'?matchMedia('(prefers-reduced-motion: reduce)'):{matches:false};
// Bordino (2026-12-04): each account keeps its own saved match on a shared phone (?player=… from the app).
const keyFor=new URLSearchParams(location.search).get('player');
const key='bordino-hokm.round.v1'+(keyFor&&/^[a-z0-9]{1,32}$/.test(keyFor)?':'+keyFor:''),prefKey='bordino-hokm.design.v1';
function read(k){try{return JSON.parse(localStorage.getItem(k))}catch{return null}}
function store(k,v){try{localStorage.setItem(k,JSON.stringify(v))}catch{}}
const supplied=new URLSearchParams(location.search);
// Bordino (2026-12-05): inside the app, its own header (look, sound, settings, help, exit) replaces this page's top bar.
if(supplied.get('shell')==='app')document.documentElement.classList.add('in-app');
const tablePreview=supplied.get('preview')==='table';
let state=tablePreview?exampleTable():read(key);
if(!state||state.version!==1||!Array.isArray(state.hands)||state.hands.length!==4||!['hakim','trump','play','collect','handOver','finished'].includes(state.phase))state=null;
let players=[];
let me={name:'',photo:''};
const escapeHTML=text=>String(text).replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
// A portrait's CSS, safe inside a style="" attribute: the profile photo when there is one, over the app
// avatar (shown instead if the photo cannot load); old saves without either keep the game's own sheet.
function avatarStyle(player){
  const url=u=>"url('"+String(u).replace(/['"\\\n\r<>()\s]/g,c=>'%'+c.charCodeAt(0).toString(16).padStart(2,'0'))+"')";
  const layers=[player.photo,player.appAvatar&&'/bd/avatars/'+player.appAvatar+'.webp'].filter(Boolean);
  if(!layers.length)return 'background-position:'+(player.avatar%4*100/3)+'% '+(Math.floor(player.avatar/4)*100/3)+'%';
  return ('background-image:'+layers.map(url).join(',')+';background-size:cover;background-position:center').replace(/&/g,'&amp;');
}
function seatPlayers(){
  if(!Number.isInteger(state.table?.seed)||!Number.isSafeInteger(state.table.plays)||state.table.plays<0){
    state.table={seed:HokmPlayers.seedFor(state.opening?.cards||[],Date.now()),plays:0};
    saveRound();
  }
  players=HokmPlayers.lineup(state.table.seed);
  // Bordino (2026-12-05): your own seat shows you as the app knows you (your profile picture and name,
  // handed over by the app; HokmApp.me below); the computer players keep their names and app avatars.
  if(me.photo)players[0].photo=me.photo;
  if(me.name)players[0].name=me.name;
}
if(state){Hokm.restorePiles(state);Hokm.restoreHandWins(state);Hokm.restoreFirstPackets(state);seatPlayers();}
let pref=read(prefKey)||{theme:'classic',mode:'system'};
if(!pref.paletteVersion&&pref.theme==='soft')pref.theme='classic';
pref.paletteVersion=2;
if(pref.sound!=='off')pref.sound='on'; // (Bordino 2026-12-05: card sound, on unless switched off)
if(['classic','soft','adventure','neon'].includes(supplied.get('theme')))pref.theme=supplied.get('theme');
if(['system','light','dark'].includes(supplied.get('mode')))pref.mode=supplied.get('mode');
const device=matchMedia('(prefers-color-scheme: dark)');
function setLook(){
 document.documentElement.dataset.theme=pref.theme;
 document.documentElement.dataset.mode=pref.mode==='system'?(device.matches?'dark':'light'):pref.mode;
 document.querySelector('meta[name=theme-color]').content=getComputedStyle(document.documentElement).getPropertyValue('--bg').trim();
}
setLook();device.addEventListener('change',setLook);
let timer;
let dealAnimation=null;
let teamDraw=null;
const cardTravelMs=255,cardSpacingMs=90;
// Bordino (2026-12-11, the owner): a match that is over opens on the first page (lengths to pick), never
// on its old table and without «دیدن نتیجهٔ بازی» (its result was shown when it ended); one still going
// opens at its table as before.
if(state?.phase==='finished')state.resultSeen=true;
let atTable=Boolean(state)&&state.phase!=='finished';
let resultWaiting=false;
let replacing=false;
const turnLimit=15000,remindAfter=5000;
const betweenHandsMs=3000;
const gatherHoldMs=1050,gatherTravelMs=470;
el('game').style.setProperty('--gather-hold',gatherHoldMs+'ms');
el('game').style.setProperty('--gather-travel',gatherTravelMs+'ms');
el('game').style.setProperty('--gather-blend','140ms');
const drawFlightMs=130,drawFlipMs=28;
el('game').style.setProperty('--draw-flight',drawFlightMs+'ms');
el('game').style.setProperty('--draw-flip',drawFlipMs+'ms');
function reelPlayer(player,finalSeat){
  return '<div class="reel-player" '+(finalSeat===undefined?'aria-hidden="true"':'data-result="'+finalSeat+'"')+'><i class="avatar app-avatar" style="'+avatarStyle(player)+'"></i><bdi>'+player.name+'</bdi></div>';
}
function startTeamDraw(){
  const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
  const panel=el('team-draw');
  const stops=[0,1470,1920,1660],lengths=[0,9,13,11];
  const reels=players.map((person,seat)=>{
    const rows=[];
    for(let i=0;i<lengths[seat];i++){
      const candidate=HokmPlayers.lineup(state.table.seed+4*i+seat+1)[seat];
      rows.push(reelPlayer(candidate));
    }
    rows.push(reelPlayer(person,seat));
    return '<div class="reel-window"><div class="reel-strip" style="--spin:'+stops[seat]+'ms;--steps:'+lengths[seat]+'">'+rows.join('')+'</div></div>';
  });
  const group=(title,a,b)=>'<section><h3>'+title+'</h3><div class="reel-pair">'+reels[a]+reels[b]+'</div></section>';
  panel.innerHTML='<div class="draw-board"><h2>قرعه‌کشی تیم‌ها</h2>'+group('تیم شما',0,2)+group('تیم مقابل',1,3)+'</div><div id="seat-flights" aria-hidden="true"></div>';
  panel.dataset.stage='spin';
  panel.hidden=false;
  teamDraw={reduced,until:Date.now()+(reduced?800:2220)};
}
function seatDrawnPlayers(){
  const panel=el('team-draw');
  const targets=['self-seat','east-seat','seats','west-seat'];
  const flights=players.map((player,seat)=>{
    const from=panel.querySelector('[data-result="'+seat+'"] .avatar').getBoundingClientRect();
    const to=el(targets[seat]).querySelector('.nameplate .avatar').getBoundingClientRect();
    const dx=to.left+to.width/2-from.left-from.width/2;
    const dy=to.top+to.height/2-from.top-from.height/2;
    return '<i class="avatar seat-flight" style="left:'+from.left+'px;top:'+from.top+'px;width:'+from.width+'px;height:'+from.height+'px;--dx:'+dx+'px;--dy:'+dy+'px;--scale:'+(to.width/Math.max(1,from.width))+';'+avatarStyle(player)+'"></i>';
  });
  panel.querySelector('#seat-flights').innerHTML=flights.join('');
  panel.dataset.stage='seat';
  teamDraw.until=Date.now()+360;
}
function finishTeamDraw(){
  teamDraw=null;
  el('team-draw').hidden=true;
  el('team-draw').innerHTML='';
}
function saveRound(){if(!tablePreview)store(key,state);}
function sync(newPlay=false){render(newPlay);saveRound();}
function playCard(seat,card){
  if(Hokm.play(state,seat,card)){
    if(seat!==0)state.table.plays++;
    delete state.turnClock;
    sync(true);
    cardSound(); // (only an accepted play reaches here: never an invalid one, once per card)
    if(cutLevels(state).has(state.trick.length-1))glassSound();
  }
}
// ── Bordino (2026-12-05): the card sound ── a short, soft placement "tap", made in the browser (a burst
// of filtered noise and a low thump; no recorded or borrowed sound). It starts after the player's first
// touch or key (browsers allow sound only then), lands with the card (its flight is 0.4 s), and follows
// the «صدا» switch in the settings sheet (remembered with the look).
let audio=null,noise=null;
function unlockAudio(){
  if(pref.sound==='off')return;
  try{
    if(!audio){const C=window.AudioContext||window.webkitAudioContext;if(!C)return;audio=new C();}
    if(audio.state==='suspended')audio.resume();
  }catch{audio=null;}
}
document.addEventListener('pointerdown',unlockAudio,{passive:true});
document.addEventListener('keydown',unlockAudio);
function cardSound(){
  if(pref.sound==='off'||!audio||audio.state!=='running'||document.hidden)return;
  try{
    const t=audio.currentTime+(reduceMotion.matches?0:.3);
    if(!noise){
      const len=Math.floor(audio.sampleRate*.09);
      noise=audio.createBuffer(1,len,audio.sampleRate);
      const d=noise.getChannelData(0);
      for(let i=0;i<len;i++)d[i]=(Math.random()*2-1)*Math.pow(1-i/len,3);
    }
    const src=audio.createBufferSource();src.buffer=noise;
    const band=audio.createBiquadFilter();band.type='bandpass';band.frequency.value=2300;band.Q.value=.9;
    const g=audio.createGain();
    g.gain.setValueAtTime(.0001,t);g.gain.exponentialRampToValueAtTime(.2,t+.005);g.gain.exponentialRampToValueAtTime(.0001,t+.085);
    src.connect(band).connect(g).connect(audio.destination);src.start(t);src.stop(t+.1);
    const thump=audio.createOscillator();thump.type='sine';
    thump.frequency.setValueAtTime(180,t);thump.frequency.exponentialRampToValueAtTime(85,t+.06);
    const tg=audio.createGain();
    tg.gain.setValueAtTime(.0001,t);tg.gain.exponentialRampToValueAtTime(.1,t+.004);tg.gain.exponentialRampToValueAtTime(.0001,t+.07);
    thump.connect(tg).connect(audio.destination);thump.start(t);thump.stop(t+.08);
  }catch{}
}
// (2026-12-06) a short glass crack, made here like the card sound: a bright noise burst and a few
// high pings, landing with the card; the same «صدای کارت‌ها» switch.
let glass=null;
function glassSound(){
  if(pref.sound==='off'||!audio||audio.state!=='running'||document.hidden)return;
  try{
    const t=audio.currentTime+(reduceMotion.matches?0:.32);
    if(!glass){
      const len=Math.floor(audio.sampleRate*.22);
      glass=audio.createBuffer(1,len,audio.sampleRate);
      const d=glass.getChannelData(0);
      for(let i=0;i<len;i++)d[i]=(Math.random()*2-1)*Math.pow(1-i/len,4);
    }
    const src=audio.createBufferSource();src.buffer=glass;
    const hp=audio.createBiquadFilter();hp.type='highpass';hp.frequency.value=3200;
    const g=audio.createGain();
    g.gain.setValueAtTime(.0001,t);g.gain.exponentialRampToValueAtTime(.16,t+.004);g.gain.exponentialRampToValueAtTime(.0001,t+.2);
    src.connect(hp).connect(g).connect(audio.destination);src.start(t);src.stop(t+.23);
    for(const [f,at] of [[3900,0],[5200,.03],[4500,.07]]){
      const ping=audio.createOscillator();ping.type='triangle';ping.frequency.setValueAtTime(f,t+at);
      const pg=audio.createGain();
      pg.gain.setValueAtTime(.0001,t+at);pg.gain.exponentialRampToValueAtTime(.035,t+at+.003);pg.gain.exponentialRampToValueAtTime(.0001,t+at+.12);
      ping.connect(pg).connect(audio.destination);ping.start(t+at);ping.stop(t+at+.13);
    }
  }catch{}
}
function exampleTable(){
  const sample=Hokm.deal([1,2],0,4,[1,2]);
  sample.hands=[
    [49,13,25,39,9,17,4,24,41,12,51,16,0],
    [14,18,26,7,27,35,46,33,1,34,32,36,19],
    [37,31,6,2,23,42,21,10,30,47,40,45,22],
    [48,15,28,8,5,3,11,43,38,44,50,29,20]
  ];
  Hokm.choose(sample,2);
  // Replay the public example so its layout is independent of bot strategy.
  const opening=[25,14,21,15,12,1,2,3,51,46,40,43,13,18,22,20,42,44,49,26,19,23,28,16,5];
  for(const card of opening){
    Hokm.play(sample,sample.turn,card);
    if(sample.phase==='collect')Hokm.collect(sample);
  }
  return sample;
}
function timeLeft(clock,now=Date.now(),limit=turnLimit){
  return Math.max(0,Math.min(limit,clock.deadline===null?clock.remaining:clock.deadline-now));
}
function prepareClock(paused,key,seat,limit){
  const now=Date.now();
  let clock=state[key];
  if(!clock||clock.seat!==seat||!Number.isFinite(clock.remaining)||
     (clock.deadline!==null&&!Number.isFinite(clock.deadline))){
    clock=state[key]={seat,remaining:limit,deadline:null};
  }
  if(paused&&clock.deadline!==null){
    clock.remaining=timeLeft(clock,now,limit);clock.deadline=null;saveRound();
  }else if(!paused&&clock.deadline===null){
    clock.deadline=now+timeLeft(clock,now,limit);saveRound();
  }
  return clock;
}
function showReminder(show){
  const node=el('turn-reminder'),text=show?'نوبت شماست':'';
  if(node.textContent!==text)node.textContent=text;
}
function runPlayClock(clock){
  if(state?.phase!=='play'||state.turn!==clock.seat||clock!==state.turnClock||clock.deadline===null||
     document.hidden||(atTable&&el('sheet').open))return;
  const remaining=timeLeft(clock),elapsed=turnLimit-remaining;
  const playAt=clock.seat===0?turnLimit:HokmPlayers.moveDelay(state.table.seed,state.table.plays);
  const untilPlay=playAt-elapsed;
  if(untilPlay<=0){
    playCard(clock.seat,Hokm.bot(state));
    return;
  }
  el('game').style.setProperty('--clock-progress',String(elapsed/turnLimit));
  showReminder(clock.seat===0&&elapsed>=remindAfter);
  timer=setTimeout(()=>runPlayClock(clock),Math.min(untilPlay,remaining%1000||1000));
}
// ── Bordino (2026-12-05, the owner): the match never waits for you ──
// Leaving the page (another app page, another app, a closed phone) used to pause the match. Now the time
// you were away is noted (state.awayAt) and, when you are back, everything that would have happened
// meanwhile is played at once, on the same timings as at the table: each computer player after its usual
// delay, your own turn after your 15 seconds (the card the clock would have played for you), the pause
// between hands. A match that ended meanwhile is simply over («تمام شد»); one still going is joined
// where it stands. The rules and the players are the game's own; only waiting is skipped.
const awayDealMs=1500,awayRevealMs=600; // (what a deal and an opening draw take at the table)
function clockLeft(key,seat,limit=turnLimit){const c=state[key];return c&&c.seat===seat&&Number.isFinite(c.remaining)?timeLeft(c,Date.now(),limit):limit;}
function catchUp(ms){
 if(teamDraw)finishTeamDraw();
 endDealAnimation();
 let t=ms,guard=0;
 while(t>0&&guard++<20000){
  const s=state;
  if(s.phase==='finished')break;
  if(s.phase==='hakim'){
   if(t<awayRevealMs)break;
   t-=awayRevealMs;Hokm.revealHakim(s);
   if(s.phase==='trump')t-=awayDealMs;
  }else if(s.phase==='trump'){
   const wait=s.hakim===0?clockLeft('trumpClock',0):450;
   if(t<wait){if(s.hakim===0)s.trumpClock={seat:0,remaining:wait-t,deadline:null};break;}
   t-=wait;Hokm.choose(s,Hokm.autoTrump(s,Math.random));delete s.trumpClock;t-=awayDealMs;
  }else if(s.phase==='play'){
   const remaining=clockLeft('turnClock',s.turn),played=turnLimit-remaining;
   const playAt=s.turn===0?turnLimit:HokmPlayers.moveDelay(s.table.seed,s.table.plays);
   const wait=Math.max(0,playAt-played);
   if(t<wait){s.turnClock={seat:s.turn,remaining:remaining-t,deadline:null};break;}
   t-=wait;const seat=s.turn;
   if(!Hokm.play(s,seat,Hokm.bot(s)))break;
   if(seat!==0)s.table.plays++;
   delete s.turnClock;
  }else if(s.phase==='collect'){
   const wait=gatherHoldMs+gatherTravelMs;
   if(t<wait)break;
   t-=wait;Hokm.collect(s);
  }else if(s.phase==='handOver'){
   const wait=clockLeft('nextHandClock',null,betweenHandsMs);
   if(t<wait){s.nextHandClock={seat:null,remaining:wait-t,deadline:null};break;}
   t-=wait;const table=s.table;state=Hokm.advance(s);state.table=table;t-=awayDealMs;
  }else break;
 }
 if(state.phase==='finished')state.endedAway=true;
}
function schedule(suspend=false){
 clearTimeout(timer);
 const away=suspend===true||document.hidden;
 // (the moment you left, once; an open rules sheet is not «away»: the table still waits for it)
 if(away&&state&&!tablePreview&&!state.awayAt&&state.phase!=='finished'){state.awayAt=Date.now();saveRound();}
 if(!away&&state?.awayAt){
   const gone=Date.now()-state.awayAt;
   delete state.awayAt;
   if(gone>0&&state.phase!=='finished'){catchUp(gone);saveRound();render();return;} // (render schedules again)
   saveRound();
 }
 const paused=away||(atTable&&el('sheet').open);
 if(paused&&dealAnimation)endDealAnimation();
 const clock=state?.phase==='play'&&!dealAnimation?prepareClock(paused,'turnClock',state.turn,turnLimit):null;
 const trumpClock=state?.phase==='trump'&&state.hakim===0&&!dealAnimation?prepareClock(paused,'trumpClock',0,turnLimit):null;
 const handClock=state?.phase==='handOver'?prepareClock(paused,'nextHandClock',null,betweenHandsMs):null;
 if(!state){showReminder(false);return;}
 if(clock){
   const remaining=timeLeft(clock),style=el('game').style;
   const progress=String((turnLimit-remaining)/turnLimit);
   style.setProperty('--clock-start',progress);
   style.setProperty('--clock-duration',remaining+'ms');
   style.setProperty('--clock-progress',progress);
 }
 el('game').dataset.clock=paused?'paused':'running';
 el('rack').innerHTML=humanHand();
 el('seats').innerHTML=[2,1,3].map(hiddenHandHTML).join('')+seatHTML(2);
 el('east-seat').innerHTML=seatHTML(1);
 el('west-seat').innerHTML=seatHTML(3);
 el('self-seat').innerHTML=seatHTML(0);
 if(!clock||paused)showReminder(false);
 if(paused)return;
 if(teamDraw){
   timer=setTimeout(()=>{
     if(!teamDraw)return;
     if(!teamDraw.reduced&&atTable&&el('team-draw').dataset.stage==='spin'){
       seatDrawnPlayers();
       schedule();
     }else{
       finishTeamDraw();
       sync();
     }
   },Math.max(0,teamDraw.until-Date.now()));
   return;
 }
 if(dealAnimation){
   const current=dealAnimation;
   if(current.revealUntil){
     timer=setTimeout(()=>{
       if(dealAnimation!==current)return;
       endDealAnimation();
       startDealAnimation('rest');
     },Math.max(0,current.revealUntil-Date.now()));
     return;
   }
   timer=setTimeout(()=>{
     if(dealAnimation!==current)return;
     const now=Date.now();
     while(current.landed<current.seats.length&&now>=current.nextArrival){
       const seat=current.seats[current.landed++];
       current.counts[seat]++;
       current.nextArrival+=cardSpacingMs;
     }
     if(current.landed===current.seats.length)endDealAnimation();
     schedule();
   },Math.max(0,current.nextArrival-Date.now()));
   return;
 }
 if(trumpClock){
   timer=setTimeout(()=>{
     if(state?.phase==='trump'&&state.trumpClock===trumpClock&&trumpClock.deadline!==null&&!document.hidden&&(!atTable||!el('sheet').open))
       selectTrump(Hokm.autoTrump(state,Math.random));
   },timeLeft(trumpClock));
   return;
 }
 if(handClock){
   const completed=state;
   timer=setTimeout(()=>{
     if(state!==completed||state.phase!=='handOver'||handClock.deadline===null||document.hidden||(atTable&&el('sheet').open))return;
     if(timeLeft(handClock)>0){schedule();return;}
     state=Hokm.advance(completed);
     state.table=completed.table;
     startDealAnimation('first');
   },timeLeft(handClock));
   return;
 }
 if(clock){runPlayClock(clock);return;}
 if(state.phase==='hakim'){
   const draw=state.opening;
   const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
   const travel=reduced?0:drawFlightMs+2*drawFlipMs;
   const hold=draw.shown===draw.cards.length?550:(reduced?165:74);
   timer=setTimeout(()=>{
     Hokm.revealHakim(state);
     if(state.phase==='trump')startDealAnimation('first');
     else sync();
   },draw.landed?hold:travel);
 }
 if(state.phase==='collect')timer=setTimeout(()=>{Hokm.collect(state);sync()},gatherHoldMs+gatherTravelMs);
 if(state.phase==='trump'&&state.hakim!==0)timer=setTimeout(()=>selectTrump(Hokm.autoTrump(state,Math.random)),450);
}
const icon = (id, cls='') => '<svg class="'+cls+'" aria-hidden="true"><use href="#i-'+id+'"/></svg>';
const pipPositions = {
  2:[[50,12],[50,88]],3:[[50,12],[50,50],[50,88]],
  4:[[20,12],[80,12],[20,88],[80,88]],5:[[20,12],[80,12],[50,50],[20,88],[80,88]],
  6:[[20,12],[80,12],[20,50],[80,50],[20,88],[80,88]],
  7:[[20,12],[80,12],[50,32],[20,50],[80,50],[20,88],[80,88]],
  8:[[20,12],[80,12],[50,32],[20,50],[80,50],[50,68],[20,88],[80,88]],
  9:[[20,10],[80,10],[20,36],[80,36],[50,50],[20,64],[80,64],[20,90],[80,90]],
  10:[[20,10],[80,10],[50,23],[20,36],[80,36],[20,64],[80,64],[50,77],[20,90],[80,90]]
};
// Fetch on page load. A portrait becomes eligible only once its pixels are ready.
const avatarSheet=el('avatar-sheet');
document.documentElement.style.setProperty('--avatar-sheet','url('+JSON.stringify(avatarSheet.src)+')');
avatarSheet.decode?.().catch(()=>{});
const readyPortraits=new Set();
for(const rank of [11,12,13]){
  const image=el('portrait-'+rank);
  document.documentElement.style.setProperty('--preview-'+rank,'url('+JSON.stringify(image.dataset.preview)+')');
  const ready=()=>{
    document.documentElement.style.setProperty('--portrait-'+rank,'url('+JSON.stringify(image.src)+')');
    readyPortraits.add(rank);
  };
  if(image.decode)image.decode().then(ready,()=>{});
  else if(image.complete&&image.naturalWidth)ready();
  else image.addEventListener('load',ready,{once:true});
}
// Keep each rank visually consistent throughout a deal, even on a slow connection.
const portraitChoices=new WeakMap();
function courtFace(card){
  const rank=Hokm.rank(card);
  let choices=portraitChoices.get(state);
  if(!choices){choices=new Map();portraitChoices.set(state,choices);}
  if(!choices.has(rank))choices.set(rank,readyPortraits.has(rank));
  const source=choices.get(rank)?'portrait':'preview';
  return '<span class="court-art" style="background-image:var(--'+source+'-'+rank+')"></span>';
}
function cardFace(card) {
  const rank=Hokm.rank(card), suit=symbols[Hokm.suit(card)];
  // (2026-12-06) J, Q and K also carry their Persian initial (سرباز، بی‌بی، شاه): in a fanned hand only
  // a thin strip of each card shows, and «J» and «Q» looked alike there.
  const court={11:'س',12:'ب',13:'ش'}[rank];
  const index=face(card)+'<span>'+suit+'</span>'+(court?'<small class="rank-fa" aria-hidden="true">'+court+'</small>':'');
  let body;
  if(rank===14)body='<span class="ace-art">'+suit+'</span>';
  else if(rank>10)body=courtFace(card);
  else body='<span class="pips">'+pipPositions[rank].map(([x,y])=>
    '<i class="pip '+(y>50?'down':'')+'" style="left:'+x+'%;top:'+y+'%">'+suit+'</i>').join('')+'</span>';
  return '<span class="index">'+index+'</span>'+body+'<span class="index reverse">'+index+'</span>';
}
const seatPositions=['south','east','top','west'];
function startDealAnimation(stage){
  if(atTable&&!matchMedia('(prefers-reduced-motion: reduce)').matches){
    const seats=Hokm.dealPackets(state.hakim,stage).flatMap(({seat,count})=>Array(count).fill(seat));
    const layer=el('deal-flight');
    layer.dataset.dealer=seatPositions[(state.hakim+3)%4];
    layer.style.setProperty('--deal-travel',cardTravelMs+'ms');
    layer.innerHTML='<i class="deal-deck card-back"></i>'+seats.map((seat,i)=>
      '<i class="deal-card card-back deal-'+seatPositions[seat]+'" style="animation-delay:'+i*cardSpacingMs+'ms"></i>').join('');
    el('game').dataset.deal=stage;
    dealAnimation={seats,counts:Array(4).fill(stage==='first'?0:5),landed:0,nextArrival:Date.now()+cardTravelMs};
  }
  sync();
}
function endDealAnimation(){
  if(dealAnimation?.revealUntil){
    el('trump-options').hidden=true;
    el('announced-trump').hidden=true;
  }
  dealAnimation=null;
  el('game').dataset.deal='';
  el('deal-flight').innerHTML='';
}
function selectTrump(suit){
  if(!dealAnimation&&Hokm.choose(state,suit)){
    delete state.trumpClock;
    if(!atTable||matchMedia('(prefers-reduced-motion: reduce)').matches){startDealAnimation('rest');return;}
    if(state.hakim===0){
      const row=el('trump-options');
      row.hidden=false;
      const selected=row.querySelector('[data-trump="'+suit+'"]');
      const icon=selected.querySelector('svg').getBoundingClientRect();
      const table=el('table-frame').getBoundingClientRect();
      row.style.setProperty('--shift-x',(table.left+table.width/2-icon.left-icon.width/2)+'px');
      row.style.setProperty('--shift-y',(table.top+table.height/2-icon.top-icon.height/2)+'px');
      row.dataset.selected=String(suit);
    }else{
      const badge=el('announced-trump');
      badge.innerHTML=trumpBadge(suit);
      badge.hidden=false;
    }
    el('game').dataset.deal='reveal';
    dealAnimation={revealUntil:Date.now()+980,counts:[5,5,5,5]};
    sync();
  }
}
function seatHTML(seat){
  const position=seatPositions[seat];
  const active=(state.phase==='play'&&seat===state.turn)||(state.phase==='trump'&&seat===state.hakim)||(state.phase==='hakim'&&seat===Hokm.drawSeat(state));
  const {name}=players[seat];
  const draw=state.opening;
  const isHakim=state.hakim===seat||(draw&&draw.landed&&Hokm.rank(draw.cards[draw.shown-1])===14&&Hokm.drawSeat(state)===seat);
  const timed=active&&state.phase==='play'&&!dealAnimation;
  const crown=isHakim?'<span class="crown" role="img" aria-label="حاکم">♛</span>':'';
  const portrait='<span class="avatar app-avatar" style="'+avatarStyle(players[seat])+'">'+crown+'</span>';
  const badge='<div class="nameplate'+(timed?' timed':'')+'">'+portrait+'<b><bdi class="seat-name" title="'+name+'">'+name+'</bdi></b></div>';
  return '<div class="seat '+position+(active?' active':'')+'">'+badge+'</div>';
}
function visibleHandCount(seat){
  if(dealAnimation)return dealAnimation.counts[seat];
  if(state.phase==='trump')return Math.min(5,state.hands[seat].length);
  if(state.phase==='play'||state.phase==='collect')return state.hands[seat].length;
  return 0;
}
function hiddenHandHTML(seat){
  const count=visibleHandCount(seat);
  if(count===0)return '';
  const cards=Array.from({length:count},(_,i)=>{
    const n=i-(count-1)/2;
    return '<i class="card-back" style="--step:'+n+';--angle:'+(n*2.5)+'deg"></i>';
  });
  return '<div class="hidden-hand" data-edge="'+seatPositions[seat]+'" role="img" aria-label="'+players[seat].name+'، '+fa(count)+' کارت پشت‌ورو">'+cards.join('')+'</div>';
}
const teamNames=['تیم شما','تیم حریف'];
const teamSlots=['ours','theirs'];
function capturedPile(team) {
  const count=state.won[team];
  const cards=Array.from({length:count},(_,i)=>
    '<i class="packet card-back"><b>'+fa(i+1)+'</b></i>').join('');
  const landing=state.phase==='collect'&&Hokm.team(state.win)===team?
    '<i class="packet card-back landing" aria-hidden="true"><b>'+fa(count+1)+'</b></i>':'';
  if(!cards&&!landing)return '';
  const label=teamNames[team]+'، '+fa(count)+' دور گرفته در این دست';
  return '<div role="img" class="captured '+teamSlots[team]+'" aria-label="'+label+'" title="'+label+'"><div class="packets">'+
    cards+landing+'</div></div>';
}
function showHandWins(team,ended) {
  const wins=state.handWins[team];
  const unknown=state.round-1+Number(ended)-state.handWins[0]-state.handWins[1];
  const value=unknown?fa(wins)+'–'+fa(wins+unknown):fa(wins);
  const title=teamNames[team]+' · '+(unknown?'بازهٔ بردهای ثبت‌شده در ذخیرهٔ قدیمی':'دست‌های برده‌شده');
  const medal=el(team===0?'our-wins':'their-wins');
  medal.title=title;
  if(medal.dataset.value===value)return;
  medal.dataset.value=value;
  medal.innerHTML='<b dir="ltr" class="'+(unknown?'range':'')+'" role="img" aria-label="'+title+'، '+value+'"><canvas aria-hidden="true">'+value+'</canvas></b>';
  const canvas=medal.querySelector('canvas');
  function paint(){
    if(!canvas.getContext||!canvas.isConnected)return;
    const ctx=canvas.getContext('2d');
    if(!ctx)return;
    canvas.width=canvas.height=120;
    ctx.font=(unknown?'bold 38px ':'bold 66px ')+getComputedStyle(medal).fontFamily;
    ctx.direction='ltr';
    ctx.fillStyle='#fff6db';
    const m=ctx.measureText(value);
    ctx.fillText(value,60+(m.actualBoundingBoxLeft-m.actualBoundingBoxRight)/2,
      60+(m.actualBoundingBoxAscent-m.actualBoundingBoxDescent)/2);
  }
  paint();
  document.fonts?.ready.then(paint);
}
const trumpIconIds=['spade','heart','diamond','club'];
function trumpBadge(trump) {
  if(trump===null)return '';
  return '<svg viewBox="0 0 64 64" class="trump-icon '+ink(trump)+'" role="img" aria-label="حکم '+suits[trump]+
    '" focusable="false"><use href="#trump-'+trumpIconIds[trump]+'"/></svg>';
}
// Bordino (2026-12-06, the owner): «بریدن» cracks the glass. A trump played on a trick led with another
// suit, and again each later trump that beats it (a lower trump that does not take the trick, or trumps
// led, crack nothing). The cracks stay under their cards until the trick is collected.
function cutLevels(s){
  const levels=new Map();
  const lead=s.trick[0];
  if(!lead||s.trump===null||s.trump===undefined||Hokm.suit(lead.card)===s.trump)return levels;
  let best=-1;
  s.trick.forEach((turn,i)=>{
    if(i===0||Hokm.suit(turn.card)!==s.trump)return;
    if(Hokm.rank(turn.card)>best){best=Hokm.rank(turn.card);levels.set(i,levels.size+1);}
  });
  return levels;
}
function trickHTML(turn,arriving=false,cut=0) {
  const crack=cut?'<i class="crack p'+turn.seat+(arriving?' arriving':'')+'" style="--crack:'+cut+'" aria-hidden="true"></i>':'';
  return crack+'<div class="card played p'+turn.seat+(arriving?' arriving':'')+(cut?' cut':'')+' '+ink(Hokm.suit(turn.card))+'" role="img" aria-label="'+players[turn.seat].name+'، '+nameCard(turn.card)+(cut?'، بُرید':'')+'">'+cardFace(turn.card)+'</div>';
}
function openingTable(s) {
  const draw=s.opening;
  const atSeat=draw.landed?draw.shown:draw.shown-1;
  const piles=[[],[],[],[]];
  for(let index=0;index<atSeat;index++)piles[Hokm.drawSeat(s,index)].push(draw.cards[index]);
  function drawCard(card,seat,moving,stacked) {
    const label=moving?'پشت کارت به سمت '+players[seat].name:nameCard(card)+' برای '+players[seat].name;
    const classes='draw-slot draw-'+seatPositions[seat]+(moving?' dealing':'')+(stacked?' stacked':'')+
      (!moving&&Hokm.rank(card)===14?' first-ace':'');
    return '<div class="'+classes+'" role="img" aria-label="'+label+'"><div class="card draw-face '+ink(Hokm.suit(card))+
      '" aria-hidden="true">'+cardFace(card)+'</div>'+(moving?'<i class="draw-back card-back" aria-hidden="true"></i>':'')+'</div>';
  }
  let content='<div class="draw-deck card-back" aria-hidden="true"></div>';
  piles.forEach((cards,seat)=>{
    if(cards.length)content+=drawCard(cards[cards.length-1],seat,false,cards.length>1);
  });
  if(!draw.landed)content+=drawCard(draw.cards[draw.shown-1],Hokm.drawSeat(s),true,false);
  return content;
}
function fan(cards,legal,turn) {
  const intervals=Math.max(1,cards.length-1);
  const arc=Math.min(30,intervals*3.4);
  // Center the arc vertically so the cropped fraction stays similar as the hand empties.
  const meanSquare=cards.length>1?(cards.length+1)/(3*intervals):0;
  const raisedShare=turn?legal.length/Math.max(1,cards.length):0;
  // (a suit change adds one gap; between two suits of one colour, two)
  const gapAt=i=>i>0&&Hokm.suit(cards[i-1])!==Hokm.suit(cards[i])?(ink(Hokm.suit(cards[i-1]))===ink(Hokm.suit(cards[i]))?2:1):0;
  const breaks=cards.reduce((n,_,i)=>n+gapAt(i),0);
  let group=0;
  return '<div class="fan '+(turn?'legal':'')+'" style="--intervals:'+intervals+';--breaks:'+breaks+';--raised-share:'+raisedShare+'">'+cards.map((card,i)=>{
    group+=gapAt(i);
    const step=i-(cards.length-1)/2;
    const fraction=2*step/intervals;
    const drop=(fraction*fraction-meanSquare)*arc*.78;
    const enabled=turn&&legal.includes(card);
    const up=enabled&&card===liftedCard;
    return '<button class="card '+ink(Hokm.suit(card))+(up?' lifted':'')+(drag?.moving&&drag.card===card?' drag-source':'')+'" type="button" data-card="'+card+'" aria-label="'+nameCard(card)+(up?'، برای بازی دوباره بزن':'')+'" '+
      (enabled?'aria-pressed="'+up+'"':'aria-disabled="true" tabindex="-1"')+' style="--step:'+step+';--group-offset:'+(group-breaks/2)+';--tilt:'+(fraction*arc).toFixed(2)+
      'deg;--drop:'+drop.toFixed(2)+'%">'+cardFace(card)+'</button>';
  }).join('')+'</div>';
}
function humanHand(){
  const count=visibleHandCount(0);
  if(count===0)return '';
  const turn=state.phase==='play'&&state.turn===0&&!dealAnimation;
  if(!turn)liftedCard=null;
  document.body?.classList?.toggle?.('card-lifted',turn&&liftedCard!==null);
  const cards=orderCards(state.hands[0].slice(0,count));
  const legal=turn?Hokm.legal(state):[];
  return fan(cards,legal,turn);
}
el('trump-options').innerHTML=suits.map((s,i)=>
  '<button type="button" data-trump="'+i+'" aria-label="'+s+'">'+trumpBadge(i)+'</button>').join('');
let toldApp='';
function tellApp(){
  const now=atTable+':'+(state?.phase==='finished');
  if(now===toldApp)return;
  toldApp=now;
  try{window.HokmApp?.onChange?.();}catch{}
}
function showView(){
  const s=state;
  tellApp();
  el('lobby').hidden=atTable;
  el('game').hidden=!atTable;
  document.body.classList.toggle('match-active',atTable);
  if(!atTable){
    const resumable=s&&(s.phase!=='finished'||resultWaiting);
    const target=chosenTarget();
    el('new-game').hidden=!replacing;
    el('new-game').textContent=replacing?'برگشت به بازی قبلی':'بازی جدید';
    el('start').querySelector('span').textContent=replacing?'شروع بازی جدید · '+fa(target)+' امتیازی':resultWaiting?'دیدن نتیجهٔ بازی':resumable?'ادامهٔ بازی · '+fa(Hokm.targetOf(s))+' امتیازی':'شروع بازی';
    // (no saved match: the three cards are the start buttons)
    el('lobby').classList?.toggle('has-match',!!resumable||replacing);
    el('lengths-title').textContent=replacing?'بازی قبلی کنار گذاشته می‌شود · طول بازی جدید':resumable?'یا بازی جدید':'بازی تا چند امتیاز؟';
    for(const b of el('lengths').querySelectorAll?.('button[data-target]')??[])b.setAttribute('aria-pressed',String(Number(b.dataset.target)===target));
  }
}
function render(newPlay=false){
  const s=state;
  // (a match that ends while you are on the first page offers its result; one reopened from the save does not)
  if(!atTable&&s?.phase==='finished'&&!s.resultSeen)resultWaiting=true;
  showView();
  if(!s||!atTable){schedule();return;}
  const ended=s.phase==='handOver'||s.phase==='finished';
  el('piles').innerHTML=[0,1].map(capturedPile).join('');
  const center=el('center');
  if(s.phase==='collect'){
    const team=Hokm.team(s.win);
    center.dataset.taker=teamSlots[team];
    center.style.setProperty('--prior-tricks',s.won[team]);
  }else center.dataset.taker='';
  el('game').dataset.phase=s.phase;
  showHandWins(0,ended);showHandWins(1,ended);
  el('our').textContent=fa(s.score[0]);el('their').textContent=fa(s.score[1]);
  el('handcount').textContent=(tablePreview?'پیش‌نمایش · ':'')+'دست '+fa(s.round)+' · تا '+fa(Hokm.targetOf(s));
  el('trump').innerHTML=trumpBadge(s.trump);
  el('trump-options').hidden=!(s.hakim===0&&(s.phase==='trump'||dealAnimation?.revealUntil));
  let msg='';
  let content='';
  if(s.phase==='hakim'&&!teamDraw){
    const owner=Hokm.drawSeat(s),ace=s.opening.landed&&s.opening.shown===s.opening.cards.length;
    msg=ace?(owner===0?'اولین تک به تو رسید. تو حاکمی.':'اولین تک به '+players[owner].name+' رسید. '+players[owner].name+' حاکم است.'):'تک‌اندازی برای تعیین حاکم';
    content=openingTable(s);
  } else if(s.phase==='trump'){
    content='<div class="center-label">'+icon('crown','emblem')+(s.hakim===0?'حکم چی باشه':players[s.hakim].name+' در حال انتخاب حکم است.')+'</div>';
  } else if(s.phase==='handOver'){
    // Bordino (2026-12-05): the match score, between hands (there is no score line at the top any more)
    msg='تیم شما '+fa(s.score[0])+' · تیم حریف '+fa(s.score[1])+' · بازی تا '+fa(Hokm.targetOf(s))+' امتیاز';
  } else if(s.phase==='finished'){
    const team=Hokm.team(s.win)===0?'تیم شما':'تیم حریف';
    const award=s.award===3?'حاکم‌کُتی':s.award===2?'کُت':'برد دست';
    msg=award+' · '+fa(s.award)+' امتیاز';
    content='<div class="result">'+icon('crown','emblem')+'<strong>'+team+' برنده شد</strong><span>'+(s.endedAway?'بازی در نبودِ تو تمام شد':'پایان بازی')+'</span></div>';
  }
  if(newPlay){
    if(s.trick.length===1)center.innerHTML='';
    center.insertAdjacentHTML('beforeend',trickHTML(s.trick[s.trick.length-1],true,cutLevels(s).get(s.trick.length-1)||0));
  }else{
    const cuts=cutLevels(s);
    center.innerHTML=s.trick.length?s.trick.map((turn,i)=>trickHTML(turn,false,cuts.get(i)||0)).join(''):content;
  }
  el('phase-status').hidden=!msg;
  if(el('msg').textContent!==msg)el('msg').textContent=msg;
  el('actionbox').hidden=s.phase!=='finished';
  schedule();
}
// Bordino (2026-12-05): a match is played to 3, 5 or 7 points, chosen on the lobby's three cards (the
// last choice is remembered and highlighted). The match keeps its own target (state.target), so a saved
// match resumes with it and «بازی دوباره» plays the same length again.
function chosenTarget(){return Hokm.TARGETS.includes(pref.target)?pref.target:7;}
function newMatch(){endDealAnimation();state=Hokm.newMatch(Math.random,Math.random,chosenTarget());seatPlayers();startTeamDraw();}
// Bordino (2026-12-05): a NEW match is paid for first (the app's entry fee, HokmApp.beforeNewMatch: it
// charges the wallet once, or offers «خرید سکه» and says no); continuing a match never is. Without the
// app (the game's own tests, the page alone) a match simply starts.
let paying=false;
function paidStart(go){
  const ask=window.HokmApp?.beforeNewMatch;
  if(!ask){go();return;}
  if(paying)return; // (one start at a time: a double tap pays once)
  paying=true;
  Promise.resolve().then(()=>ask(chosenTarget())).then(ok=>{paying=false;if(ok)go();},()=>{paying=false;});
}
el('start').onclick=()=>{
  const fresh=!state||(state.phase==='finished'&&!resultWaiting)||replacing;
  const open=()=>{
    if(fresh)newMatch();
    resultWaiting=false;
    replacing=false;
    atTable=true;
    sync();
  };
  if(fresh)paidStart(open);else open();
};
el('home').onclick=()=>{replacing=false;resultWaiting=false;atTable=false;showView();el('start').focus()};
el('new-game').onclick=()=>{
  if(replacing){replacing=false;atTable=true;sync();return;}
  replacing=true;showView();el('start').focus();
};
el('action').onclick=()=>{
  if(!atTable||state.phase!=='finished')return;
  pref.target=Hokm.targetOf(state);store(prefKey,pref);
  paidStart(()=>{resultWaiting=false;replacing=false;newMatch();sync();});
};
el('lengths').addEventListener('click',event=>{
  const button=event.target.closest?.('button[data-target]');
  if(!button)return;
  pref.target=Number(button.dataset.target);store(prefKey,pref);
  // A match still being played is replaced only after the start button confirms it.
  if(state&&state.phase!=='finished'){replacing=true;showView();el('start').focus();return;}
  resultWaiting=false;
  el('start').onclick();
});
el('trump-options').addEventListener('click',event=>{
 const button=event.target.closest('button[data-trump]');
 if(button&&atTable&&!sheet.open&&!document.hidden&&state.phase==='trump'&&state.hakim===0)selectTrump(Number(button.dataset.trump));
});
// ── Bordino (2026-12-05): playing your card ──
// One path for every way of playing it: a second tap on the lifted card, a tap on the table while a
// card is lifted, or dragging a card onto the table. It keeps the game's own checks (your turn, the
// clock, a legal card) and plays through playCard(), so an invalid or repeated play is refused the same
// way whichever gesture asked for it.
let suppressClickUntil=0; // (the click a browser sends after a drag ends)
function canPlayNow(){return !!state&&!dealAnimation&&atTable&&!sheet.open&&!document.hidden&&state.phase==='play'&&state.turn===0;}
function clockRanOut(){const clock=state.turnClock;if(clock&&clock.deadline!==null&&timeLeft(clock)===0){schedule();return true}return false;}
function tryPlay(card){
 if(!canPlayNow()||clockRanOut()||!Hokm.legal(state).includes(card))return false;
 liftedCard=null;
 playCard(0,card);
 return true;
}
el('rack').addEventListener('click',event=>{
 const button=event.target.closest('button');
 if(!button||button.getAttribute('aria-disabled')==='true'||!state||dealAnimation)return;
 if(Date.now()<suppressClickUntil){event.bordinoHandTap=true;return;}
 if(button.hasAttribute('data-card')&&canPlayNow()){
   if(clockRanOut())return;
   const card=Number(button.dataset.card);
   event.bordinoHandTap=true; // (the redraw below detaches the tapped button; the document listener must not drop it)
   if(liftedCard!==card){liftedCard=card;markLifted();return;}
   tryPlay(card);
 }
});
function markLifted(){
 // (the hand redrawn by the same code that draws it every turn; it marks the lifted card)
 el('rack').innerHTML=humanHand();
 const up=el('rack').querySelector?.('.card.lifted');
 if(up)up.focus?.({preventScroll:true});
}
// A tap on the table plays the lifted card; never a tap on a button, the trump choice or a dialog.
el('game').addEventListener?.('click',event=>{
 if(liftedCard===null||Date.now()<suppressClickUntil)return;
 const t=event.target;
 if(!t.closest?.('.table-frame')||t.closest('button,a,input,select,dialog,[role="button"],#trump-options,.nameplate,.avatar,.seat'))return;
 event.bordinoTableTap=true;
 tryPlay(liftedCard);
});
// A tap anywhere else puts the lifted card back.
document.addEventListener('click',event=>{
 if(liftedCard===null||event.bordinoHandTap||event.bordinoTableTap||event.target.closest?.('#rack button[data-card]'))return;
 liftedCard=null;markLifted();
});
// Drag a card onto the table to play it (mouse and touch: pointer events). A short move is still a tap.
let drag=null;
const DROP_MARGIN=28; // (px around the table that still count as «on the table»)
function overTable(x,y){
 const inside=(r,m=0)=>!!r&&x>=r.left-m&&x<=r.left+r.width+m&&y>=r.top-m&&y<=r.top+r.height+m;
 // Over your own hand is never a play, even where the table's margin reaches it.
 // (the hand's box reaches up over the table's edge for the lifted card's room: that part is table)
 const hand=document.querySelector('.hand-area'),hr=hand?.getBoundingClientRect();
 const room=hand?parseFloat(getComputedStyle(hand).paddingTop)||0:0;
 if(hr&&inside({left:hr.left,top:hr.top+room,width:hr.width,height:hr.height-room}))return false;
 return inside(document.querySelector('.table-frame')?.getBoundingClientRect(),DROP_MARGIN);
}
el('rack').addEventListener('pointerdown',event=>{
 if(drag||(event.button!==undefined&&event.button>0)||!canPlayNow())return;
 const button=event.target.closest?.('button[data-card]');
 if(!button||button.getAttribute('aria-disabled')==='true')return;
 drag={id:event.pointerId,card:Number(button.dataset.card),x:event.clientX,y:event.clientY,el:button,moving:false,ghost:null};
});
// (2026-12-05, the owner) The dragged card is a copy floating over the whole page (the hand's box clips
// its cards, so the card itself vanished behind the table while it moved); it grows to the size of the
// cards on the table, and a lifted card goes back down as soon as another one is dragged.
function tableCardWidth(fallback){
 const center=el('center'),probe=document.createElement?.('div');
 if(!probe||!center?.appendChild)return fallback;
 probe.className='card played';probe.style.visibility='hidden';probe.style.animation='none';
 center.appendChild(probe);const w=probe.offsetWidth;probe.remove();
 return w||fallback;
}
function startGhost(d,x,y){
 const src=d.el,r=src.getBoundingClientRect?.();
 if(!r||!document.createElement||!document.body?.appendChild)return;
 const from=src.offsetWidth||r.width,to=tableCardWidth(from);
 const g=document.createElement('div');
 g.className='card drag-ghost '+ink(Hokm.suit(d.card));
 g.setAttribute('aria-hidden','true');
 g.innerHTML=cardFace(d.card);
 // it starts exactly over the card in the hand (no jump), then eases to the finger and to its table size
 g.style.width=from+'px';
 g.style.left=x+'px';g.style.top=y+'px';
 g.style.setProperty('--ox',(r.left+r.width/2-x)+'px');g.style.setProperty('--oy',(r.top+r.height/2-y)+'px');
 document.body.appendChild(g);
 g.getBoundingClientRect(); // (commit the start, so the growth below animates)
 g.style.width=to+'px';g.style.setProperty('--ox','0px');g.style.setProperty('--oy',(-to*0.35)+'px');
 d.ghost=g;d.home={x:r.left+r.width/2,y:r.top+r.height/2,width:from};
}
window.addEventListener?.('pointermove',event=>{
 if(!drag||event.pointerId!==drag.id)return;
 const dx=event.clientX-drag.x,dy=event.clientY-drag.y;
 if(!drag.moving){
   if(Math.hypot(dx,dy)<10)return;
   if(!canPlayNow()){drag=null;return;}
   drag.moving=true;
   // The rest of this drag belongs to the hand's box: a redraw of the hand (a clock tick) replaces the
   // pressed card, and a finger whose card left the page would never report where it let go.
   try{el('rack').setPointerCapture?.(drag.id);}catch{}
   // (the hand may have been redrawn since the press: take the card's current button)
   drag.el=el('rack').querySelector('button[data-card="'+drag.card+'"]')||drag.el;
   // a card lifted earlier goes back down (in place, not by redrawing the hand under the finger)
   if(liftedCard!==null){
     liftedCard=null;
     el('rack').querySelector?.('.card.lifted')?.classList.toggle('lifted',false);
     document.body?.classList?.toggle?.('card-lifted',false);
   }
   startGhost(drag,event.clientX,event.clientY);
   drag.el.classList.toggle('drag-source',true);
   document.body.classList.toggle('card-dragging',true);
 }
 event.preventDefault?.();
 if(drag.ghost){drag.ghost.style.left=event.clientX+'px';drag.ghost.style.top=event.clientY+'px';}
 document.body.classList.toggle('drop-ready',overTable(event.clientX,event.clientY));
},{passive:false});
function endDrag(event,cancelled){
 if(!drag||event.pointerId!==drag.id)return;
 const d=drag;drag=null;
 document.body.classList.toggle('card-dragging',false);document.body.classList.toggle('drop-ready',false);
 if(!d.moving)return; // a tap: the click handler decides
 suppressClickUntil=Date.now()+400;
 const source=()=>el('rack').querySelector('button[data-card="'+d.card+'"]')||d.el;
 if(!cancelled&&overTable(event.clientX,event.clientY)&&tryPlay(d.card)){d.ghost?.remove();return;} // played: it lands on the table
 // Not on the table (or not playable now): the card glides back to its place in the hand.
 const g=d.ghost,done=()=>{g?.remove();source().classList.toggle('drag-source',false);};
 if(!g||reduceMotion.matches){done();return;}
 g.classList.add('returning');
 g.style.left=d.home.x+'px';g.style.top=d.home.y+'px';g.style.width=d.home.width+'px';
 g.style.setProperty('--ox','0px');g.style.setProperty('--oy','0px');
 setTimeout(done,240);
}
window.addEventListener?.('pointerup',event=>endDrag(event,false));
window.addEventListener?.('pointercancel',event=>endDrag(event,true));
const sheet=el('sheet');
function openSheet(type){
 clearTimeout(timer);
 el('sheetTitle').textContent=type==='theme'?'تنظیمات بازی':'قوانین حکم';
 if(type==='help')el('sheetbody').innerHTML='<p>بازیکن روبه‌رو یار شماست. بازیکنان سمت راست و چپ تیم حریف‌اند. برای تعیین حاکم دست اول، کارت‌ها یکی‌یکی از وسط میز جلوی هر بازیکن رو می‌شوند. اولین تک (آس) به هرکس برسد، او حاکم است.</p><h3>انتخاب خال حکم</h3><p>کارت‌های قرعه جمع و دوباره بُر زده می‌شوند. پخش از حاکم شروع می‌شود و به سمت راست می‌چرخد. اول هر نفر پنج برگ می‌گیرد. حاکم با همان پنج برگ، خال حکم را انتخاب می‌کند. بعد در دو دور، هر بار چهار برگ به هر نفر می‌رسد. وقتی همه سیزده برگ دارند، حاکم اولین برگ را بازی می‌کند. اگر تیمش دست را ببرد، حاکم می‌ماند. اگر ببازد، نفر سمت راست او حاکم دست بعد می‌شود.</p><h3>بازی کردن کارت</h3><p>اگر از خال کارت اول دارید، همان خال را بازی کنید. اگر ندارید، می‌توانید هر کارتی بگذارید. بالاترین حکم برنده است. اگر کسی حکم نزند، بالاترین کارتِ خال اول می‌برد. آس از همه بالاتر است.</p><p>برای هر نوبت ۱۵ ثانیه فرصت داری. بعد از ۵ ثانیه پیام «نوبت شماست» روی میز می‌آید. اگر زمان تمام شود، یک کارت مجاز به‌طور خودکار بازی می‌شود و نوبت بعد دوباره با توست.</p><h3>خواندن میز</h3><p>جلوی یارت، دورهای تیم شما از چپ به راست چیده می‌شوند. در ستون حریف، ۱ پایین می‌ماند و هر دوری که ببرند بالای قبلی قرار می‌گیرد. نشان‌های گردِ پایین و راست، تعداد دست‌های برده‌شده در کل مسابقه را می‌شمارند.</p><h3>بردن بازی</h3><p>تیمی که زودتر هفت دور را ببرد، دست را می‌برد و یک امتیاز می‌گیرد. اگر حریف هیچ دوری نبرده باشد، تیم حاکم دو امتیاز و تیم مقابلِ حاکم سه امتیاز می‌گیرد. بازی با رسیدن یک تیم به هفت امتیاز تمام می‌شود.</p>';
 else themeControls();
 if(!sheet.open)sheet.showModal();
 schedule();
}
function themeControls(){
 const group=(prop,items)=>'<div class="options">'+items.map(([k,title,color])=>'<button data-pref="'+prop+'" data-v="'+k+'" aria-pressed="'+(pref[prop]===k)+'">'+(color?'<i class="themechip" style="--chip:'+color+'"></i>':'')+title+'</button>').join('')+'</div>';
 el('sheetbody').innerHTML='<h3>تم میز</h3>'+group('theme',[['classic','کلاسیک','#245443'],['soft','اسمورفی','#5A4BA7'],['adventure','ماجراجویانه','#C7393B'],['neon','نئونی','#64F4DD']])+'<h3>حالت نمایش</h3>'+group('mode',[['light','روشن'],['dark','تیره'],['system','مطابق دستگاه']])+'<h3>صدای کارت‌ها</h3>'+group('sound',[['on','روشن'],['off','خاموش']]);
}
el('sheetbody').addEventListener('click',e=>{
 const b=e.target.closest('[data-pref]');if(!b)return;
 pref[b.dataset.pref]=b.dataset.v;store(prefKey,pref);setLook();themeControls();
 el('sheetbody').querySelector('[data-pref="'+b.dataset.pref+'"][data-v="'+b.dataset.v+'"]').focus();
});
el('appearance').onclick=()=>openSheet('theme');
el('help').onclick=()=>openSheet('help');
el('dismiss').onclick=()=>sheet.close();
sheet.addEventListener('close',schedule);
sheet.addEventListener('click',e=>{
 if(e.target!==sheet)return;
 const r=sheet.getBoundingClientRect();
 if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)sheet.close();
});
document.addEventListener('visibilitychange',schedule);
window.addEventListener('pagehide',()=>schedule(true));
window.addEventListener('pageshow',()=>schedule());
// Bordino (2026-12-05): the app's header and settings drive these; the game's own top bar is hidden then.
window.HokmApp={
 look(theme,mode){
  if(['classic','soft','adventure','neon'].includes(theme))pref.theme=theme;
  if(['system','light','dark'].includes(mode))pref.mode=mode;
  store(prefKey,pref);setLook();
  const css=getComputedStyle(document.documentElement);
  return {bg:css.getPropertyValue('--bg').trim(),ink:css.getPropertyValue('--text').trim(),line:css.getPropertyValue('--line').trim()};
 },
 sound(on){if(typeof on==='boolean'){pref.sound=on?'on':'off';store(prefKey,pref);if(on)unlockAudio();}return pref.sound==='on';},
 me(info){
  const photo=String(info?.photo||'');
  me={name:escapeHTML(String(info?.name||'').trim().slice(0,24)),photo:/^(https?:\/\/|\/(?!\/))/.test(photo)?photo:''};
  if(state){seatPlayers();if(atTable)render();}
 },
 fee(n){
  const coins=Number.isFinite(n)&&n>0?Math.round(n):0;
  el('lengths-fee').hidden=!coins;
  el('lengths-fee').textContent=coins?'هر بازی جدید '+fa(coins)+' سکه · ادامهٔ بازی رایگان':'';
  el('action').textContent=coins?'بازی دوباره · '+fa(coins)+' سکه':'بازی دوباره';
 },
 target(n){if(Hokm.TARGETS.includes(n)){pref.target=n;store(prefKey,pref);if(!atTable)showView();}return chosenTarget();},
 help(){openSheet('help');},
 home(){if(atTable)el('home').onclick();},
 info(){return {atTable,sound:pref.sound==='on',target:state?Hokm.targetOf(state):chosenTarget(),phase:state?.phase??null};},
};
render();
