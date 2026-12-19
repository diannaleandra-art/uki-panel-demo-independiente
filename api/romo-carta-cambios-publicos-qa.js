'use strict';
/**
 * Romo: lectura PUBLICA (precios/disponibilidad, nunca clientes ni auditoría).
 * La carta correcta consultará aquí en la publicación conjunta, no ahora.
 * Solo Preview de Romo y bandera APAGADA por defecto; NO es endpoint Uki.
 */
const {entornoPanelRomoLecturaCatalogo}=require('../lib/romo-entorno-panel.cjs');
const STORE='romo:serena';
const fail=(r,s,e)=>r.status(s).json({ok:false,storeId:STORE,error:e});
const validOrigin=x=>/^https:\/\/[a-z0-9.-]+$/i.test(x)&&!String(x).includes('..');
const QUERY='SELECT store_id,revision,base_sha256,contenido FROM public.romo_carta_ediciones_v1 WHERE store_id=$1';
function leerPreciosActuales(conf){
  if(!conf.database)throw Error('Fuente de ediciones no disponible');
  const sql=require('@neondatabase/serverless').neon(conf.database,conf.usarFirebase?
    {fetchOptions:{signal:AbortSignal.timeout(2300)}}:undefined);
  return sql.query(QUERY,[STORE]);
}
function config(env){
  if(!entornoPanelRomoLecturaCatalogo(env)||
     env.ROMO_CARTA_CAMBIOS_PUBLICOS_QA_ENABLED!=='true')return null;
  const panel=String(env.ROMO_PANEL_ALLOWED_ORIGIN||'');
  // La variable de origen comercial estable ya existe en el proyecto.
  // Si no está la variante antigua, sólo aceptar el dominio público exacto.
  const carta=String(env.ROMO_CARTA_CATALOGO_QA_ORIGIN||
    (env.VERCEL_ENV==='production'&&env.ROMO_CARTA_ALLOWED_ORIGIN==='https://romos-sushi-serena.vercel.app'?env.ROMO_CARTA_ALLOWED_ORIGIN:''));
  const previewOnly=env.VERCEL_ENV==='preview'&&env.VERCEL_GIT_COMMIT_REF==='preview/romo-panel-catalogo-v51-20261219'&&env.ROMO_LECTURA_CATALOGO_PREVIEW_ENABLED==='true';
  const cajaUnica=env.VERCEL_ENV==='production'&&env.ROMO_CAJA_UNICA_UKI==='true'&&
   /^\d{13}$/.test(env.ROMO_CAJA_UNICA_UKI_DESDE_MS||'')&&Date.now()>=Number(env.ROMO_CAJA_UNICA_UKI_DESDE_MS);
  const usarFirebase=!cajaUnica&&env.ROMO_EN_UKI_PRECIOS==='true'&&env.VERCEL_ENV==='production'&&
   panel==='https://romos-sushi-panel.vercel.app'&&carta==='https://romos-sushi-serena.vercel.app';
  const host=String(env.ROMO_PRIVATE_DATABASE_HOST||'').toLowerCase();
  if(!validOrigin(panel)||!validOrigin(carta)||panel===carta)return null;
  const sinFuente=()=>usarFirebase?{panel,carta,database:null,usarFirebase,previewOnly}:null;
  if(!/^[a-z0-9.-]+$/.test(host))return sinFuente();
  let url;
  try{url=new URL(String(env.ROMO_PRIVATE_DATABASE_URL||''));}
  catch{return sinFuente();}
  if(!['postgres:','postgresql:'].includes(url.protocol)||
     url.hostname.toLowerCase()!==host||url.pathname!=='/romos_sushi'||
     url.username!=='romos_app_service'||!url.password||url.hash)return sinFuente();
  for(const k of ['UKI_INVENTARIO_LIVE_DATABASE_URL',
    'UKI_INVENTARIO_QA_DATABASE_URL','UKI_FIN_PRIVATE_DATABASE_URL',
    'UKI_FIN_QA_DATABASE_URL']){
    try{if(new URL(String(env[k]||'')).hostname.toLowerCase()===host)return null}
    catch{}
  }
  return {panel,carta,database:url.toString(),usarFirebase,previewOnly};
}
module.exports=async function romoCartaCambiosPublicosQA(req,res){
  res.setHeader('Cache-Control','no-store, max-age=0');
  res.setHeader('Vary','Origin');
  res.setHeader('X-Content-Type-Options','nosniff');
  const conf=config(process.env);
  if(!conf)return fail(res,503,'Publicación de cambios Romo deshabilitada');
  const origin=String(req.headers?.origin||'');
  // La misma carta pública de Romo tiene dominios oficiales alternativos.
  // Se autoriza solo GET público, sin abrir credenciales, edición ni auditoría.
  const cartaOrigenes=new Set([conf.carta,
   'https://romos-sushi-carta-qa.vercel.app',
   'https://romos-sushi-carta-qa-diannaleandra-7046.vercel.app']);
  if(!cartaOrigenes.has(origin))return fail(res,403,'La solicitud no viene de la carta aprobada de Romo');
  res.setHeader('Access-Control-Allow-Origin',origin);
  res.setHeader('Access-Control-Allow-Methods','GET,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers','Accept');
  if(req.method==='OPTIONS')return res.status(204).end();
  if(req.method!=='GET')return fail(res,405,'Sólo consulta de cambios de Romo');
  try{
    const ctrl=new AbortController(),timer=setTimeout(()=>ctrl.abort(),8000);
    let response;
    try{
      response=await fetch(conf.carta+'/api/romo-catalogo-aprobado-qa',{
        method:'GET',
        headers:{Origin:conf.panel,Accept:'application/json',
        ...await require('../lib/romo-oidc-s2s-qa.cjs').headersOIDCRomoQA(process.env)},
        cache:'no-store',redirect:'error',signal:ctrl.signal
      });
    }finally{clearTimeout(timer);}
    if(!response.ok)throw Error('Fuente Romo no comprobada');
    const base=await response.json();
    // Consulta sin efectos para comprobar los mismos precios aprobados antes de
    // conectar la caja única. No activa recepción ni registra ventas.
    const vista=conf.usarFirebase&&!['verificar-precio-comercial','regalos-disponibilidad'].includes(req.query?.modo)?
      await (await import('../lib/romo-bandeja-uki-precios.mjs')).resolverPreciosRomoEnUki({base,
        leerComercial:async()=>{
          const rows=await leerPreciosActuales(conf);
          // Una fila ausente o ambigua no equivale a un fallo de conexión.
          return Array.isArray(rows)&&rows.length===1?rows[0]:null;
        }}) : await (async()=>{
          const rows=await leerPreciosActuales(conf);
          if(!Array.isArray(rows)||rows.length>1)throw Error('Estado de ediciones no confirmado');
          return (await import('../lib/romo-carta-ediciones-seguras-qa.mjs')).vistaEdicionesRomoQA(base,rows[0]||null);
        })();
    // La referencia de 40 productos sin revisión inicial NO confirma precios.
    // Sólo dueños pueden crear esa revisión usando el endpoint ya existente.
    if(vista.revision<1)
      return fail(res,503,'Carta Romo pendiente de confirmación inicial de dueños');
    const feed=await import('../lib/romo-carta-feed-cotizacion-qa.mjs');
    return res.status(200).json(req.query?.modo==='regalos-disponibilidad'?feed.disponibilidadRegalosRomoQA(base,vista):feed.construirFeedRomoQA(base,vista));
  }catch(e){
    const {diagnosticoFirestoreRomo}=await import('../lib/romo-firestore-rest.mjs');
    console.error('Cambios públicos Romo no confirmados',diagnosticoFirestoreRomo(e));
    return fail(res,503,'No es posible confirmar los precios de Romo');
  }
};
module.exports._internalQA={config};
