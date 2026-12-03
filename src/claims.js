import bs58 from 'bs58';
const el=s=>document.querySelector(s);
export function showPrize(reward){
  const terms=reward?.terms, paid=reward?.status==='paid';
  const pending=!terms&&reward?.prizePending;
  const planned=!terms&&reward?.plannedPrizeZec;
  const when=d=>new Date(d+'T00:00:00Z').toLocaleDateString('en-US',{month:'short',day:'numeric',timeZone:'UTC'});
  const title=el('#bounty-title');title.replaceChildren();
  if(terms||planned){const em=document.createElement('em');em.textContent=(terms?.amount||planned)+' ZEC';title.append(terms?'Today’s prize':'Next prize',document.createElement('br'),em);}
  else{const em=document.createElement('em');em.textContent='prize.';title.append('Today’s',document.createElement('br'),em);}
  const word={open:'OPEN',pending:'BEING PAID',paid:'WON',review:'CLAIMED',closed:'CLOSED'}[reward?.status]||'';
  el('#round-status').textContent=pending?'TODAY: PRIZE DAY · OPENING SOON':terms?'TODAY: '+terms.amount+' ZEC PRIZE · '+word:planned?'TODAY: PRACTICE · NEXT PRIZE '+planned+' ZEC'+(reward.plannedDate?' ON '+when(reward.plannedDate).toUpperCase():''):reward?'TODAY: PRACTICE ROUND':'CHECKING TODAY…';
  el('#edition').textContent=pending?'PRIZE DAY · OPENING SOON':terms?terms.amount+' ZEC · '+word:planned?'PLANNED PRIZE · '+planned+' ZEC':reward?'NO PRIZE TODAY · PRACTICE ROUND':'Prize status unavailable';
  el('#prize-terms').textContent=pending?'Today is a prize day. The prize puzzle opens as soon as the prize wallet is funded and checked. Until then, this is practice.':terms?({open:'Up for grabs. The first verified claim today wins '+terms.amount+' ZEC.',pending:'Someone has claimed it. The payout is confirming on Solana.',paid:'Today’s prize has been won and paid.',review:'Today’s prize has been claimed.',closed:'This prize closed without a winner.'}[reward.status]||''):planned?(reward.plannedDate?'The next prize puzzle opens '+when(reward.plannedDate)+' at 00:00 UTC and pays '+planned+' ZEC to one winner. ':'The first prize puzzle pays '+planned+' ZEC to one winner. ')+'Until then, play for practice and the leaderboard.':reward?'You can still play for fun and the leaderboard. On prize days, the ZEC amount shows here and at the top of the page.':'Couldn’t load today’s prize. Try again in a moment.';
  const cal=el('#calendar');cal.replaceChildren();
  for(const u of reward?.upcoming||[]){const li=document.createElement('li');const d=document.createElement('b');d.textContent=when(u.day);li.append(d,' · '+u.amount+' ZEC');cal.append(li);}
  el('#calendar-box').hidden=!(reward?.upcoming||[]).length;
  el('#mint-info').textContent='';
  const mint=reward?.mint;
  if(mint&&/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(mint)){
    const link=(href,text)=>{const a=document.createElement('a');a.href=href;a.textContent=text;a.target='_blank';a.rel='noreferrer';return a;};
    el('#mint-info').append(link('https://explorer.solana.com/address/'+mint,'ENIGMA contract · '+mint),document.createElement('br'),link('https://jup.ag/swap/SOL-'+mint,'Buy ENIGMA on Jupiter ↗'));
  }
  el('#receipt').hidden=!paid;if(paid)el('#receipt').href='https://explorer.solana.com/tx/'+reward.signature;
}
export async function requestJson(path,data) {
  const r=await fetch('/api/'+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
  const body=await r.json();if(!r.ok)throw Error(body.error||'Could not reach the case room.');return body;
}
export function claimControls(panel,game,onChange) {
  const area=document.createElement('div');area.className='claim-area';panel.append(area);
  const msg=document.createElement('p');msg.setAttribute('role','status');area.append(msg);
  if(!game.reward?.terms)return;
  if(game.reward.status==='closed'){msg.textContent='This edition closed at 00:00 UTC without a verified claim.';return;}
  if(game.reward.status!=='open'){
    msg.textContent=game.claimedByYou?({paid:'Your ZEC was delivered.',pending:'Your payout is being confirmed.',review:'Your claim is reserved. Settlement needs review.'}[game.reward.status]):'Another solver claimed this bounty.';
    if(game.reward.status==='pending'){const check=document.createElement('button');check.className='ink';check.textContent='Check payout';area.append(check);check.onclick=async()=>{check.disabled=true;try{await requestJson('settle',{day:game.day});onChange(await (await fetch('/api/run')).json());}catch(e){msg.textContent=e.message;}finally{check.disabled=false;}}}
    return;
  }
  const providers=[['Phantom',window.phantom?.solana||window.solana],['Solflare',window.solflare]].filter(([,p])=>p?.connect&&p?.signMessage);
  msg.textContent=providers.length?'Claim the prize: connect the wallet holding 2,500,000 $ENIGMA and sign the message. Signing is free and can’t move funds.':'To claim, open this page in Phantom or Solflare (or install one of them in this browser), using the wallet that holds 2,500,000 $ENIGMA.';
  for(const [name,p] of providers){
    const b=document.createElement('button');b.className='ink';b.textContent='Claim with '+name;area.append(b);
    b.onclick=async()=>{b.disabled=true;try{
      const connected=await p.connect(),wallet=(connected?.publicKey||p.publicKey).toBase58();
      const {message}=await requestJson('challenge',{wallet});
      const proof=await p.signMessage(new TextEncoder().encode(message),'utf8');
      onChange(await requestJson('claim',{signature:bs58.encode(proof.signature||proof)}));
    }catch(e){msg.textContent=e.message||'Claim interrupted. Try again.';}finally{b.disabled=false;}};
  }
}
