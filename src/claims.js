import bs58 from 'bs58';
const el=s=>document.querySelector(s);
export function showPrize(reward){
  const terms=reward?.terms, paid=reward?.status==='paid';
  const amount=terms?.amount||reward?.plannedPrizeZec;
  el('#bounty-title').textContent=amount?amount+' ZEC':'The ZEC bounty';
  el('#round-status').textContent=terms?(terms.amount+' ZEC / '+reward.status.toUpperCase()):reward?'PRACTICE EDITION':'STATUS OFFLINE';
  el('#edition').textContent=terms?terms.amount+' ZEC · '+reward.status.toUpperCase():reward?.plannedPrizeZec?'PLANNED BOUNTY · PRACTICE OPEN':reward?'PRACTICE EDITION':'Prize status unavailable';
  el('#prize-terms').textContent=terms?'Hold at least 2,500,000 ENIGMA for the 30 minutes leading up to your claim. A dip below that balance restarts the clock. Claims close at 00:00 UTC after '+terms.day+'.':reward?'Today’s case is open for practice. Crack it to recover a private dispatch. Funded editions require 2,500,000 ENIGMA held continuously for 30 minutes before claiming.':'Try again in a moment.';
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
  if(!game.reward?.terms){msg.textContent='Private dispatch delivered to this browser.';return;}
  if(game.reward.status==='closed'){msg.textContent='This edition closed at 00:00 UTC without a verified claim.';return;}
  if(game.reward.status!=='open'){
    msg.textContent=game.claimedByYou?({paid:'Your ZEC was delivered.',pending:'Your payout is being confirmed.',review:'Your claim is reserved. Settlement needs review.'}[game.reward.status]):'Another solver claimed this bounty.';
    if(game.reward.status==='pending'){const check=document.createElement('button');check.className='ink';check.textContent='Check payout';area.append(check);check.onclick=async()=>{check.disabled=true;try{await requestJson('settle',{day:game.day});onChange(await (await fetch('/api/run')).json());}catch(e){msg.textContent=e.message;}finally{check.disabled=false;}}}
    return;
  }
  const providers=[['Phantom',window.phantom?.solana||window.solana],['Solflare',window.solflare]].filter(([,p])=>p?.connect&&p?.signMessage);
  msg.textContent=providers.length?'Prove ownership of the wallet that holds the qualifying tokens.':'Open this case in a Solana wallet browser or enable Phantom or Solflare on this device to claim.';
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
