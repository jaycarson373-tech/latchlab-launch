import http from 'node:http';
import {DatabaseSync} from 'node:sqlite';
import {randomBytes,createHash,createPublicKey,publicEncrypt,constants} from 'node:crypto';
import {readFile,stat,mkdir} from 'node:fs/promises';
import {join,resolve,sep,dirname,extname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {makeCase,visible,fits} from './case.mjs';
const hash=x=>createHash('sha256').update(x).digest('hex');
const here=dirname(fileURLToPath(import.meta.url));
export function createGame(dbPath,root=resolve(here,'../dist')){
 const db=new DatabaseSync(dbPath);db.exec("PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000; CREATE TABLE IF NOT EXISTS runs(k TEXT PRIMARY KEY,c TEXT NOT NULL,stage INTEGER DEFAULT 0,attempt INTEGER DEFAULT 0,last INTEGER DEFAULT 0,finished INTEGER);");
 db.exec('CREATE TABLE IF NOT EXISTS issues(day TEXT PRIMARY KEY,c TEXT NOT NULL,winner TEXT);');
 function view(row){const c=JSON.parse(row.c);return {...visible(c,row.stage),day:c.day,newDay:row.stage===3&&c.day<new Date().toISOString().slice(0,10),first:row.stage===3&&db.prepare('SELECT winner FROM issues WHERE day=?').get(c.day)?.winner===row.k}}
 async function payload(req){let body='';for await(const b of req){body+=b;if(body.length>2048)throw Error('Oversized body')}return JSON.parse(body)}
 const find=db.prepare('SELECT * FROM runs WHERE k=?');
 const mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.mp4':'video/mp4','.png':'image/png','.webp':'image/webp','.jpg':'image/jpeg'};
 const server=http.createServer(async(req,res)=>{
 const out=(status,data)=>{res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify(data))};
 try{
 let path=new URL(req.url,'http://localhost').pathname;
 if(!path.startsWith('/api/')){
 if(!['GET','HEAD'].includes(req.method))return out(405,{error:'Use GET.'});
 const f=resolve(root,'.'+decodeURIComponent(path==='/'?'/index.html':path));
 if(!f.startsWith(root+sep)||!(await stat(f).catch(()=>null))?.isFile())return out(404,{error:'Unknown file.'});
 const buf=await readFile(f);res.writeHead(200,{'Content-Type':mime[extname(f)]||'application/octet-stream','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'});return res.end(req.method==='HEAD'?undefined:buf)
 }
 const cookie=(req.headers.cookie||'').match(/(?:^|; *)enigma_run=([0-9a-f]{64})(?:;|$)/)?.[1];
 const k=cookie?hash(cookie):null;
 if(req.method==='POST'){
 if(req.headers['sec-fetch-site']==='cross-site'||(req.headers.origin&&new URL(req.headers.origin).host!==req.headers.host))return out(403,{error:'Open Enigma directly.'});
 if(!req.headers['content-type']?.startsWith('application/json'))return out(415,{error:'JSON required.'});
 }
 let row=k?find.get(k):null;
 if(path==='/api/next'&&req.method==='POST'){if(!row||!view(row).newDay)return out(409,{error:'The next edition opens at midnight UTC.'});path='/api/run';row=null}
 if(path==='/api/run'&&req.method==='POST'&&!row){
 let jwk;try{jwk=(await payload(req)).publicKey;if(jwk?.kty!=='RSA'||jwk.e!=='AQAB'||!/^[A-Za-z0-9_-]{342}$/.test(jwk.n))throw Error();jwk={kty:'RSA',e:jwk.e,n:jwk.n};if(createPublicKey({key:jwk,format:'jwk'}).asymmetricKeyDetails.modulusLength!==2048)throw Error()}catch{return out(400,{error:'A device public key is required. Reload in the same browser.'})}
 const day=new Date().toISOString().slice(0,10);db.prepare('INSERT OR IGNORE INTO issues(day,c) VALUES(?,?)').run(day,JSON.stringify(makeCase()));
 const c=JSON.parse(db.prepare('SELECT c FROM issues WHERE day=?').get(day).c);c.day=day;c.seal=randomBytes(5).toString('hex').toUpperCase();c.recipient=jwk;
 const session=randomBytes(32).toString('hex');db.prepare('INSERT INTO runs(k,c) VALUES(?,?)').run(hash(session),JSON.stringify(c));

 res.setHeader('Set-Cookie','enigma_run='+session+'; HttpOnly; SameSite=Strict; Path=/; Max-Age=604800'+(process.env.COOKIE_SECURE==='1'?'; Secure':''));
 row=find.get(hash(session));
 }
 if(path==='/api/run'&&['POST','GET'].includes(req.method))return out(200,row?view(row):{stage:-1});
 if(path!=='/api/answer'||req.method!=='POST')return out(404,{error:'Unknown route.'});
 if(!row)return out(401,{error:'Start a case first.'});
 let body='';for await(const b of req){body+=b;if(body.length>512)return out(413,{error:'Answer too long.'})}
 let input;try{input=JSON.parse(body)}catch{return out(400,{error:'Invalid entry.'})}
 row=find.get(k);const c=JSON.parse(row.c),stage=row.stage,now=Date.now();
 if(input?.stage!==stage||stage===3)return out(409,{error:'This lock has moved. Reload the case.'});
 if(typeof input.answer!=='string'||input.answer.length>64)return out(400,{error:'Enter a short answer.'});
 if(row.attempt>=3&&now-row.last<3500)return out(429,{error:'Let the dial settle. Try again in four seconds.'});
 if(!fits(c,stage,input.answer)){db.prepare('UPDATE runs SET attempt=attempt+1,last=? WHERE k=?').run(now,k);return out(422,{error:'Lock held. Check the evidence and try again.'})}
 db.exec('BEGIN IMMEDIATE');try{
 const changed=db.prepare('UPDATE runs SET stage=stage+1,attempt=0,last=?,finished=? WHERE k=? AND stage=?').run(now,stage===2?now:null,k,stage).changes;
 if(!changed){db.exec('ROLLBACK');return out(409,{error:'This lock has already moved.'})}
 if(stage===2){
 const first=db.prepare('UPDATE issues SET winner=? WHERE day=? AND winner IS NULL').run(k,c.day).changes;
 const letter=(first?'First operator through. ':'Message recovered. ')+ 'The receiver is buried below the east stairs. Bring the log marked '+c.seal+'.';
 c.envelope=publicEncrypt({key:createPublicKey({format:'jwk',key:c.recipient}),padding:constants.RSA_PKCS1_OAEP_PADDING,oaepHash:'sha256'},Buffer.from(letter)).toString('base64');
 db.prepare('UPDATE runs SET c=? WHERE k=?').run(JSON.stringify(c),k);
 }
 db.exec('COMMIT');
 }catch(e){db.exec('ROLLBACK');throw e}
 return out(200,view(find.get(k)));
 }catch{return out(500,{error:'The case room is unavailable.'})}
 });
 server.on('close',()=>db.close());return server;
}
if(resolve(process.argv[1]||'')===fileURLToPath(import.meta.url)){
 const file=resolve(process.env.ENIGMA_DB||'state/enigma.sqlite');await mkdir(dirname(file),{recursive:true});
 const port=Number(process.env.PORT||4481);createGame(file).listen(port,process.env.HOST||'127.0.0.1',()=>console.log('Enigma listening on '+port));
}
