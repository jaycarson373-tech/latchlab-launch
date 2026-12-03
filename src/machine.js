// An Enigma-style lampboard and rotor windows. Letters light as the rotors step, like an operator at the keys.
const ROWS=['QWERTZUIO','ASDFGHJK','PYXCVBNML'];
const ROTOR='EKMFLGDQVZNTOWYHXUSPAIBRCJ',A='ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const enc=(p,o)=>A[(A.indexOf(ROTOR[(A.indexOf(p)+o)%26])-o%26+26)%26];
export function createMachine(root){
  root.innerHTML='<div class="rotors">'+[0,1,2].map(i=>'<div class="rotor"><span class="notch"></span><b data-r="'+i+'">A</b><span class="notch"></span></div>').join('')+'</div>'+
    '<div class="lamps">'+ROWS.map(r=>'<div class="lamp-row">'+[...r].map(l=>'<i data-l="'+l+'">'+l+'</i>').join('')+'</div>').join('')+'</div>'+
    '<div class="tape" aria-hidden="true"></div>';
  const lamps=Object.fromEntries([...root.querySelectorAll('[data-l]')].map(n=>[n.dataset.l,n]));
  const windows=[...root.querySelectorAll('[data-r]')],tape=root.querySelector('.tape');
  const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
  let pos=[0,0,0],timer=null,queue=[],busy=false;
  const show=()=>windows.forEach((w,i)=>{w.textContent=A[pos[i]];});
  function step(){pos[2]=(pos[2]+1)%26;if(pos[2]===0){pos[1]=(pos[1]+1)%26;if(pos[1]===0)pos[0]=(pos[0]+1)%26;}show();}
  function light(letter,ms=420){const n=lamps[letter];if(!n)return;n.classList.add('on');setTimeout(()=>n.classList.remove('on'),ms);}
  function press(plain){step();const c=enc(plain,pos[2]+pos[1]);light(c);tape.textContent=(tape.textContent+c).slice(-22);}
  const MESSAGE='WETTERBERICHTKEINEBESONDERENVORKOMMNISSE';
  let i=0;
  function idle(){if(busy||document.hidden||root.getBoundingClientRect().bottom<0)return;press(MESSAGE[i++%MESSAGE.length]);}
  if(!reduced)timer=setInterval(idle,650);else show();
  return {
    spell(word){busy=true;[...word].forEach((l,k)=>setTimeout(()=>{light(l,900);step();},k*260));setTimeout(()=>{busy=false;},word.length*260+900);},
    dispose(){clearInterval(timer);}
  };
}
