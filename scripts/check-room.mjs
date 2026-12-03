import {chromium} from '@playwright/test';import assert from 'node:assert/strict';
const b=await chromium.launch({channel:'chrome',headless:true,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
try{const page=await b.newPage({viewport:{width:1440,height:950},reducedMotion:'reduce'});const errors=[];page.on('pageerror',e=>errors.push(e.message));await page.goto(process.env.QA_URL||'http://127.0.0.1:4482');await page.locator('#start').waitFor();
await page.screenshot({path:'/tmp/enigma-desk.jpg',type:'jpeg',quality:75});

for(const width of [375,768,1440]){await page.setViewportSize({width,height:900});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));}
await page.locator('#start').click();await page.locator('#answer').waitFor();await page.locator('#answer').fill('wrong');await page.locator('#entry button').click();await page.getByText('Lock held.',{exact:false}).waitFor();
const keys=(await page.locator('tbody tr').allTextContents()).map(t=>t.replaceAll(' ','')).map(t=>({time:t.slice(0,5),bits:t.slice(5,9),check:+t[9]})).filter(x=>(x.bits.split('1').length-1+x.check)%2===0).sort((a,b)=>a.time.localeCompare(b.time)).map(x=>parseInt(x.bits,2));assert.equal(keys.length,3);
async function submit(a){await page.locator('#answer').fill(a);await page.locator('#entry button').click()}
await submit(keys.join(''));await page.locator('.ciphertext').waitFor();await page.reload();await page.locator('.ciphertext').waitFor();
const W='EKMFLGDQVZNTOWYHXUSPAIBRCJ',AL='ABCDEFGHIJKLMNOPQRSTUVWXYZ';const word=(await page.locator('.ciphertext b').allTextContents()).map((c,i)=>{const o=keys[0]+i;return AL[(W.indexOf(AL[(AL.indexOf(c)+o)%26])-o+26)%26]}).join('');await submit(word);await page.getByText('Paper strips · positions 1 to 9').waitFor();
const strips=await page.locator('tbody tr').allTextContents();const last=[...word].map((c,i)=>strips.find(s=>s.startsWith(c)).replaceAll(' ','')[keys[i%3]]).join('');await submit(last);await page.locator('table.lattice').waitFor();
const bits=(await page.locator('table.lattice tbody tr').evaluateAll(rows=>rows.map(r=>[...r.children].slice(1).map(td=>+td.textContent)))).map(([a,b,c,v])=>{const d=((v-a*keys[0]-b*keys[1]-c*keys[2])%29+29)%29;return d>=8&&d<=21?1:0}).join('');await submit(bits);await page.getByText(/Puzzle .* is cracked/).waitFor();await page.getByText(/Fair play checked in your browser/).waitFor();await page.locator('#board-list li.you').waitFor();await page.reload();await page.getByText(/Puzzle .* is cracked/).waitFor();assert.deepEqual(errors,[]);console.log('Mobile widths, wrong answer, 4 locks, resume, encrypted letter, seal check, solve board and reload passed.');
}finally{await b.close()}
