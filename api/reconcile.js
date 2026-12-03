import {privateStore} from '../enigma/store.mjs';
import {makeApi} from '../enigma/api.mjs';
import {schedule} from '../enigma/reward.mjs';
// Settles pending payouts for every prize day in the last week.
export default async function handler(req,res){
  res.setHeader('Cache-Control','no-store');
  if(req.method!=='GET')return res.status(405).end();
  if(process.env.CRON_SECRET && req.headers.authorization!=='Bearer '+process.env.CRON_SECRET)return res.status(401).end();
  const today=new Date().toISOString().slice(0,10),week=new Date(Date.now()-7*864e5).toISOString().slice(0,10);
  const days=[...schedule().keys()].filter(d=>d>=week&&d<=today);
  if(!days.length)return res.status(204).end();
  const api=makeApi(privateStore());let worst=204;
  for(const day of days){const r=await api({path:'settle',method:'POST',headers:{'content-type':'application/json'},input:{day}});if(r.status!==404&&r.status!==200)worst=r.status;else if(r.status===200&&worst===204)worst=200;}
  return res.status(worst).end();
}
