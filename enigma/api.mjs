import {createHash,randomBytes,createPublicKey,publicEncrypt,constants} from 'node:crypto';
import {makeCase,visible,fits,LOCKS,makeHard,hardView,clean} from './case.mjs';
import {holdingRule} from './holding.mjs';
import {chain,terms,verifyWallet,schedule} from './reward.mjs';
import {PublicKey} from '@solana/web3.js';
import bs58 from 'bs58';
export const approvalMessage=(host,day,wallet,amount,action,at)=>['Enigma payout approval',host,'Day '+day,'Winner '+wallet,'Amount '+amount+' ZEC','Action '+action,'At '+at].join('\n');

const hash=s=>createHash('sha256').update(s).digest('hex');
const id=()=>randomBytes(32).toString('hex');
const today=()=>new Date().toISOString().slice(0,10);
const fail=(code,message)=>{throw Object.assign(Error(message),{code});};
const later=()=>fail(409,'Another update arrived. Reload the case and try again.');
const issueKey=(day,paid)=>'issues/'+day+(paid?'-prize':'-practice');
const closesAt=()=>{const d=new Date();d.setUTCHours(24,0,0,0);return d.toISOString();};
// Escalating wait after three misses: 4s, 8s, 16s ... capped at 2 minutes. Guessing costs more than solving.
export const cooldown=attempt=>attempt<3?0:Math.min(120000,4000*2**(attempt-3));
function gateMint(env=process.env){try{return env.ENIGMA_GATE_MINT?new PublicKey(env.ENIGMA_GATE_MINT).toBase58():null;}catch{return null;}}
// Fastest a person can work each lock by hand (ms). Faster solves are flagged: no leaderboard, no prize claim.
export const FLOORS=[10000,25000,12000,60000];
const floorsFrom=env=>env.ENIGMA_TIME_FLOORS==='0'?[0,0,0,0]:FLOORS;
export function makeApi(store, payments=chain, policy=terms, options={}) {
  const floors=options.floors||floorsFrom(process.env),hardFloor=options.hardFloor??(floors[3]?120000:0);
  // A prize day only opens once the treasury, gate mint and history service pass their checks.
  // Until then everyone keeps playing the practice edition (rechecked at most once a minute).
  let unready={day:null,until:0};
  async function issue(day) {
    let t=policy(day), key=issueKey(day,!!t);
    let row=await store.read(key);
    if(!row&&t){
      let ok=!(unready.day===day&&Date.now()<unready.until);
      if(ok)try{await payments.ready(t);}catch{ok=false;unready={day,until:Date.now()+60000};}
      if(!ok){t=null;key=issueKey(day,false);row=await store.read(key);}
    }
    if(!row){await store.write(key,{terms:t,first:null,claim:null},null);row=await store.read(key);}
    if(!row)throw Error('Case file missing');
    return {key,...row};
  }
  function publicPrize(i){
    const t=i.terms, c=i.claim;
    const days=schedule(),ahead=[...days].filter(([d])=>d>today()).map(([day,amount])=>({day,amount}));
    const amount=process.env.ENIGMA_PRIZE_ZEC?.trim(),valid=/^\d+(?:\.\d{1,8})?$/.test(amount||'')&&/[1-9]/.test(amount);
    const scheduledToday=!t && days.has(today());
    const plannedPrizeZec=t?null:days.get(today())||ahead[0]?.amount||(!days.size&&valid?amount:null);
    return {plannedPrizeZec,scheduledToday,plannedDate:t?null:scheduledToday?today():ahead[0]?.day||null,upcoming:ahead.slice(0,7),eligibility:holdingRule,mode:t?'prize':'practice',terms:t,status:c?.status|| (t?(t.day<today()?'closed':'open'):'practice'),
      mint:t?.mint||gateMint(),closesAt:closesAt(),
      ...(c?.status==='paid'?{signature:c.sig}:{})};
  }
  async function settle(key) {
    const row=await store.read(key), c=row?.value.claim;
    if(!c||c.status!=='pending')return;
    const status=await payments.settle(c);
    if(status!==c.status){c.status=status;
      if(await store.write(key,row.value,row.version)&&status==='paid'){
        const day=key.slice(7,17),w=c.wallet;
        // Public record of winners: day, prize, shortened wallet and the payout transaction.
        await update('winners',v=>{v=v||{list:[]};if(v.list.some(x=>x.day===day))return null;
          return {list:[{day,amount:row.value.terms?.amount,wallet:w.slice(0,4)+'…'+w.slice(-4),signature:c.sig},...v.list].sort((a,b)=>b.day.localeCompare(a.day)).slice(0,100)};}).catch(()=>{});
      }}
  }
  async function update(key,fn){
    for(let n=0;n<8;n++){const row=await store.read(key),next=fn(row?.value&&structuredClone(row.value));if(!next)return;if(await store.write(key,next,row?.version||null))return;}
  }
  const boardKey=issue=>'boards/'+issue.slice(7);
  // Public solve board: anonymous tag (a slice of the hashed session id) and time only.
  const record=(issueKey,tag,ms)=>update(boardKey(issueKey),b=>{b=b||{solved:0,top:[]};if(b.top.some(x=>x.tag===tag))return null;
    return {...b,solved:b.solved+1,top:[...b.top,{tag,ms}].sort((x,y)=>x.ms-y.ms).slice(0,10)};});
  const recordHard=(issueKey,tag,ms)=>update(boardKey(issueKey),b=>{b=b||{solved:0,top:[]};const hard=b.hard||[];if(hard.some(x=>x.tag===tag))return null;
    return {...b,hard:[...hard,{tag,ms}].sort((x,y)=>x.ms-y.ms).slice(0,10),hardSolved:(b.hardSolved||0)+1};});
  async function handle({path,method,headers,input},setCookie){
    if(method==='POST'&&(headers['sec-fetch-site']==='cross-site'||(headers.origin&&new URL(headers.origin).host!==headers.host)))fail(403,'Open Enigma directly.');
    if(method==='POST'&&!headers['content-type']?.startsWith('application/json'))fail(415,'JSON required.');
    const day=today();
    if(path==='reward'&&method==='GET')return publicPrize((await issue(day)).value);
    if(path==='board'&&method==='GET'){const i=await issue(day),b=(await store.read(boardKey(i.key)))?.value;return {day,solved:b?.solved||0,top:b?.top||[],hardSolved:b?.hardSolved||0,hard:b?.hard||[]};}
    if(path==='approvals'&&method==='GET'){
      const week=new Date(Date.now()-7*864e5).toISOString().slice(0,10),list=[];
      for(const d of new Set([...[...schedule().keys()].filter(d=>d>=week&&d<day),day])){const v=(await store.read(issueKey(d,true)))?.value,c=v?.claim;
        if(c)list.push({day:d,wallet:c.wallet,amount:v.terms?.amount,status:c.status,claimedAt:c.claimedAt||null,...(c.sig&&c.status!=='approval'?{signature:c.sig}:{})});}
      let treasury=null;try{treasury=payments.treasuryAddress?.()||null;}catch{}
      return {treasury,claims:list};
    }
    // The owner approves or rejects a reserved payout by signing with the prize wallet.
    if(path==='approve'&&method==='POST'){
      const d=input?.day,action=input?.action,at=input?.at;
      if(!/^\d{4}-\d{2}-\d{2}$/.test(d||'')||!['approve','reject'].includes(action)||typeof at!=='string'||Math.abs(Date.now()-Date.parse(at))>300000)fail(400,'Approval expired or malformed. Try again.');
      const key=issueKey(d,true),row=await store.read(key),c=row?.value.claim;
      if(!c||c.status!=='approval')fail(409,'Nothing is waiting for approval on that day.');
      let treasury;try{treasury=payments.treasuryAddress();}catch{fail(503,'The prize wallet is not configured.');}
      const message=approvalMessage(headers.host,d,c.wallet,row.value.terms.amount,action,at);
      let sig;try{sig=bs58.encode(Buffer.from(input.signature,'base64'));}catch{}
      if(!sig||!verifyWallet(treasury,message,sig))fail(403,'That signature is not from the prize wallet.');
      if(action==='reject'){
        row.value.rejected=[...(row.value.rejected||[]),{wallet:c.wallet,at:Date.now()}];row.value.claim=null;
        if(!await store.write(key,row.value,row.version))later();return {day:d,status:'rejected'};
      }
      const tx=await payments.transfer(row.value.terms,c.wallet);
      row.value.claim={...c,wire:tx.wire,sig:tx.sig,lastHeight:tx.lastHeight,status:'pending',approvedAt:Date.now()};
      // Persist the exact signed wire BEFORE any broadcast.
      if(!await store.write(key,row.value,row.version))later();
      try{await settle(key);}catch{/* Pending record survives network failures. */}
      return {day:d,status:(await store.read(key)).value.claim.status,signature:tx.sig};
    }
    if(path==='winners'&&method==='GET')return {winners:(await store.read('winners'))?.value.list||[]};
    // Daily scoped recovery. Anyone can rebroadcast only the original, committed transaction.
    if(path==='settle'&&method==='POST'){
      const date=input?.day;if(!/^\d{4}-\d{2}-\d{2}$/.test(date||''))fail(400,'Choose a valid case date.');
      const key=issueKey(date,true);await settle(key);const row=await store.read(key);
      if(!row)fail(404,'No funded edition on this date.');return publicPrize(row.value);
    }
    const token=(headers.cookie||'').match(/(?:^|; *)enigma_run=([0-9a-f]{64})(?:;|$)/)?.[1];
    let k=token?'runs/'+hash(token):null, row=k?await store.read(k):null;
    const prizeLive=async()=>!!policy(day)&&!!(await store.read(issueKey(day,true)));
    if(path==='next'&&method==='POST'){if(!row||!(row.value.stage===LOCKS&&row.value.day<day||row.value.issue.endsWith('-practice')&&await prizeLive()))fail(409,'The next edition opens at midnight UTC.');path='run';row=null;}
    if(path==='run'&&method==='POST'&&!row){
      let publicKey;try{const j=input?.publicKey;if(j.kty!=='RSA'||j.e!=='AQAB'||!/^[A-Za-z0-9_-]{342}$/.test(j.n))throw Error();publicKey={kty:'RSA',e:j.e,n:j.n};if(createPublicKey({key:publicKey,format:'jwk'}).asymmetricKeyDetails.modulusLength!==2048)throw Error();}catch{fail(400,'A device public key is required.');}
      const i=await issue(day),session=id();k='runs/'+hash(session);
      if(!await store.write(k,{day,issue:i.key,stage:0,attempt:0,last:0,started:Date.now(),publicKey,puzzle:makeCase()},null))later();
      setCookie('enigma_run='+session+'; HttpOnly; SameSite=Strict; Path=/; Max-Age=604800'+(process.env.VERCEL||process.env.COOKIE_SECURE==='1'?'; Secure':''));
      row=await store.read(k);
    }
    if(!row){if(path==='run'&&method==='GET')return {stage:-1};fail(401,'Start a case first.');}
    const r=row.value, i=await store.read(r.issue);if(!i)throw Error('Missing case');
    const save=async()=>{if(!await store.write(k,r,row.version))later();row=await store.read(k);};
    // Every player gets their own dossier, so answers cannot be passed around. Runs from the
    // shared-dossier era keep a finished letter, or restart on a fresh personal dossier.
    if(r.puzzle&&!r.puzzle.v&&!r.puzzle.legacy&&r.stage<LOCKS){Object.assign(r,{puzzle:makeCase(),stage:0,attempt:0,misses:[0,0,0,0],started:Date.now()});await save();}
    if(!r.puzzle){if(r.stage>=3){r.stage=LOCKS;r.puzzle={...i.value.puzzle,legacy:true};}else{Object.assign(r,{puzzle:makeCase(),stage:0,attempt:0,started:Date.now()});}await save();}
    const c=r.puzzle,live=r.issue.endsWith('-practice')&&await prizeLive();
    if(r.stage===LOCKS&&!c.legacy&&!r.hard){r.hard=makeHard(c.word);await save();}
    const view=()=>({...(c.legacy?{id:c.id,stage:r.stage,packets:c.packets,envelope:r.envelope}:visible({...c,envelope:r.envelope},r.stage)),day:r.day,newDay:r.stage===LOCKS&&r.day<day,upgrade:live,
      first:r.stage===LOCKS&&i.value.first===k,reward:publicPrize(i.value),claimedByYou:i.value.claim?.run===k,
      ...(r.solveMs?{solveMs:r.solveMs}:{}),...(r.started?{startedAt:r.started}:{}),misses:r.misses||[0,0,0,0],flagged:!!r.flagged,...(r.hard?{hard:{...hardView(r.hard),solved:r.hardMs!=null,...(r.hardMs!=null?{ms:r.hardMs,flagged:!!r.hardFlagged,word:r.hard.word}:{})}}:{}),tag:hash(k).slice(0,6).toUpperCase(),...(r.stage<LOCKS&&r.attempt>=3?{waitMs:Math.max(0,cooldown(r.attempt)-(Date.now()-r.last))}:{})});
    if(path==='run'&&['GET','POST'].includes(method))return view();
    if(path==='answer'&&method==='POST'){
      const stage=r.stage;if(stage===LOCKS||input?.stage!==stage)fail(409,'This lock has moved. Reload the case.');
      if(typeof input.answer!=='string'||input.answer.length>64)fail(400,'Enter a short answer.');
      const wait=cooldown(r.attempt)-(Date.now()-r.last);
      if(wait>0)fail(429,'Too many misses. The dial unlocks in '+Math.ceil(wait/1000)+' seconds.');
      r.last=Date.now();if(!fits(c,stage,input.answer)){r.attempt++;r.misses=r.misses||[0,0,0,0];r.misses[stage]++;await save();fail(422,'Lock held. Check the evidence and try again.');}
      const openedAt=r.lockAt?.[stage]??r.started;
      if(openedAt&&Date.now()-openedAt<floors[stage])r.flagged=true;
      r.lockAt=r.lockAt||[r.started];r.lockAt[stage+1]=Date.now();
      r.stage++;r.attempt=0;
      if(r.stage===LOCKS){
        r.solveMs=Date.now()-(r.started||Date.now());
        r.hard=makeHard(c.word);
        if(!i.value.first){const changed=await store.write(r.issue,{...i.value,first:k},i.version);
          i.value=(await store.read(r.issue)).value;if(!changed&&!i.value.first)later();}
        const letter=(i.value.first===k?'First operator through today. ':'')+'Puzzle '+c.id+' is cracked. This note was encrypted so only this browser could read it.';
        r.envelope=publicEncrypt({key:createPublicKey({key:r.publicKey,format:'jwk'}),padding:constants.RSA_PKCS1_OAEP_PADDING,oaepHash:'sha256'},Buffer.from(letter)).toString('base64');
      }
      await save();
      if(r.stage===LOCKS&&!r.flagged)await record(r.issue,hash(k).slice(0,6).toUpperCase(),r.solveMs).catch(()=>{});
      return view();
    }
    if(path==='hard'&&method==='POST'){
      if(!r.hard||r.stage!==LOCKS)fail(409,'Finish the four locks first.');
      if(r.hardMs!=null)fail(409,'You already ran the full machine.');
      if(typeof input?.answer!=='string'||input.answer.length>64)fail(400,'Enter a short answer.');
      const wait=cooldown(r.hardAttempt||0)-(Date.now()-(r.hardLast||0));
      if(wait>0)fail(429,'Too many misses. The machine unlocks in '+Math.ceil(wait/1000)+' seconds.');
      r.hardLast=Date.now();
      if(clean(input.answer)!==r.hard.word){r.hardAttempt=(r.hardAttempt||0)+1;await save();fail(422,'Wrong word. Check the plugboard and the reflector.');}
      r.hardMs=Date.now()-r.hard.createdAt;if(r.hardMs<hardFloor)r.hardFlagged=true;
      await save();if(!r.hardFlagged)await recordHard(r.issue,hash(k).slice(0,6).toUpperCase(),r.hardMs).catch(()=>{});
      return view();
    }
    if(!['challenge','claim'].includes(path)||method!=='POST')fail(404,'Unknown route.');
    if(!i.value.terms||r.stage!==LOCKS||r.day!==day)fail(403,'Claims require a solved, funded edition on its opening day.');
    if(r.flagged)fail(403,'This solve was faster than a person can work the locks by hand, so it can’t claim the prize.');
    if(i.value.claim)fail(409,'The prize has already been reserved.');
    if(path==='challenge'){
      if(typeof input.wallet!=='string'||!(/^[1-9A-HJ-NP-Za-km-z]{32,44}$/).test(input.wallet))fail(400,'Connect a valid Solana address.');
      const expires=Date.now()+300000;
      r.proof={wallet:input.wallet,expires,message:['ENIGMA / ZEC prize claim',headers.host,'Case '+c.id,'Receive at '+input.wallet,'Case date '+r.day,'Nonce '+id(),'Expires '+new Date(expires).toISOString(),'Sign to prove wallet ownership. No transaction or spending permission.'].join('\n')};
      await save();return {message:r.proof.message};
    }
    const proof=r.proof;
    if(!proof||proof.expires<Date.now()||!verifyWallet(proof.wallet,proof.message,input?.signature))fail(403,'Wallet proof expired or invalid. Connect again.');
    delete r.proof;await save();
    const prepared=await payments.prepare(i.value.terms,proof.wallet);
    if(!prepared.eligible){
      if(prepared.reason==='duration')fail(403,'Keep 2,500,000 ENIGMA in this wallet. Earliest eligible claim: '+new Date(prepared.eligibleAt*1000).toISOString().replace('T',' ').replace('.000Z',' UTC')+'.');
      fail(403,'This wallet needs at least 2,500,000 ENIGMA to claim.');
    }
    // Reserve the prize for this winner. Nothing is signed or sent until the owner approves.
    i.value.claim={run:k,wallet:proof.wallet,status:'approval',claimedAt:Date.now()};
    if(!await store.write(r.issue,i.value,i.version))later();
    i.value=(await store.read(r.issue)).value;return view();
  }
  return async function dispatch(args,setCookie=()=>{}){try{return {status:200,body:await handle(args,setCookie)};}
    catch(err){if(err.publicHistoryError)return {status:503,body:{error:err.message}};return {status:typeof err.code==='number'&&err.code>=400&&err.code<=499?err.code:503,
      body:{error:typeof err.code==='number'&&err.code>=400&&err.code<=499?err.message:'The case room could not verify that operation. Please retry.'}};}};
}
