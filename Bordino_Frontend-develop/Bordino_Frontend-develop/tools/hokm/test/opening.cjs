'use strict';
const assert=require('node:assert/strict');
const H=require('../dist/engine.js');

function randomFrom(seed) {
  return () => {
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    return seed/4294967296;
  };
}
function checkFirstFive(s,hakim) {
  assert.equal(s.phase,'trump');
  assert.equal(s.hakim,hakim);
  assert.equal(s.turn,hakim);
  assert.equal(s.trump,null);
  assert.equal(s.stock.length,32);
  assert.equal(new Set(s.stock.concat(s.hands.flat())).size,52);
  s.hands.forEach((hand,seat)=>{
    assert.equal(hand.length,5);
    assert.deepEqual(H.observe(s,seat).hand,hand);
  });
}
function checkChoice(s,trump) {
  const first=s.hands.map(hand=>hand.slice());
  const order=s.stock.slice();
  assert.equal(H.choose(s,-1),false);
  assert.equal(H.choose(s,trump),true);
  assert.equal(H.choose(s,(trump+1)%4),false);
  assert.equal(s.turn,s.hakim);
  assert.equal(s.phase,'play');
  assert.equal(s.trump,trump);
  assert.equal(s.stock,undefined);
  assert.deepEqual(s.hands.map(hand=>hand.length),[13,13,13,13]);
  assert.equal(new Set(s.hands.flat()).size,52);
  for(let offset=0;offset<4;offset++) {
    const seat=(s.hakim+offset)%4,start=offset*4;
    assert.deepEqual(s.hands[seat],first[seat].concat(order.slice(start,start+4),order.slice(16+start,20+start)));
  }
  assert.ok(H.play(s,s.hakim,first[s.hakim][0]));
}
function aceTo(seat) {
  const s=H.newMatch();
  s.opening={firstSeat:seat,cards:[12],shown:1,landed:false};
  H.revealHakim(s);
  H.revealHakim(s);
  return s;
}
for(let seat=0;seat<4;seat++)for(let trump=0;trump<4;trump++) {
  const s=aceTo(seat);
  checkFirstFive(s,seat);
  checkChoice(s,trump);
}
const tally=[0,0,0,0];
const drawLengths=new Set();
for(let seat=0;seat<4;seat++){
  const s=H.newMatch(seat,randomFrom(17));
  assert.deepEqual(s,H.newMatch(randomFrom(17)));
  assert.equal(s.phase,'hakim');
  H.revealHakim(s,true,randomFrom(17));
  assert.equal(s.opening.shown,1);
  assert.equal(s.hakim,null);
}
for(let i=0;i<1000;i++) {
  const random=randomFrom(Math.imul(i+1,2246822519));
  const s=H.newMatch(random);
  const {cards,firstSeat}=s.opening;
  assert.equal(s.hakim,null);
  assert.deepEqual(s.hands.flat(),[]);
  assert.deepEqual(H.observe(s).hand,[]);
  assert.ok(!cards.slice(0,-1).some(card=>H.rank(card)===14));
  assert.equal(H.rank(cards.at(-1)),14);
  assert.equal(new Set(cards).size,cards.length);
  assert.equal(H.choose(s,0),false);
  for(let n=1;n<=cards.length;n++) {
    assert.equal(s.opening.shown,n);
    assert.equal(s.opening.landed,false);
    assert.equal(s.hakim,null);
    assert.equal(H.drawSeat(s),(firstSeat+s.opening.shown-1)%4);
    assert.ok(H.revealHakim(s,random));
    assert.equal(s.opening.shown,n);
    assert.equal(s.opening.landed,true);
    if(n<cards.length)assert.ok(H.revealHakim(s,random));
  }
  const winner=H.drawSeat(s);
  tally[winner]++;
  drawLengths.add(cards.length);
  const saved=JSON.parse(JSON.stringify(s));
  H.revealHakim(s,randomFrom(i));
  H.revealHakim(saved,randomFrom(i));
  assert.deepEqual(s,saved);
  assert.equal(s.opening,undefined);
  assert.equal(H.revealHakim(s),false);
  checkFirstFive(s,winner);
  checkChoice(s,H.autoTrump(s,random));
}
assert.ok(tally.every(count=>count>150&&count<350));
assert.ok(drawLengths.has(1)&&drawLengths.size>20);

for(let h=0;h<4;h++)for(let winner=0;winner<4;winner++) {
  const s=aceTo(h);
  H.choose(s,2);
  Object.assign(s,{phase:'handOver',win:winner,score:[2,1],handWins:[1,1],round:2});
  const next=H.advance(s);
  checkFirstFive(next,H.team(winner)===H.team(h)?h:H.next(h));
  assert.equal(next.round,3);assert.deepEqual(next.score,s.score);
  assert.deepEqual(next.handWins,s.handWins);
}
// A stored pre-update deal already contains the last eight cards of the Hakem.
const old=H.deal([1,0],2);
const original=structuredClone(old.hands);
assert.deepEqual(H.observe(old,0).hand,original[0].slice(0,5));
assert.deepEqual(H.observe(old,2).hand,original[2].slice(0,5));
assert.ok(H.choose(old,3));
assert.deepEqual(old.hands,original);
for(let hakim=0;hakim<4;hakim++){
  const fresh=aceTo(hakim),partial=structuredClone(fresh);
  const pending=[1,2,3].flatMap(offset=>partial.hands[(hakim+offset)%4].splice(0));
  partial.stock.unshift(...pending);
  const direct=structuredClone(partial);
  H.restoreFirstPackets(partial);
  H.restoreFirstPackets(partial);
  assert.deepEqual(partial,fresh);
  H.choose(direct,1);H.choose(fresh,1);
  assert.deepEqual(direct,fresh);
}
// No trump code may inspect the stock or another player's cards.
const guarded=aceTo(2);
guarded.hands[2]=[0,1,13,14,26]; // two equal leading suits
Object.defineProperty(guarded,'stock',{get(){throw Error('read the stock')}});
guarded.hands=new Proxy(guarded.hands,{get(a,k){assert.equal(k,'2');return a[k]}});
assert.equal(H.autoTrump(guarded,()=>0),0);
assert.equal(H.autoTrump(guarded,()=>.99),1);
console.log('Passed 1000 opening draws, all 16 ace-recipient/suit combinations, full deal order, hand privacy, save replay and all 16 next-Hakem outcomes.',tally);
