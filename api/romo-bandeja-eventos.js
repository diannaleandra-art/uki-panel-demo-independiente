'use strict';
const {ORIGEN,verificar}=require('../lib/romo-eventos-credencial.cjs');
const headers=(res,origin)=>{
 res.setHeader('Cache-Control','private, no-store, no-transform');
 res.setHeader('X-Content-Type-Options','nosniff');
 res.setHeader('Vary','Origin');
 if(origin===ORIGEN)res.setHeader('Access-Control-Allow-Origin',ORIGEN);
};
async function atender(req,res,{env=process.env,observar=null,timers={setTimeout,clearTimeout,setInterval,clearInterval}}={}){
 const origin=req.headers?.origin;headers(res,origin);
 if(origin!==ORIGEN)return res.status(403).json({ok:false});
 res.setHeader('Access-Control-Allow-Methods','GET, OPTIONS');
 res.setHeader('Access-Control-Allow-Headers','Authorization');
 if(req.method==='OPTIONS')return res.status(204).end();
 if(req.method!=='GET')return res.status(405).json({ok:false});
 if(env.VERCEL_ENV!=='production'||env.ROMO_EN_UKI_CAJA_FIREBASE_AUTORITATIVA!=='true')
  return res.status(503).json({ok:false});
 if(!verificar(req.headers?.authorization,origin,env.ROMO_EN_UKI_CLAVE))
  return res.status(403).json({ok:false});
 observar??=(await import('../lib/romo-bandeja-eventos.mjs')).observarConfirmacionRomo;
 res.statusCode=200;
 res.setHeader('Content-Type','text/event-stream; charset=utf-8');
 res.setHeader('X-Accel-Buffering','no');
 return new Promise(resolve=>{
  let cerrado=false,cancelar=null,vence,limite,pulso;
  const escribir=text=>{
   if(cerrado||res.destroyed||res.writableEnded)return false;
   if(!res.write(text)){finalizar();return false;}
   return true;
  };
  function finalizar(){
   if(cerrado)return;
   cerrado=true;timers.clearInterval(pulso);timers.clearTimeout(limite);timers.clearTimeout(vence);
   res.removeListener?.('close',finalizar);
   cancelar?.();
   if(!res.destroyed&&!res.writableEnded)res.end();
   resolve();
  }
  const noDisponible=()=>{
   escribir('event: no-disponible\ndata: {}\n\n');
   finalizar();
  };
  res.once('close',finalizar);
  if(!escribir(': observando Romo\n\n'))return;
  pulso=timers.setInterval(()=>escribir(': latido\n\n'),15000);
  limite=timers.setTimeout(noDisponible,12000);
  vence=timers.setTimeout(finalizar,245000);
  try{
   const stop=observar(revision=>{
    timers.clearTimeout(limite);
    escribir('event: cambio\ndata: '+revision+'\n\n');
   },noDisponible);
   if(cerrado)stop?.();else cancelar=stop;
  }catch{noDisponible();}
 });
}
module.exports=atender;
