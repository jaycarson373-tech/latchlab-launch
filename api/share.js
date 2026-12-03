import {shareHtml,parseResult} from '../enigma/card.mjs';
const safeHost=h=>/^[a-z0-9.-]+(:\d+)?$/i.test(h||'')?h:'latchlab-launch.vercel.app';
export default function handler(req,res){
  const q=Object.fromEntries(new URL(req.url,'https://x').searchParams);
  res.setHeader('Content-Type','text/html; charset=utf-8');res.setHeader('Cache-Control','public, max-age=3600');
  return res.status(200).send(shareHtml(parseResult(q),'https://'+safeHost(req.headers.host)));
}
