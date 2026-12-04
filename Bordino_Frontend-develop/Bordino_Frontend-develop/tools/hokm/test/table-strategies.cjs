'use strict';
const assert=require('node:assert/strict');
const H=require('../dist/engine');
const player=require('../dist/bot')(H);
const {initial,reference,rng}=require('./strategy-study.cjs');

const suitCodes='SHDC',ranks='23456789TJQKA';
function card(name){return suitCodes.indexOf(name[1])*13+ranks.indexOf(name[0]);}
function table(names,first){return names.map((name,i)=>({seat:(first+i)%4,card:card(name)}));}
function position(names,plays=[],settings={}){
  const seat=settings.seat??0;
  return {seat,hand:names.split(' ').map(card),trump:0,hakim:0,score:[0,0],won:[1,1],prior:[],history:[],
    trick:table(plays,(4+seat-plays.length)%4),...settings};
}
function tactical(view,voids,short){
  const e=player.publicEvidence(view);
  return player.tactical(view.hand,H.legalCards(view.hand,view.trick),view.seat,view.trick,view.trump,
    view.hakim,e.live,voids??e.voids,short??e.short,view.won);
}
// Draw from strength to protect the two top diamonds. Stop if only partner can hold trumps.
const strength=position('AS KS QS 5S 4S AD KD 7C');
assert.equal(H.suit(tactical(strength)),0);
assert.equal(H.suit(tactical(strength,[0,1,0,1])),2);

// An honor underneath an already higher one suggests a shortage, and a subsequent
// plain follow removes that inference. Playing another suit on hearts proves a void.
const honor=table(['KH','3H','JH','4H'],0);
const initialSignal=position('2H 3D',[],{history:[honor]});
assert.equal(player.publicEvidence(initialSignal).short[2],2);
assert.equal(player.publicEvidence(initialSignal).voids[2],0);
assert.equal(tactical(initialSignal),card('2H'));
const afterFollow={...initialSignal,trick:table(['7H','5H','6H'],0)};
assert.equal(player.publicEvidence(afterFollow).short[2],0);
const confirmed={...initialSignal,trick:table(['7H','5H','7C'],0)};
assert.equal(player.publicEvidence(confirmed).voids[2]&2,2);
assert.notEqual(tactical(initialSignal,[0,0,2,2],[0,0,0,0]),card('2H'));

// Third seat covers a vulnerable partner; fourth seat saves an ace when the ten suffices.
assert.equal(tactical(position('AH 3H',['7H','5H'])),card('AH'));
assert.equal(tactical(position('AH TH 2H',['4H','3H','9H'])),card('TH'));

// Last to play under a teammate's trump. Keep both the ace and guarded king.
assert.equal(tactical(position('AS 7D KC 2C',['9H','3S','QH'])),card('7D'));
assert.equal(tactical(position('AS AD KC 2C',['9H','3S','QH'])),card('2C'));

// A fresh side-suit ace takes precedence when the alternative ace is known to be cuttable.
const aces=position('AH AD 4D 5C');
assert.equal(tactical(aces,[0,2,0,0]),card('AD'));

// Recover the score-dependent priority from the actual play entry point.
const finish=position('AS AH 3C',[],{won:[6,4]});
assert.equal(player.play(finish,rng(981)),card('AS'));
const threat=position('AH 8S',['KH','3H'],{won:[6,5]});
const e=player.publicEvidence(threat);
assert.equal(player.clincher(threat,[card('AH')],e),undefined);
const save=position('AH 3H',['4H','8H','QH'],{won:[0,6]});
assert.equal(player.clincher(save,H.legalCards(save.hand,save.trick),player.publicEvidence(save)),card('AH'));

// Independently verify the public-information guarantee against perfect defense on real deals.
let guaranteed=0;
const random=rng(73201);
for(let i=0;i<120;i++){
  const s=initial(i,278109);
  while(s.phase==='play'){
    const view=H.observe(s),legal=H.legal(s),evidence=player.publicEvidence(view);
    const c=player.clincher(view,legal,evidence);
    if(c!==undefined){
      assert.equal(reference(s,false).get(c),true);
      guaranteed++;
    }
    const choice=legal[Math.floor(random()*legal.length)];
    assert.ok(H.play(s,s.turn,choice));
    if(s.phase==='collect')H.collect(s);
  }
}
assert.ok(guaranteed>25);
console.log({verifiedPublicTrickGuarantees:guaranteed});
