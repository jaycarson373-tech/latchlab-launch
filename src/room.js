import './room.css';
import {claimControls,showPrize} from './claims.js';
import {receiver,openLetter} from './device.js';
const $=s=>document.querySelector(s),panel=$('#folio');
let game={stage:-1},scene=null,pending=false;
const titles=['The parity strip','The rotor key','The dead letter'];
const hints=['Count the ones in each row, including CHECK. Discard odd totals. 0101 has value 4 + 1 = 5.','Undo the original shifts. With a shift of 2, ciphertext B decodes to Z. Start with the first dial digit again for letter four.','Each letter of the rotor word names a strip. On strip four use dial digit one again. Number the characters starting at 1.'];
const report=t=>{const n=panel.querySelector('[role=status]');if(n)n.textContent=t;};
function paint(){
 const {stage:s}=game; if(game.reward)showPrize(game.reward);
 document.querySelectorAll('.steps li').forEach((n,i)=>{n.className=i<s?'done':i===s?'current':'';n.setAttribute('aria-current',i===s?'step':'false')});
 scene?.update(0,s===3,pending);$('.enter').textContent=s<0?'Open the case ↗':s===3?'Read the letter ↗':'Return to the lock ↗';
 if(s<0){panel.innerHTML='<div class="paper-meta">QUANTUM LISTENING POST <span>INTAKE COPY</span></div><div class="stamp">UNOPENED</div><h3>The intercept is sealed.</h3><p>Inside the dossier are five radio packets, a rotor transcript and a set of cut paper strips. A pencil will help.</p><button id="start" class="ink">Break the seal →</button><p role="status"></p>';$('#start').onclick=begin;return}
 const head='<div class="paper-meta">QUANTUM LISTENING POST <span>FILE '+game.id+'</span></div>';
 if(s===3){panel.innerHTML=head+'<div class="stamp">'+(game.first?'FIRST TO CRACK':'DECIPHERED')+'</div><h3>For the night operator.</h3><blockquote id="letter">Opening your encrypted dispatch…</blockquote>';claimControls(panel,game,next=>{game=next;paint()});openLetter(game.envelope).then(letter=>{$('#letter').textContent=letter}).catch(()=>{$('#letter').textContent='The receiving key is missing. Reopen this case in its original browser profile.'});if(game.newDay||game.upgrade){const b=document.createElement('button');b.className='ink';b.textContent=game.upgrade?'Open the funded edition →':'Open today’s edition →';panel.append(b);b.onclick=async()=>{await request('/api/next',{publicKey:await receiver()})}}return}
 let evidence='';
 if(s===0)evidence='<p>The genuine packets contain an even number of punched holes across DATA and CHECK together. Read the four DATA bits as 8, 4, 2, 1. Enter the three genuine values in time order.</p><table><caption>Intercept spool · 1 = punched hole</caption><thead><tr><th>Received</th><th>Data</th><th>Check</th></tr></thead><tbody>'+game.packets.map(r=>'<tr><td>'+r.time+'</td><td>'+r.bits.split('').join(' ')+'</td><td>'+r.check+'</td></tr>').join('')+'</tbody></table>';
 if(s===1)evidence='<p>The operator advanced each letter along the alphabet before transmission. Wind it back using the recovered dial digits in repeating order. Wrap A back to Z.</p><div class="recovered">Recovered dial &nbsp; '+game.key.join(' · ')+'</div><div class="ciphertext">'+game.cipher+'</div>';
 if(s===2)evidence='<p>Read the strips in the order spelled by your rotor word. On each strip take the character at the position indicated by the next dial digit. Cycle the three digits until you have five characters.</p><div class="recovered">'+game.word+' &nbsp; / &nbsp; '+game.key.join(' · ')+'</div><table><caption>Paper strips · positions 1–9</caption><tbody>'+game.rows.map(r=>'<tr><th>'+r.label+'</th><td>'+r.strip.split('').join(' ')+'</td></tr>').join('')+'</tbody></table>';
 panel.innerHTML=head+'<small class="serial">INTERLOCK 0'+(s+1)+' / 03</small><h3>'+titles[s]+'</h3>'+evidence+'<form id="entry"><label for="answer">'+['Three dial digits','Five-letter rotor word','Five-character extraction'][s]+'</label><div><input id="answer" maxlength="12" required autocomplete="off" spellcheck="false" autocapitalize="characters"><button class="ink">Try lock →</button></div></form><p role="status"></p><details><summary>Field hint</summary><p>'+hints[s]+'</p></details>';
 $('#entry').onsubmit=async e=>{e.preventDefault();if(pending)return;const answer=$('#answer').value;await request('/api/answer',{stage:s,answer});};
}
async function request(path,data){if(pending)return;pending=true;const btn=panel.querySelector('button');if(btn)btn.disabled=true;
 try{const res=await fetch(path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});const next=await res.json();if(!res.ok){report(next.error);return}game=next;paint();const focus=$('#answer')||panel.querySelector('h3');if(focus){focus.tabIndex=focus.tagName==='INPUT'?0:-1;focus.focus({preventScroll:true})}}
 catch{report('Connection lost. Reload to recover the last accepted lock.')}finally{pending=false;if(btn)btn.disabled=false;scene?.update(0,game.stage===3,false)}}
async function begin(){if(game.stage<0){try{const publicKey=await receiver();await request('/api/run',{publicKey})}catch{report('Device storage is unavailable. Open this page over HTTPS or localhost and allow browser storage.')}}}
$('.enter').onclick=async()=>{await begin();$('#casefile').scrollIntoView()};
paint();
fetch('/api/reward').then(r=>{if(!r.ok)throw Error();return r.json()}).then(showPrize).catch(()=>showPrize(null));
fetch('/api/run').then(r=>r.json()).then(d=>{if(game.stage===-1&&Number.isInteger(d.stage)&&d.stage>=0){game=d;paint()}}).catch(()=>{});
import('./scene.js').then(({createScene})=>{let angle=0;scene=createScene($('#safe'),step=>{angle+=step;scene.update(angle,game.stage===3,false)});scene.update(0,game.stage===3,false);$('#fallback').hidden=true}).catch(()=>{});
const cinema=$('#cinema'),video=cinema.querySelector('video');document.querySelectorAll('.watch').forEach(b=>b.onclick=()=>{cinema.showModal();video.currentTime=0;video.play().catch(()=>{})});cinema.addEventListener('close',()=>video.pause());
