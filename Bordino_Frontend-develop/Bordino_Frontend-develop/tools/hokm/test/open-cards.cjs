'use strict';
// Paired comparison of the same policy, changing only its input distribution.
// The experimental partnership gets the true remaining deal with probability 1.
// This file is outside dist and is never loaded by the playable site.
const H=require('../dist/engine'),player=require('../dist/bot')(H);
const {initial,rng,mix}=require('./strategy-study.cjs');
const fs=require('node:fs'),assert=require('node:assert/strict');
const [first,count,series]=process.argv.slice(2,5).map(Number),rows=[];
for(let id=first;id<first+count;id++){
  const base=initial(id,series);
  for(let openTeam=0;openTeam<2;openTeam++){
    const s=structuredClone(base);
    let moves=0;
    while(s.phase==='play'){
      const view=H.observe(s),random=rng(mix(series+id*97+moves*9341+s.turn*209759));
      const fixed=()=>({each:visit=>visit(s.hands,1)});
      const c=s.turn%2===openTeam?player.evaluateBelief(view,random,fixed):player.play(view,random);
      assert.ok(H.play(s,s.turn,c));moves++;
      if(s.phase==='collect')H.collect(s);
    }
    rows.push([id,openTeam,s.win%2,s.award,moves]);
  }
}
fs.writeFileSync(process.argv[5],JSON.stringify(rows));
console.log(rows.length,rows.filter(([,who,win])=>who===win).length);
