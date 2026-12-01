'use strict';
const {createHmac}=require('node:crypto');
const UKI='https://diannaleandra-art.github.io';
const HOST='romos-sushi-panel.vercel.app';
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const SECRET=/^[A-Za-z0-9_-]{40,160}$/;

function permiteAceptarNeonDesdeUki(env=process.env){
 return env.VERCEL_ENV==='production'&&env.ROMO_UKI_NEON_ENABLED==='true'&&
  env.ROMO_UKI_NEON_ACEPTAR_ENABLED==='true'&&
  env.ROMO_SOLICITUDES_LECTURA_QA_ENABLED==='true'&&
  env.ROMO_SOLICITUDES_ACEPTACION_QA_ENABLED==='true';
}

function origenNeonDesdeUki(req,route,env=process.env){
 if(env.VERCEL_ENV!=='production'||env.ROMO_UKI_NEON_ENABLED!=='true'||
    req.headers?.origin!==UKI||req.headers?.host!==HOST||
    req.query?.desde!=='uki-la-serena'||Object.keys(req.query).length!==1)return false;
 const method=req.method==='OPTIONS'?req.headers['access-control-request-method']:req.method;
 if(route==='boveda')return method==='GET';
 if(route!=='solicitudes')return false;
 if(method==='GET')return true;
 if(method!=='PATCH'||!permiteAceptarNeonDesdeUki(env))return false;
 if(req.method==='OPTIONS')return true;
 // Only existing Neon reservation and acceptance operations. No public
 // ordering, opening/resetting the vault, push management, or cash writes.
 if(req.body?.estado==='reservar')
  return Object.keys(req.body).sort().join('|')==='claimToken|estado|id';
 if(req.body?.estado==='aceptada')
  return Object.keys(req.body).sort().join('|')==='claimToken|estado|expectedRevision|id|pedidoId|snapshot'&&
   Number.isSafeInteger(req.body.expectedRevision)&&req.body.expectedRevision>=1;
 return false;
}
function avisosNeonVanAUki(env=process.env){
 return env.ROMO_UKI_NEON_ENABLED==='true'&&env.ROMO_UKI_NEON_AVISOS_ENABLED==='true'&&
  SECRET.test(env.ROMO_EN_UKI_CLAVE||'');
}
async function avisarPedidoNeonAUki(id,env=process.env,{fetchFn=fetch,clock=Date.now}={}){
 if(!avisosNeonVanAUki(env)||!UUID.test(id||''))throw Error('Aviso Romo no configurado');
 const body=JSON.stringify({action:'romo-aviso-nuevo',branch:'serena',storeId:'romo:serena',id});
 const t=String(clock());
 const firma=createHmac('sha256',env.ROMO_EN_UKI_CLAVE).update('romo-aviso-uki:v1\n'+t+'\n'+body).digest('hex');
 const r=await fetchFn('https://uki-sushi-pedidos.vercel.app/api/carta-solicitudes-live',{
  method:'PATCH',body,cache:'no-store',redirect:'error',signal:AbortSignal.timeout(8500),
  headers:{'Content-Type':'application/json','x-romo-aviso-tiempo':t,'x-romo-aviso-firma':firma}});
 if(r.status!==202)throw Error('El aviso Romo no se programó');
}
module.exports={origenNeonDesdeUki,permiteAceptarNeonDesdeUki,avisosNeonVanAUki,avisarPedidoNeonAUki};
