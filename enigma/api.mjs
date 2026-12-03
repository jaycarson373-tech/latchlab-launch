import {createHash,randomBytes,createPublicKey,publicEncrypt,constants} from 'node:crypto';
import {makeCase,visible,fits} from './case.mjs';
import {holdingRule} from './holding.mjs';
import {chain,terms,verifyWallet} from './reward.mjs';

const hash=s=>createHash('sha256').update(s).digest('hex');
const id=()=>randomBytes(32).toString('hex');
const today=()=>new Date().toISOString().slice(0,10);
const fail=(code,message)=>{throw Object.assign(Error(message),{code});};
const later=()=>fail(409,'Another update arrived. Reload the case and try again.');
const issueKey=(day,paid)=>'issues/'+day+(paid?'-prize':'-practice');
export function makeApi(store, payments=chain, policy=terms) {
  async function issue(day) {
    const t=policy(day), key=issueKey(day,!!t);
    let row=await store.read(key);
    if(!row){if(t)await payments.ready(t);await store.write(key,{puzzle:makeCase(),terms:t,first:null,claim:null},null);row=await store.read(key);}
    if(!row)throw Error('Case file missing');
    return {key,...row};
  }
  function publicPrize(i){
    const t=i.terms, c=i.claim;
    return {eligibility:holdingRule,mode:t?'prize':'practice',terms:t,status:c?.status|| (t?(t.day<today()?'closed':'open'):'practice'),
      ...(c?.status==='paid'?{signature:c.sig}:{})};
  }
  async function settle(key) {
    const row=await store.read(key), c=row?.value.claim;
    if(!c||c.status!=='pending')return;
    const status=await payments.settle(c);
    if(status!==c.status){c.status=status;await store.write(key,row.value,row.version);}
  }
  async function handle({path,method,headers,input},setCookie){
    if(method==='POST'&&(headers['sec-fetch-site']==='cross-site'||(headers.origin&&new URL(headers.origin).host!==headers.host)))fail(403,'Open Enigma directly.');
    if(method==='POST'&&!headers['content-type']?.startsWith('application/json'))fail(415,'JSON required.');
    const day=today();
    if(path==='reward'&&method==='GET')return publicPrize((await issue(day)).value);
    // Daily scoped recovery. Anyone can rebroadcast only the original, committed transaction.
    if(path==='settle'&&method==='POST'){
      const date=input?.day;if(!/^\d{4}-\d{2}-\d{2}$/.test(date||''))fail(400,'Choose a valid case date.');
      const key=issueKey(date,true);await settle(key);const row=await store.read(key);
      if(!row)fail(404,'No funded edition on this date.');return publicPrize(row.value);
    }
    const token=(headers.cookie||'').match(/(?:^|; *)enigma_run=([0-9a-f]{64})(?:;|$)/)?.[1];
    let k=token?'runs/'+hash(token):null, row=k?await store.read(k):null;
    if(path==='next'&&method==='POST'){if(!row||!(row.value.stage===3&&row.value.day<day||row.value.issue.endsWith('-practice')&&policy(day)))fail(409,'The next edition opens at midnight UTC.');path='run';row=null;}
    if(path==='run'&&method==='POST'&&!row){
      let publicKey;try{const j=input?.publicKey;if(j.kty!=='RSA'||j.e!=='AQAB'||!/^[A-Za-z0-9_-]{342}$/.test(j.n))throw Error();publicKey={kty:'RSA',e:j.e,n:j.n};if(createPublicKey({key:publicKey,format:'jwk'}).asymmetricKeyDetails.modulusLength!==2048)throw Error();}catch{fail(400,'A device public key is required.');}
      const i=await issue(day),session=id();k='runs/'+hash(session);
      if(!await store.write(k,{day,issue:i.key,stage:0,attempt:0,last:0,publicKey},null))later();
      setCookie('enigma_run='+session+'; HttpOnly; SameSite=Strict; Path=/; Max-Age=604800'+(process.env.VERCEL||process.env.COOKIE_SECURE==='1'?'; Secure':''));
      row=await store.read(k);
    }
    if(!row){if(path==='run'&&method==='GET')return {stage:-1};fail(401,'Start a case first.');}
    const r=row.value, i=await store.read(r.issue);if(!i)throw Error('Missing case');
    const c=i.value.puzzle;
    const view=()=>({...visible({...c,envelope:r.envelope},r.stage),day:r.day,newDay:r.stage===3&&r.day<day,upgrade:r.issue.endsWith('-practice')&&!!policy(day),
      first:r.stage===3&&i.value.first===k,reward:publicPrize(i.value),claimedByYou:i.value.claim?.run===k});
    const save=async()=>{if(!await store.write(k,r,row.version))later();};
    if(path==='run'&&['GET','POST'].includes(method))return view();
    if(path==='answer'&&method==='POST'){
      const stage=r.stage;if(stage===3||input?.stage!==stage)fail(409,'This lock has moved. Reload the case.');
      if(typeof input.answer!=='string'||input.answer.length>64)fail(400,'Enter a short answer.');
      if(r.attempt>=3&&Date.now()-r.last<3500)fail(429,'Let the dial settle for four seconds.');
      r.last=Date.now();if(!fits(c,stage,input.answer)){r.attempt++;await save();fail(422,'Lock held. Check the evidence and try again.');}
      r.stage++;r.attempt=0;
      if(r.stage===3){
        if(!i.value.first){const changed=await store.write(r.issue,{...i.value,first:k},i.version);
          i.value=(await store.read(r.issue)).value;if(!changed&&!i.value.first)later();}
        const letter=(i.value.first===k?'First operator through. ':'Message recovered. ')+'The receiver is buried below the east stairs. Bring the log marked '+randomBytes(5).toString('hex').toUpperCase()+'.';
        r.envelope=publicEncrypt({key:createPublicKey({key:r.publicKey,format:'jwk'}),padding:constants.RSA_PKCS1_OAEP_PADDING,oaepHash:'sha256'},Buffer.from(letter)).toString('base64');
      }
      await save();return view();
    }
    if(!['challenge','claim'].includes(path)||method!=='POST')fail(404,'Unknown route.');
    if(!i.value.terms||r.stage!==3||r.day!==day)fail(403,'Claims require a solved, funded edition on its opening day.');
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
    i.value.claim={run:k,wallet:proof.wallet,wire:prepared.wire,sig:prepared.sig,lastHeight:prepared.lastHeight,status:'pending'};
    if(!await store.write(r.issue,i.value,i.version))later();
    // Persist the unique winning wallet and exact signed wire BEFORE any broadcast.
    try{await settle(r.issue);}catch{/* Pending record survives network failures. */}
    i.value=(await store.read(r.issue)).value;return view();
  }
  return async function dispatch(args,setCookie=()=>{}){try{return {status:200,body:await handle(args,setCookie)};}
    catch(err){if(err.publicHistoryError)return {status:503,body:{error:err.message}};return {status:typeof err.code==='number'&&err.code>=400&&err.code<=499?err.code:503,
      body:{error:typeof err.code==='number'&&err.code>=400&&err.code<=499?err.message:'The case room could not verify that operation. Please retry.'}};}};
}
