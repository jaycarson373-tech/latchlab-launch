import {renderCard,parseResult} from '../enigma/card.mjs';
const safeHost=h=>/^[a-z0-9.-]+(:\d+)?$/i.test(h||'')?h:'latchlab-launch.vercel.app';
export default async function handler(req,res){
  const q=Object.fromEntries(new URL(req.url,'https://x').searchParams);
  const png=await renderCard(parseResult(q),safeHost(req.headers.host));
  res.setHeader('Content-Type','image/png');res.setHeader('Cache-Control','public, max-age=86400, immutable');
  return res.status(200).send(png);
}
