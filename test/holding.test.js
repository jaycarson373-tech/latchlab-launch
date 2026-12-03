import test from 'node:test';
import assert from 'node:assert/strict';
import {continuousHold,accountActivity} from '../enigma/holding.mjs';
import {terms} from '../enigma/reward.mjs';
const threshold=2500000n*10n**9n;
const entry=(amount,owner='wallet')=>({owner,mint:'mint',uiTokenAmount:{amount:String(amount)}});
const tx=(index,seconds,pre,post)=>({transactionIndex:index,slot:900,blockTime:seconds,transaction:{signatures:['sig'+index]},
  meta:{err:null,preTokenBalances:pre,postTokenBalances:post}});
const check=(list,extra={})=>continuousHold({threshold,snapshot:threshold,slot:901,time:5000,mint:'mint',wallet:'wallet',readPage:async()=>({data:list,paginationToken:null}),...extra});
test('exact threshold, 30-minute boundary, and one base unit below',async()=>{
  assert.deepEqual(await check([]),{eligible:true});
  assert.deepEqual(await check([tx(0,3200,[],[entry(threshold)])]),{eligible:true});
  assert.deepEqual(await check([tx(0,3201,[],[entry(threshold)])]),{eligible:false,reason:'duration',eligibleAt:5001});
  assert.equal((await check([],{snapshot:threshold-1n})).reason,'balance');
});
test('reacquisition across pages and in the same slot restarts the clock',async()=>{
  const records=[tx(2,4800,[entry(threshold-1n)],[entry(threshold)]),tx(1,4800,[entry(threshold)],[entry(threshold-1n)])];
  assert.equal((await check([],{readPage:async o=>o.paginationToken?{data:[records[1]],paginationToken:null}:{data:[records[0]],paginationToken:'older'}})).eligibleAt,6600);
});
test('transfers between owned accounts, account closure and failed transactions preserve eligibility',async()=>{
  const internal=tx(1,4900,[entry(threshold),entry(0n)],[entry(threshold)]);
  const failed={...tx(2,4950,[],[entry(threshold)]),meta:{err:'failed'}};
  assert.deepEqual(await check([failed,internal]),{eligible:true});
});
test('missing archive evidence, repeated pages, missing metadata and out-of-order rows fail closed',async()=>{
  const x=tx(2,4800,[],[entry(threshold)]);
  await assert.rejects(check([],{requiredSignatures:['missing']}));
  await assert.rejects(check([x,x]));
  await assert.rejects(check([{...x,meta:{err:null}}]));
  await assert.rejects(check([],{readPage:async()=>({data:[x],paginationToken:'same'})}));
});
test('current token-account activity is checked independently against the archive',async()=>{
  const rows=[{slot:903,blockTime:5001,signature:'future'},{slot:890,blockTime:4900,signature:'wanted'},{slot:800,blockTime:3000,signature:'old'}];
  assert.deepEqual(await accountActivity({getSignaturesForAddress:async()=>rows},[{pubkey:'acct'}],901,3200),['wanted']);
});
test('funded case pins owner-specified terms regardless of legacy at-claim configuration',()=>{
  const env={ENIGMA_REWARD_DATE:'2026-12-03',ENIGMA_GATE_MINT:'11111111111111111111111111111111',ENIGMA_PRIZE_ZEC:'0.1',ENIGMA_TREASURY_SECRET:'fixture',SOLANA_RPC_URL:'fixture',ENIGMA_MIN_BALANCE:'1',ENIGMA_HOLD_POLICY:'at-claim'};
  const t=terms(env.ENIGMA_REWARD_DATE,env);assert.equal(t.minimum,'2500000');assert.equal(t.holdSeconds,1800);assert.equal(t.policy,'continuous');
});
