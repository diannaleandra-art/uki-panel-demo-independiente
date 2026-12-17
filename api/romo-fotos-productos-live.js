'use strict';
const {createHash,randomUUID}=require('node:crypto');
const {fotosGestionListas,STORE,validSku,customSku,jpeg,productoPermitido,listSql,imageSql,saveSql,removeSql}=require('../lib/romo-fotos-productos-live.cjs');
const {config}=require('./romo-carta-ediciones-seguras-qa.js')._internalQA;
const {escrituraGestionRomoAutorizada}=require('../lib/romo-entorno-gestion.cjs');
const {resolverOrigenLecturaUnificadaRomoQA}=require('../lib/romo-origen-seguro-qa.cjs');
const fail=(res,status,error)=>res.status(status).json({ok:false,storeId:STORE,error});
const version=v=>Number.isSafeInteger(v)&&v>=0&&v<100000;
async function baseAprobada(conf){
 const r=await fetch(conf.carta+'/api/romo-catalogo-aprobado-qa',{headers:{Origin:conf.panel,Accept:'application/json',...await require('../lib/romo-oidc-s2s-qa.cjs').headersOIDCRomoQA(process.env)},cache:'no-store',redirect:'error',signal:AbortSignal.timeout(8000)});
 if(!r.ok)throw Error('Catálogo no comprobado');return r.json();
}
module.exports=async(req,res)=>{
 res.setHeader('Cache-Control','no-store');res.setHeader('Vary','Origin');res.setHeader('X-Content-Type-Options','nosniff');
 const env=process.env,conf=config(env);
 if(!conf||env.ROMO_FOTOS_PRODUCTOS_ENABLED!=='true')return fail(res,503,'Fotos públicas de productos de Romo aún no habilitadas');
 const origin=String(req.headers?.origin||''),method=req.method;
 const manage=method==='POST'||req.query?.manage==='1';
 const publicOrigins=new Set([conf.carta,'https://romos-sushi-carta-qa.vercel.app','https://romos-sushi-carta-qa-diannaleandra-7046.vercel.app']);
 const access=manage?resolverOrigenLecturaUnificadaRomoQA(req,conf.panel,conf.sharedRead):null;
 if(method==='OPTIONS'){
  const allowed=resolverOrigenLecturaUnificadaRomoQA(req,conf.panel,conf.sharedRead);
  if(!allowed&&!publicOrigins.has(origin))return fail(res,403,'Origen no autorizado');
  if(origin)res.setHeader('Access-Control-Allow-Origin',origin);
  res.setHeader('Access-Control-Allow-Methods',allowed&&!allowed.compartido?'GET,POST,OPTIONS':'GET,OPTIONS');res.setHeader('Access-Control-Allow-Headers','Authorization,Content-Type,Accept');return res.status(204).end();
 }
 if(!['GET','POST'].includes(method))return fail(res,405,'Método no permitido');
 if(manage?(!access||method==='POST'&&(access.compartido||!escrituraGestionRomoAutorizada(env)||!conf.write)):(origin&&!publicOrigins.has(origin)))return fail(res,403,'Origen o permiso no autorizado');
 if(origin)res.setHeader('Access-Control-Allow-Origin',origin);
 const sku=String(method==='POST'?req.body?.sku||'':req.query?.sku||'');
 if((manage||sku)&&!validSku(sku))return fail(res,400,'Producto inválido');
 try{
  const sql=require('@neondatabase/serverless').neon(conf.database),db={query:(q,a)=>sql.query(q,a)};
  if(!manage){
   if(!sku){const rows=await db.query(listSql,[STORE]);return res.status(200).json({ok:true,storeId:STORE,items:rows.map(x=>({sku:x.sku,version:Number(x.version)}))});}
   const v=Number(req.query?.v);if(!Number.isSafeInteger(v)||v<1||v>100000)return fail(res,400,'Versión requerida');
   const rows=await db.query(imageSql,[STORE,sku,v]),bytes=jpeg(String(rows[0]?.foto||'').replace(/\s+/g,''));
   if(rows.length!==1||!bytes)return fail(res,404,'Foto no encontrada');
   res.setHeader('Content-Type','image/jpeg');res.setHeader('Cache-Control','public,max-age=60');return res.status(200).send(bytes);
  }
  const auth=await import('../lib/romo-identidad-servidor-qa.mjs');
  const id=await auth.resolveRomoIdentity({authorization:req.headers.authorization,db,verifyToken:auth.verifyFirebaseGoogleToken});
  if(!id||id.brand!=='romo'||id.role!=='duenos')return fail(res,403,'Solo dueños de Romo');
  if(method==='POST'&&!await fotosGestionListas(db,true))return fail(res,503,'La edición de fotos todavía no está preparada. Las fotos actuales no cambian.');
  const [base,commercial]=await Promise.all([baseAprobada(conf),db.query('SELECT contenido FROM public.romo_carta_ediciones_v1 WHERE store_id=$1',[STORE])]);
  if(!productoPermitido(base,commercial[0]?.contenido,sku))return fail(res,404,'Producto no confirmado en Romo');
  if(method==='GET'){
   const rows=await db.query("SELECT version,encode(contenido,'base64') AS foto FROM public.romo_fotos_productos_publicas_v1 WHERE store_id=$1 AND sku=$2",[STORE,sku]);
   return res.status(200).json({ok:true,storeId:STORE,sku,version:Number(rows[0]?.version||0),image:rows[0]?.foto?'data:image/jpeg;base64,'+String(rows[0].foto).replace(/\s+/g,''):null});
  }
  const b=req.body;
  if(!String(req.headers['content-type']||'').startsWith('application/json')||!b||Array.isArray(b)||Object.keys(b).some(k=>!['action','sku','expectedVersion','base64'].includes(k))||!version(b.expectedVersion)||JSON.stringify(b).length>450000)return fail(res,400,'Solicitud inválida');
  let rows;
  if(b.action==='save'){
   const bytes=jpeg(b.base64);if(!bytes)return fail(res,400,'Foto JPEG no válida');
   rows=await db.query(saveSql,[STORE,sku,b.base64,customSku(sku),id.userId,b.expectedVersion,randomUUID(),createHash('sha256').update(bytes).digest('hex')]);
  }else if(b.action==='remove'&&b.base64===undefined&&b.expectedVersion>0){
   rows=await db.query(removeSql,[STORE,sku,b.expectedVersion,id.userId,randomUUID()]);
  }else return fail(res,400,'Acción inválida');
  if(rows.length!==1)return fail(res,409,'La fotografía cambió. Actualiza antes de guardar.');
  return res.status(200).json({ok:true,storeId:STORE,sku,version:Number(rows[0].version),guardado:true,auditado:true});
 }catch(e){console.warn('Fotos públicas Romo no disponibles',String(e?.code||e?.name||'error'));return fail(res,503,'No se confirmó la foto; los demás productos no cambian');}
};
