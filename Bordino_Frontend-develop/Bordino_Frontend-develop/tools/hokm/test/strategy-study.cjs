'use strict';
// Offline only. Both policies always receive H.observe; only this evaluator sees
// the actual hidden hands. Reach seven tricks to win a hand.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const H=require('../dist/engine');
const current=require('../dist/bot')(H);
function rng(seed) {
  return ()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
}
function mix(n){
  n=Math.imul(n^(n>>>16),0x45d9f3b);
  n=Math.imul(n^(n>>>16),0x45d9f3b);
  return (n^(n>>>16))>>>0;
}
function initial(id,series){
  const hakim=id%4, s=H.deal([0,0],hakim),r=rng(mix(series+id)),deck=Array.from({length:52},(_,c)=>c);
  for(let i=51;i>0;i--){const j=Math.floor(r()*(i+1));[deck[i],deck[j]]=[deck[j],deck[i]];}
  s.hands=[[],[],[],[]];
  for(const count of [5,4,4])for(let offset=0;offset<4;offset++)
    s.hands[(hakim+offset)%4].push(...deck.splice(0,count));
  H.choose(s,H.autoTrump(s));
  return s;
}
function reference(s,wholeHand){
  const perspective=s.turn%2,cache=new Map(),hands=s.hands.map(h=>h.slice());
  // Seats not yet in this trick each act only once. Earlier seats' remaining
  // holdings are relevant solely when wholeHand is true.
  function evaluate(seat,card,trick,won) {
    const nextTrick=trick.concat({seat,card});
    const hand=hands[seat],index=hand.indexOf(card);
    hand.splice(index,1);
    let result;
    if(nextTrick.length<4)result=search((seat+1)%4,nextTrick,won);
    else {
      const win=H.winning(nextTrick,s.trump).seat,t=win%2;
      if(!wholeHand || won[t]===6)result=t===perspective;
      else {
        const updated=won.slice();updated[t]++;
        result=search(win,[],updated);
      }
    }
    hand.splice(index,0,card);
    return result;
  }
  function search(seat,trick,won){
    let key;
    if(!trick.length && wholeHand){
      key=seat+'|'+won[0]+'|'+hands.map(h=>h.join(',')).join('/');
      if(cache.has(key))return cache.get(key);
    }
    const target=seat%2===perspective;
    const options=H.legalCards(hands[seat],trick).slice();
    let result=!target;
    for(const c of options){
      if(evaluate(seat,c,trick,won)===target){result=target;break;}
    }
    if(key!==undefined)cache.set(key,result);
    return result;
  }
  return new Map(H.legal(s).map(c=>[c,evaluate(s.turn,c,s.trick,s.won)]));
}

function run(baselineFile,mode,first,count,series,file) {
  const old=require(path.resolve(baselineFile))(H);
  const stats={deals:0,hands:0,tricks:0,plays:0,wonBoth:0,split:0,lostBoth:0,
    wins:[0,0],points:[0,0],timing:[],audit:{},examples:[]};
  const rows=[];
  let dealAudit;
  function record(metric,outcome,oldCard,newCard,s,id,canReport){
    const entry=stats.audit[metric]??={choices:0,meaningful:0,oldMiss:0,newMiss:0,repairs:0,regressions:0};
    const counts=dealAudit[metric]??={choices:0,meaningful:0,oldMiss:0,newMiss:0};
    entry.choices++;counts.choices++;
    if(new Set(outcome.values()).size===1)return;
    entry.meaningful++;counts.meaningful++;
    const oldMiss=!outcome.get(oldCard),newMiss=!outcome.get(newCard);
    counts.oldMiss+=Number(oldMiss);counts.newMiss+=Number(newMiss);
    entry.oldMiss+=Number(oldMiss);entry.newMiss+=Number(newMiss);
    entry.repairs+=Number(oldMiss&&!newMiss);entry.regressions+=Number(!oldMiss&&newMiss);
    if(canReport && oldMiss && (mode==='pilot' || !newMiss) && stats.examples.filter(v=>v.metric===metric).length<12){
      stats.examples.push({id,metric,seat:s.turn,trump:s.trump,won:s.won.slice(),trick:s.trick.slice(),
        hand:s.hands[s.turn].slice(),hands:s.hands.map(h=>h.slice()),oldCard,newCard,
        winningMoves:[...outcome].filter(([,v])=>v).map(([c])=>c),history:H.observe(s).history});
    }
  }
  for(let id=first;id<first+count;id++){
    const base=initial(id,series);
    let pairWins=0;dealAudit={};
    for(let leg=0;leg<(mode==='pilot'?1:2);leg++){
      const s=structuredClone(base);
      let moves=0;
      while(s.phase==='play'){
        const view=H.observe(s),seed=mix(series+id*97+moves*9341+s.turn*209759);
        const legal=H.legal(s),oldActs=mode==='pilot'||s.turn%2!==leg;
        const audit=(mode==='pilot' || leg===id%2) && legal.length>1;
        let oldCard,newCard;
        if(audit || oldActs)oldCard=old.play(view,rng(seed));
        if(mode!=='pilot' && (audit || !oldActs)){
          const t=performance.now();newCard=current.play(view,rng(seed));
          if(id%20===0)stats.timing.push(performance.now()-t);
        }
        if(mode==='pilot')newCard=oldCard;
        if(audit){
          const end=13-s.won[0]-s.won[1]<=5;
          const immediate=reference(s,false);
          record('trick',immediate,oldCard,newCard,s,id,true);
          if(s.won.includes(6))record('sixTrick',immediate,oldCard,newCard,s,id,false);
          if(end)record('hand',reference(s,true),oldCard,newCard,s,id,true);
          if(!end)record('earlyTrick',immediate,oldCard,newCard,s,id,false);
        }
        const card=oldActs?oldCard:newCard;
        assert.ok(legal.includes(card));assert.ok(H.play(s,s.turn,card));moves++;
        if(s.phase==='collect'){assert.ok(H.collect(s));stats.tricks++;}
      }
      const newWon=s.win%2===leg;
      pairWins+=Number(newWon);stats.wins[newWon?0:1]++;stats.points[newWon?0:1]+=s.award;
      stats.hands++;stats.plays+=moves;
      rows.push([id,leg,base.hakim,base.trump,s.won[0],s.won[1],s.win%2,s.award,dealAudit]);
    }
    if(mode!=='pilot'){if(pairWins===2)stats.wonBoth++;else if(pairWins===1)stats.split++;else stats.lostBoth++;}
    stats.deals++;
  }
  fs.writeFileSync(file,JSON.stringify({stats,rows}));
  console.log(JSON.stringify({deals:stats.deals,hands:stats.hands,wins:stats.wins,audit:stats.audit}));
}
if(require.main===module)run(process.argv[2],process.argv[3],...process.argv.slice(4,7).map(Number),process.argv[7]);
module.exports={reference,initial,rng,mix};
