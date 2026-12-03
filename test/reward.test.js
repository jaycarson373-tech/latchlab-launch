process.env.ENIGMA_TIME_FLOORS='0';
import test from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync,sign} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import bs58 from 'bs58';
import {makeApi} from '../enigma/api.mjs';
import {sqliteStore} from '../enigma/store.mjs';
import {units,terms,verifyWallet} from '../enigma/reward.mjs';
import {approvalMessage} from '../enigma/api.mjs';
import {rotorOut} from '../enigma/case.mjs';

test('token quantities are exact, activation requires an explicit one-day policy',()=>{
  assert.equal(units('0.00000001',8),1n);assert.throws(()=>units('0.000000001',8));
  assert.equal(terms('2026-12-03',{}),null);
  assert.equal(verifyWallet('wrong','foo','fake'),false);
});

test('only an eligible owner wins, concurrent solves reserve one wire, network timeout retries the identical wire',async()=>{
 const db=new DatabaseSync(':memory:'),store=sqliteStore(db), sent=[], built=[];
 const ownerKp=generateKeyPairSync('ed25519'),owner={address:bs58.encode(Buffer.from(ownerKp.publicKey.export({format:'jwk'}).x,'base64url'))};
 const ownerSign=(day,wallet,action,at)=>sign(null,Buffer.from(approvalMessage('game.test',day,wallet,'0.02',action,at)),ownerKp.privateKey).toString('base64');
 const policy=day=>({day,amount:'0.02',minimum:'20',mint:'test',policy:'at-claim'});
 let eligible=true,wait=false;
 const api=makeApi(store,{async ready(){},async prepare(t,w){if(!eligible)return {eligible:false};
   if(wait)await new Promise(r=>setTimeout(r,10));return {eligible:true};},
   treasuryAddress:()=>owner.address,async transfer(t,w){built.push(w);return {wire:'signed-'+w,sig:'sig-'+w,lastHeight:42};},
   async settle(c){sent.push(c.wire);if(sent.length===1)throw Error('timeout');return 'paid';}},policy);
 const device=generateKeyPairSync('rsa',{modulusLength:2048}).publicKey.export({format:'jwk'});
 async function solver(){
   let cookie;const kp=generateKeyPairSync('ed25519'),wallet=bs58.encode(Buffer.from(kp.publicKey.export({format:'jwk'}).x,'base64url'));
   const call=(path,input,method='POST')=>api({path,method,headers:{host:'game.test',cookie,'content-type':'application/json'},input},c=>{cookie=c.split(';')[0]});
   let {body:g}=await call('run',{publicKey:device});
   const key=g.packets.filter(p=>([...p.bits].reduce((n,b)=>n+Number(b),p.check)%2)===0).sort((a,b)=>a.time.localeCompare(b.time)).map(p=>parseInt(p.bits,2));
   g=(await call('answer',{stage:0,answer:key.join('')})).body;
   const word=[...g.cipher].map((v,i)=>rotorOut(v,key[0]+i)).join('');
   g=(await call('answer',{stage:1,answer:word})).body;
   const last=[...word].map((l,i)=>g.rows.find(r=>r.label===l).strip[key[i%3]-1]).join('');
   g=(await call('answer',{stage:2,answer:last})).body;
   const bits=g.lattice.map(({u,v})=>{const d=((v-u.reduce((n,x,i)=>n+x*key[i],0))%29+29)%29;return d>=8&&d<=21?1:0}).join('');
   assert.equal((await call('answer',{stage:3,answer:bits})).body.stage,4);
   const proof=async()=>{const res=await call('challenge',{wallet});return bs58.encode(sign(null,Buffer.from(res.body.message),kp.privateKey));};
   return {call,proof};
 }
 const a=await solver(),b=await solver();
 const old=await a.proof();await a.proof();
 assert.equal((await a.call('claim',{signature:old})).status,403);
 eligible=false;assert.equal((await a.call('claim',{signature:await a.proof()})).status,403);assert.equal(sent.length,0);
 eligible=true;wait=true;const [sa,sb]=await Promise.all([a.proof(),b.proof()]);
 const rs=await Promise.all([a.call('claim',{signature:sa}),b.call('claim',{signature:sb})]);
 assert.deepEqual(rs.map(r=>r.status).sort(),[200,409]);
 assert.equal(sent.length,0);assert.equal(built.length,0);const day=new Date().toISOString().slice(0,10);
 const queue=(await a.call('approvals',{},'GET')).body;assert.equal(queue.treasury,owner.address);assert.equal(queue.claims.length,1);assert.equal(queue.claims[0].status,'approval');
 const winner=queue.claims[0].wallet,at=new Date().toISOString();
 const impostor=generateKeyPairSync('ed25519');
 assert.equal((await a.call('approve',{day,action:'approve',at,signature:sign(null,Buffer.from(approvalMessage('game.test',day,winner,'0.02','approve',at)),impostor.privateKey).toString('base64')})).status,403);
 assert.equal((await a.call('approve',{day,action:'approve',at,signature:ownerSign(day,winner,'reject',at)})).status,403);
 assert.equal(sent.length,0);
 const ok=await a.call('approve',{day,action:'approve',at,signature:ownerSign(day,winner,'approve',at)});assert.equal(ok.status,200);
 assert.equal(built.length,1);assert.equal(sent.length,1);
 assert.equal((await a.call('approve',{day,action:'approve',at,signature:ownerSign(day,winner,'approve',at)})).status,409);
 assert.equal((await a.call('settle',{day})).body.status,'paid');const won=(await a.call('winners',{},'GET')).body.winners;assert.equal(won.length,1);assert.equal(won[0].day,day);assert.equal(won[0].amount,'0.02');assert.match(won[0].wallet,/^.{4}….{4}$/);assert.ok(won[0].signature.startsWith('sig-'));assert.equal(sent[0],sent[1]);
 await b.call('settle',{day});assert.equal(sent.length,2);db.close();
});

