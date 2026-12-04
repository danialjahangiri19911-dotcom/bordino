'use strict';

// The factory receives pure card rules. The decision methods accept a private hand
// or one seat's observation. Neither has access to the game controller.
function createHokmPlayer({suit,rank,team,winning,legalCards}) {
  const fullSuit=(1<<13)-1;
  const seats=[0,1,2,3];
  const bit=card=>1<<(card%13);
  const fullDeck=Array.from({length:52},(_,i)=>i);
  const countBits=Array.from({length:fullSuit+1},(_,mask)=>{
    let n=0;
    while(mask){mask&=mask-1;n++;}
    return n;
  });

  function chooseTrump(firstFive,random) {
    const strength=[0,0,0,0];
    for(const card of firstFive){
      const r=rank(card);
      strength[suit(card)]+=10+Math.max(0,r-9)+(r===14?2:0);
    }
    const best=Math.max(...strength);
    const ties=seats.filter(i=>strength[i]===best);
    return random&&ties.length>1?ties[Math.floor(random()*ties.length)]:ties[0];
  }

  function publicEvidence(view) {
    const live=Array(4).fill(fullSuit), voids=[0,0,0,0];
    const short=[0,0,0,0];
    const leads=seats.map(()=>[0,0,0,0]);
    const likelihood=seats.map(()=>Array(52).fill(1));
    for(const trick of [...view.prior,...view.history,view.trick]){
      if(!trick.length)continue;
      const led=suit(trick[0].card);
      leads[trick[0].seat][led]++;
      // Passing a winning opportunity in fourth seat is a soft signal. A player
      // can save an honor or trump, so no card is ever ruled out by this signal.
      if(trick.length===4){
        const last=trick[3],front=winning(trick.slice(0,3),view.trump);
        if(team(front.seat)!==team(last.seat) && winning(trick,view.trump).seat!==last.seat){
          const possible=suit(last.card)===led?led:view.trump;
          for(let c=possible*13;c<(possible+1)*13;c++){
            if(winning([trick[0],front,{seat:last.seat,card:c}],view.trump).seat===last.seat)
              likelihood[last.seat][c]=Math.max(0.20,likelihood[last.seat][c]*0.52);
          }
        }
      }
      for(const {seat,card} of trick){
        const played=suit(card);
        live[played]&=~bit(card);
        if(played!==led)voids[seat]|=1<<led;
      }
    }
    // Only ordered observations can establish the latest honor in a suit.
    for(const trick of [...view.history,view.trick]){
      if(!trick.length)continue;
      let front=null;
      const led=suit(trick[0].card);
      for(const play of trick){
        noteHonor(short,play.seat,play.card,front,led);
        if(!front || winning([trick[0],front,play],view.trump)===play)front=play;
      }
    }
    return {live,voids,leads,likelihood,short};
  }

  // Count the weighted continuations of each partial deal. Drawing a next owner
  // in proportion to those counts preserves both hand sizes and proven voids.
  // The optional final bucket is unseen, already-played cards in legacy saves.
  function dealSampler(view,evidence) {
    const unseen=evidence.live.slice();
    for(const card of view.hand)unseen[suit(card)]&=~bit(card);
    const others=seats.filter(seat=>seat!==view.seat);
    const remaining=13-view.won[0]-view.won[1];
    const size=others.map(seat=>remaining-Number(view.trick.some(play=>play.seat===seat)));
    const weights=seats.map(s=>others.map(seat=>{
      if(evidence.voids[seat]&(1<<s))return 0;
      const called=seat===view.hakim && s===view.trump;
      const shortWeight=(evidence.short[seat]&(1<<s))?0.48:1;
      return shortWeight*(called?1.45:1)*(1+0.08*Math.min(2,evidence.leads[seat][s]));
    }));
    const cards=fullDeck.filter(card=>unseen[suit(card)]&bit(card));
    const missing=cards.length-size.reduce((a,b)=>a+b,0);
    if(missing>0){size.push(missing);weights.forEach(row=>row.push(1));}
    const cardWeights=fullDeck.map(c=>weights[suit(c)].map((w,i)=>w*(i<others.length?evidence.likelihood[others[i]][c]:1)));
    const choices=weights.map(row=>row.filter(Boolean).length);
    cards.sort((a,b)=>choices[suit(a)]-choices[suit(b)] || a-b);
    const initial=size.slice(),stride=[1,14,196,2744];
    const memo=new Map();
    function mass(index,key) {
      if(index===cards.length)return 1;
      const cached=memo.get(key);
      if(cached!==undefined)return cached;
      const row=cardWeights[cards[index]];
      let total=0;
      for(let i=0;i<size.length;i++){
        if(!size[i] || !row[i])continue;
        size[i]--;
        total+=row[i]*mass(index+1,key-stride[i]);
        size[i]++;
      }
      memo.set(key,total);
      return total;
    }
    const startKey=size.reduce((sum,n,i)=>sum+n*stride[i],0);
    if(missing<0 || size.some(n=>n<0) || !mass(0,startKey))return null;
    function draw(random) {
      const hands=seats.map(()=>[]);
      hands[view.seat]=view.hand.slice();
      let key=startKey;
      for(let index=0;index<cards.length;index++){
        const c=cards[index],row=cardWeights[c];
        let pick=random()*mass(index,key),chosen=-1;
        for(let i=0;i<size.length;i++){
          if(!size[i] || !row[i])continue;
          size[i]--;
          const weight=row[i]*mass(index+1,key-stride[i]);
          size[i]++;
          if(weight>0)chosen=i;
          pick-=weight;
          if(weight>0 && pick<=0)break;
        }
        size[chosen]--;
        key-=stride[chosen];
        if(chosen<others.length)hands[others[chosen]].push(c);
      }
      for(let i=0;i<size.length;i++)size[i]=initial[i];
      return hands;
    }
    if(cards.length<=6 && missing===0){
      draw.each=(visit)=>{
        const hands=seats.map(()=>[]);
        hands[view.seat]=view.hand.slice();
        const normalizer=mass(0,startKey);
        function assign(index,w){
          if(index===cards.length){visit(hands,w/normalizer);return;}
          const c=cards[index],row=cardWeights[c];
          for(let i=0;i<others.length;i++){
            if(!size[i] || !row[i])continue;
            size[i]--;hands[others[i]].push(c);
            assign(index+1,w*row[i]);
            hands[others[i]].pop();size[i]++;
          }
        }
        assign(0,1);
      };
    }
    return draw;
  }

  function cardMasks(hand){
    const masks=[0,0,0,0];
    for(const card of hand)masks[suit(card)]|=bit(card);
    return masks;
  }

  // The rollout policy also sees only the acting seat's hypothetical cards and
  // the public table. The rest of the sampled deal stays in the simulator.
  // A losing honor under a higher honor can indicate a player's last card in
  // that suit. Another card from the same suit supersedes that evidence.
  function noteHonor(short,seat,card,front,led){
    const s=suit(card),mask=1<<s;
    short[seat]&=~mask;
    if(front && s===led && suit(front.card)===led && rank(card)>=11 && front.card>card)
      short[seat]|=mask;
  }

  // Conservative: a player could hold any publicly unplayed opposing card
  // unless a shown void excludes it. This deliberately overestimates threats.
  function couldBeat(other,card,led,trump,outside,voids){
    const s=suit(card),high=~((bit(card)<<1)-1);
    if(s===led && !(voids[other]&(1<<led)) && (outside[led]&high))return true;
    if(led===trump || (voids[other]&(1<<trump)))return false;
    return Boolean(outside[trump]&(s===trump?high:fullSuit));
  }

  function tactical(hand,options,seat,trick,trump,hakim,live,voids,short,won,trumpLeads,plans) {
    const mine=cardMasks(hand),partner=(seat+2)%4,beforePartner=(seat+1)%4,afterPartner=(seat+3)%4;
    const outside=live.map((mask,s)=>mask&~mine[s]);
    const lengths=mine.map(mask=>countBits[mask]);
    const front=trick.length?winning(trick,trump):null;
    const last=trick.length===3,led=front?suit(trick[0].card):-1;
    const our=team(seat),closing=won[our]===6 || won[1-our]===6;
    const avoidKot=won[our]===0 && won[1-our]>=5;
    const canHoldTrump=other=>Boolean(outside[trump]) && !(voids[other]&(1<<trump));
    const enemyTrump=canHoldTrump(beforePartner)||canHoldTrump(afterPartner);
    let sideWinner=false;
    if(!front){
      for(let s=0;s<4;s++){
        if(s!==trump && mine[s]>outside[s])sideWinner=true;
      }
    }
    const strongTrumps=lengths[trump]>=4 && mine[trump]>outside[trump];
    const ownReturn=voids[seat]&~(1<<trump)&~voids[partner];
    const canExchangeRuffs=lengths[trump]>0 && canHoldTrump(partner) &&
      outside.some((cards,s)=>cards && (ownReturn&(1<<s)));
    // A cheap discard can preserve the last master trump for a later round.
    const mayDecline=last && !closing && !avoidKot && team(front.seat)!==our &&
      suit(front.card)===trump && led!==trump && lengths[led]===0 && lengths[trump]===1 &&
      mine[trump]>outside[trump] && Boolean(outside[trump]&~((bit(front.card)<<1)-1));
    const cheapDiscard=mayDecline && hand.some(c=>suit(c)!==trump && rank(c)<=9 &&
      outside[suit(c)]>bit(c));
    let best=options[0],bestScore=-Infinity;
    for(const card of options){
      const s=suit(card),r=rank(card),tr=s===trump,length=lengths[s],mask=1<<s;
      const higher=outside[s]&~((bit(card)<<1)-1),master=higher===0;
      let value,plan;
      if(!front){
        const beforeCuts=canHoldTrump(beforePartner) && (voids[beforePartner]&mask);
        const afterCuts=canHoldTrump(afterPartner) && (voids[afterPartner]&mask);
        const fresh=countBits[live[s]]===13;
        value=master?9:0;
        plan=tr?'trump lead':master?'cash winner':'side lead';
        if(tr){
          if(!enemyTrump)value-=canHoldTrump(partner)?10:0;
          else if(strongTrumps && sideWinner)value+=master?10:3;
          else if(outside[trump])value+=length>=4 && team(hakim)===our?4:-6;
        }else{
          if(beforeCuts || afterCuts)value-=8;
          else if(enemyTrump && countBits[outside[s]]<=2)value-=5-countBits[outside[s]];
          if(master && r>=13 && length<=3)value+=2;
          if(r===14 && fresh && !beforeCuts && !afterCuts)value+=2.8;
          if(!master && length===2 && (mine[s]&(1<<11)))value-=2;
          if(canHoldTrump(partner) && !afterCuts){
            const ruff=(voids[partner]&mask)?11:(short[partner]&mask)?4:0;
            if(ruff)value+=ruff-(master?3:0)-(beforeCuts?3:0);
          }
          if(length===1 && mine[trump])value+=2;
          if(!closing && canExchangeRuffs && (voids[partner]&mask) && !beforeCuts && !afterCuts && !master){
            plan='crossruff';value+=7;
          }
          // In a top sequence behind one opposing honor, knocking that honor out
          // establishes at least one more winner, provided we regain the lead.
          if(!closing && !beforeCuts && !afterCuts && length>=3 && countBits[higher]===1){
            const lowerOpponents=outside[s]&~higher;
            const barrier=lowerOpponents?31-Math.clz32(lowerOpponents):-1;
            const sequence=mine[s]&~((1<<(barrier+1))-1);
            if(countBits[sequence]>=2){
              plan='promote sequence';value+=((lengths[trump] || sideWinner)?8:4);
            }
          }
          if(!closing && master && lengths[trump]>=2 && !(voids[partner]&mask) &&
             Boolean(beforeCuts)!==Boolean(afterCuts)){
            const target=beforeCuts?beforePartner:afterPartner;
            const other=beforeCuts?afterPartner:beforePartner;
            if(!(voids[other]&mask) && (target===hakim || (trumpLeads && trumpLeads[target]>=2))){
              plan='force trump';value+=12;
            }
          }
        }
        value-=r*0.09;
      }else{
        const oppLeads=team(front.seat)!==our;
        const frontSuit=suit(front.card);
        const beats=(s===frontSuit && r>rank(front.card)) || (tr && frontSuit!==trump);
        plan=beats?(tr && s!==led?'ruff':'take lead'):s===led?'follow low':'discard';
        value=-r*0.27-(tr?3.5:0)-(master?2:0);
        if(!tr && s!==led && mine[trump]){
          if(length===1 && !master && r<=10)value+=4;
          if(master)value-=5;
          if(r>=11)value-=(r-10)*0.85;
          if(length===2 && r<13 && (mine[s]&(1<<11)) && (outside[s]&(1<<12)))value-=3;
        }
        if(beats && oppLeads){
          value+=last?28:14;
          if(trick.length===2 && couldBeat(beforePartner,front.card,led,trump,outside,voids)){
            // Only one opponent is left. Preserve the higher card when both
            // options beat the same remaining ranks.
            value+=master?7:r*0.47;
          }
          if(trick.length===1){
            if(!tr && !master && rank(front.card)<11)value-=15;
            if(master && (rank(front.card)>=11 || length===1))value+=4;
          }
          if(closing || avoidKot)value+=7;
        }else if(beats && !oppLeads){
          const partnerExposed=!last && couldBeat(beforePartner,front.card,led,trump,outside,voids);
          const protectsRank=frontSuit===led && s===led && master &&
            !(voids[beforePartner]&(1<<led)) && Boolean(outside[led]&~((bit(front.card)<<1)-1));
          if(trick.length===2 && partnerExposed &&
             (protectsRank || !couldBeat(beforePartner,card,led,trump,outside,voids)))
            value+=closing||avoidKot?17:8;
          else value-=3;
        }
        // Partner led low through the first opponent into our ace-queen.
        if(!closing && trick.length===2 && trick[0].seat===partner && s===led && r===12 &&
           (mine[s]&(1<<12)) && (outside[s]&(1<<11)) && suit(trick[1].card)===led &&
           rank(trick[0].card)<12 && rank(trick[1].card)<12 &&
           (!(voids[beforePartner]&mask) || !canHoldTrump(beforePartner) || tr)){
          plan='finesse';value+=oppLeads?7:14;
        }
        // The honor would trap the next lead in our short holding. Preserve
        // our small card as the link to partner's established suit.
        if(!oppLeads && frontSuit===led && s===led && !beats && length===2 && master &&
           bit(card)>outside[s] && (mine[s]&~bit(card))<outside[s] &&
           countBits[outside[s]]>=2 && (voids[beforePartner]&mask) && (voids[afterPartner]&mask) &&
           (!enemyTrump || tr)){
          plan='unblock';value+=14;
        }
        if(cheapDiscard){
          if(tr && beats)value-=21;
          if(!tr && !master && r<=9){plan='decline overruff';value+=9;}
        }
      }
      if(plans)plans.set(card,plan);
      if(value>bestScore || (value===bestScore && card<best)){
        bestScore=value;best=card;
      }
    }
    return best;
  }

  // With six tricks, a partnership can finish immediately if nobody still to
  // play could beat its current winner. No inference about a hidden hand is
  // required. At 0-6 the same check protects the team from a guaranteed kot.
  function clincher(view,options,evidence){
    const us=team(view.seat);
    if(view.won[us]!==6 && !(view.won[us]===0 && view.won[1-us]===6))return;
    const mine=cardMasks(view.hand),outside=evidence.live.map((row,s)=>row&~mine[s]);
    for(const card of options){
      const after=[...view.trick,{seat:view.seat,card}];
      const best=winning(after,view.trump);
      if(team(best.seat)!==us)continue;
      const led=suit(after[0].card);
      let safe=true;
      for(let step=1;step<=4-after.length;step++){
        const other=(view.seat+step)%4;
        if(team(other)!==us && couldBeat(other,best.card,led,view.trump,outside,evidence.voids))safe=false;
      }
      if(safe)return card;
    }
  }

  function simulate(view,deal,evidence,firstCard) {
    const hands=deal.map(h=>h.slice()),live=evidence.live.slice(),voids=evidence.voids.slice();
    const won=view.won.slice(),short=evidence.short.slice();
    const trumpLeads=evidence.leads.map(row=>row[view.trump]);
    let turn=view.seat,trick=view.trick.slice(),card=firstCard;
    for(;;){
      const hand=hands[turn],s=suit(card);
      noteHonor(short,turn,card,trick.length?winning(trick,view.trump):null,trick.length?suit(trick[0].card):s);
      if(!trick.length && s===view.trump)trumpLeads[turn]++;
      hand.splice(hand.indexOf(card),1);
      if(trick.length && suit(trick[0].card)!==s)voids[turn]|=1<<suit(trick[0].card);
      live[s]&=~bit(card);
      trick.push({seat:turn,card});
      if(trick.length===4){
        turn=winning(trick,view.trump).seat;
        const winners=team(turn),losers=1-winners;
        if(++won[winners]===7){
          const award=won[losers]===0?(winners===team(view.hakim)?2:3):1;
          const match=view.score[winners]+award>=7;
          const value=Math.min(award,7-view.score[winners])+(match?1.4:0)+(7-won[losers])*0.055;
          return winners===team(view.seat)?value:-value;
        }
        trick=[];
      }else turn=(turn+1)%4;
      const options=legalCards(hands[turn],trick);
      card=options.length===1?options[0]:tactical(hands[turn],options,turn,trick,view.trump,view.hakim,live,voids,short,won,trumpLeads);
    }
  }

  // Ranks with no intervening card in another hand or on the table have
  // identical trick-taking power. Play the lower equivalent and save rollout time.
  function distinctOptions(options,view,evidence) {
    const outside=evidence.live.slice();
    for(const c of view.hand)outside[suit(c)]&=~bit(c);
    for(const {card} of view.trick)outside[suit(card)]|=bit(card);
    const sorted=options.slice().sort((a,b)=>a-b);
    return sorted.filter((card,i)=>{
      if(!i || suit(card)!==suit(sorted[i-1]))return true;
      return Boolean(outside[suit(card)]&(bit(card)-bit(sorted[i-1])));
    });
  }

  // Evaluate the endgame of a hypothetical deal. Live play supplies only samples
  // drawn from observations. All four simulated seats can defend their team.
  function endgame(view,deal){
    const masks=deal.map(h=>(1<<h.length)-1);
    const bySuit=deal.map(hand=>{
      const row=[0,0,0,0];
      hand.forEach((card,i)=>{row[suit(card)]|=1<<i;});
      return row;
    });
    const bank=new Map(), trump=view.trump;
    function beats(card,best){
      return (suit(card)===suit(best) && card>best) || (suit(card)===trump && suit(best)!==trump);
    }
    function after(seat,i,led,n,high,leader,our,their){
      const c=deal[seat][i], flag=1<<i;
      masks[seat]^=flag;
      if(!n || beats(c,high)){high=c;leader=seat;}
      let result;
      if(n===3){
        if(team(leader)===0)our++;else their++;
        if(our===7 || their===7)result=our===7;
        else result=search(leader,-1,0,-1,-1,our,their);
      }else result=search((seat+1)%4,n?led:suit(c),n+1,high,leader,our,their);
      masks[seat]|=flag;
      return result;
    }
    function search(seat,led,n,high,leader,our,their){
      let key;
      if(!n){
        // At most five positions per seat. Other team's score is determined
        // by the number of cards remaining and the first team's score.
        key=((((masks[0]*32+masks[1])*32+masks[2])*32+masks[3])*4+seat)*7+our;
        if(bank.has(key))return bank.get(key);
      }
      let moves=(n && (masks[seat]&bySuit[seat][led])) || masks[seat];
      const target=team(seat)===0;
      let result=!target;
      while(moves){
        const flag=moves&-moves;
        moves^=flag;
        if(after(seat,31-Math.clz32(flag),led,n,high,leader,our,their)===target){
          result=target;break;
        }
      }
      if(!n)bank.set(key,result);
      return result;
    }
    const front=view.trick.length?winning(view.trick,trump):null;
    const led=front?suit(view.trick[0].card):-1;
    return card=>after(view.seat,deal[view.seat].indexOf(card),led,view.trick.length,
      front?.card,front?.seat,view.won[0],view.won[1])===(team(view.seat)===0);
  }

  // Draw a line of play first, then one of its close alternatives. Ten cheap
  // discards should not get ten times the weight of one sound finesse.
  function mixedMove(options,values,plans,window,random,eligible){
    const best=Math.max(...eligible.map(i=>values[i])),groups=new Map();
    for(const i of eligible){
      const gap=best-values[i];
      if(gap>window)continue;
      const weight=Math.exp(-2.4*gap/window),plan=plans.get(options[i]);
      if(!groups.has(plan))groups.set(plan,{weight:0,cards:[]});
      const group=groups.get(plan);
      group.weight=Math.max(group.weight,weight);
      group.cards.push({card:options[i],weight});
    }
    function draw(items){
      if(items.length===1)return items[0];
      let ticket=random()*items.reduce((sum,item)=>sum+item.weight,0);
      for(const item of items){ticket-=item.weight;if(ticket<0)return item;}
      return items[items.length-1];
    }
    return draw(draw([...groups.values()]).cards).card;
  }

  function decide(view,random,distribution) {
    const legal=legalCards(view.hand,view.trick);
    if(legal.length===1)return legal[0];
    const evidence=publicEvidence(view);
    let options=distinctOptions(legal,view,evidence);
    // In fourth seat, giving the opponents their seventh trick ends the hand.
    if(view.won[1-team(view.seat)]===6 && view.trick.length===3){
      const survivors=options.filter(card=>team(winning([...view.trick,{seat:view.seat,card}],view.trump).seat)===team(view.seat));
      if(survivors.length)options=survivors;
    }
    if(options.length===1)return options[0];
    const plans=new Map(),trumpLeads=evidence.leads.map(row=>row[view.trump]);
    const preferred=tactical(view.hand,options,view.seat,view.trick,view.trump,view.hakim,
      evidence.live,evidence.voids,evidence.short,view.won,trumpLeads,plans);
    const certain=clincher(view,[preferred,...options.filter(c=>c!==preferred)],evidence);
    if(view.won[team(view.seat)]===6 && certain!==undefined)return certain;
    const draw=distribution(view,evidence);
    if(!draw)return preferred;
    const totals=options.map(()=>0),winsEveryDeal=options.map(()=>true);
    const left=13-view.won[0]-view.won[1];
    const samples=left===5?28:left<=4?60:Math.max(26,Math.min(72,Math.floor(250/options.length)));
    function evaluate(deal,weight){
      const forcedWin=left<=5?endgame(view,deal):null;
      options.forEach((card,j)=>{
        const normal=simulate(view,deal,evidence,card);
        const wins=forcedWin && forcedWin(card);
        if(!wins)winsEveryDeal[j]=false;
        const value=forcedWin?(wins?1:-1)+0.12*normal:normal;
        totals[j]+=weight*value;
      });
    }
    if(draw.each)draw.each(evaluate);
    else for(let i=0;i<samples;i++)evaluate(draw(random),1/samples);
    // Give the tactical tie-break less influence in solved sample endgames.
    totals[options.indexOf(preferred)]+=left<=5?0.01:0.04;
    // A guaranteed first trick avoids the sweep. Still compare alternatives
    // that could rescue the hand; the extra point matters only below match point.
    if(certain!==undefined && view.score[1-team(view.seat)]<6)totals[options.indexOf(certain)]+=0.18;
    let eligible=options.map((_,i)=>i);
    if(draw.each && left<=5 && winsEveryDeal.some(Boolean))eligible=eligible.filter(i=>winsEveryDeal[i]);
    const window=view.won.includes(6)?0.018:left<=5?0.035:0.09;
    return mixedMove(options,totals,plans,window,random,eligible);
  }
  function play(view,random=Math.random){
    return decide(view,random,dealSampler);
  }
  const player={chooseTrump,play,publicEvidence,dealSampler};
  // Study hooks are available to the offline test runner only.
  if(typeof module!=='undefined' && module.exports){
    player.tactical=tactical;
    player.clincher=clincher;
    player.evaluateBelief=decide;
    player.evaluateEndgameSample=endgame;
  }
  return player;
}
if(typeof module!=='undefined' && module.exports)module.exports=createHokmPlayer;
