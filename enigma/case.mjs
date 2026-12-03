import {randomInt,randomBytes} from 'node:crypto';
import {solve,normalize} from '../src/engine.js';
const choose=xs=>xs[randomInt(xs.length)];
const mix=xs=>{for(let i=xs.length-1;i>0;i--){const j=randomInt(i+1);[xs[i],xs[j]]=[xs[j],xs[i]]}return xs};
export const clean=s=>normalize(s).toUpperCase().replace(/^[\s]+|[\s]+$/g,'');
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
 return {id:randomBytes(4).toString('hex').toUpperCase(),packets:mix(packets),key,cipher,word:plain,rows,last,seal:randomBytes(5).toString('hex').toUpperCase()};
}
export function visible(c,stage){return {id:c.id,stage,packets:c.packets,...(stage>=1?{key:c.key,cipher:c.cipher}:{}),...(stage>=2?{word:c.word,rows:c.rows}:{}),...(stage===3?{envelope:c.envelope}:{})}}
export function fits(c,stage,entry){return stage<3&&[c.key.join(''),c.word,c.last][stage]===clean(entry)}