test('several prize days can be scheduled, each with its own amount',async()=>{
  const {schedule}=await import('../enigma/reward.mjs');
  const env={ENIGMA_PRIZE_ZEC:'0.1',ENIGMA_REWARD_DATE:'2026-12-05',ENIGMA_REWARD_DATES:'2026-12-07=0.25, 2026-12-06,bad,2026-12-08=0,2026-12-09=abc'};
  assert.deepEqual([...schedule(env)],[['2026-12-05','0.1'],['2026-12-06','0.1'],['2026-12-07','0.25']]);
  const full={...env,ENIGMA_GATE_MINT:'A7bdiYdS5GjqGFtxf17ppRHtDKPkkRqbKtR27dxvQXaS',ENIGMA_TREASURY_SECRET:'x',SOLANA_RPC_URL:'http://x'};
  assert.equal(terms('2026-12-07',full).amount,'0.25');assert.equal(terms('2026-12-08',full),null);assert.equal(terms('2026-12-06',full).minimum,'2500000');
});

test('an unfunded prize day falls back to practice instead of breaking the site',async()=>{
 const db=new DatabaseSync(':memory:'),store=sqliteStore(db);let funded=false;
 const policy=day=>({day,amount:'0.1',minimum:'2500000',mint:'m',policy:'continuous',holdSeconds:1800});
 const api=makeApi(store,{async ready(){if(!funded)throw Error('Treasury or gate is unready');}},policy);
 const r1=await api({path:'reward',method:'GET',headers:{},input:{}});
 assert.equal(r1.status,200);assert.equal(r1.body.mode,'practice');
 const device=generateKeyPairSync('rsa',{modulusLength:2048}).publicKey.export({format:'jwk'});
 const run=await api({path:'run',method:'POST',headers:{host:'t','content-type':'application/json'},input:{publicKey:device}});
 assert.equal(run.status,200);assert.equal(run.body.upgrade,false);
 db.close();
});

test('rejecting a reserved payout reopens the prize without sending anything',async()=>{
 const db=new DatabaseSync(':memory:'),store=sqliteStore(db),built=[];
 const ownerKp=generateKeyPairSync('ed25519'),owner=bs58.encode(Buffer.from(ownerKp.publicKey.export({format:'jwk'}).x,'base64url'));
 const api=makeApi(store,{async ready(){},async prepare(){return {eligible:true}},treasuryAddress:()=>owner,async transfer(t,w){built.push(w);return {wire:'w',sig:'s',lastHeight:1}},async settle(){return 'pending'}},
   day=>({day,amount:'0.1',minimum:'2500000',mint:'m',policy:'continuous',holdSeconds:1800}));
 const day=new Date().toISOString().slice(0,10),key='issues/'+day+'-prize';
 await store.write(key,{terms:{day,amount:'0.1'},first:null,claim:{run:'runs/x',wallet:'Winner1111111111111111111111111111111',status:'approval',claimedAt:1}},null);
 const at=new Date().toISOString(),msg=approvalMessage('game.test',day,'Winner1111111111111111111111111111111','0.1','reject',at);
 const r=await api({path:'approve',method:'POST',headers:{host:'game.test','content-type':'application/json'},input:{day,action:'reject',at,signature:sign(null,Buffer.from(msg),ownerKp.privateKey).toString('base64')}});
 assert.equal(r.status,200);assert.equal(r.body.status,'rejected');assert.equal(built.length,0);
 const row=(await store.read(key)).value;assert.equal(row.claim,null);assert.equal(row.rejected.length,1);
 db.close();
});
