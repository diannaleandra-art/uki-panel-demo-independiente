'use strict';
const {timingSafeEqual}=require('node:crypto');
const DEST='https://uki-sushi-inventario.vercel.app/api/avisos-duenos-evento';
const STORES=Object.freeze({'uki:arica':'Uki Regimiento Arica','uki:serena':'Uki La Serena','romo:serena':'Romo La Serena'});
function evento(x){
 if(!x||!Object.hasOwn(STORES,x.store)||!['cierre','inventario'].includes(x.tipo)||
    typeof x.recibo!=='string'||!/^[a-zA-Z0-9@_|.-]{1,100}$/.test(x.recibo)||
    (x.tipo==='inventario'&&x.store==='romo:serena'))return null;
 return {tipo:x.tipo,store:x.store,recibo:x.recibo};
}
function cierreVigente(ms,env=process.env,now=Date.now()){
 const from=Date.parse(env.AVISOS_DUENOS_ALERTAR_DESDE||'');
 // La sincronización de Uki también copia cierres históricos a administración.
 const start=Number.isFinite(from)?from:now-30*60000;
 return Number.isSafeInteger(ms)&&ms>=start&&ms<=now+20*60000;
}
function secreto(s){return typeof s==='string'&&/^[a-f0-9]{64}$/.test(s);}
function autorizado(recv,key){
 return secreto(recv)&&secreto(key)&&timingSafeEqual(Buffer.from(recv),Buffer.from(key));
}
async function enviar(x,{env=process.env,request=fetch}={}){
 const event=evento(x),key=env.AVISOS_DUENOS_EVENT_SECRET;
 if(!event||env.VERCEL_ENV!=='production'||env.AVISOS_DUENOS_ENABLED!=='true'||!secreto(key))return false;
 for(let n=0;n<2;n++){
  try{
   const r=await request(DEST,{method:'POST',redirect:'error',headers:{'Content-Type':'application/json','X-Aviso-Interno':key},
    body:JSON.stringify(event),signal:AbortSignal.timeout(6500)});
   await r.body?.cancel().catch(()=>{});
   if(r.ok)return true;
   if(r.status<500&&r.status!==429)return false;
  }catch{}
 }
 return false;
}
function avisar(x,env=process.env){
 if(env.VERCEL_ENV!=='production'||env.AVISOS_DUENOS_ENABLED!=='true'||!secreto(env.AVISOS_DUENOS_EVENT_SECRET))return;
 try{
  const {waitUntil}=require('@vercel/functions');
  waitUntil(enviar(x,{env}).then(ok=>{if(!ok)console.warn('Avisos dueños: evento no confirmado.');}).catch(()=>{}));
 }catch{console.warn('Avisos dueños: no se pudo iniciar la entrega.');}
}
module.exports={STORES,evento,cierreVigente,autorizado,enviar,avisar};
