'use strict';
const {createHash}=require('node:crypto');
const {url:dbUrl}=require('../lib/uki-inventario-db-live.cjs');
const ROOTS={'uki:arica':'https://uki-sushi-pedidos.vercel.app','uki:serena':'https://uki-sushi-pedidos.vercel.app','romo:serena':'https://romos-sushi-serena.vercel.app'};
const origins=new Set(Object.values(ROOTS));
const hash=v=>createHash('sha256').update(v).digest('hex');
const validAccess=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{43}$/.test(v);
const validBlob=v=>typeof v==='string'&&v.length>=40&&v.length<=220000&&/^[A-Za-z0-9_-]{16}\.[A-Za-z0-9_-]+$/.test(v);
function validProof(p){
 if(!p||!Object.hasOwn(ROOTS,p.store)||typeof p.token!=='string'||p.token.length<80||p.token.length>320||!/^[-A-Za-z0-9_.]+$/.test(p.token))return false;
 return (p.token.startsWith('st1.'+({'uki:arica':'ua','uki:serena':'us','romo:serena':'rs'}[p.store])+'.')&&/^st1\.(ua|us|rs)\.[A-Za-z0-9._-]{70,300}$/.test(p.token))||(p.store==='romo:serena'&&/^[0-9a-f-]{36}\.[A-Za-z0-9_-]{12,100}\.[A-Za-z0-9_-]{43}$/.test(p.token));
}
async function verifyProof(p,fetcher=fetch){
 if(!validProof(p))return false;
 const root=ROOTS[p.store];
 try{
  const r=await fetcher(root+'/api/seguimiento-cliente-v1',{headers:{Accept:'application/json',Origin:root,'X-Seguimiento-Pedido':p.token},redirect:'error',cache:'no-store',signal:AbortSignal.timeout(8000)});
  if(!r.ok)return false;const d=await r.json();
  return d.storeId===p.store&&typeof d.estadoPedido==='string';
 }catch{return false;}
}
const fail=(r,n,error)=>r.status(n).json({ok:false,error});
module.exports=async(req,res)=>{
 const origin=String(req.headers?.origin||'');
 res.setHeader('Cache-Control','no-store');res.setHeader('Vary','Origin');res.setHeader('X-Content-Type-Options','nosniff');
 if(origins.has(origin)){
  res.setHeader('Access-Control-Allow-Origin',origin);res.setHeader('Access-Control-Allow-Methods','GET,POST,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers','Content-Type,X-Historial-Acceso');
 }
 if(req.method==='OPTIONS')return res.status(origins.has(origin)?204:403).end();
 if(!origins.has(origin)||!['GET','POST'].includes(req.method))return fail(res,403,'Acceso no permitido');
 const access=req.headers?.['x-historial-acceso'];if(!validAccess(access))return fail(res,403,'Enlace inválido');
 const url=dbUrl(process.env);if(process.env.VERCEL_ENV!=='production'||!url)return fail(res,503,'Historial no disponible');
 const account=hash('uki-history-v1:'+access);
 try{
  const sql=require('@neondatabase/serverless').neon(url);
  if(req.method==='GET'){
   const rows=await sql.query('SELECT blob,version FROM public.uki_historial_privado_v1 WHERE account_hash=$1 AND expires_at>now()',[account]);
   if(!rows.length)return fail(res,404,'No se encontró un historial vigente');
   return res.status(200).json({ok:true,version:Number(rows[0].version),blob:rows[0].blob});
  }
  if(!String(req.headers?.['content-type']||'').startsWith('application/json')||!req.body||JSON.stringify(req.body).length>221000)return fail(res,400,'Solicitud inválida');
  const {version,blob,proof}=req.body;
  if(!Number.isSafeInteger(version)||version<0||!validBlob(blob))return fail(res,400,'Historial inválido');
  let rows;
  if(version===0){
   if(!validProof(proof))return fail(res,403,'Necesitas un pedido con enlace privado vigente');
   if(ROOTS[proof.store]!==origin&&!(origin===ROOTS['romo:serena']&&proof.store==='uki:serena'))return fail(res,403,'Usa la carta donde hiciste tu pedido');
   const proofHash=hash('uki-proof-v1:'+proof.token);
   // Cada enlace válido permite crear un historial; evita registros masivos con pruebas inventadas.
   const taken=await sql.query('SELECT 1 FROM public.uki_historial_privado_v1 WHERE proof_hash=$1 AND expires_at>now()',[proofHash]);
   if(taken.length)return fail(res,409,'El pedido ya tiene un historial privado. Usa su enlace de recuperación.');
   if(!await verifyProof(proof))return fail(res,403,'El enlace del pedido no está vigente');
   rows=await sql.query('INSERT INTO public.uki_historial_privado_v1(account_hash,proof_hash,blob,version) VALUES($1,$2,$3,1) ON CONFLICT DO NOTHING RETURNING version',[account,proofHash,blob]);
  }else{
   rows=await sql.query("UPDATE public.uki_historial_privado_v1 SET blob=$2,version=version+1,updated_at=now(),expires_at=now()+interval '30 days' WHERE account_hash=$1 AND version=$3 AND expires_at>now() RETURNING version",[account,blob,version]);
  }
  if(!rows.length)return fail(res,409,'El historial cambió. Actualiza y vuelve a intentar.');
  return res.status(200).json({ok:true,version:Number(rows[0].version)});
 }catch(e){console.error('Historial privado',String(e?.code||e?.name||'error').slice(0,50));return fail(res,503,'No se pudo guardar el historial privado');}
};
module.exports._test={validAccess,validBlob,validProof,verifyProof,hash};
