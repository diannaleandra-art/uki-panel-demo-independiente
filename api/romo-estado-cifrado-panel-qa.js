'use strict';
const {entornoPanelRomoAutorizado}=require('../lib/romo-entorno-panel.cjs');
const {origenNeonDesdeUki,permiteAceptarNeonDesdeUki}=require('../lib/romo-neon-origen-uki-v1.cjs');
/**
 * API futura del MISMO panel Uki para Romo La Serena.
 * Conexión privada del panel, inactiva por defecto;
 * Producción requiere activación explícita; la carta no accede al estado privado.
 * Usa la misma sesión Firebase Google, permisos propios Neon Romo y
 * la bóveda AES-GCM del panel. Sin claves ni datos de Uki.
 */
const STORE='romo:serena';
const send=(res,code,message)=>res.status(code).json({ok:false,storeId:STORE,error:message});
const URI_NAMES=[
 'UKI_INVENTARIO_LIVE_DATABASE_URL','UKI_INVENTARIO_QA_DATABASE_URL',
 'UKI_FIN_PRIVATE_DATABASE_URL','UKI_FIN_QA_DATABASE_URL'
];

function config(env){
 if(!entornoPanelRomoAutorizado(env)||
    env.ROMO_ESTADO_CIFRADO_QA_ENABLED!=='true')
   return null;
 const origin=String(env.ROMO_PANEL_ALLOWED_ORIGIN||'');
 const host=String(env.ROMO_PRIVATE_DATABASE_HOST||'').toLowerCase();
 if(!/^https:\/\/[^\/\s?#@]+$/.test(origin)||
    !/^[a-z0-9.-]+$/.test(host))return null;
 let uri;
 try{uri=new URL(String(env.ROMO_PRIVATE_DATABASE_URL||''))}catch{return null}
 if(!['postgres:','postgresql:'].includes(uri.protocol)||
    uri.hostname.toLowerCase()!==host||
    uri.pathname!=='/romos_sushi'||!uri.username||!uri.password)
   return null;
 for(const key of URI_NAMES){
  try{
   if(new URL(String(env[key]||'')).hostname.toLowerCase()===host)return null;
  }catch{}
 }
 // La credencial de alta de claves carece de permiso sobre el estado cifrado.
 // Es el servicio de Romo, ya validado contra host y base Romo, quien puede
 // guardar revisiones CAS. Nunca usar el rol de alta ni una base Uki para ello.
 const writer=env.ROMO_PANEL_PILOTO_MANUAL_QA_ENABLED==='true'&&
    env.ROMO_ESTADO_CIFRADO_ESCRITURA_QA_ENABLED==='true'&&
    uri.username==='romos_app_service'?uri.toString():null;
 return {url:uri.toString(),writer,origin,esServicioRomo:uri.username==='romos_app_service',
  sharedRead:require('../lib/romo-origen-seguro-qa.cjs').origenUnificadoLecturaRomoQA(env)};
}

module.exports=async function romoEstadoCifradoPanelQA(req,res){
 res.setHeader('Cache-Control','private, no-store, max-age=0');
 res.setHeader('Vary','Origin');
 res.setHeader('X-Content-Type-Options','nosniff');
 const conf=config(process.env);
 if(!conf)return send(res,503,'La conexión de Romo sigue desactivada');
 const {resolverOrigenLecturaUnificadaRomoQA}=require('../lib/romo-origen-seguro-qa.cjs');
 const desdeUki=origenNeonDesdeUki(req,'boveda');
 const acceso=desdeUki?{origin:req.headers.origin,compartido:true}:
  resolverOrigenLecturaUnificadaRomoQA(req,conf.origin,conf.sharedRead);
 if(!acceso)return send(res,403,'Origen no autorizado');
 res.setHeader('Access-Control-Allow-Origin',acceso.origin);
 res.setHeader('Access-Control-Allow-Methods',acceso.compartido?'GET,OPTIONS':'GET,POST,OPTIONS');
 res.setHeader('Access-Control-Allow-Headers','Authorization,Content-Type');
 if(req.method==='OPTIONS')return res.status(204).end();
 if(!['GET','POST'].includes(req.method))return send(res,405,'Método no permitido');
 const MIGRACION=require('../lib/seguimiento-aislar-escrituras-legadas-qa.cjs');
 if(MIGRACION.blocked({route:'estado-cifrado',method:req.method}))return MIGRACION.denial(res);
 if(req.method==='POST'&&(
    process.env.ROMO_ESTADO_CIFRADO_ESCRITURA_QA_ENABLED!=='true'||
    process.env.ROMO_PANEL_PILOTO_MANUAL_QA_ENABLED!=='true'||!conf.writer))
   return send(res,503,'Guardado manual Romo todavía no habilitado');
 // La primera inicialización requiere una autorización independiente de
 // las actualizaciones corrientes; ninguna flag está activada en QA.
 if(req.method==='POST'&&req.body?.expectedRevision===0&&
    process.env.ROMO_ESTADO_INICIALIZACION_QA_ENABLED!=='true')
   return send(res,503,'Inicialización de Romo pendiente de aprobación');

 try{
  const neon=require('@neondatabase/serverless').neon(conf.url);
  if(typeof neon?.query!=='function')throw Error('Driver no preparado');
  const db={query:(sql,args)=>neon.query(sql,args)};
  const auth=await import('../lib/romo-identidad-servidor-qa.mjs');
  const identity=await auth.resolveRomoIdentity({
   authorization:req.headers?.authorization,
   db,
   verifyToken:auth.verifyFirebaseGoogleToken
  });
  if(!identity)return send(res,403,'Sesión o permiso Romo inválidos');
  if(desdeUki&&!['duenos','agendador'].includes(identity.role))
   return send(res,403,'Esta cuenta no tiene permiso de pedidos de Romo.');
  if(req.method==='POST'&&!['duenos','agendador'].includes(identity.role))
   return send(res,403,'La sesión no puede guardar caja o pedidos Romo');
  const vault=await import('../lib/romo-estado-cifrado-persistencia-qa.mjs');
  if(req.method==='GET'){
   const result=await (req.query?.soloRevision==='1'?
    vault.leerRevisionCifradaRomoQA:vault.leerEstadoCifradoRomoQA)({db,identity});
   if(desdeUki)return res.status(200).json({...result,
    aceptacionDesdeUkiHabilitada:conf.esServicioRomo&&result.revision>0&&
     permiteAceptarNeonDesdeUki()&&!MIGRACION.strictMode()});
   // Comunicar capacidad real al panel, sin abrir escrituras ni exponer secretos.
   // Las banderas de Vercel y el rol del servidor deciden; el navegador no autoriza.
   return res.status(200).json({...result,
    escrituraHabilitada:Boolean(conf.writer&&['duenos','agendador'].includes(identity.role)&&!MIGRACION.strictMode())
   });
  }
  if(String(req.headers?.['content-type']||'').split(';')[0]!=='application/json')
   return send(res,415,'Se requiere JSON');
  const body=req.body;
  if(!body||typeof body!=='object'||Array.isArray(body)||
     Object.keys(body).sort().join('|')!=='expectedRevision|snapshot'||
     !Number.isSafeInteger(body.expectedRevision)||body.expectedRevision<1)
   return send(res,400,'Solo actualizaciones de estado previamente inicializado');
  if(JSON.stringify(body).length>2000000)
   return send(res,413,'Paquete demasiado grande');
  // Escritura por rol aislado sin permiso DELETE ni acceso a bases Uki.
  const writerDB=db; // Cuenta Romo de servicio: INSERT/UPDATE sobre su propio estado.
  const saved=await vault.guardarEstadoCifradoRomoQA({
   db:writerDB,identity,expectedRevision:body.expectedRevision,snapshot:body.snapshot
  });
  return res.status(200).json(saved);
 }catch(error){
  const message=String(error?.message||'');
  // No revelar consultas, URL, tokens, datos personales ni secretos.
  if(/recarga antes de guardar|Actualiza antes de guardar/.test(message))
   return send(res,409,'Romo cambió en otro teléfono; vuelve a cargar antes de guardar');
  if(/permiso|autorizad|Este rol/.test(message))
   return send(res,403,'Permiso insuficiente para esta operación');
  if(/cifrad|Paquete|demasiado grande|Sobre/.test(message))
   return send(res,400,'Sobre cifrado Romo inválido');
  return send(res,503,'El servicio de Romo no está disponible');
 }
};
module.exports._internalQA={config};
