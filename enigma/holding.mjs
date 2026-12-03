export const archiveTransactionVersion=1;
export const holdingRule = Object.freeze({minimum:'2500000',seconds:1800,symbol:'ENIGMA'});
const unavailable=()=>{throw Error('Incomplete finalized wallet history');};

export async function readHistoryPage(endpoint,wallet,options){
  const response=await fetch(endpoint,{method:'POST',headers:{'content-type':'application/json'},signal:AbortSignal.timeout(12000),
    body:JSON.stringify({jsonrpc:'2.0',id:1,method:'getTransactionsForAddress',params:[wallet,options]})});
  if(!response.ok)unavailable();
  const json=await response.json();if(json.error||!json.result)unavailable();
  return json.result;
}

function total(entries,mint,wallet){
  if(!Array.isArray(entries))unavailable();
  let amount=0n;
  for(const row of entries){
    if(!row?.mint)unavailable();
    if(row.mint!==mint)continue;
    if(typeof row.owner!=='string'||!row.owner||!/^\d+$/.test(row.uiTokenAmount?.amount??''))unavailable();
    if(row.owner===wallet)amount+=BigInt(row.uiTokenAmount.amount);
  }
  return amount;
}

// Walk finalized atomic transactions backwards from the exact slot of the balance snapshot.
export async function continuousHold({snapshot,threshold,wallet,mint,slot,time,readPage,requiredSignatures=[]}){
  if(snapshot<threshold)return {eligible:false,reason:'balance'};
  if(!Number.isSafeInteger(time)||!Number.isSafeInteger(slot))unavailable();
  const start=time-holdingRule.seconds;
  const required=new Set(requiredSignatures),seen=new Set(),cursors=new Set();
  let balance=snapshot,cursor=null,previousSlot=Infinity,previousIndex=Infinity,eligibleAt=null;
  for(let page=0;page<100;page++){
    const result=await readPage({transactionDetails:'full',encoding:'json',commitment:'finalized',
      maxSupportedTransactionVersion:archiveTransactionVersion,sortOrder:'desc',limit:100,
      filters:{tokenAccounts:'all',slot:{lte:slot},blockTime:{gte:start}},
      ...(cursor?{paginationToken:cursor}:{})});
    if(!Array.isArray(result?.data)||!Object.hasOwn(result,'paginationToken'))unavailable();
    for(const tx of result.data){
      const sig=tx.transaction?.signatures?.[0],idx=tx.transactionIndex;
      if(!sig||seen.has(sig)||!Number.isSafeInteger(idx)||!Number.isSafeInteger(tx.slot)||
        !Number.isSafeInteger(tx.blockTime)||tx.blockTime<start||tx.blockTime>time||tx.slot>slot||
        tx.slot>previousSlot||(tx.slot===previousSlot&&idx>=previousIndex)||!tx.meta||!Object.hasOwn(tx.meta,'err'))unavailable();
      previousSlot=tx.slot;previousIndex=idx;seen.add(sig);required.delete(sig);
      if(tx.meta.err!==null)continue;
      const after=total(tx.meta.postTokenBalances,mint,wallet);
      const before=total(tx.meta.preTokenBalances,mint,wallet);
      if(after>balance)unavailable();
      balance+=before-after;
      if(balance<threshold&&tx.blockTime>start&&eligibleAt===null)eligibleAt=tx.blockTime+holdingRule.seconds;
    }
    cursor=result.paginationToken;
    if(cursor===null){
      if(required.size)unavailable();
      return eligibleAt===null?{eligible:true}:{eligible:false,reason:'duration',eligibleAt};
    }
    if(typeof cursor!=='string'||!cursor||cursors.has(cursor)||!result.data.length)unavailable();
    cursors.add(cursor);
  }
  unavailable();
}

// Check the archive against the independent finalized signature index for every funded account.
// A provider that has yet to index a recent credit/debit must never certify the wallet.
export async function accountActivity(c,accounts,slot,start){
  const required=new Set();
  for(const {pubkey} of accounts){
    let before;
    for(let page=0;page<100;page++){
      const rows=await c.getSignaturesForAddress(pubkey,{limit:100,minContextSlot:slot,...(before?{before}:{})},'finalized');
      if(!rows.length&&!before)unavailable();
      let boundary=false;
      for(const row of rows){
        if(!Number.isSafeInteger(row.blockTime)||!Number.isSafeInteger(row.slot))unavailable();
        if(row.blockTime<start){boundary=true;break;}
        if(row.slot<=slot)required.add(row.signature);
      }
      if(boundary||rows.length<100)break;
      if(page===99||before===rows.at(-1).signature)unavailable();
      before=rows.at(-1).signature;
    }
  }
  return [...required];
}
