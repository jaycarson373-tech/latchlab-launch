import './room.css';
import {claimControls,showPrize} from './claims.js';
import {receiver,openLetter} from './device.js';
const $=s=>document.querySelector(s),panel=$('#folio');
let game={stage:-1},scene=null,pending=false;const LAST=4;
const titles=['Find the real signals','Undo the rotor','Cut the strips','Break the lattice'];
const labels=['Your three numbers, no spaces (like 539)','The five-letter word','The five characters','The eight bits (like 10110010)'];
const hints=['Example: 0101 with check 0 has two 1s, an even count, so it’s real. Its value is 4 + 1 = 5. A row like 0111 with check 0 has three 1s, so it’s noise.',
 'Example with dial 2: going back 2 from B gives Z. Letter four uses the first dial number again and letter five uses the second.',
 'Strip four uses the first dial number again and strip five uses the second. Count positions from the left, starting at 1.',
 'Example: u = 3 0 1, dial 2 5 4, v = 25. 3×2 + 0×5 + 1×4 = 10. 25 − 10 = 15, which is between 8 and 21, so the bit is 1. If you get a negative number, keep adding 29 until it’s between 0 and 28.'];
const steps=list=>'<ol class="how-to">'+list.map(x=>'<li>'+x+'</li>').join('')+'</ol>';
const report=t=>{const n=panel.querySelector('[role=status]');if(n)n.textContent=t;};
const esc=t=>String(t).replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const clock=ms=>{const t=Math.round(ms/1000),h=Math.floor(t/3600),m=Math.floor(t/60)%60,x=t%60;return (h?h+'h ':'')+String(m).padStart(h?2:1,'0')+'m '+String(x).padStart(2,'0')+'s'};
async function sealCheck(){const box=$('#seal-check');if(!box||!game.reveal)return;try{const bytes=new TextEncoder().encode(game.reveal.salt+':'+game.reveal.answers.join(':'));
 const hex=[...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(b=>b.toString(16).padStart(2,'0')).join('');
 box.textContent=hex===game.commit?'✓ Fair play checked in your browser: your answers ('+game.reveal.answers.join(' · ')+') were locked in before you started.':'Fair-play check failed. Please report this puzzle number.';}catch{box.textContent='The fair-play check needs a secure (HTTPS) page.'}}
async function board(){try{const b=await (await fetch('/api/board')).json(),list=$('#board-list');if(!list||!Array.isArray(b.top))return;
 const line=b.solved+(b.solved===1?' player has':' players have')+' cracked today’s puzzle';
 $('#board-count').textContent=b.solved?line+'.':'Nobody has cracked today’s puzzle yet. Be first.';
 $('#solved-count').textContent=b.solved+' SOLVED TODAY';
 list.innerHTML=b.top.length?b.top.map((x,i)=>'<li'+(x.tag===game.tag?' class="you"':'')+'><b>'+String(i+1).padStart(2,'0')+'</b><span>PLAYER '+esc(x.tag)+(x.tag===game.tag?' (you)':'')+'</span><span>'+clock(x.ms)+'</span></li>').join(''):'<li class="empty">The leaderboard is empty. Your name could be first.</li>';}catch{}}
function tick(){const n=new Date(),end=Date.UTC(n.getUTCFullYear(),n.getUTCMonth(),n.getUTCDate()+1),t=Math.floor((end-n)/1000);
 $('#countdown').textContent='NEW PUZZLE IN '+[Math.floor(t/3600),Math.floor(t/60)%60,t%60].map(x=>String(x).padStart(2,'0')).join(':');}
function paint(){
 const {stage:s}=game; if(game.reward)showPrize(game.reward);
 document.querySelectorAll('.steps li').forEach((n,i)=>{n.className=i<s?'done':i===s?'current':'';n.setAttribute('aria-current',i===s?'step':'false')});
 scene?.update(0,s===LAST,pending);
 document.querySelectorAll('.enter').forEach(b=>b.textContent=s<0?(b.closest('.preview')?'Try today’s puzzle ↗':'Play today’s puzzle ↗'):s===LAST?'See your result ↗':'Continue lock '+(s+1)+' ↗');
 if(s<0){panel.innerHTML='<div class="paper-meta">TODAY’S PUZZLE <span>NOT STARTED</span></div><h3>Four locks. One pencil.</h3>'+steps(['Each lock shows its instructions and a hint.','Each answer is used in the next lock, so keep your notes.','Your puzzle is unique to you, and progress saves in this browser.','Three free misses per lock, then short waits between tries.'])+'<button id="start" class="ink">Start the puzzle →</button><p role="status"></p>';$('#start').onclick=begin;return}
 const head='<div class="paper-meta">PUZZLE '+esc(game.id)+' <span>LOCK '+Math.min(s+1,LAST)+' OF '+LAST+'</span></div><div class="progress" aria-hidden="true">'+Array.from({length:LAST},(_,i)=>'<i class="'+(i<s?'on':'')+'"></i>').join('')+'</div>'+(game.commit?'<div class="seal" title="SHA-256 fingerprint of your four answers, fixed when this puzzle opened. Checked in your browser when you finish.">FAIR-PLAY SEAL · '+esc(game.commit.slice(0,16))+'…</div>':'');
 if(s===LAST){
  const prize=game.reward?.terms;
  panel.innerHTML=head+'<div class="stamp">'+(game.first?'FIRST TO CRACK TODAY':'CRACKED')+'</div><h3>You cracked it.</h3>'+(game.solveMs?'<p class="solve-time">Time: '+clock(game.solveMs)+' &nbsp;·&nbsp; Player '+esc(game.tag)+'</p>':'')+'<blockquote id="letter">Opening your private message…</blockquote>'+(game.reveal?'<p class="seal-check" id="seal-check">Running the fair-play check…</p>':'')+(prize?'':'<p class="note">Today is a practice round, so there’s no prize to claim. On prize days, the ZEC amount shows at the top of the page.</p>');
  sealCheck();board();claimControls(panel,game,next=>{game=next;paint()});
  openLetter(game.envelope).then(letter=>{$('#letter').textContent=letter}).catch(()=>{$('#letter').textContent='This message can only be opened in the browser where you started the puzzle.'});
  if(game.newDay||game.upgrade){const b=document.createElement('button');b.className='ink';b.textContent=game.upgrade?'Play today’s prize puzzle →':'Play today’s new puzzle →';panel.append(b);b.onclick=async()=>{await request('/api/next',{publicKey:await receiver()})}}
  return}
 const d=game.key?game.key.join(' · '):'';
 let evidence='';
 if(s===0)evidence=steps(['Five packets came in. <b>Three are real</b>, two are noise.','For each row, count the 1s in <b>Data</b> plus the <b>Check</b> digit. Real packets have an <b>even</b> total.','Turn each real packet’s four Data digits into a number. The places are worth 8, 4, 2, 1. So 0101 = 4 + 1 = 5.','Type the three numbers in order, earliest first. These are your <b>dial</b> for every lock after this.'])+'<table><caption>Packets received</caption><thead><tr><th>Time</th><th>Data</th><th>Check</th></tr></thead><tbody>'+[...game.packets].sort((a,b)=>a.time.localeCompare(b.time)).map(r=>'<tr><td>'+r.time+'</td><td>'+r.bits.split('').join(' ')+'</td><td>'+r.check+'</td></tr>').join('')+'</tbody></table>';
 if(s===1)evidence=steps(['Your dial from lock 1: <b>'+d+'</b>.','Move each letter of the code <b>back</b> in the alphabet. Letter 1 by the first dial number, letter 2 by the second, letter 3 by the third. Then start over: letter 4 by the first, letter 5 by the second.','Wrap around: going back from A lands on Z.','You’ll get a real English word.'])+'<div class="recovered">Dial &nbsp; '+d+'</div><div class="ciphertext">'+game.cipher+'</div>';
 if(s===2)evidence=steps(['Your word from lock 2: <b>'+game.word+'</b>. Each letter names one strip below. Go in the word’s order.','On each strip, take the character at the position given by the next dial number (<b>'+d+'</b>, then start over). Position 1 is the first character.','Type the five characters you collected.'])+'<table><caption>Paper strips · positions 1 to 9</caption><thead><tr><th>Strip</th><th>1 2 3 4 5 6 7 8 9</th></tr></thead><tbody>'+game.rows.map(r=>'<tr><th>'+r.label+'</th><td>'+r.strip.split('').join(' ')+'</td></tr>').join('')+'</tbody></table>';
 if(s===3)evidence=steps(['Your dial <b>'+d+'</b> is the secret key. Each row hides one bit under a little random noise.','For each row: multiply <b>u₁ × '+game.key[0]+' + u₂ × '+game.key[1]+' + u₃ × '+game.key[2]+'</b>.','Subtract that from <b>v</b>. If the result is negative, keep adding 29 until it’s between 0 and 28.','Between <b>8 and 21</b> means the bit is 1. Anything else is 0. Type the eight bits top to bottom.'])+'<p class="note">This is Learning With Errors, the math in NIST’s quantum-safe standard ML-KEM. Without the key, the rows look random. With it, the noise falls away.</p><table class="lattice"><caption>Lattice rows</caption><thead><tr><th>#</th><th>u₁</th><th>u₂</th><th>u₃</th><th>v</th></tr></thead><tbody>'+game.lattice.map((r,i)=>'<tr><td>'+(i+1)+'</td><td>'+r.u.join('</td><td>')+'</td><td>'+r.v+'</td></tr>').join('')+'</tbody></table>';
 panel.innerHTML=head+'<h3>'+titles[s]+'</h3>'+evidence+'<form id="entry"><label for="answer">'+labels[s]+'</label><div><input id="answer" maxlength="12" required autocomplete="off" spellcheck="false" autocapitalize="characters"><button class="ink">Try it →</button></div></form><p role="status"></p><details><summary>Show a hint</summary><p>'+hints[s]+'</p></details>';
 $('#entry').onsubmit=async e=>{e.preventDefault();if(pending)return;const answer=$('#answer').value;await request('/api/answer',{stage:s,answer});};
}
async function request(path,data){if(pending)return;pending=true;const btn=panel.querySelector('button');if(btn)btn.disabled=true;
 try{const res=await fetch(path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});const next=await res.json();if(!res.ok){report(next.error);return}game=next;paint();const focus=$('#answer')||panel.querySelector('h3');if(focus){focus.tabIndex=focus.tagName==='INPUT'?0:-1;focus.focus({preventScroll:true})}}
 catch{report('Connection lost. Reload the page. Your solved locks are saved.')}finally{pending=false;if(btn)btn.disabled=false;scene?.update(0,game.stage===LAST,false)}}
async function begin(){if(game.stage<0){try{const publicKey=await receiver();await request('/api/run',{publicKey})}catch{report('This browser is blocking storage. Allow site data (or leave private mode) and reload.')}}}
document.querySelectorAll('.enter').forEach(b=>b.onclick=async()=>{await begin();$('#casefile').scrollIntoView()});
paint();
fetch('/api/reward').then(r=>{if(!r.ok)throw Error();return r.json()}).then(showPrize).catch(()=>showPrize(null));
fetch('/api/run').then(r=>r.json()).then(d=>{if(game.stage===-1&&Number.isInteger(d.stage)&&d.stage>=0){game=d;paint()}}).catch(()=>{}).finally(board);
tick();setInterval(tick,1000);
import('./scene.js').then(({createScene})=>{let angle=0;scene=createScene($('#safe'),step=>{angle+=step;scene.update(angle,game.stage===LAST,false)});scene.update(0,game.stage===LAST,false);$('#fallback').hidden=true}).catch(()=>{});
