// Share cards (1200x630) for X and other link previews. Plain element objects for @vercel/og.
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
const h=(type,style,...children)=>({type,props:{style:{display:'flex',...style},children:children.flat().filter(c=>c!==null&&c!==false)}});
const DARK='#131419',PAPER='#e8e2d4',GOLD='#f6bf47',MUTED='#9a988a';
const ROWS=['QWERTZUIO','ASDFGHJK','PYXCVBNML'];
const COLORS=['#3f8f3a','#d9a52b','#d9a52b','#b5412a'];
let fonts;
export async function loadFonts(){
  if(!fonts){const at=f=>readFile(fileURLToPath(new URL('./fonts/'+f,import.meta.url)));
    fonts=[{name:'Stencil',data:await at('StardosStencil-Bold.ttf'),weight:700,style:'normal'},{name:'Type',data:await at('SpecialElite-Regular.ttf'),weight:400,style:'normal'}];}
  return fonts;
}
export function parseResult(q){
  const n=Number(q.n),t=Number(q.t),g=String(q.g||'');
  if(!Number.isInteger(n)||n<1||n>100000||!Number.isInteger(t)||t<1||t>86400||!/^[0-3]{4}$/.test(g))return null;
  return {n,t,g:[...g].map(Number),hard:q.h==='1'};
}
export const clock=t=>{const hh=Math.floor(t/3600),m=Math.floor(t/60)%60,s=t%60;return (hh?hh+'h ':'')+m+'m '+String(s).padStart(2,'0')+'s'};
function lampboard(lit){
  return h('div',{flexDirection:'column',alignItems:'center',gap:12},
    ROWS.map(r=>h('div',{gap:12},[...r].map(l=>h('div',{width:52,height:52,borderRadius:26,alignItems:'center',justifyContent:'center',fontFamily:'Type',fontSize:22,
      color:lit.includes(l)?'#2a1b05':'#77756a',background:lit.includes(l)?GOLD:'#1f201d',border:'3px solid '+(lit.includes(l)?'#f8d78a':'#3b3c35'),
      boxShadow:lit.includes(l)?'0 0 28px rgba(246,191,71,.8)':'none'},l)))));
}
export function cardTree(result,host){
  const footer=h('div',{justifyContent:'space-between',width:'100%',fontFamily:'Type',fontSize:24,color:MUTED},h('span',{},'@CracktheEnigma'),h('span',{},host));
  const brand=h('div',{fontFamily:'Stencil',fontSize:34,color:GOLD,letterSpacing:2},'ENIGMA');
  const left=result?
    h('div',{flexDirection:'column',gap:22},brand,
      h('div',{fontFamily:'Type',fontSize:40,color:PAPER},'Enigma #'+result.n+' cracked'),
      h('div',{fontFamily:'Stencil',fontSize:116,color:PAPER,lineHeight:1},clock(result.t)),
      h('div',{gap:14},result.g.map(m=>h('div',{width:64,height:64,borderRadius:6,background:COLORS[m]}))),
      result.hard?h('div',{fontFamily:'Type',fontSize:28,color:DARK,background:GOLD,padding:'8px 16px',alignSelf:'flex-start'},'+ FULL MACHINE CRACKED'):null):
    h('div',{flexDirection:'column',gap:18},brand,
      h('div',{fontFamily:'Stencil',fontSize:120,color:PAPER,lineHeight:.95,flexDirection:'column'},h('span',{},'Crack the'),h('span',{color:GOLD},'Enigma.')),
      h('div',{fontFamily:'Type',fontSize:30,color:'#c9c7b8',maxWidth:560},'A daily code-breaking puzzle. From a WW2 rotor to quantum-safe math.'));
  return h('div',{width:1200,height:630,background:DARK,padding:'56px 64px',flexDirection:'column',justifyContent:'space-between',
    backgroundImage:'radial-gradient(circle at 78% 45%, #2c3136 0%, #131419 60%)'},
    h('div',{justifyContent:'space-between',alignItems:'center',width:'100%'},left,lampboard(result?(result.hard?'ENIGMA':'OPEN'):'ENIGMA')),footer);
}
export async function renderCard(result,host){
  const {ImageResponse}=await import('@vercel/og');
  const res=new ImageResponse(cardTree(result,host),{width:1200,height:630,fonts:await loadFonts()});
  return Buffer.from(await res.arrayBuffer());
}
export function shareHtml(result,origin){
  const q=result?'?n='+result.n+'&t='+result.t+'&g='+result.g.join('')+(result.hard?'&h=1':''):'';
  const title=result?'Enigma #'+result.n+' cracked in '+clock(result.t):'Crack the Enigma';
  const desc='A daily code-breaking puzzle, from a real WW2 Enigma rotor to quantum-safe lattice math. Free to play. Can you beat it?';
  const img=origin+'/api/card'+q;
  return '<!doctype html><html><head><meta charset="utf-8"><title>'+title+'</title><meta name="description" content="'+desc+'">'+
    '<meta property="og:type" content="website"><meta property="og:url" content="'+origin+'/"><meta property="og:title" content="'+title+'"><meta property="og:description" content="'+desc+'">'+
    '<meta property="og:image" content="'+img+'"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">'+
    '<meta name="twitter:card" content="summary_large_image"><meta name="twitter:site" content="@CracktheEnigma"><meta name="twitter:title" content="'+title+'"><meta name="twitter:description" content="'+desc+'"><meta name="twitter:image" content="'+img+'">'+
    '<meta http-equiv="refresh" content="0;url=/"></head><body><a href="/">Play Enigma</a></body></html>';
}
