// Bordino (2026-12-05): a match is played to 3, 5 or 7 points, chosen before it starts.
// Whole matches between four bots: the match ends exactly when a team first reaches the target, the
// target survives every new hand (advance) and a save/restore (JSON), and a save without one is 7.
const assert=require('node:assert/strict'),H=require('../dist/engine');
function rng(seed){return()=>{seed=(seed*1664525+1013904223)>>>0;return seed/2**32;};}
function playMatch(target,seed){
  const random=rng(seed);
  let s=target===undefined?H.newMatch(random):H.newMatch(random,random,target);
  if(target===undefined)delete s.target;
  while(s.phase==='hakim')H.revealHakim(s,random);
  let hands=0,guard=0;
  while(s.phase!=='finished'){
    assert.ok(++guard<20000,'match never ended');
    s=JSON.parse(JSON.stringify(s)); // the game saves and restores between moves
    if(s.phase==='trump')assert.ok(H.choose(s,H.autoTrump(s,random)));
    else if(s.phase==='play')H.play(s,s.turn,H.bot(s,random));
    else if(s.phase==='collect')H.collect(s);
    else if(s.phase==='handOver'){
      const before=Math.max(...s.score);
      assert.ok(before<(target??7),'a hand ended the match too late');
      hands++;s=H.advance(s);
      assert.equal(s.target,target,'the target is carried into the next hand');
    }
  }
  const goal=target??7,top=Math.max(...s.score),winner=s.score.indexOf(top);
  assert.ok(top>=goal&&top<=goal+2,'finished at '+top+' for a target of '+goal);
  assert.ok(s.score[1-winner]<goal,'the other team had not reached the target');
  assert.equal(H.team(s.win),winner,'the team that took the last hand won the match');
  return hands+1;
}
const lengths={};
for(const target of [3,5,7,undefined]){
  let total=0;for(let i=0;i<12;i++)total+=playMatch(target,1000+i*7);
  lengths[String(target??'old save')]=(total/12).toFixed(1);
}
assert.ok(Number(lengths['3'])<Number(lengths['5'])&&Number(lengths['5'])<Number(lengths['7']),'shorter targets make shorter matches');
assert.equal(H.targetOf({}),7);assert.equal(H.targetOf({target:5}),5);assert.equal(H.targetOf({target:9}),7);
assert.equal(H.newMatch(Math.random,Math.random,4).target,undefined,'only 3, 5 or 7');
console.log('match-target ok · average hands per match',JSON.stringify(lengths));
