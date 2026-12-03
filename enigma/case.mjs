import {randomInt,randomBytes,createHash} from 'node:crypto';
import {solve,normalize} from '../src/engine.js';
const choose=xs=>xs[randomInt(xs.length)];
const mix=xs=>{for(let i=xs.length-1;i>0;i--){const j=randomInt(i+1);[xs[i],xs[j]]=[xs[j],xs[i]]}return xs};
export const clean=s=>normalize(s).toUpperCase().replace(/^[\s]+|[\s]+$/g,'');
export const LOCKS=4;
// Lattice lock: textbook LWE (Regev) with the dial digits as the secret, modulus 29, noise -2..2.
// v = u·s + e + 15·bit (mod 29). d = v - u·s (mod 29). d from 8 to 21 means 1, anything else 0.
export const Q=29;
export const latticeBit=(u,v,s)=>{const d=((v-u.reduce((n,x,i)=>n+x*s[i],0))%Q+Q)%Q;return d>=8&&d<=21?1:0};
function lattice(key){
 const bits=Array.from({length:8},()=>randomInt(2));
 const rows=bits.map(bit=>{const u=Array.from({length:3},()=>randomInt(Q)),e=randomInt(5)-2;
  return {u,v:((u.reduce((n,x,i)=>n+x*key[i],0)+e+bit*15)%Q+Q)%Q}});
 return {rows,bits:bits.join('')};
}
export const answersOf=c=>[c.key.join(''),c.word,c.last,c.lattice.bits];
export const commitOf=(salt,answers)=>createHash('sha256').update(salt+':'+answers.join(':')).digest('hex');
export function makeCase(){
 const slots=mix([0,1,2,3,4]), good=new Set(slots.slice(0,3));
 const packets=Array.from({length:5},(_,i)=>{const num=randomInt(1,10),bits=num.toString(2).padStart(4,'0'),ones=[...bits].filter(b=>b==='1').length;
 return {time:'02:'+String(11+i*7).padStart(2,'0'),bits,check:(ones%2)^(good.has(i)?0:1)}});
 const key=packets.filter((_,i)=>good.has(i)).map(p=>Number(solve({kind:'binary',data:{binary:p.bits}})));
 const word=choose(['CROWN','VAULT','PRISM','FLINT','BRICK','GHOST','NIGHT','FROST','PLUMB','CHORD','QUILT','SPINE']);
 const cipher=[...word].map((c,i)=>String.fromCharCode(65+(c.charCodeAt(0)-65+key[i%3])%26)).join('');
 const plain=[...cipher].map((c,i)=>solve({kind:'caesar',data:{encoded:c,shift:key[i%3]}})).join('');
 const alphabet='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
 const rows=mix([...plain].map((label,i)=>({label,strip:Array.from({length:9},()=>choose(alphabet)).join('')})));
 const last=[...plain].map((ch,i)=>rows.find(r=>r.label===ch).strip[key[i%3]-1]).join('');
 const c={id:randomBytes(4).toString('hex').toUpperCase(),packets:mix(packets),key,cipher,word:plain,rows,last,lattice:lattice(key),
  salt:randomBytes(16).toString('hex'),seal:randomBytes(5).toString('hex').toUpperCase()};
 c.commit=commitOf(c.salt,answersOf(c));
 return c;
}
export function visible(c,stage){return {id:c.id,stage,packets:c.packets,commit:c.commit,
 ...(stage>=1?{key:c.key,cipher:c.cipher}:{}),...(stage>=2?{word:c.word,rows:c.rows}:{}),...(stage>=3?{lattice:c.lattice.rows}:{}),
 ...(stage===LOCKS?{envelope:c.envelope,reveal:{salt:c.salt,answers:answersOf(c)}}:{})}}
export function fits(c,stage,entry){return stage<LOCKS&&answersOf(c)[stage]===clean(entry)}
