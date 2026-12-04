const assert=require('node:assert/strict'),H=require('../dist/engine'),P=require('../dist/bot')(H);
const {initial,reference,rng}=require('./strategy-study.cjs');
let total=0;const random=rng(39123);
for(let i=0;i<90;i++){
 const s=initial(i,6782932);
 while(s.phase==='play'){
  const view=H.observe(s),legal=H.legal(s);
  if(13-s.won[0]-s.won[1]<=5 && legal.length>1){
   const independent=reference(s,true),solver=P.evaluateEndgameSample(view,s.hands);
   for(const c of legal){assert.equal(solver(c),independent.get(c));total++;}
   const drawn=P.dealSampler(view,P.publicEvidence(view));
   if(drawn.each){let mass=0;drawn.each((hands,w)=>{assert.ok(w>0);mass+=w;assert.deepEqual(hands.map(h=>h.length),s.hands.map(h=>h.length));});assert.ok(Math.abs(mass-1)<1e-8);}
  }
  H.play(s,s.turn,legal[Math.floor(random()*legal.length)]);if(s.phase==='collect')H.collect(s);
 }
}
// Last player declined to beat an opposing ten of hearts. Extra hearts remain
// possible for that player. An identical pass over a partner implies less.
const trick=[{seat:0,card:14},{seat:1,card:16},{seat:2,card:21},{seat:3,card:13}];
const observed={prior:[],history:[trick],trick:[],trump:0};
const missed=P.publicEvidence(observed);
assert.ok(missed.likelihood[3][25]>0 && missed.likelihood[3][25]<1);
assert.equal(missed.likelihood[3][20],1);
trick[1].card=24;
assert.equal(P.publicEvidence(observed).likelihood[3][25],1);
console.log({independentlyVerifiedEndgameActions:total});
