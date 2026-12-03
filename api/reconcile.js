import {privateStore} from '../enigma/store.mjs';
import {makeApi} from '../enigma/api.mjs';
export default async function handler(req,res){
  res.setHeader('Cache-Control','no-store');
  if(req.method!=='GET')return res.status(405).end();
  if(process.env.CRON_SECRET && req.headers.authorization!=='Bearer '+process.env.CRON_SECRET)return res.status(401).end();
  const day=process.env.ENIGMA_REWARD_DATE;
  if(!day)return res.status(204).end();
  const r=await makeApi(privateStore())({path:'settle',method:'POST',headers:{'content-type':'application/json'},input:{day}});
  return res.status(r.status===404?204:r.status).end();
}
