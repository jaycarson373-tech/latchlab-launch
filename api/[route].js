import {privateStore} from '../enigma/store.mjs';
import {makeApi} from '../enigma/api.mjs';
const dispatch=makeApi(privateStore());
export default async function handler(req,res){
  res.setHeader('Cache-Control','private, no-store');
  let input=req.body;
  if(Number(req.headers['content-length']||0)>4096)return res.status(413).json({error:'Entry too large.'});
  if(typeof input==='string'){try{input=JSON.parse(input)}catch{return res.status(400).json({error:'Invalid entry.'});}}
  const path=new URL(req.url,'https://localhost').pathname.split('/').pop();
  const result=await dispatch({path, method:req.method,headers:req.headers,input:input||{}},c=>res.setHeader('Set-Cookie',c));
  return res.status(result.status).json(result.body);
}
