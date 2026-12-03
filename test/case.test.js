process.env.ENIGMA_TIME_FLOORS='0';
import {generateKeyPairSync,privateDecrypt,constants} from 'node:crypto';import test from 'node:test';import assert from 'node:assert/strict';import {makeCase,visible,commitOf,LOCKS,rotorOut,WORDS} from '../enigma/case.mjs';import {cooldown} from '../enigma/api.mjs';import {createGame} from '../enigma/server.mjs';import {mkdtempSync} from 'node:fs';import {tmpdir} from 'node:os';import {join} from 'node:path';
function decode(v){let key=v.packets.filter(p=>[...p.bits].reduce((n,b)=>n+Number(b),p.check)%2===0).sort((a,b)=>a.time.localeCompare(b.time)).map(p=>parseInt(p.bits,2));assert.equal(key.length,3);if(v.stage===0)return key.join('');const word=[...v.cipher].map((c,i)=>rotorOut(c,key[0]+i)).join('');if(v.stage===1)return word;if(v.stage===2)return [...word].map((c,i)=>v.rows.find(r=>r.label===c).strip[key[i%3]-1]).join('');return v.lattice.map(({u,v:b})=>{const d=((b-u.reduce((n,x,i)=>n+x*key[i],0))%29+29)%29;return d>=8&&d<=21?1:0}).join('')}
test('500 dossiers decrypt using only the public evidence, and the sealed hash matches the revealed answers',()=>{for(let i=0;i<500;i++){const c=makeCase();const answers=[c.key.join(''),c.word,c.last,c.lattice.bits];answers.forEach((x,j)=>{const v=visible(c,j);assert.equal(v.salt,undefined);assert.equal(v.reveal,undefined);assert.equal(decode(v),x)});assert.match(c.lattice.bits,/^[01]{12}$/);assert.equal(c.packets.length,7);assert.equal(c.rows.length,8);assert.ok(WORDS.includes(c.word));const end=visible(c,LOCKS);assert.deepEqual(end.reveal.answers,answers);assert.equal(commitOf(end.reveal.salt,end.reveal.answers),end.commit)}});
test('misses get progressively slower',()=>{assert.deepEqual([0,1,2,3,4,5,9,20].map(cooldown),[0,0,0,4000,8000,16000,120000,120000])});
test('cookie-bound game resumes after restart and hides unopened letter',async t=>{const db=join(mkdtempSync(join(tmpdir(),'enigma-')),'store');let server,url,cookie;async function start(){server=createGame(db);await new Promise(r=>server.listen(0,'127.0.0.1',r));url='http://127.0.0.1:'+server.address().port}const stop=()=>new Promise(r=>server.close(r));await start();t.after(stop);
const post=(p,b,extra={})=>fetch(url+p,{method:'POST',headers:{'Content-Type':'application/json',...(cookie?{cookie}:{}),...extra},body:JSON.stringify(b)});const kp=generateKeyPairSync('rsa',{modulusLength:2048});const create=()=>post('/api/run',{publicKey:kp.publicKey.export({format:'jwk'})});let response=await create();cookie=response.headers.get('set-cookie').split(';')[0];let v=await response.json();assert.equal(v.stage,0);assert.equal(v.cipher,undefined);
assert.equal((await post('/api/answer',{stage:0,answer:'wrong'})).status,422);assert.equal((await post('/api/answer',{stage:0,answer:decode(v)},{origin:'https://other.local'})).status,403);
for(let stage=0;stage<LOCKS;stage++){assert.equal(v.seal,undefined);v=await(await post('/api/answer',{stage,answer:decode(v)})).json();assert.equal(v.stage,stage+1);if(stage===0){await stop();await start();assert.deepEqual(await(await fetch(url+'/api/run',{headers:{cookie}})).json(),v)}}
assert.equal(v.first,true);assert.deepEqual(v.misses,[1,0,0,0]);assert.ok(v.startedAt>0);assert.match(privateDecrypt({key:kp.privateKey,padding:constants.RSA_PKCS1_OAEP_PADDING,oaepHash:'sha256'},Buffer.from(v.envelope,'base64')).toString(),/First operator through/);
const old=cookie;cookie=null;const second=await create();cookie=second.headers.get('set-cookie').split(';')[0];let w=await second.json();assert.notEqual(w.id,v.id);assert.notEqual(w.commit,v.commit);for(let stage=0;stage<LOCKS;stage++)w=await(await post('/api/answer',{stage,answer:decode(w)})).json();assert.equal(w.first,false);const board=await(await fetch(url+'/api/board')).json();assert.equal(board.solved,2);assert.equal(board.top.length,2);assert.ok(board.top.every(x=>/^[0-9A-F]{6}$/.test(x.tag)&&Number.isInteger(x.ms)));assert.equal(JSON.stringify(board).includes('runs/'),false);cookie=old;assert.deepEqual(await(await fetch(url+'/api/run')).json(),{stage:-1});assert.equal((await post('/api/answer',{stage:3,answer:'replay'})).status,409)});
test('runs from the shared-dossier era keep their letter or restart on a personal dossier',async()=>{
 const {DatabaseSync}=await import('node:sqlite');const {sqliteStore}=await import('../enigma/store.mjs');const {makeApi}=await import('../enigma/api.mjs');const {createHash}=await import('node:crypto');
 const store=sqliteStore(new DatabaseSync(':memory:')),api=makeApi(store,undefined,()=>null),day=new Date().toISOString().slice(0,10),issue='issues/'+day+'-practice';
 const old=makeCase();delete old.lattice;delete old.commit;delete old.salt;
 await store.write(issue,{puzzle:old,terms:null,first:null,claim:null},null);
 const token=s=>s.repeat(64),key=s=>'runs/'+createHash('sha256').update(token(s)).digest('hex');
 await store.write(key('a'),{day,issue,stage:3,attempt:0,last:0,envelope:'sealed'},null);
 await store.write(key('b'),{day,issue,stage:1,attempt:2,last:0},null);
 const get=s=>api({path:'run',method:'GET',headers:{cookie:'enigma_run='+token(s)},input:{}});
 const a=(await get('a')).body;assert.equal(a.stage,LOCKS);assert.equal(a.envelope,'sealed');assert.equal(a.key,undefined);
 const b=(await get('b')).body;assert.equal(b.stage,0);assert.notEqual(b.id,old.id);assert.match(b.commit,/^[0-9a-f]{64}$/);
 assert.equal((await get('b')).body.id,b.id);
});
test('unfinished puzzles from before the rotor update restart on a new puzzle',async()=>{
 const {DatabaseSync}=await import('node:sqlite');const {sqliteStore}=await import('../enigma/store.mjs');const {makeApi}=await import('../enigma/api.mjs');const {createHash}=await import('node:crypto');
 const store=sqliteStore(new DatabaseSync(':memory:')),api=makeApi(store,undefined,()=>null),day=new Date().toISOString().slice(0,10),issue='issues/'+day+'-practice';
 await store.write(issue,{terms:null,first:null,claim:null},null);
 const old=makeCase();delete old.v;const token='c'.repeat(64),k='runs/'+createHash('sha256').update(token).digest('hex');
 await store.write(k,{day,issue,stage:2,attempt:0,last:0,started:1,puzzle:old},null);
 const v=(await api({path:'run',method:'GET',headers:{cookie:'enigma_run='+token},input:{}})).body;
 assert.equal(v.stage,0);assert.notEqual(v.id,old.id);
});
test('solves faster than a person can work by hand are flagged and kept off the leaderboard',async()=>{
 const {DatabaseSync}=await import('node:sqlite');const {sqliteStore}=await import('../enigma/store.mjs');const {makeApi,FLOORS}=await import('../enigma/api.mjs');
 const store=sqliteStore(new DatabaseSync(':memory:')),api=makeApi(store,undefined,()=>null,{floors:FLOORS});
 const kp=generateKeyPairSync('rsa',{modulusLength:2048});let cookie;
 const call=(path,input,method='POST')=>api({path,method,headers:{host:'t',cookie,'content-type':'application/json'},input},c=>{cookie=c.split(';')[0]});
 let v=(await call('run',{publicKey:kp.publicKey.export({format:'jwk'})})).body;
 for(let stage=0;stage<LOCKS;stage++)v=(await call('answer',{stage,answer:decode(v)})).body;
 assert.equal(v.stage,LOCKS);assert.equal(v.flagged,true);
 const board=(await call('board',{},'GET')).body;assert.equal(board.solved,0);
});
test('hard mode: the full machine is its own inverse and never maps a letter to itself',async()=>{
 const {makeHard,machine}=await import('../enigma/case.mjs');
 for(let n=0;n<300;n++){const h=makeHard();assert.equal([...h.cipher].map((c,i)=>machine(h,c,i)).join(''),h.word);
  for(const [i,ch] of [...h.word].entries())assert.notEqual(h.cipher[i],ch);}
});
test('hard mode opens after lock four, checks the word and has its own leaderboard',async()=>{
 const {DatabaseSync}=await import('node:sqlite');const {sqliteStore}=await import('../enigma/store.mjs');const {makeApi}=await import('../enigma/api.mjs');const {machine}=await import('../enigma/case.mjs');
 const store=sqliteStore(new DatabaseSync(':memory:')),api=makeApi(store,undefined,()=>null,{floors:[0,0,0,0],hardFloor:0});
 const kp=generateKeyPairSync('rsa',{modulusLength:2048});let cookie;
 const call=(path,input,method='POST')=>api({path,method,headers:{host:'t',cookie,'content-type':'application/json'},input},c=>{cookie=c.split(';')[0]});
 let v=(await call('run',{publicKey:kp.publicKey.export({format:'jwk'})})).body;
 assert.equal((await call('hard',{answer:'X'})).status,409);
 for(let stage=0;stage<LOCKS;stage++)v=(await call('answer',{stage,answer:decode(v)})).body;
 assert.ok(v.hard&&v.hard.cipher.length===5&&!v.hard.solved);assert.equal(v.hard.word,undefined);
 assert.equal((await call('hard',{answer:'WRONG'})).status,422);
 const word=[...v.hard.cipher].map((c,i)=>machine(v.hard,c,i)).join('');
 const done=(await call('hard',{answer:word.toLowerCase()})).body;assert.equal(done.hard.solved,true);assert.equal(done.hard.word,word);
 const b=(await call('board',{},'GET')).body;assert.equal(b.hardSolved,1);assert.equal(b.hard.length,1);assert.equal(b.solved,1);
});
