'use strict';
const Hokm = (() => {
  const suit = card => Math.floor(card / 13);
  const rank = card => card % 13 + 2;
  const team = seat => seat % 2;
  const next = seat => (seat + 1) % 4;
  function restoreHandWins(s) {
    if (s.handWins) return;
    // Earlier saves retained points. A completed hand was worth one to three.
    const points = [...s.score];
    const ended = s.phase === 'handOver' || s.phase === 'finished';
    if (ended) points[team(s.win)] -= s.award;
    s.handWins = points.map((value, t) => Math.max(Math.ceil(value / 3), s.round - 1 - points[1-t]));
    if (ended) s.handWins[team(s.win)]++;
  }
  function shuffledDeck(random) {
    const deck = Array.from({length:52}, (_,i) => i);
    for (let i=51; i>0; i--) {
      const j=Math.floor(random()*(i+1));
      [deck[i],deck[j]]=[deck[j],deck[i]];
    }
    return deck;
  }
  // Bordino (2026-12-05): the match is played to 3, 5 or 7 points (chosen before it starts, kept in the
  // saved match, carried into every later hand). A hand is still won at 7 tricks; saves without one are 7.
  const TARGETS=[3,5,7];
  const targetOf = s => TARGETS.includes(s?.target) ? s.target : 7;
  function emptyRound(scores=[0,0], round=1, handWins, target) {
    const state = {version:1,hands:[[],[],[],[]],score:[...scores],hakim:null,round,phase:'hakim',trump:null,turn:null,trick:[],trickOrder:[],won:[0,0],piles:[[],[],[],[]],last:null,win:null,award:0};
    if (TARGETS.includes(target)) state.target = target;
    if (handWins) state.handWins = [...handWins];
    else restoreHandWins(state);
    return state;
  }
  function dealPackets(hakim,stage) {
    const first=stage==='first';
    return Array.from({length:first?4:8},(_,i)=>({seat:(hakim+i)%4,count:first?5:4}));
  }
  function givePackets(s,packets) {
    for(const {seat,count} of packets)s.hands[seat].push(...s.stock.splice(0,count));
  }
  function restoreFirstPackets(s) {
    // Older trump-selection saves had only dealt five cards to the Hakem.
    if(s.phase==='trump'&&s.stock?.length===47)givePackets(s,dealPackets(s.hakim,'first').slice(1));
  }
  function startDeal(s,hakim,random) {
    s.hakim=hakim;
    s.turn=hakim;
    s.phase='trump';
    s.stock=shuffledDeck(random);
    givePackets(s,dealPackets(hakim,'first'));
    return s;
  }
  function finishDeal(s) {
    if(!s.stock)return; // Existing fully dealt saves and the simulation API.
    restoreFirstPackets(s);
    givePackets(s,dealPackets(s.hakim,'rest'));
    delete s.stock;
  }
  function deal(scores=[0,0],hakim=0,round=1,handWins) {
    const s=startDeal(emptyRound(scores,round,handWins),hakim,Math.random);
    finishDeal(s);
    return s;
  }
  // Older clients passed a seat or skip flag before the optional random source.
  // Card recipients and progression now always follow the actual deal.
  function newMatch(random=Math.random,legacyRandom=Math.random,target=7) {
    if(typeof random!=='function')random=legacyRandom;
    const s=emptyRound([0,0],1,undefined,target);
    const firstSeat=Math.floor(random()*4);
    const deck=shuffledDeck(random);
    s.opening={firstSeat,cards:deck.slice(0,deck.findIndex(card=>rank(card)===14)+1),shown:1,landed:false};
    return s;
  }
  function drawSeat(s,index=s.opening.shown-1) {
    return (s.opening.firstSeat+index)%4;
  }
  function revealHakim(s,random=Math.random,legacyRandom=Math.random) {
    if(s.phase!=='hakim')return false;
    if(typeof random!=='function')random=legacyRandom;
    const draw=s.opening;
    if(!draw.landed)draw.landed=true;
    else if(draw.shown===draw.cards.length) {
      const hakim=drawSeat(s);
      delete s.opening;
      startDeal(s,hakim,random);
    } else {
      draw.shown++;
      draw.landed=false;
    }
    return true;
  }
  function restorePiles(s) {
    if (s.piles) return;
    s.piles = [[], [], [], []];
    // Older saves kept team totals and the most recent completed trick.
    if (s.last) s.piles[s.last.seat].push(s.last.cards.map(play => play.card));
  }
  function choose(s,trump) {
    if(s.phase!=='trump'||!Number.isInteger(trump)||trump<0||trump>3)return false;
    finishDeal(s);
    s.trump=trump;s.phase='play';return true;
  }
  function autoTrump(s,random) {
    return player.chooseTrump(s.hands[s.hakim].slice(0,5),random);
  }
  function legalCards(hand,trick) {
    if(!trick.length)return hand;
    const led=suit(trick[0].card);
    const matches=hand.filter(card=>suit(card)===led);
    return matches.length?matches:hand;
  }
  function legal(s,seat=s.turn) {
    return legalCards(s.hands[seat],s.trick);
  }
  function winning(trick,trump) {
    const lead=suit(trick[0].card);
    const weight=c=>(suit(c)===trump?40:suit(c)===lead?20:0)+rank(c);
    return trick.reduce((best,v)=>weight(v.card)>weight(best.card)?v:best);
  }
  function play(s,seat,card) {
    if(s.phase!=='play'||s.turn!==seat||!legal(s,seat).includes(card))return false;
    const hand=s.hands[seat];hand.splice(hand.indexOf(card),1);
    s.trick.push({seat,card});
    if(s.trick.length===4){s.phase='collect';s.win=winning(s.trick,s.trump).seat;}
    else s.turn=next(seat);
    return true;
  }
  function collect(s) {
    if(s.phase!=='collect')return false;
    restorePiles(s);
    restoreHandWins(s);
    (s.trickOrder ??= []).push(s.win);
    s.piles[s.win].push(s.trick.map(play => play.card));
    const t=team(s.win);
    s.won[t]++;s.last={seat:s.win,cards:s.trick.slice()};s.turn=s.win;s.trick=[];
    if(s.won[t]===7) {
      s.handWins[t]++;
      s.award=s.won[1-t]===0?(team(s.hakim)===t?2:3):1;
      s.score[t]+=s.award;s.phase=s.score[t]>=targetOf(s)?'finished':'handOver';
    }else s.phase='play';
    return true;
  }
  function advance(s) {
    if(s.phase!=='handOver')return s;
    restoreHandWins(s);
    const hakim=team(s.win)===team(s.hakim)?s.hakim:next(s.hakim);
    return startDeal(emptyRound(s.score,s.round+1,s.handWins,s.target),hakim,Math.random);
  }
  // A packet stores cards in play order. Its winner identifies the original leader.
  function unpack(packet,winner,trump) {
    const offset=winning(packet.map((card,seat)=>({seat,card})),trump).seat;
    return packet.map((card,index)=>({seat:(4+winner-offset+index)%4,card}));
  }
  function observe(s,seat=s.turn) {
    const piles=s.piles ?? [[],[],[],[]];
    const order=s.trickOrder ?? [];
    const cursors=piles.map(pile=>pile.length);
    for(const winner of order)cursors[winner]--;
    // Old saves grouped completed tricks by winner. Keep that evidence separate
    // when their original chronological order is unavailable.
    const prior=[];
    piles.forEach((pile,winner)=>{
      for(let i=0;i<cursors[winner];i++)prior.push(unpack(pile[i],winner,s.trump));
    });
    if(!s.piles && s.last)prior.push(s.last.cards.map(({seat,card})=>({seat,card})));
    const history=order.map(winner=>unpack(piles[winner][cursors[winner]++],winner,s.trump));
    const hand=s.phase==='hakim'?[]:
      s.phase==='trump'?s.hands[seat].slice(0,5):s.hands[seat].slice();
    return {seat,hand,
      hakim:s.hakim,trump:s.trump,won:s.won.slice(),score:s.score.slice(),prior,history,
      trick:s.trick.map(({seat,card})=>({seat,card}))};
  }
  const buildPlayer=typeof module!=='undefined' && module.exports?require('./bot.js'):createHokmPlayer;
  const player=buildPlayer({suit,rank,team,winning,legalCards});
  function bot(s,random=Math.random) {
    return player.play(observe(s,s.turn),random);
  }
  return {TARGETS,targetOf,suit,rank,team,next,deal,newMatch,drawSeat,revealHakim,choose,autoTrump,legal,legalCards,winning,play,collect,advance,
    observe,bot,dealPackets,restoreFirstPackets,restorePiles,restoreHandWins};
})();
if(typeof module!=='undefined')module.exports=Hokm;
