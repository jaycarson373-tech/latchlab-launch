// Prize readiness at a glance. Reports yes/no and public balances only: never keys, never the RPC URL.
import {Connection, Keypair, PublicKey} from '@solana/web3.js';
import {getAssociatedTokenAddressSync} from '@solana/spl-token';
import bs58 from 'bs58';
import {schedule, ZEC} from '../enigma/reward.mjs';
import {archiveTransactionVersion,readHistoryPage} from '../enigma/holding.mjs';
const MAINNET='5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d';
const tryIt=async f=>{try{return await f();}catch{return null;}};
export default async function handler(req,res){
  const env=process.env,out={};
  const today=new Date().toISOString().slice(0,10);
  out.prizeDays=[...schedule()].map(([day,amount])=>({day,amount}));
  out.todayIsPrizeDay=out.prizeDays.some(p=>p.day===today);
  out.gateMint='missing';if(env.ENIGMA_GATE_MINT){try{new PublicKey(env.ENIGMA_GATE_MINT);out.gateMint='set';}catch{out.gateMint='invalid';}}
  let treasury=null;
  try{const s=(env.ENIGMA_TREASURY_SECRET||'').trim();if(s)treasury=Keypair.fromSecretKey(s.startsWith('[')?Uint8Array.from(JSON.parse(s)):bs58.decode(s)).publicKey;}catch{}
  out.treasury=env.ENIGMA_TREASURY_SECRET?(treasury?{valid:true,address:treasury.toBase58()}:{valid:false}):'missing';
  if(env.SOLANA_RPC_URL){
    const c=new Connection(env.SOLANA_RPC_URL,'finalized');
    const genesis=await tryIt(()=>c.getGenesisHash());
    out.rpc={reachable:!!genesis,mainnet:genesis===MAINNET};
    if(out.rpc.mainnet){
      const page=await tryIt(()=>readHistoryPage(c.rpcEndpoint,(treasury||ZEC).toBase58(),{transactionDetails:'full',commitment:'finalized',limit:1,sortOrder:'desc',maxSupportedTransactionVersion:archiveTransactionVersion,filters:{tokenAccounts:'all'}}));
      out.rpc.holdingHistory=!!(page&&Array.isArray(page.data)&&Object.hasOwn(page,'paginationToken'));
    }
    if(treasury&&out.rpc.mainnet){
      out.treasury.sol=await tryIt(async()=>(await c.getBalance(treasury,'finalized'))/1e9);
      out.treasury.zec=await tryIt(async()=>Number((await c.getTokenAccountBalance(getAssociatedTokenAddressSync(ZEC,treasury),'finalized')).value.uiAmountString))??0;
    }
    if(env.ENIGMA_GATE_MINT&&genesis)out.gateMint=(await tryIt(()=>c.getAccountInfo(new PublicKey(env.ENIGMA_GATE_MINT))))?'found on chain':'not found';
  }else out.rpc='missing';
  const next=out.prizeDays.find(d=>d.day>=today);
  out.ready=!!(next&&out.gateMint==='found on chain'&&out.treasury?.valid&&out.rpc?.mainnet&&out.rpc?.holdingHistory&&out.treasury.sol>=0.005&&out.treasury.zec>=Number(next.amount));
  res.setHeader('Cache-Control','public, s-maxage=30');
  return res.status(200).json(out);
}
