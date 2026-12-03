import test from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync,sign} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import bs58 from 'bs58';
import {makeApi} from '../enigma/api.mjs';
import {sqliteStore} from '../enigma/store.mjs';
import {units,terms,verifyWallet} from '../enigma/reward.mjs';
import {rotorOut} from '../enigma/case.mjs';

test('token quantities are exact, activation requires an explicit one-day policy',()=>{
  assert.equal(units('0.00000001',8),1n);assert.throws(()=>units('0.000000001',8));
  assert.equal(terms('2026-12-03',{}),null);
  assert.equal(verifyWallet('wrong','foo','fake'),false);
});

test('only an eligible owner wins, concurrent solves reserve one wire, network timeout retries the identical wire',async()=>{
 const db=new DatabaseSync(':memory:'),store=sqliteStore(db), sent=[];
 const policy=day=>({day,amount:'0.02',minimum:'20',mint:'test',policy:'at-claim'});
 let eligible=true,wait=false;
 const api=makeApi(store,{async ready(){},async prepare(t,w){if(!eligible)return {eligible:false};
   if(wait)await new Promise(r=>setTimeout(r,10));return {eligible:true,wire:'signed-'+w,sig:'sig-'+w,lastHeight:42};},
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
 assert.equal(sent.length,1);const day=new Date().toISOString().slice(0,10);
 assert.equal((await a.call('settle',{day})).body.status,'paid');assert.equal(sent[0],sent[1]);
 await b.call('settle',{day});assert.equal(sent.length,2);db.close();
});
