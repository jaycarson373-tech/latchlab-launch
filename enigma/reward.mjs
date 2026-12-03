import {createPublicKey, verify} from 'node:crypto';
import {archiveTransactionVersion,holdingRule,accountActivity,continuousHold,readHistoryPage} from './holding.mjs';
import bs58 from 'bs58';
import {Connection, Keypair, PublicKey, Transaction, VersionedTransaction} from '@solana/web3.js';
import {TOKEN_PROGRAM_ID, TOKEN_2022_PROGRAM_ID, getAssociatedTokenAddressSync, getMint, getAccount,
  createAssociatedTokenAccountIdempotentInstruction, createTransferCheckedInstruction} from '@solana/spl-token';

export const ZEC = new PublicKey('A7bdiYdS5GjqGFtxf17ppRHtDKPkkRqbKtR27dxvQXaS');
const genesis='5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d';
export function units(text, decimals) {
  if (!/^\d+(\.\d+)?$/.test(text) || (text.split('.')[1]||'').length>decimals) throw Error('Invalid token amount');
  const [whole,part='']=text.split('.');
  return BigInt(whole+part.padEnd(decimals,'0'));
}
export function verifyWallet(wallet, message, signature) {
  try {
    const key=new PublicKey(wallet);
    if (!PublicKey.isOnCurve(key.toBytes())) return false;
    const der=Buffer.concat([Buffer.from('302a300506032b6570032100','hex'),key.toBuffer()]);
    return verify(null,Buffer.from(message),createPublicKey({key:der,format:'der',type:'spki'}),bs58.decode(signature));
  } catch {return false;}
}
// A funded edition is an explicit one-day commitment. Empty configuration runs the public practice edition.
// Prize days. ENIGMA_REWARD_DATE (one day, amount ENIGMA_PRIZE_ZEC) and/or
// ENIGMA_REWARD_DATES: "2026-12-05,2026-12-06=0.2,2026-12-07" (amount defaults to ENIGMA_PRIZE_ZEC).
const zec=a=>typeof a==='string'&&/^\d+(\.\d{1,8})?$/.test(a)&&/[1-9]/.test(a);
export function schedule(env=process.env) {
  const out=new Map(),fallback=env.ENIGMA_PRIZE_ZEC?.trim();
  const add=(d,a)=>{if(/^\d{4}-\d{2}-\d{2}$/.test(d||'')&&zec(a))out.set(d,a);};
  if(env.ENIGMA_REWARD_DATE)add(env.ENIGMA_REWARD_DATE.trim(),fallback);
  for(const part of (env.ENIGMA_REWARD_DATES||'').split(/[\s,]+/).filter(Boolean)){const [d,a]=part.split('=');add(d,a?.trim()||fallback);}
  return new Map([...out].sort(([a],[b])=>a.localeCompare(b)));
}
export function terms(day, env=process.env) {
  const amount=schedule(env).get(day);
  if (!amount || !env.ENIGMA_GATE_MINT || !env.ENIGMA_TREASURY_SECRET || !env.SOLANA_RPC_URL) return null;
  const mint=new PublicKey(env.ENIGMA_GATE_MINT).toBase58();
  if (units(amount,8)<=0n) throw Error('Invalid prize');
  return {day,mint,minimum:holdingRule.minimum,amount,policy:'continuous',holdSeconds:holdingRule.seconds};
}
function treasury(){
  const secret=process.env.ENIGMA_TREASURY_SECRET.trim();
  return Keypair.fromSecretKey(secret.startsWith('[')?Uint8Array.from(JSON.parse(secret)):bs58.decode(secret));
}
async function rpc() {
  const c=new Connection(process.env.SOLANA_RPC_URL,'finalized');
  if(await c.getGenesisHash()!==genesis)throw Error('Unexpected network');
  return c;
}
export function createPayoutChain(connect, signerKey, rewardMint, archive=readHistoryPage) {
 return {
  async ready(t) {
    const c=await connect(), signer=signerKey(), gate=new PublicKey(t.mint);
    const info=await c.getAccountInfo(gate);
    if(!info||![TOKEN_PROGRAM_ID,TOKEN_2022_PROGRAM_ID].some(p=>p.equals(info.owner)))throw Error('Invalid qualifying mint');
    const [gateMint,zec,account,sol,rent]=await Promise.all([
      getMint(c,gate,'finalized',info.owner),getMint(c,rewardMint,'finalized',TOKEN_PROGRAM_ID),
      getAccount(c,getAssociatedTokenAddressSync(rewardMint,signer.publicKey),'finalized'),
      c.getBalance(signer.publicKey,'finalized'),c.getMinimumBalanceForRentExemption(165)
    ]);
    const page=await archive(c.rpcEndpoint,signer.publicKey.toBase58(),{transactionDetails:'full',commitment:'finalized',limit:1,sortOrder:'desc',maxSupportedTransactionVersion:archiveTransactionVersion,filters:{tokenAccounts:'all'}});
    if(!Array.isArray(page?.data)||!Object.hasOwn(page,'paginationToken'))throw Error('History service unavailable');
    if(zec.decimals!==8||units(t.minimum,gateMint.decimals)<=0n||account.amount<units(t.amount,8)||sol<rent+5000)
      throw Error('Treasury or gate is unready');
  },
  async prepare(t,wallet) {
    const c=await connect(), owner=new PublicKey(wallet), signer=signerKey(), gate=new PublicKey(t.mint);
    if (owner.equals(signer.publicKey)) throw Error('Treasury cannot claim');
    const gateInfo=await c.getAccountInfo(gate);
    if(!gateInfo||![TOKEN_PROGRAM_ID,TOKEN_2022_PROGRAM_ID].some(p=>p.equals(gateInfo?.owner)))throw Error('Unsupported gate mint');
    const gateMint=await getMint(c,gate,'finalized',gateInfo.owner);
    const owned=await c.getParsedTokenAccountsByOwner(owner,{mint:gate},'finalized');
    const balance=owned.value.reduce((sum,{account})=>sum+BigInt(account.data.parsed.info.tokenAmount.amount),0n);
    if(t.minimum!==holdingRule.minimum||t.policy!=='continuous'||t.holdSeconds!==holdingRule.seconds)throw Error('Unsupported holding policy');
    const threshold=units(holdingRule.minimum,gateMint.decimals);
    if(balance<threshold)return {eligible:false,reason:'balance'};
    let qualification;
    try {
      const slot=owned.context.slot,time=await c.getBlockTime(slot);
      const age=()=>Math.floor(Date.now()/1000)-time;
      if(!Number.isSafeInteger(time)||age()>90||age()< -5)throw Error('Stale snapshot');
      const funded=owned.value.filter(({account})=>BigInt(account.data.parsed.info.tokenAmount.amount)>0n);
      qualification=await continuousHold({snapshot:balance,threshold,wallet,mint:t.mint,slot,time,
        requiredSignatures:await accountActivity(c,funded,slot,time-holdingRule.seconds),
        readPage:options=>archive(c.rpcEndpoint,wallet,options)});
      if(age()>90)throw Error('Reading expired');
    }catch{throw Object.assign(Error('Couldn’t verify 30 minutes of finalized ENIGMA history. Please retry.'),{publicHistoryError:true});}
    return qualification;
  },
  treasuryAddress(){return signerKey().publicKey.toBase58();},
  // Built and signed only after the owner approves the payout, so the blockhash is fresh.
  async transfer(t,wallet) {
    const c=await connect(), owner=new PublicKey(wallet), signer=signerKey();
    if (owner.equals(signer.publicKey)) throw Error('Treasury cannot claim');
    const token=await getMint(c,rewardMint,'finalized',TOKEN_PROGRAM_ID), amount=units(t.amount,8);
    if(token.decimals!==8)throw Error('Unexpected ZEC mint decimals');
    const source=getAssociatedTokenAddressSync(rewardMint,signer.publicKey), dest=getAssociatedTokenAddressSync(rewardMint,owner);
    if((await getAccount(c,source)).amount<amount)throw Error('Prize funding unavailable');
    const latest=await c.getLatestBlockhash('finalized');
    const tx=new Transaction({feePayer:signer.publicKey,...latest}).add(
      createAssociatedTokenAccountIdempotentInstruction(signer.publicKey,dest,owner,rewardMint),
      createTransferCheckedInstruction(source,rewardMint,dest,signer.publicKey,amount,8)
    );
    tx.sign(signer);
    const simulation=await c.simulateTransaction(VersionedTransaction.deserialize(tx.serialize()),{sigVerify:true,commitment:'confirmed'});
    if(simulation.value.err)throw Error('Treasury simulation failed');
    return {wire:tx.serialize().toString('base64'),sig:bs58.encode(tx.signature),lastHeight:latest.lastValidBlockHeight};
  },
  async settle(claim) {
    const c=await connect();
    const status=(await c.getSignatureStatuses([claim.sig],{searchTransactionHistory:true})).value[0];
    if(status?.err)return 'review';
    if(status?.confirmationStatus==='finalized')return 'paid';
    if(status)return 'pending';
    if(await c.getBlockHeight('finalized')>claim.lastHeight)return 'review';
    // Identical signed bytes on every retry. A timeout cannot create a second payment.
    await c.sendRawTransaction(Buffer.from(claim.wire,'base64'),{skipPreflight:false,maxRetries:3});
    return 'pending';
  }
};
}
export const chain=createPayoutChain(rpc,treasury,ZEC);
