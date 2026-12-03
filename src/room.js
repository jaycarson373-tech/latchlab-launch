import './room.css';
import {claimControls,showPrize} from './claims.js';
import {receiver,openLetter} from './device.js';
import {createMachine} from './machine.js';
const $=s=>document.querySelector(s),panel=$('#folio');
let game={stage:-1},pending=false;const LAST=4;
const machine=createMachine($('#machine'));
const ROTOR='EKMFLGDQVZNTOWYHXUSPAIBRCJ',ABC='ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const WIRING={I:'EKMFLGDQVZNTOWYHXUSPAIBRCJ',II:'AJDKSIRUXBLHWTMCQGZNPYFVOE',III:'BDFHJLCPRTXVZNYEIWGAKMUSQO',B:'YRUHQSLDPXNGOKMIEBFZCWVJAT'};
const wiringTable=(name,w,top='IN',bottom='OUT')=>'<table class="wiring"><caption>'+name+'</caption><tbody><tr><th>'+top+'</th>'+[...ABC].map(l=>'<td>'+l+'</td>').join('')+'</tr><tr><th>'+bottom+'</th>'+[...w].map(l=>'<td>'+l+'</td>').join('')+'</tr></tbody></table>';
function hardPanel(h){
 if(h.solved)return '<div class="hard done"><h4>Full machine cracked ✓</h4><p>'+esc(h.word)+' in '+clock(h.ms)+(h.flagged?'. Faster than hand-working allows, so it isn’t on the hard-mode board.':'. You’re on the hard-mode board.')+'</p></div>';
 const [L,M,Rr]=h.order;
 return '<details class="hard"><summary>Hard mode: run the full machine ↓</summary>'+
  '<p>Five more letters, through a real 3-rotor Enigma with reflector B and a plugboard. It has its own leaderboard and takes a while by hand. The machine undoes itself, so running the code through it gives you the word.</p>'+
  '<div class="keysheet"><div><small>ROTORS, LEFT TO RIGHT</small><b>'+L+' · '+M+' · '+Rr+'</b></div><div><small>PLUGBOARD PAIRS</small><b>'+h.plugs.map(p=>p.join('')).join(' · ')+'</b></div></div>'+
  steps(['For each code letter, swap it if it’s in a plugboard pair.','Go <b>in</b> through the right rotor, then the middle, then the left: move the letter forward by that rotor’s offset, find it in the IN row, read OUT below, move back by the offset.','Reflector: find the letter in the top row, read the one below.','Come <b>back</b> through left, middle, then right: forward by the offset, find it in the OUT row, read IN above, back by the offset.','Swap through the plugboard again. That’s the real letter.'])+
  '<table class="offsets"><thead><tr><th>Letter</th><th>Code</th><th>Left '+L+'</th><th>Middle '+M+'</th><th>Right '+Rr+'</th></tr></thead><tbody>'+[...h.cipher].map((c,i)=>'<tr><td>'+(i+1)+'</td><td><b>'+c+'</b></td><td>+'+h.pos[0]+'</td><td>+'+h.pos[1]+'</td><td>+'+(h.pos[2]+i)+'</td></tr>').join('')+'</tbody></table>'+
  wiringTable('Rotor '+L+' (left)',WIRING[L])+wiringTable('Rotor '+M+' (middle)',WIRING[M])+wiringTable('Rotor '+Rr+' (right)',WIRING[Rr])+wiringTable('Reflector B',WIRING.B,'IN','OUT')+
  '<form id="hard-entry"><label for="hard-answer">The five-letter word</label><div><input id="hard-answer" maxlength="16" required autocomplete="off" spellcheck="false" autocapitalize="characters"><button class="ink">Run it →</button></div></form><p role="status" id="hard-status"></p></details>';
}
const titles=['Find the real signals','Run the rotor','Cut the strips','Break the lattice'];
const labels=['Your three numbers, no spaces (like 539)','The five-letter word','The five characters','The twelve bits (like 101100101101)'];
const hints=['Example: 0101 with check 0 has two 1s, an even count, so it’s real. Its value is 4 + 1 = 5. A row like 0111 with check 0 has three 1s, so it’s noise.',
 'Example: code letter I with offset 5. Forward 5 from I gives N. In the wiring, N sits under K. Back 5 from K gives F. Offsets wrap: forward from Z goes to A, back from A goes to Z.',
 'Strip four uses the first dial number again and strip five uses the second. Count positions from the left, starting at 1. Ignore the three decoy strips.',
 'Example: u = 3 0 1, dial 2 5 4, v = 25. 3×2 + 0×5 + 1×4 = 10. 25 − 10 = 15, which is between 8 and 21, so the bit is 1. If you get a negative number, keep adding 29 until it’s between 0 and 28.'];
