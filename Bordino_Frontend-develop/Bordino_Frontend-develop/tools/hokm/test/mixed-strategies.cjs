'use strict';
const assert=require('node:assert/strict');
const H=require('../dist/engine');
const player=require('../dist/bot')(H);
const {initial,rng,mix}=require('./strategy-study.cjs');

const card=name=>'SHDC'.indexOf(name[1])*13+'23456789TJQKA'.indexOf(name[0]);
function position(names,plays=[],overrides={}){
  return {seat:0,hand:names.split(' ').map(card),trump:0,hakim:0,won:[2,2],score:[0,0],
    prior:[],history:[],trick:plays.map((name,i)=>({seat:(4-plays.length+i)%4,card:card(name)})),...overrides};
}
function tactic(view,{voids=[0,0,0,0],live,trumpLeads=[0,0,0,0]}={}){
  const e=player.publicEvidence(view),plans=new Map();
  const best=player.tactical(view.hand,H.legalCards(view.hand,view.trick),view.seat,view.trick,
    view.trump,view.hakim,live??e.live,voids,e.short,view.won,trumpLeads,plans);
  return {best,plan:name=>plans.get(card(name))};
}
const cross=position('2D 8S 2C 7C');
assert.equal(tactic(cross,{voids:[2,0,4,0]}).plan('2D'),'crossruff');
assert.notEqual(tactic(cross,{voids:[2,0,4,4]}).plan('2D'),'crossruff');
const length=position('KC QC JC 3S 4D');
assert.equal(tactic(length).plan('JC'),'promote sequence');
assert.equal(tactic(length).best,card('JC'));
assert.notEqual(tactic({...length,won:[2,6]}).plan('JC'),'promote sequence');
const finesse=position('AH QH 3S',['3H','9H']);
assert.equal(tactic(finesse).plan('QH'),'finesse');
assert.notEqual(tactic(finesse).plan('AH'),'finesse');
const kingShown=position('AH QH 3S',['3H','KH']);
assert.notEqual(tactic(kingShown).plan('QH'),'finesse');
const entry=position('KH 2H 3C',['AH','5D']);
const remaining=[0,(1<<11)|(1<<7)|(1<<6)|1,8191,8191];
assert.equal(tactic(entry,{voids:[0,2,0,2],live:remaining}).best,card('KH'));
assert.equal(tactic(entry,{voids:[0,2,0,2],live:remaining}).plan('KH'),'unblock');
assert.notEqual(tactic(entry,{voids:[0,0,0,2],live:remaining}).plan('KH'),'unblock');
const force=position('AH 2H 3S 4S 7C',[],{hakim:1});
assert.equal(tactic(force,{voids:[0,2,0,0]}).plan('AH'),'force trump');
assert.notEqual(tactic(force,{voids:[0,2,0,2]}).plan('AH'),'force trump');
const duck=position('AS 2D 7D',['KH','4H','3S']);
assert.equal(tactic(duck).plan('2D'),'decline overruff');
assert.equal(tactic(duck).best,card('2D'));

// When the opposition is on six the real player always takes the trick.
for(let i=0;i<120;i++){
  const c=player.play({...duck,won:[4,6]},rng(mix(i)));
  assert.equal(c,card('AS'));
  assert.equal(player.play(position('AH QH',['3H','9H','JH'],{won:[6,6]}),rng(mix(i))),card('QH'));
}
console.log('Six tactics, their exceptions and two decisive fourth-seat plays passed.');

// Partner leads four of diamonds through the six, into our ace and queen.
// Hold both the observation and every sampled hidden deal fixed to isolate
// deliberate strategy mixing from noise in the Monte Carlo valuation.
const state=initial(129,98413);
state.hakim=0;state.turn=0;state.trump=H.autoTrump(state);
assert.ok(H.play(state,0,card('4D')));
assert.ok(H.play(state,1,card('6D')));
const view=H.observe(state);
function fixedDistribution(v,e){
  const draw=player.dealSampler(v,e),worldRandom=rng(878392);
  return ()=>draw(worldRandom);
}
const fixedCounts={queen:0,ace:0},liveCounts={queen:0,ace:0};
function add(counts,c){
  assert.ok([card('QD'),card('AD')].includes(c));
  counts[c===card('QD')?'queen':'ace']++;
}
for(let i=0;i<120;i++){
  add(fixedCounts,player.evaluateBelief(view,rng(mix(i)),fixedDistribution));
  add(liveCounts,H.bot(state,rng(mix(609330+i))));
}
for(const counts of [fixedCounts,liveCounts])assert.ok(counts.queen>0 && counts.ace>0);
console.log({fixedWorlds:fixedCounts,ordinaryGame:liveCounts});
