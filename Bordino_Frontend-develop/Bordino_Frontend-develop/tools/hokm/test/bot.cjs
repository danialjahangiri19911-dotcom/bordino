'use strict';
const assert=require('node:assert/strict');
const H=require('../dist/engine.js');
const player=require('../dist/bot.js')(H);

function rng(seed){
  return ()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
}
function knownDeal(seed,hakim=0){
  const s=H.deal([0,0],hakim),deck=Array.from({length:52},(_,c)=>c),random=rng(seed);
  for(let i=51;i>0;i--){const j=Math.floor(random()*(i+1));[deck[j],deck[i]]=[deck[i],deck[j]];}
  s.hands=[0,1,2,3].map(i=>deck.slice(i*13,(i+1)*13));
  return s;
}
function ownHandOnly(state,seat,firstFive=false){
  const own=new Proxy(state.hands[seat],{get(target,key,receiver){
    if(firstFive && /^\d+$/.test(String(key)) && Number(key)>=5)throw Error('undealt card read');
    return Reflect.get(target,key,receiver);
  }});
  return {...state,hands:new Proxy([], {get(_,key){
    if(key!==String(seat))throw Error('private hand access: '+String(key));
    return own;
  }})};
}
const random=rng(39019);
let plays=0, worlds=0, checks=0;
function checkWorlds(view,state,repeat,legacy=false){
  const evidence=player.publicEvidence(view),draw=player.dealSampler(view,evidence);
  assert.equal(typeof draw,'function');
  const publicCards=[...view.prior,...view.history,view.trick].flat().map(p=>p.card);
  for(let i=0;i<repeat;i++){
    const hands=draw(random);
    assert.deepEqual(hands[view.seat],view.hand);
    const all=hands.flat().concat(publicCards);
    assert.equal(new Set(all).size,all.length);
    if(!legacy)assert.equal(all.length,52);
    for(let seat=0;seat<4;seat++){
      assert.equal(hands[seat].length,state.hands[seat].length);
      for(const c of hands[seat])assert.equal(evidence.voids[seat]&(1<<H.suit(c)),0);
    }
    worlds++;
  }
}
for(let game=0;game<12;game++){
  let s=knownDeal(712+game,game%4);
  const guarded=ownHandOnly(s,s.hakim,true);
  assert.equal(H.autoTrump(guarded),H.autoTrump(s));
  H.choose(s,H.autoTrump(guarded));
  const log=[];
  while(s.phase==='play'){
    const seat=s.turn,guard=ownHandOnly(s,seat),seed=771+plays;
    const view=H.observe(guard);
    assert.deepEqual(view.history,log);
    assert.deepEqual(view.trick,s.trick);
    checkWorlds(view,s,4);
    const c=H.bot(guard,rng(seed));
    if(plays%3===0){
      const alternate=structuredClone(s);
      // Redistribute the three hidden hands without changing any public evidence.
      alternate.hands=player.dealSampler(view,player.publicEvidence(view))(rng(9917+plays));
      for(let to=0;to<4;to++)assert.equal(alternate.hands[to].length,s.hands[to].length);
      assert.deepEqual(H.observe(alternate),view);
      assert.equal(H.bot(alternate,rng(seed)),c);
      checks++;
    }
    assert.ok(H.legal(s).includes(c));assert.ok(H.play(s,seat,c));plays++;
    if(s.phase==='collect'){
      log.push(structuredClone(s.trick));
      assert.ok(H.collect(s));
      if(log.length===4){
        const old=structuredClone(s);
        delete old.trickOrder;
        assert.equal(H.observe(old).prior.length,4);
        checkWorlds(H.observe(old),old,4);
        delete old.piles;
        const legacy=H.observe(old);
        assert.equal(legacy.prior.length,1);
        assert.ok(H.legal(old).includes(H.bot(old,rng(42))));
        checkWorlds(legacy,old,8,true);
        const reconstructed=H.observe(s);
        assert.deepEqual(reconstructed.history,log);
      }
      s=JSON.parse(JSON.stringify(s));
    }
  }
  assert.equal(s.won[s.win%2],7);
}
// Declining to trump a spade proves only a spade void. Test at the suit level
// and also verify the sampler still assigns possible trumps to that seat.
const example=knownDeal(19);
example.hands=[Array.from({length:13},(_,i)=>i),Array.from({length:13},(_,i)=>13+i),
  Array.from({length:13},(_,i)=>26+i),Array.from({length:13},(_,i)=>39+i)];
H.choose(example,2);H.play(example,0,0);H.play(example,1,13);
const view=H.observe(example,3), evidence=player.publicEvidence(view);
assert.equal(evidence.voids[1],1);
const draw=player.dealSampler(view,evidence);
let possibleTrump=false;
for(let i=0;i<40;i++)if(draw(random)[1].some(c=>H.suit(c)===2))possibleTrump=true;
assert.ok(possibleTrump);
console.log({legalPlays:plays,pairedHiddenStateChecks:checks,consistentWorlds:worlds});
