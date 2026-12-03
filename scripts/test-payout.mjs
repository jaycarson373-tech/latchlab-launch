// Run a disposable local validator on port 19899. This script only connects to loopback.
import assert from 'node:assert/strict';
import {Connection,Keypair,Transaction,SystemProgram,sendAndConfirmTransaction} from '@solana/web3.js';
import {MINT_SIZE,TOKEN_PROGRAM_ID,createInitializeMintInstruction,getAssociatedTokenAddressSync,
  createAssociatedTokenAccountInstruction,createMintToInstruction,getAccount} from '@solana/spl-token';
import {createPayoutChain} from '../enigma/reward.mjs';
const c=new Connection('http://127.0.0.1:19899','confirmed');
assert.notEqual(await c.getGenesisHash(),'5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d');
const payer=Keypair.generate(), winner=Keypair.generate().publicKey,gate=Keypair.generate(),zec=Keypair.generate();
const airdrop=await c.requestAirdrop(payer.publicKey,2e9);
await c.confirmTransaction(airdrop,'confirmed');
const rent=await c.getMinimumBalanceForRentExemption(MINT_SIZE);
const tx=new Transaction();
for(const [mint,decimals,owner,amount] of [[gate,6,winner,2500000000000n],[zec,8,payer.publicKey,4000000n]]){
  const ata=getAssociatedTokenAddressSync(mint.publicKey,owner);
  tx.add(SystemProgram.createAccount({fromPubkey:payer.publicKey,newAccountPubkey:mint.publicKey,lamports:rent,space:MINT_SIZE,programId:TOKEN_PROGRAM_ID}),
    createInitializeMintInstruction(mint.publicKey,decimals,payer.publicKey,null),
    createAssociatedTokenAccountInstruction(payer.publicKey,ata,owner,mint.publicKey),
    createMintToInstruction(mint.publicKey,ata,payer.publicKey,amount));
}
const setupSignature=await sendAndConfirmTransaction(c,tx,[payer,gate,zec],{commitment:'finalized',preflightCommitment:'confirmed'});
// The disposable ledger has a single transaction touching this test wallet. Serve that
// real transaction in the archive response shape without requiring a hosted indexer.
const setup=await c.getTransaction(setupSignature,{commitment:'finalized',maxSupportedTransactionVersion:0});
const archive=async (_url,address,query)=>{
 const include=address===winner.toBase58() && setup.blockTime>=(query.filters.blockTime?.gte??0);
 return {data:include?[{...setup,transactionIndex:0}]:[],paginationToken:null};
};
const chain=createPayoutChain(async()=>c,()=>payer,zec.publicKey,archive);
const terms={minimum:'2500000',holdSeconds:1800,policy:'continuous',mint:gate.publicKey.toBase58(),amount:'0.02'};
await chain.ready(terms);
assert.equal((await chain.prepare(terms,Keypair.generate().publicKey.toBase58())).eligible,false);
const fresh=await chain.prepare(terms,winner.toBase58());assert.equal(fresh.reason,'duration');
console.log('Finalized fresh purchase correctly rejected until '+new Date(fresh.eligibleAt*1000).toISOString());
if(process.argv.includes('--quick-gate'))process.exit(0);
while((await c.getBlockTime(await c.getSlot('finalized')))<fresh.eligibleAt)await new Promise(r=>setTimeout(r,10000));
const p=await chain.prepare(terms,winner.toBase58());assert.equal(p.eligible,true);
await chain.settle(p);await chain.settle(p);
await c.confirmTransaction(p.sig,'finalized');assert.equal(await chain.settle(p),'paid');
assert.equal((await getAccount(c,getAssociatedTokenAddressSync(zec.publicKey,winner))).amount,2000000n);
assert.equal((await getAccount(c,getAssociatedTokenAddressSync(zec.publicKey,payer.publicKey))).amount,2000000n);
console.log('Local validator finalized exactly one 0.02 test-token payment. Gate, recipient account creation, treasury debit, recipient balance and retry verified.');

