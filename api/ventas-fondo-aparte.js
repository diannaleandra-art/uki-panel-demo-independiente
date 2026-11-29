'use strict';
const {handle}=require('../lib/ventas-fondo-aparte.cjs');
const {url}=require('../lib/uki-inventario-db-live.cjs');
const origin='https://diannaleandra-art.github.io';
const project='uki-panel-f4909';
let jwks;
async function authorized(req){
 const token=String(req.headers?.authorization||'').match(/^Bearer ([\w.-]+)$/)?.[1];
 if(!token)return null;
 const {createRemoteJWKSet,jwtVerify}=await import('jose');
 jwks??=createRemoteJWKSet(new URL('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com'));
 const {payload:p}=await jwtVerify(token,jwks,{issuer:'https://securetoken.google.com/'+project,audience:project,algorithms:['RS256']});
 if(!p.sub||p.firebase?.sign_in_provider!=='google.com')return null;
 const words=v=>String(v||'').split(',').map(x=>x.trim()).filter(Boolean);
 return words(process.env.UKI_INVENTARIO_LIVE_ALLOWED_UIDS).includes(p.sub)||
  p.email_verified===true&&words(process.env.UKI_INVENTARIO_LIVE_ALLOWED_EMAILS).map(x=>x.toLowerCase()).includes(String(p.email||'').toLowerCase())?p.sub:null;
}
module.exports=async(req,res)=>{
 res.setHeader('Cache-Control','private, no-store');
 res.setHeader('Vary','Origin');
 const fail=(s,error)=>res.status(s).json({ok:false,error});
 if(req.headers?.origin!==origin)return fail(403,'Abre el panel operativo de Uki.');
 res.setHeader('Access-Control-Allow-Origin',origin);
 res.setHeader('Access-Control-Allow-Headers','Content-Type, Authorization');
 res.setHeader('Access-Control-Allow-Methods','POST, OPTIONS');
 if(req.method==='OPTIONS')return res.status(204).end();
 if(req.method!=='POST')return fail(405,'Método no permitido.');
 if(String(req.headers?.['content-type']||'').split(';')[0]!=='application/json')return fail(415,'Solicitud no válida.');
 const body=req.body;
 if(!body||typeof body!=='object'||Array.isArray(body)||JSON.stringify(body).length>13000||
    !['uki:arica','uki:serena'].includes(body.store))return fail(400,'Solicitud o sucursal no válida.');
 const uid=await authorized(req).catch(()=>null);
 if(!uid)return fail(403,'Abre el panel con una cuenta Google autorizada.');
 const db=process.env.VERCEL_ENV==='production'&&url();
 if(!db)return fail(503,'El fondo de Uki no está disponible.');
 try{
  const sql=require('@neondatabase/serverless').neon(db);
  return res.status(200).json({ok:true,store:body.store,...await handle(sql,body.store,uid,body)});
 }catch(e){return e.status?fail(e.status,e.message):fail(503,'No se pudo confirmar la operación. Revisa el historial antes de volver a guardar.');}
};
