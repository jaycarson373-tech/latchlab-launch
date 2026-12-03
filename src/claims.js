import bs58 from 'bs58';
const el=s=>document.querySelector(s);
export function showPrize(reward){
  const terms=reward?.terms, paid=reward?.status==='paid';
  const planned=!terms&&reward?.plannedPrizeZec;
  const when=d=>new Date(d+'T00:00:00Z').toLocaleDateString('en-US',{month:'short',day:'numeric',timeZone:'UTC'});
  const title=el('#bounty-title');title.replaceChildren();
  if(terms||planned){const em=document.createElement('em');em.textContent=(terms?.amount||planned)+' ZEC';title.append(terms||reward?.scheduledToday?'Today’s prize':'Next prize',document.createElement('br'),em);}
  else{const em=document.createElement('em');em.textContent='bounty.';title.append('Today’s',document.createElement('br'),em);}
  const word={open:'OPEN',approval:'CLAIMED',pending:'PAYING OUT',paid:'WON',review:'CLAIMED',closed:'CLOSED'}[reward?.status]||'';
  const amt=terms?.amount||planned;
  el('#round-status').textContent=terms?'TODAY’S BOUNTY: '+terms.amount+' ZEC · '+word:reward?.scheduledToday?'TODAY’S BOUNTY: '+planned+' ZEC':planned?'NEXT BOUNTY: '+planned+' ZEC'+(reward.plannedDate?' · '+when(reward.plannedDate).toUpperCase():''):'DAILY PUZZLE';
  el('#edition').textContent=terms?terms.amount+' ZEC · '+word:amt?amt+' ZEC BOUNTY':'DAILY PUZZLE';
  el('#prize-terms').textContent=terms?({open:'The first eligible solver today wins '+terms.amount+' ZEC.',approval:'Today’s bounty has been claimed. The payout goes out shortly.',pending:'Today’s bounty has been claimed. The payout is on its way.',paid:'Today’s bounty has been won and paid.',review:'Today’s bounty has been claimed.',closed:'This bounty has closed.'}[reward.status]||''):reward?.scheduledToday?'Crack all four locks. The first eligible solver wins '+planned+' ZEC.':planned?(reward.plannedDate?'The next bounty puzzle opens '+when(reward.plannedDate)+' at 00:00 UTC and pays '+planned+' ZEC.':'The bounty puzzle pays '+planned+' ZEC to the first eligible solver.'):'Crack all four locks and climb the leaderboard.';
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
    msg.textContent=game.claimedByYou?({approval:'You won. Your claim is locked in and the ZEC is sent shortly.',paid:'Your ZEC was delivered.',pending:'Your ZEC is on its way.',review:'You won. Your claim is locked in.'}[game.reward.status]||'Your claim is locked in.'):'Another solver claimed this bounty first.';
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