const EPOCH=Date.UTC(2026,11,3);
const number=day=>Math.floor((Date.parse(day+'T00:00:00Z')-EPOCH)/864e5)+1;
const store={get(k,d){try{return JSON.parse(localStorage.getItem(k))??d}catch{return d}},set(k,v){try{localStorage.setItem(k,JSON.stringify(v))}catch{}}};
function streak(day){const days=new Set(store.get('enigma.solved',[]));if(day){days.add(day);store.set('enigma.solved',[...days].slice(-400));}
 let n=0,t=Date.parse((day||new Date().toISOString().slice(0,10))+'T00:00:00Z');while(days.has(new Date(t).toISOString().slice(0,10))){n++;t-=864e5;}return n;}
const grid=m=>(m||[0,0,0,0]).map(x=>x===0?'🟩':x<3?'🟨':'🟥').join('');
const mmss=ms=>{const t=Math.max(0,Math.floor(ms/1000));return String(Math.floor(t/60)).padStart(2,'0')+':'+String(t%60).padStart(2,'0')};
let shownStage=null;
const steps=list=>'<ol class="how-to">'+list.map(x=>'<li>'+x+'</li>').join('')+'</ol>';
const report=t=>{const n=panel.querySelector('[role=status]');if(n)n.textContent=t;};
const esc=t=>String(t).replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const clock=ms=>{const t=Math.round(ms/1000),h=Math.floor(t/3600),m=Math.floor(t/60)%60,x=t%60;return (h?h+'h ':'')+String(m).padStart(h?2:1,'0')+'m '+String(x).padStart(2,'0')+'s'};
async function sealCheck(){const box=$('#seal-check');if(!box||!game.reveal)return;try{const bytes=new TextEncoder().encode(game.reveal.salt+':'+game.reveal.answers.join(':'));
 const hex=[...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(b=>b.toString(16).padStart(2,'0')).join('');
 box.textContent=hex===game.commit?'✓ Fair play checked in your browser: your answers ('+game.reveal.answers.join(' · ')+') were locked in before you started.':'Fair-play check failed. Please report this puzzle number.';}catch{box.textContent='The fair-play check needs a secure (HTTPS) page.'}}
async function winners(){try{const w=(await (await fetch('/api/winners')).json()).winners;if(!Array.isArray(w)||!w.length)return;
 $('#winner-list').innerHTML=w.map(x=>'<li><b>'+esc(new Date(x.day+'T00:00:00Z').toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric',timeZone:'UTC'}))+'</b><span>'+esc(x.wallet)+' · '+esc(x.amount)+' ZEC</span><a href="https://explorer.solana.com/tx/'+encodeURIComponent(x.signature)+'" target="_blank" rel="noreferrer">Payout ↗</a></li>').join('');}catch{}}
async function board(){try{const b=await (await fetch('/api/board')).json(),list=$('#board-list');if(!list||!Array.isArray(b.top))return;
 const line=b.solved+(b.solved===1?' player has':' players have')+' cracked today’s puzzle';
 $('#board-count').textContent=b.solved?line+'.':'Nobody has cracked today’s puzzle yet. Be first.';
 $('#solved-count').textContent=b.solved+' SOLVED TODAY'+(b.top[0]?' · BEST '+clock(b.top[0].ms):'');
 list.innerHTML=b.top.length?b.top.map((x,i)=>'<li'+(x.tag===game.tag?' class="you"':'')+'><b>'+String(i+1).padStart(2,'0')+'</b><span>PLAYER '+esc(x.tag)+(x.tag===game.tag?' (you)':'')+'</span><span>'+clock(x.ms)+'</span></li>').join(''):'<li class="empty">The leaderboard is empty. Your name could be first.</li>';
 if(Array.isArray(b.hard)&&b.hard.length)$('#hard-list').innerHTML=b.hard.map((x,i)=>'<li'+(x.tag===game.tag?' class="you"':'')+'><b>'+String(i+1).padStart(2,'0')+'</b><span>PLAYER '+esc(x.tag)+(x.tag===game.tag?' (you)':'')+'</span><span>'+clock(x.ms)+'</span></li>').join('');}catch{}}
function tick(){const n=new Date(),end=Date.UTC(n.getUTCFullYear(),n.getUTCMonth(),n.getUTCDate()+1),t=Math.floor((end-n)/1000);
 $('#countdown').textContent='NEW PUZZLE IN '+[Math.floor(t/3600),Math.floor(t/60)%60,t%60].map(x=>String(x).padStart(2,'0')).join(':');}
function paint(){
 const {stage:s}=game; if(game.reward)showPrize(game.reward);
 document.querySelectorAll('.steps li').forEach((n,i)=>{n.className=i<s?'done':i===s?'current':'';n.setAttribute('aria-current',i===s?'step':'false')});
 document.querySelectorAll('.enter').forEach(b=>b.textContent=s<0?(b.closest('.preview')?'Try today’s puzzle ↗':'Play today’s puzzle ↗'):s===LAST?'See your result ↗':'Continue lock '+(s+1)+' ↗');
 if(s<0){panel.innerHTML='<div class="paper-meta">TODAY’S PUZZLE <span>NOT STARTED</span></div><h3>Four locks. One pencil.</h3>'+steps(['Each lock shows its instructions and a hint.','Each answer is used in the next lock, so keep your notes.','Your puzzle is unique to you, and progress saves in this browser.','Three free misses per lock, then short waits between tries.'])+'<button id="start" class="ink">Start the puzzle →</button><p role="status"></p>';$('#start').onclick=begin;return}
 const head='<div class="paper-meta">ENIGMA #'+number(game.day)+' &nbsp;·&nbsp; LOCK '+Math.min(s+1,LAST)+' OF '+LAST+' <span id="timer">'+(s<LAST&&game.startedAt?'⏱ '+mmss(Date.now()-game.startedAt):'')+'</span></div><div class="progress" aria-hidden="true">'+Array.from({length:LAST},(_,i)=>'<i class="'+(i<s?'on':'')+'"></i>').join('')+'</div>'+(game.commit?'<div class="seal" title="SHA-256 fingerprint of your four answers, fixed when this puzzle opened. Checked in your browser when you finish.">FAIR-PLAY SEAL · '+esc(game.commit.slice(0,16))+'…</div>':'');
 if(s===LAST){
  const prize=game.reward?.terms,st=game.solveMs?streak(game.day):0;
  panel.innerHTML=head+'<div class="stamp">'+(game.first?'FIRST TO CRACK TODAY':'CRACKED')+'</div><h3>You cracked it.</h3>'+(game.solveMs?'<div class="result"><div><small>TIME</small><b>'+clock(game.solveMs)+'</b></div><div><small>LOCKS</small><b>'+grid(game.misses)+'</b></div><div><small>STREAK</small><b>🔥 '+st+(st===1?' day':' days')+'</b></div></div><div class="share"><a class="ink" id="share-x" target="_blank" rel="noreferrer">Share on X ↗</a><button class="ink ghost" id="share-copy">Copy result</button></div><p class="fine-dark">🟩 first try &nbsp; 🟨 1–2 misses &nbsp; 🟥 3+ misses &nbsp;·&nbsp; Player '+esc(game.tag)+'</p>':'')+'<blockquote id="letter">Opening your private message…</blockquote>'+(game.reveal?'<p class="seal-check" id="seal-check">Running the fair-play check…</p>':'')+(game.flagged?'<p class="note warn">This solve was faster than a person can work the locks by hand, so it isn’t on the leaderboard and can’t claim a prize.</p>':'')+(game.hard?hardPanel(game.hard):'')+(prize?'':'<p class="note">Today is a practice round, so there’s no prize to claim. On prize days, the ZEC amount shows at the top of the page.</p>');
  const hf=$('#hard-entry');if(hf)hf.onsubmit=async e=>{e.preventDefault();if(pending)return;pending=true;const st=$('#hard-status');
   try{const res=await fetch('/api/hard',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({answer:$('#hard-answer').value})});const next=await res.json();
    if(!res.ok){st.textContent=next.error;return}game=next;paint();celebrate('FULL MACHINE CRACKED','ENIGMA');}catch{st.textContent='Connection lost. Try again.'}finally{pending=false}};
  if(game.solveMs){const ms=game.solveMs,link=location.origin+'/api/share?n='+number(game.day)+'&t='+Math.round(ms/1000)+'&g='+(game.misses||[0,0,0,0]).map(x=>Math.min(x,3)).join('')+(game.hard?.solved&&!game.hard.flagged?'&h=1':'');
   const text='Enigma #'+number(game.day)+' 🔓 '+clock(ms)+(game.hard?.solved&&!game.hard.flagged?' + full machine':'')+'\n'+grid(game.misses)+'\n@CracktheEnigma '+link;
   $('#share-x').href='https://x.com/intent/post?text='+encodeURIComponent(text);
   $('#share-copy').onclick=async()=>{try{await navigator.clipboard.writeText(text);$('#share-copy').textContent='Copied ✓'}catch{$('#share-copy').textContent='Copy failed'}};}
  if(shownStage!==null&&shownStage<LAST)celebrate('ALL FOUR LOCKS OPEN','BROKEN');shownStage=s;
  sealCheck();board();claimControls(panel,game,next=>{game=next;paint()});
  openLetter(game.envelope).then(letter=>{$('#letter').textContent=letter}).catch(()=>{$('#letter').textContent='This message can only be opened in the browser where you started the puzzle.'});
  if(game.newDay||game.upgrade){const b=document.createElement('button');b.className='ink';b.textContent=game.upgrade?'Play today’s prize puzzle →':'Play today’s new puzzle →';panel.append(b);b.onclick=async()=>{await request('/api/next',{publicKey:await receiver()})}}
  return}
 const d=game.key?game.key.join(' · '):'';
 let evidence='';
 if(s===0)evidence=steps(['Seven packets came in. <b>Three are real</b>, four are noise.','For each row, count the 1s in <b>Data</b> plus the <b>Check</b> digit. Real packets have an <b>even</b> total.','Turn each real packet’s four Data digits into a number. The places are worth 8, 4, 2, 1. So 0101 = 4 + 1 = 5.','Type the three numbers in order, earliest first. These are your <b>dial</b> for every lock after this.'])+'<table><caption>Packets received</caption><thead><tr><th>Time</th><th>Data</th><th>Check</th></tr></thead><tbody>'+[...game.packets].sort((a,b)=>a.time.localeCompare(b.time)).map(r=>'<tr><td>'+r.time+'</td><td>'+r.bits.split('').join(' ')+'</td><td>'+r.check+'</td></tr>').join('')+'</tbody></table>';
 if(s===1){const o=[...game.cipher].map((_,i)=>game.key[0]+i);
  evidence=steps(['This is a real Enigma rotor, wired like the Wehrmacht’s Rotor I (1930). It starts at your first dial number, <b>'+game.key[0]+'</b>, and clicks forward one notch after every letter. So each letter has its own <b>offset</b>, shown under the code.','Take a code letter and move it <b>forward</b> by its offset.','Find that letter in the <b>OUT</b> row of the wiring and read the <b>IN</b> letter directly above it.','Move that letter <b>back</b> by the same offset. That’s the real letter. All five spell an English word.'])+
  '<div class="ciphertext">'+[...game.cipher].map((c,i)=>'<span><b>'+c+'</b><small>+'+o[i]+'</small></span>').join('')+'</div>'+
  '<table class="wiring"><caption>Rotor I wiring · tap a column to mark it</caption><tbody><tr><th>IN</th>'+[...ABC].map(l=>'<td>'+l+'</td>').join('')+'</tr><tr><th>OUT</th>'+[...ROTOR].map(l=>'<td>'+l+'</td>').join('')+'</tr></tbody></table>';}
 if(s===2)evidence=steps(['Your word from lock 2: <b>'+game.word+'</b>. Each letter names one strip below. Go in the word’s order. <b>Three strips are decoys.</b>','On each strip, take the character at the position given by the next dial number (<b>'+d+'</b>, then start over). Position 1 is the first character.','Type the five characters you collected.'])+'<table><caption>Paper strips · positions 1 to 9 · like the US Army’s M-138 strip cipher</caption><thead><tr><th>Strip</th><th>1 2 3 4 5 6 7 8 9</th></tr></thead><tbody>'+game.rows.map(r=>'<tr><th>'+r.label+'</th><td>'+r.strip.split('').map(ch=>'<span class="ch">'+ch+'</span>').join(' ')+'</td></tr>').join('')+'</tbody></table>';
 if(s===3)evidence=steps(['Your dial <b>'+d+'</b> is the secret key. Each row hides one bit under a little random noise.','For each row: multiply <b>u₁ × '+game.key[0]+' + u₂ × '+game.key[1]+' + u₃ × '+game.key[2]+'</b>.','Subtract that from <b>v</b>. If the result is negative, keep adding 29 until it’s between 0 and 28.','Between <b>8 and 21</b> means the bit is 1. Anything else is 0. Type the twelve bits top to bottom.'])+'<p class="note">This is Learning With Errors, the math in NIST’s quantum-safe standard ML-KEM. Without the key, the rows look random. With it, the noise falls away.</p><table class="lattice"><caption>Lattice rows</caption><thead><tr><th>#</th><th>u₁</th><th>u₂</th><th>u₃</th><th>v</th></tr></thead><tbody>'+game.lattice.map((r,i)=>'<tr><td>'+(i+1)+'</td><td>'+r.u.join('</td><td>')+'</td><td>'+r.v+'</td></tr>').join('')+'</tbody></table>';
 const opened=shownStage!==null&&s>shownStage;shownStage=s;
 panel.innerHTML=head+'<h3>'+titles[s]+'</h3>'+evidence+'<form id="entry"><label for="answer">'+labels[s]+'</label><div><input id="answer" maxlength="16" required autocomplete="off" spellcheck="false" autocapitalize="characters"><button class="ink">Try it →</button></div></form><p role="status"></p><details><summary>Show a hint</summary><p>'+hints[s]+'</p></details><p class="tip">Tip: '+(s===1?'tap a wiring column to mark it':'tap a row to cross it out'+(s===2?', tap a character to circle it':''))+'.</p>';
 if(opened)celebrate('LOCK '+s+' OPEN ✓');
 $('#entry').onsubmit=async e=>{e.preventDefault();if(pending)return;const answer=$('#answer').value;await request('/api/answer',{stage:s,answer});};
}
function celebrate(text,word='OPEN'){machine.spell(word);const b=document.createElement('div');b.className='opened';b.textContent=text;panel.prepend(b);setTimeout(()=>b.remove(),2600);}
panel.addEventListener('click',e=>{const ch=e.target.closest('.ch');if(ch){ch.classList.toggle('picked');return}
 const cell=e.target.closest('table.wiring td');if(cell){const col=[...cell.parentNode.children].indexOf(cell);cell.closest('tbody').querySelectorAll('tr').forEach(r=>r.children[col].classList.toggle('picked'));return}
 const tr=e.target.closest('tbody tr');if(tr)tr.classList.toggle('struck');});
setInterval(()=>{const t=$('#timer');if(t&&game.startedAt&&game.stage>=0&&game.stage<LAST)t.textContent='⏱ '+mmss(Date.now()-game.startedAt);},1000);
async function request(path,data){if(pending)return;pending=true;const btn=panel.querySelector('button');if(btn)btn.disabled=true;
 try{const res=await fetch(path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});const next=await res.json();if(!res.ok){report(next.error);return}game=next;paint();const focus=$('#answer')||panel.querySelector('h3');if(focus){focus.tabIndex=focus.tagName==='INPUT'?0:-1;focus.focus({preventScroll:true})}}
 catch{report('Connection lost. Reload the page. Your solved locks are saved.')}finally{pending=false;if(btn)btn.disabled=false}}
async function begin(){if(game.stage<0){try{const publicKey=await receiver();await request('/api/run',{publicKey})}catch{report('This browser is blocking storage. Allow site data (or leave private mode) and reload.')}}}
$('#ca-copy').onclick=async()=>{try{await navigator.clipboard.writeText($('#ca-text').textContent.trim());$('#ca-copy').textContent='Copied ✓';setTimeout(()=>$('#ca-copy').textContent='Copy',1800)}catch{$('#ca-copy').textContent='Select it ↑'}};
document.querySelectorAll('.enter').forEach(b=>b.onclick=async()=>{await begin();$('#casefile').scrollIntoView()});
paint();
fetch('/api/reward').then(r=>{if(!r.ok)throw Error();return r.json()}).then(showPrize).catch(()=>showPrize(null));
winners();
fetch('/api/run').then(r=>r.json()).then(d=>{if(game.stage===-1&&Number.isInteger(d.stage)&&d.stage>=0){game=d;shownStage=null;paint()}}).catch(()=>{}).finally(board);
tick();setInterval(tick,1000);
