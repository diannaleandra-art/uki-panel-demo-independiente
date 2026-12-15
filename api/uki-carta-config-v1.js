'use strict';
const {url:dbUrl}=require('../lib/uki-inventario-db-live.cjs');
const STORES=new Set(['uki:arica','uki:serena','romo:serena']);
const PUBLIC=new Set(['https://diannaleandra-art.github.io','https://uki-sushi-pedidos.vercel.app','https://romos-sushi-serena.vercel.app','https://romos-sushi-panel.vercel.app']);
const SIZES=[24,36,60];
const clock=v=>typeof v==='string'&&/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(v);
function defaults(){return {hours:{weekdayOpen:'12:00',weekdayClose:'23:00',weekendOpen:'12:00',weekendClose:'00:00',summer:true},armados:Object.fromEntries(SIZES.map(n=>[n,{enabled:true,rolls:Array.from({length:n/12},(_,i)=>[['Pollo','Palta','Panko'],['Kanicama','Pepino','Tempura'],['Pollo','Cebollín','Panko']][i%3])}]))};}
function validConfig(c){
 if(!c||typeof c!=='object'||!c.hours||!c.armados)return false;
 const h=c.hours;
 if(!['weekdayOpen','weekdayClose','weekendOpen','weekendClose'].every(k=>clock(h[k]))||h.weekdayOpen===h.weekdayClose||h.weekendOpen===h.weekendClose||typeof h.summer!=='boolean')return false;
 return SIZES.every(n=>{const x=c.armados[n];return x&&typeof x.enabled==='boolean'&&Array.isArray(x.rolls)&&x.rolls.length===n/12&&x.rolls.every(r=>Array.isArray(r)&&r.length===3&&['Pollo','Kanicama'].includes(r[0])&&['Palta','Pepino','Cebollín'].includes(r[1])&&['Panko','Tempura'].includes(r[2]));});
}
function sanitize(c){return {hours:Object.fromEntries(['weekdayOpen','weekdayClose','weekendOpen','weekendClose','summer'].map(k=>[k,c.hours[k]])),armados:Object.fromEntries(SIZES.map(n=>[n,{enabled:c.armados[n].enabled,rolls:c.armados[n].rolls.map(r=>r.slice())}]))};}
function validPicture(mime,text){
 if(!['image/jpeg','image/webp','image/png'].includes(mime)||
    typeof text!=='string'||text.length<50||text.length>350000||
    !/^[A-Za-z0-9+/]+={0,2}$/.test(text)||text.length%4!==0)return false;
 const binary=Buffer.from(text,'base64');
 if(binary.length<100||binary.length>256*1024)return false;
 return mime==='image/jpeg'?binary[0]===255&&binary[1]===216&&binary[2]===255:
   mime==='image/png'?binary.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])):
   binary.toString('ascii',0,4)==='RIFF'&&binary.toString('ascii',8,12)==='WEBP';
}
async function authorize(req,env){
 const token=String(req.headers?.authorization||'').match(/^Bearer ([A-Za-z0-9_.-]+)$/)?.[1];
 if(!token||token.startsWith('UKIDEV1.'))return null;
 const {createRemoteJWKSet,jwtVerify}=await import('jose');
 const jwks=createRemoteJWKSet(new URL('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com'));
 const {payload}=await jwtVerify(token,jwks,{issuer:'https://securetoken.google.com/uki-panel-f4909',audience:'uki-panel-f4909',algorithms:['RS256']});
 if(payload.firebase?.sign_in_provider!=='google.com')return null;
 const ids=String(env.UKI_INVENTARIO_LIVE_ALLOWED_UIDS||'').split(',').map(x=>x.trim()).filter(Boolean);
 const emails=String(env.UKI_INVENTARIO_LIVE_ALLOWED_EMAILS||'').split(',').map(x=>x.trim().toLowerCase()).filter(Boolean);
 const email=String(payload.email||'').toLowerCase();
 if(!ids.includes(payload.sub)&&!(email&&payload.email_verified===true&&emails.includes(email)))return null;
 return String(payload.sub);
}

