'use strict';
// Resuelve exclusivamente enlaces cortos públicos de Google Maps.
// No sigue destinos arbitrarios, no guarda ni registra la ubicación.
const {shortMapsURL,locationPoint,inRouteArea}=require('../firebase/uki-cotizar-delivery.js');
async function resolveShort(raw,fetcher=fetch){
 let url=shortMapsURL(raw);if(!url)return null;
 for(let i=0;i<4;i++){
  const abort=new AbortController(),timer=setTimeout(()=>abort.abort(),3500);
  let r;try{r=await fetcher(url.href,{redirect:'manual',signal:abort.signal,headers:{Accept:'text/html'}})}finally{clearTimeout(timer)}
  const redirect=r.headers.get('location');await r.body?.cancel?.();
  if(r.status<300||r.status>=400||!redirect)return null;
  let next;try{next=new URL(redirect,url)}catch{return null}
  if(next.protocol!=='https:'||next.username||next.password||next.port)return null;
  const point=locationPoint(next.href);
  if(point)return inRouteArea(point)?point:null;
  // Solo una nueva redirección corta de Google está autorizada.
  url=shortMapsURL(next.href);if(!url)return null;
 }
 return null;
}
module.exports=async(req,res)=>{
 res.setHeader('Cache-Control','no-store');res.setHeader('Content-Type','application/json; charset=utf-8');
 res.setHeader('X-Content-Type-Options','nosniff');
 if(req.method!=='GET')return res.status(405).json({status:'error'});
 const url=req.query?.url;
 if(typeof url!=='string'||url.length>1800||!shortMapsURL(url))return res.status(400).json({status:'invalid'});
 try{const p=await resolveShort(url);if(!p)return res.status(422).json({status:'unresolved'});return res.status(200).json({status:'resolved',...p})}
 catch{return res.status(422).json({status:'unresolved'})}
};
module.exports._test={resolveShort};
