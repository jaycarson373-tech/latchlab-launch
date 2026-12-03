// The private CryptoKey stays non-exportable. No signing API or wallet permission.
let cached;
async function load(){
 const db=await new Promise((ok,no)=>{const r=indexedDB.open('enigma-device-v1',1);r.onupgradeneeded=()=>r.result.createObjectStore('keys');r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)});
 const read=()=>new Promise((ok,no)=>{const r=db.transaction('keys').objectStore('keys').get('receiver');r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)});
 try{let pair=await read();if(pair)return pair;
 const keys=await crypto.subtle.generateKey({name:'RSA-OAEP',modulusLength:2048,publicExponent:new Uint8Array([1,0,1]),hash:'SHA-256'},false,['encrypt','decrypt']);
 try{await new Promise((ok,no)=>{const tx=db.transaction('keys','readwrite');tx.objectStore('keys').add(keys,'receiver');tx.oncomplete=ok;tx.onabort=()=>no(tx.error)})}catch(e){if(e?.name!=='ConstraintError')throw e}
 return await read()
 }finally{db.close()}
}
const device=()=>cached??=(load().catch(e=>{cached=undefined;throw e}));
export async function receiver(){return crypto.subtle.exportKey('jwk',(await device()).publicKey)}
export async function openLetter(base64){const bytes=Uint8Array.from(atob(base64),c=>c.charCodeAt(0));return new TextDecoder().decode(await crypto.subtle.decrypt({name:'RSA-OAEP'},(await device()).privateKey,bytes))}
