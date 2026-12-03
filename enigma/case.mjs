import {randomInt,randomBytes,createHash} from 'node:crypto';
import {solve,normalize} from '../src/engine.js';
const choose=xs=>xs[randomInt(xs.length)];
const mix=xs=>{for(let i=xs.length-1;i>0;i--){const j=randomInt(i+1);[xs[i],xs[j]]=[xs[j],xs[i]]}return xs};
export const clean=s=>normalize(s).toUpperCase().replace(/^[\s]+|[\s]+$/g,'');
export const LOCKS=4;
// 210 five-letter words with no repeated letters, so every letter names exactly one strip.
export const WORDS='ALBUM ANGEL ANKLE APRON BACON BADGE BAKER BASIN BEACH BLADE BLAST BLIND BLOCK BLOWN BOARD BRAIN BRAND BRAVE BREAD BRICK BRUSH BURST CABIN CAMEL CANDY CARGO CHAIN CHAIR CHALK CHANT CHARM CHART CHASE CHIEF CHINA CHORD CLAIM CLAMP CLERK CLIMB CLOAK CLOTH CLOUD COAST CODES CORAL COUNT CRANE CRASH CREAM CROWN CRUMB CRUST CURVE DANCE DELTA DEPTH DINER DRAFT DRAIN DREAM DRINK DRONE EARTH FABLE FAINT FAITH FIBER FIELD FLAME FLASH FLINT FLOCK FLUTE FORGE FORUM FRAME FRESH FRONT FROST FRUIT GHOST GIANT GLAZE GLOBE GLORY GRACE GRADE GRAIN GRAND GRAPE GRAPH GUARD GUEST GUIDE HABIT HEART HOIST HORSE HOTEL HUMOR IVORY JOINT JUMBO KNIFE LANCE LASER LEMON LIGHT LINER LOGIC LUNAR MAGIC MAJOR MANOR MAPLE MARCH MEDAL METAL MINER MONEY MOUNT MOUSE NIGHT NOBLE NORTH NOVEL OCEAN OPERA ORBIT PAINT PANEL PEARL PIANO PILOT PLANE PLANT PLATE PLUMB POINT POLAR POUCH POWER PRIDE PRINT PRISM PROBE PROUD QUART QUERY QUIET QUILT RADIO RANCH RAPID RIVET ROAST ROBIN ROYAL SABLE SAINT SCALE SCORE SCOUT SHADE SHAPE SHARK SHIFT SHIRE SLATE SMOKE SNAKE SOLAR SONIC SPACE SPARK SPEAR SPICE SPINE SPIRE STAIR STAMP STONE STORM STOVE STRAW SUGAR SWORD TABLE THORN TIGER TORCH TOWER TRACE TRAIN TRIBE TRUCK TULIP UNCLE VAPOR VAULT VOCAL WALTZ WATCH WHALE WHEAT WORLD WRIST YACHT ZEBRA'.split(' ');
// Wiring of the Wehrmacht Enigma rotor I (1930). Offset for letter i is d1 + i: the rotor steps after every key press.
export const ROTOR='EKMFLGDQVZNTOWYHXUSPAIBRCJ';
const A='ABCDEFGHIJKLMNOPQRSTUVWXYZ',ix=c=>A.indexOf(c);
export const rotorIn=(p,o)=>A[(ix(ROTOR[(ix(p)+o)%26])-o%26+26)%26];
export const rotorOut=(c,o)=>A[(ROTOR.indexOf(A[(ix(c)+o)%26])-o%26+26)%26];
export const PACKETS=7,BITS=12;
// Lattice lock: textbook LWE (Regev) with the dial digits as the secret, modulus 29, noise -2..2.
// v = u·s + e + 15·bit (mod 29). d = v - u·s (mod 29). d from 8 to 21 means 1, anything else 0.
export const Q=29;
export const latticeBit=(u,v,s)=>{const d=((v-u.reduce((n,x,i)=>n+x*s[i],0))%Q+Q)%Q;return d>=8&&d<=21?1:0};
function lattice(key){
 const bits=Array.from({length:BITS},()=>randomInt(2));
 const rows=bits.map(bit=>{const u=Array.from({length:3},()=>randomInt(Q)),e=randomInt(5)-2;
  return {u,v:((u.reduce((n,x,i)=>n+x*key[i],0)+e+bit*15)%Q+Q)%Q}});
 return {rows,bits:bits.join('')};
}
export const answersOf=c=>[c.key.join(''),c.word,c.last,c.lattice.bits];
export const commitOf=(salt,answers)=>createHash('sha256').update(salt+':'+answers.join(':')).digest('hex');
export function makeCase(){
 const slots=mix([...Array(PACKETS).keys()]), good=new Set(slots.slice(0,3));
 const packets=Array.from({length:PACKETS},(_,i)=>{const num=randomInt(1,10),bits=num.toString(2).padStart(4,'0'),ones=[...bits].filter(b=>b==='1').length;
 return {time:'02:'+String(11+i*7).padStart(2,'0'),bits,check:(ones%2)^(good.has(i)?0:1)}});
 const key=packets.filter((_,i)=>good.has(i)).map(p=>Number(solve({kind:'binary',data:{binary:p.bits}})));
 const word=choose(WORDS);
 const cipher=[...word].map((c,i)=>rotorIn(c,key[0]+i)).join('');
 const plain=[...cipher].map((c,i)=>rotorOut(c,key[0]+i)).join('');
 if(plain!==word)throw Error('Rotor mismatch');
 const alphabet='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
 const decoys=mix([...A].filter(l=>!plain.includes(l))).slice(0,3);
 const rows=mix([...plain,...decoys].map(label=>({label,strip:Array.from({length:9},()=>choose(alphabet)).join('')})));
 const last=[...plain].map((ch,i)=>rows.find(r=>r.label===ch).strip[key[i%3]-1]).join('');
 const c={v:2,id:randomBytes(4).toString('hex').toUpperCase(),packets:mix(packets),key,cipher,word:plain,rows,last,lattice:lattice(key),
  salt:randomBytes(16).toString('hex'),seal:randomBytes(5).toString('hex').toUpperCase()};
 c.commit=commitOf(c.salt,answersOf(c));
 return c;
}
export function visible(c,stage){return {id:c.id,stage,packets:c.packets,commit:c.commit,
 ...(stage>=1?{key:c.key,cipher:c.cipher}:{}),...(stage>=2?{word:c.word,rows:c.rows}:{}),...(stage>=3?{lattice:c.lattice.rows}:{}),
 ...(stage===LOCKS?{envelope:c.envelope,reveal:{salt:c.salt,answers:answersOf(c)}}:{})}}
