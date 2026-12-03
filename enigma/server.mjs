import http from 'node:http';
import {DatabaseSync} from 'node:sqlite';
import {readFile,stat,mkdir} from 'node:fs/promises';
import {join,resolve,sep,dirname,extname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {sqliteStore} from './store.mjs';
import {makeApi} from './api.mjs';
const here=dirname(fileURLToPath(import.meta.url));
export function createGame(dbPath,root=resolve(here,'../dist')){
 const db=new DatabaseSync(dbPath);db.exec('PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000');
 const dispatch=makeApi(sqliteStore(db));
 const mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.mp4':'video/mp4','.png':'image/png','.webp':'image/webp','.jpg':'image/jpeg'};
 const server=http.createServer(async(req,res)=>{
  try{
   const path=new URL(req.url,'http://localhost').pathname;
   if(path==='/api/card'||path==='/api/share'){
    const {renderCard,shareHtml,parseResult}=await import('./card.mjs');const q=Object.fromEntries(new URL(req.url,'http://x').searchParams);
    if(path==='/api/card'){res.writeHead(200,{'Content-Type':'image/png'});return res.end(await renderCard(parseResult(q),req.headers.host));}
    res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});return res.end(shareHtml(parseResult(q),'http://'+req.headers.host));
   }
   if(path.startsWith('/api/')){
    let raw='';for await(const part of req){raw+=part;if(raw.length>4096){res.writeHead(413);return res.end();}}
    let input;try{input=JSON.parse(raw||'{}');}catch{res.writeHead(400);return res.end();}
    const r=await dispatch({path:path.slice(5),headers:req.headers,method:req.method,input},v=>res.setHeader('Set-Cookie',v));
    res.writeHead(r.status,{'Content-Type':'application/json','Cache-Control':'no-store'});return res.end(JSON.stringify(r.body));
   }
   const f=resolve(root,'.'+decodeURIComponent(path==='/'?'/index.html':path));
   if(!['GET','HEAD'].includes(req.method)||!f.startsWith(root+sep)||!(await stat(f).catch(()=>null))?.isFile()){res.writeHead(404);return res.end();}
   res.writeHead(200,{'Content-Type':mime[extname(f)]||'application/octet-stream','X-Content-Type-Options':'nosniff'});
   res.end(req.method==='HEAD'?undefined:await readFile(f));
  }catch{res.writeHead(500);res.end();}
 });
 server.on('close',()=>db.close());return server;
}
if(resolve(process.argv[1]||'')===fileURLToPath(import.meta.url)){
 const file=resolve(process.env.ENIGMA_DB||'state/enigma.sqlite');await mkdir(dirname(file),{recursive:true});
 createGame(file).listen(Number(process.env.PORT||4481),process.env.HOST||'127.0.0.1');
}
