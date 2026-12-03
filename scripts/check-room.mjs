import {chromium} from '@playwright/test';import assert from 'node:assert/strict';
const b=await chromium.launch({channel:'chrome',headless:true,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
try{const page=await b.newPage({viewport:{width:1440,height:950},reducedMotion:'reduce'});const errors=[];page.on('pageerror',e=>errors.push(e.message));await page.goto(process.env.QA_URL||'http://127.0.0.1:4482');await page.locator('#start').waitFor();
await page.screenshot({path:'/tmp/enigma-desk.jpg',type:'jpeg',quality:75});
await page.locator('.mast .watch').click();await page.waitForFunction(()=>document.querySelector('video').currentTime>.2);assert.ok(await page.locator('video').evaluate(v=>v.duration>17));await page.keyboard.press('Escape');
for(const width of [375,768,1440]){await page.setViewportSize({width,height:900});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));}
await page.locator('#start').click();await page.locator('#answer').waitFor();await page.locator('#answer').fill('wrong');await page.locator('#entry button').click();await page.getByText('Lock held.',{exact:false}).waitFor();
const keys=(await page.locator('tbody tr').allTextContents()).map(t=>t.replaceAll(' ','')).map(t=>({time:t.slice(0,5),bits:t.slice(5,9),check:+t[9]})).filter(x=>(x.bits.split('1').length-1+x.check)%2===0).sort((a,b)=>a.time.localeCompare(b.time)).map(x=>parseInt(x.bits,2));assert.equal(keys.length,3);
async function submit(a){await page.locator('#answer').fill(a);await page.locator('#entry button').click()}
await submit(keys.join(''));await page.locator('.ciphertext').waitFor();await page.reload();await page.locator('.ciphertext').waitFor();
const word=[...await page.locator('.ciphertext').innerText()].map((c,i)=>String.fromCharCode(65+(c.charCodeAt()-65-keys[i%3]+26)%26)).join('');await submit(word);await page.getByText('Paper strips · positions 1–9').waitFor();
const strips=await page.locator('tbody tr').allTextContents();const last=[...word].map((c,i)=>strips.find(s=>s.startsWith(c)).replaceAll(' ','')[keys[i%3]]).join('');await submit(last);await page.getByText(/The receiver is buried/).waitFor();await page.reload();await page.getByText(/The receiver is buried/).waitFor();assert.deepEqual(errors,[]);console.log('Film, mobile widths, wrong answer, 3 locks, resume, encrypted letter and reload passed.');
}finally{await b.close()}