export function fits(c,stage,entry){return stage<LOCKS&&answersOf(c)[stage]===clean(entry)}

// Hard mode: the full machine. Real wirings of Enigma rotors I, II, III and reflector B, plus a 3-pair plugboard.
// Only the right rotor steps (one notch per letter). The machine is its own inverse, so decrypting = running the code back through.
export const WIRING={I:'EKMFLGDQVZNTOWYHXUSPAIBRCJ',II:'AJDKSIRUXBLHWTMCQGZNPYFVOE',III:'BDFHJLCPRTXVZNYEIWGAKMUSQO'};
export const REFLECTOR_B='YRUHQSLDPXNGOKMIEBFZCWVJAT';
const fwd=(w,x,o)=>(ix(w[(x+o)%26])-o%26+26)%26, back=(w,x,o)=>(w.indexOf(A[(x+o)%26])-o%26+26)%26;
export function machine(h,letter,i){
 const plug=x=>{for(const [a,b] of h.plugs){if(A[x]===a)return ix(b);if(A[x]===b)return ix(a);}return x;};
 const [L,M,Rr]=h.order.map(n=>WIRING[n]),o=[h.pos[0],h.pos[1],h.pos[2]+i];
 let x=plug(ix(letter));x=fwd(Rr,x,o[2]);x=fwd(M,x,o[1]);x=fwd(L,x,o[0]);x=ix(REFLECTOR_B[x]);x=back(L,x,o[0]);x=back(M,x,o[1]);x=back(Rr,x,o[2]);return A[plug(x)];
}
export function makeHard(avoid){
 const order=mix(['I','II','III']),pos=[randomInt(26),randomInt(26),randomInt(20)];
 const letters=mix([...A]).slice(0,6),plugs=[[letters[0],letters[1]],[letters[2],letters[3]],[letters[4],letters[5]]].map(p=>p.sort());
 let word;do word=choose(WORDS);while(word===avoid);
 const h={order,pos,plugs,createdAt:Date.now()};
 h.cipher=[...word].map((c,i)=>machine(h,c,i)).join('');
 if([...h.cipher].map((c,i)=>machine(h,c,i)).join('')!==word)throw Error('Machine mismatch');
 h.word=word;return h;
}
export const hardView=h=>h&&{order:h.order,pos:h.pos,plugs:h.plugs,cipher:h.cipher};