const fail=(res,n,error)=>res.status(n).json({ok:false,error});
module.exports=async(req,res)=>{
 const origin=String(req.headers?.origin||''),env=process.env;
 res.setHeader('Cache-Control','no-store');res.setHeader('Vary','Origin');res.setHeader('X-Content-Type-Options','nosniff');
 if(PUBLIC.has(origin)){res.setHeader('Access-Control-Allow-Origin',origin);res.setHeader('Access-Control-Allow-Methods','GET,POST,OPTIONS');res.setHeader('Access-Control-Allow-Headers','Content-Type,Authorization');}
 if(req.method==='OPTIONS')return res.status(PUBLIC.has(origin)?204:403).end();
 if(origin&&!PUBLIC.has(origin))return fail(res,403,'Origen no permitido');
 if(!['GET','POST'].includes(req.method))return fail(res,405,'Método no permitido');
 const store=String(req.method==='GET'?req.query?.store:req.body?.store);
 if(!STORES.has(store))return fail(res,400,'Local no válido');
 const url=dbUrl(env);if(env.VERCEL_ENV!=='production'||!url)return fail(res,503,'Configuración no disponible');
 try{
  const sql=require('@neondatabase/serverless').neon(url);
  if(req.method==='GET'){
   const size=Number(req.query?.photo);
   if(SIZES.includes(size)){
    const rows=await sql.query('SELECT mime,data_base64 FROM public.uki_armados_fotos_v1 WHERE store=$1 AND size=$2 AND data_base64 IS NOT NULL',[store,size]);
    if(!rows.length)return fail(res,404,'Foto no encontrada');
    res.setHeader('Content-Type',rows[0].mime);res.setHeader('Cache-Control','public,max-age=60');return res.status(200).end(Buffer.from(rows[0].data_base64,'base64'));
   }
   const [rows,photos]=await Promise.all([sql.query('SELECT config,version FROM public.uki_carta_config_v1 WHERE store=$1',[store]),sql.query('SELECT size,version,(data_base64 IS NOT NULL) AS visible FROM public.uki_armados_fotos_v1 WHERE store=$1',[store])]);
   const row=rows[0];if(row&&!validConfig(row.config))return fail(res,503,'Configuración inválida');
   if(req.query?.manage!=='1'&&req.query?.fresh!=='1')res.setHeader('Cache-Control','public,max-age=10,s-maxage=30,stale-while-revalidate=20');
   return res.status(200).json({ok:true,store,config:row?sanitize(row.config):defaults(),version:Number(row?.version||0),photos:Object.fromEntries(photos.filter(x=>x.visible).map(x=>[x.size,Number(x.version)])),photoVersions:Object.fromEntries(photos.map(x=>[x.size,Number(x.version)]))});
  }
  if(!(origin==='https://diannaleandra-art.github.io'||origin==='https://romos-sushi-panel.vercel.app'&&store==='romo:serena')||!String(req.headers?.['content-type']||'').startsWith('application/json'))return fail(res,403,'Solo administración');
  if(!req.body||JSON.stringify(req.body).length>355000)return fail(res,400,'Solicitud demasiado grande');
  const uid=await authorize(req,env).catch(()=>null);if(!uid)return fail(res,403,'Solo administración autorizada');
  const {action,expected_version:v,size,mime,data_base64,config}=req.body;
  if(!Number.isSafeInteger(v)||v<0)return fail(res,400,'Versión inválida');
  let result;
  if(action==='config'&&validConfig(config)){
   if(v===0)result=await sql.query('INSERT INTO public.uki_carta_config_v1(store,config,version,updated_by) VALUES($1,$2::jsonb,1,$3) ON CONFLICT DO NOTHING RETURNING version',[store,JSON.stringify(sanitize(config)),uid]);
   else result=await sql.query('UPDATE public.uki_carta_config_v1 SET config=$2::jsonb,version=version+1,updated_by=$3,updated_at=now() WHERE store=$1 AND version=$4 RETURNING version',[store,JSON.stringify(sanitize(config)),uid,v]);
  }else if(action==='photo'&&SIZES.includes(size)&&validPicture(mime,data_base64)){
   if(v===0)result=await sql.query('INSERT INTO public.uki_armados_fotos_v1(store,size,mime,data_base64,version,updated_by) VALUES($1,$2,$3,$4,1,$5) ON CONFLICT DO NOTHING RETURNING version',[store,size,mime,data_base64,uid]);
   else result=await sql.query('UPDATE public.uki_armados_fotos_v1 SET mime=$3,data_base64=$4,version=version+1,updated_by=$5,updated_at=now() WHERE store=$1 AND size=$2 AND version=$6 RETURNING version',[store,size,mime,data_base64,uid,v]);
  }else if(action==='resetPhoto'&&SIZES.includes(size)&&v>0){
   result=await sql.query('UPDATE public.uki_armados_fotos_v1 SET mime=NULL,data_base64=NULL,version=version+1,updated_by=$4,updated_at=now() WHERE store=$1 AND size=$2 AND version=$3 RETURNING version',[store,size,v,uid]);
  }else return fail(res,400,'Datos inválidos');
  if(!result.length)return fail(res,409,'La configuración cambió. Actualiza antes de guardar.');
  return res.status(200).json({ok:true,version:Number(result[0].version)});
 }catch(e){console.error('Carta configuración',String(e?.code||e?.name||'error').slice(0,50));return fail(res,503,'No se pudo guardar o consultar.');}
};
module.exports._test={defaults,validConfig,sanitize};

