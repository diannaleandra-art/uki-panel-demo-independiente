'use strict';
const {url:dbUrl}=require('../lib/uki-inventario-db-live.cjs');
const gifts=require('../lib/uki-regalos-config-panel-v1.cjs');
const STORES=new Set(['uki:arica','uki:serena','romo:serena']);
const PUBLIC=new Set(['https://diannaleandra-art.github.io','https://uki-sushi-pedidos.vercel.app','https://romos-sushi-serena.vercel.app','https://romos-sushi-panel.vercel.app']);
const SIZES=[24,36,60];
// Las fichas originales conservan su identidad, composición y beneficios.
const CUSTOM_SIZES={'uki:arica':[12,24,36,48,60,72,84,96,108],'uki:serena':[12,24,36,48,60,72,84,96,108],'romo:serena':[24,36,48,60,72,84,96]};
const CUSTOM_OPTIONS=[
 ['Pollo','Kanicama','Berenjena crispy','Cerdo','Camarón','Carne','Salmón','Pulpo'],
 ['Palta','Pepino','Cebollín','Ciboulette','Pimentón','Tomate','Choclo','Cilantro','Cebolla caramelizada','Champiñón','Piña','Aceituna amarga'],
 ['Panko','Tempura','Ciboulette','Sésamo','Merkén','Pepino','Nori','Queso','Palta','Queso maní','Queso panko']
];
const customId=v=>typeof v==='string'&&/^a[0-9a-f]{32}$/.test(v);
function validCustom(items,store){
 if(items===undefined)return true; // Compatibilidad con configuraciones previamente guardadas.
 if(!Array.isArray(items)||items.length>20)return false;
 const sizes=CUSTOM_SIZES[store]||CUSTOM_SIZES['uki:arica'];
 const ids=new Set();
 return items.every(x=>{
  if(!x||!customId(x.id)||ids.has(x.id)||!sizes.includes(x.size)||typeof x.name!=='string'||
     x.name.trim().length<2||x.name.length>70||typeof x.enabled!=='boolean'||!Array.isArray(x.rolls)||x.rolls.length!==x.size/12)return false;
  ids.add(x.id);
  return x.rolls.every(r=>Array.isArray(r)&&r.length===3&&r.every((v,j)=>CUSTOM_OPTIONS[j].includes(v)));
 });
}
const clock=v=>typeof v==='string'&&/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(v);
function defaults(){return {hours:{weekdayOpen:'12:00',weekdayClose:'23:00',weekendOpen:'12:00',weekendClose:'00:00',summer:true},armados:Object.fromEntries(SIZES.map(n=>[n,{enabled:true,rolls:Array.from({length:n/12},(_,i)=>[['Pollo','Palta','Panko'],['Kanicama','Pepino','Tempura'],['Pollo','Cebollín','Panko']][i%3])}]))};}
function validConfig(c,store){
 if(!c||typeof c!=='object'||!c.hours||!c.armados)return false;
 const h=c.hours;
 if(!['weekdayOpen','weekdayClose','weekendOpen','weekendClose'].every(k=>clock(h[k]))||h.weekdayOpen===h.weekdayClose||h.weekendOpen===h.weekendClose||typeof h.summer!=='boolean')return false;
 return validCustom(c.customArmados,store)&&SIZES.every(n=>{const x=c.armados[n];return x&&typeof x.enabled==='boolean'&&Array.isArray(x.rolls)&&x.rolls.length===n/12&&x.rolls.every(r=>Array.isArray(r)&&r.length===3&&['Pollo','Kanicama'].includes(r[0])&&['Palta','Pepino','Cebollín'].includes(r[1])&&['Panko','Tempura'].includes(r[2]));});
}
function sanitize(c){return {hours:Object.fromEntries(['weekdayOpen','weekdayClose','weekendOpen','weekendClose','summer'].map(k=>[k,c.hours[k]])),armados:Object.fromEntries(SIZES.map(n=>[n,{enabled:c.armados[n].enabled,rolls:c.armados[n].rolls.map(r=>r.slice())}])),customArmados:(c.customArmados||[]).map(x=>({id:x.id,name:x.name.trim(),size:x.size,enabled:x.enabled,rolls:x.rolls.map(r=>r.slice())}))};}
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
const CATEGORY_KEYS=['armados','classic','handroll','gohan','pizza','premium','burger','entradas','fusion'];
const validCategory=(store,key)=>STORES.has(store)&&CATEGORY_KEYS.includes(key)&&(key!=='pizza'||store==='uki:arica');
const validCategoryPhoto=p=>Number.isSafeInteger(p?.revision)&&p.revision>0&&validPicture(p.mime,p.data_base64);
function categoryPhotos(store,raw){
 return Object.fromEntries(CATEGORY_KEYS.filter(k=>validCategory(store,k)&&validCategoryPhoto(raw?.[k])).map(k=>[k,raw[k]]));
}
function categoryVersions(store,raw){
 return Object.fromEntries(Object.entries(categoryPhotos(store,raw)).map(([k,p])=>[k,p.revision]));
}
// La portada es informativa. No interviene en catálogo, precios, promociones o cobros.
function validBanner(x){
 const text=(v,max,required=false)=>typeof v==='string'&&v.length<=max&&(!required||v.trim().length>=2)&&!/[\u0000-\u001f\u007f]/.test(v);
 return !!x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).every(k=>['visible','eyebrow','title','subtitle','imageMode'].includes(k))&&
  typeof x.visible==='boolean'&&text(x.eyebrow,48)&&text(x.title,90,true)&&text(x.subtitle,155)&&['original','none','custom'].includes(x.imageMode);
}
function bannerPublic(config,version){
 const b=config?.portada;
 if(!validBanner(b))return null;
 const photo=config.portadaPhoto;
 const hasPhoto=b.imageMode==='custom'&&validPicture(photo?.mime,photo?.data_base64);
 return {visible:b.visible,eyebrow:b.eyebrow,title:b.title,subtitle:b.subtitle,imageMode:b.imageMode==='custom'&&!hasPhoto?'none':b.imageMode,photoVersion:hasPhoto?Number(version):0};
}
function bannerPatch(b,photo,previous){
 if(b===null){if(photo!=null)throw Error('Foto no permitida al restaurar');return {portada:null,portadaPhoto:null};}
 if(!validBanner(b))throw Error('Texto o visibilidad de portada inválidos');
 const next={visible:b.visible,eyebrow:b.eyebrow.trim(),title:b.title.trim(),subtitle:b.subtitle.trim(),imageMode:b.imageMode};
 if(b.imageMode!=='custom'){
  if(photo!=null)throw Error('Selecciona una imagen personalizada antes de subirla');
  return {portada:next,portadaPhoto:null};
 }
 const p=photo??previous;
 if(!validPicture(p?.mime,p?.data_base64))throw Error('Elige una fotografía válida para el banner');
 return {portada:next,portadaPhoto:{mime:p.mime,data_base64:p.data_base64}};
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
  // Consulta administrativa independiente; nunca se añade a la carta pública.
  if(req.method==='GET'&&req.query?.regalos==='1'){
   if(!gifts.adminOrigin(origin,store))return fail(res,403,'Solo administración');
   if(!gifts.enabled(env))return fail(res,503,'Edición de regalos aún no habilitada');
   const uid=await authorize(req,env).catch(()=>null);if(!uid)return fail(res,403,'Solo administración autorizada');
   return res.status(200).json({...await gifts.read(sql,store,gifts.productsEnabled(env)),advanced:gifts.advanced(env)});
  }
  if(req.method==='GET'){
   if(req.query?.categoryPhoto!==undefined){
    const key=req.query.categoryPhoto;if(!validCategory(store,key))return fail(res,400,'Categoría no válida');
    const rows=await sql.query("SELECT config->'categoryPhotos'->$2::text AS photo FROM public.uki_carta_config_v1 WHERE store=$1",[store,key]);
    const p=rows[0]?.photo;
    if(!validCategoryPhoto(p)||String(p.revision)!==String(req.query?.v))return fail(res,404,'Foto no encontrada');
    res.setHeader('Content-Type',p.mime);res.setHeader('Cache-Control','public,max-age=60');return res.status(200).end(Buffer.from(p.data_base64,'base64'));
   }
   if(req.query?.bannerPhoto==='1'){
    const rows=await sql.query("SELECT config->'portadaPhoto' AS photo,version FROM public.uki_carta_config_v1 WHERE store=$1",[store]);
    const photo=rows[0]?.photo;
    if(!validPicture(photo?.mime,photo?.data_base64)||String(rows[0]?.version)!==String(req.query?.v))return fail(res,404,'Foto no encontrada');
    res.setHeader('Content-Type',photo.mime);res.setHeader('Cache-Control','public,max-age=60');return res.status(200).end(Buffer.from(photo.data_base64,'base64'));
   }
   const preset=String(req.query?.preset||'');
   if(preset){
    if(!customId(preset))return fail(res,400,'Combinación no válida');
    const rows=await sql.query("SELECT f.mime,f.data_base64 FROM public.uki_armados_fotos_extra_v1 f JOIN public.uki_carta_config_v1 c ON c.store=f.store WHERE f.store=$1 AND f.preset_id=$2 AND f.data_base64 IS NOT NULL AND EXISTS (SELECT 1 FROM jsonb_array_elements(COALESCE(c.config->'customArmados','[]'::jsonb)) x WHERE x->>'id'=f.preset_id)",[store,preset]);
    if(!rows.length)return fail(res,404,'Foto no encontrada');
    res.setHeader('Content-Type',rows[0].mime);res.setHeader('Cache-Control','public,max-age=60');return res.status(200).end(Buffer.from(rows[0].data_base64,'base64'));
   }
   const size=Number(req.query?.photo);
   if(SIZES.includes(size)){
    const rows=await sql.query('SELECT mime,data_base64 FROM public.uki_armados_fotos_v1 WHERE store=$1 AND size=$2 AND data_base64 IS NOT NULL',[store,size]);
    if(!rows.length)return fail(res,404,'Foto no encontrada');
    res.setHeader('Content-Type',rows[0].mime);res.setHeader('Cache-Control','public,max-age=60');return res.status(200).end(Buffer.from(rows[0].data_base64,'base64'));
   }
   const [rows,photos]=await Promise.all([sql.query('SELECT config,version FROM public.uki_carta_config_v1 WHERE store=$1',[store]),sql.query('SELECT size,version,(data_base64 IS NOT NULL) AS visible FROM public.uki_armados_fotos_v1 WHERE store=$1',[store])]);
   const row=rows[0];
   // Los horarios y los armados originales no dependen de las fichas nuevas.
   if(row&&!validConfig({...row.config,customArmados:undefined},store))return fail(res,503,'Configuración inválida');
   const customValid=validCustom(row?.config?.customArmados,store);
   const config=row?sanitize({...row.config,customArmados:customValid?row.config.customArmados:[]}):{...defaults(),customArmados:[]};
   const customIds=new Set(config.customArmados.map(x=>x.id));
   let customPhotos=[],customReady=false;
   if(customValid&&(req.query?.manage==='1'||customIds.size)){
    try{
     customPhotos=(await sql.query("SELECT preset_id,version,(data_base64 IS NOT NULL) AS visible FROM public.uki_armados_fotos_extra_v1 WHERE store=$1",[store])).filter(x=>customIds.has(x.preset_id));
     customReady=true;
    }catch{/* La carta original sigue disponible; el extra usa la foto original y se pausa su editor. */}
   }
   if(req.query?.manage!=='1'&&req.query?.fresh!=='1')res.setHeader('Cache-Control','public,max-age=10,s-maxage=30,stale-while-revalidate=20');
   return res.status(200).json({ok:true,store,config,banner:bannerPublic(row?.config,row?.version),categoryEditorVersion:1,categoryPhotoVersions:categoryVersions(store,row?.config?.categoryPhotos),bannerEditorVersion:env.UKI_PORTADA_EDITOR_ENABLED==='true'?1:0,customEditorVersion:customReady?1:0,customSizes:CUSTOM_SIZES[store],customOptions:CUSTOM_OPTIONS,customPhotos:Object.fromEntries(customPhotos.filter(x=>x.visible).map(x=>[x.preset_id,Number(x.version)])),customPhotoVersions:Object.fromEntries(customPhotos.map(x=>[x.preset_id,Number(x.version)])),version:Number(row?.version||0),photos:Object.fromEntries(photos.filter(x=>x.visible).map(x=>[x.size,Number(x.version)])),photoVersions:Object.fromEntries(photos.map(x=>[x.size,Number(x.version)]))});
  }
  if(!(origin==='https://diannaleandra-art.github.io'||origin==='https://romos-sushi-panel.vercel.app'&&store==='romo:serena')||!String(req.headers?.['content-type']||'').startsWith('application/json'))return fail(res,403,'Solo administración');
  if(!req.body||JSON.stringify(req.body).length>355000)return fail(res,400,'Solicitud demasiado grande');
  const uid=await authorize(req,env).catch(()=>null);if(!uid)return fail(res,403,'Solo administración autorizada');
  const {action,expected_version:v,size,presetId,mime,data_base64,config}=req.body;
  if(!Number.isSafeInteger(v)||v<0)return fail(res,400,'Versión inválida');
  if(action==='giftRules'){
   if(!gifts.enabled(env))return fail(res,503,'Edición de regalos aún no habilitada');
   if(!gifts.adminOrigin(origin,store)||!gifts.validWrite(req.body))return fail(res,400,'Revisa las condiciones, probabilidad y cupos de regalos');
   if(!gifts.advanced(env)&&!gifts.legacyCompatible(req.body.rules))return fail(res,503,'Cambios avanzados aún no habilitados en todas las cartas');
   if(Object.hasOwn(req.body,'products')&&!gifts.productsEnabled(env))return fail(res,503,'Creación de regalos aún no habilitada en todas las cartas');
   const saved=await gifts.save(sql,store,req.body,uid);
   return saved?res.status(200).json(saved):fail(res,409,'Otra persona cambió las reglas. Consulta de nuevo antes de guardar.');
  }
  let result;
  if(action==='config'&&validConfig(config,store)){
   const patch=sanitize(config);
   if(!Object.hasOwn(config,'customArmados')){
    // Una versión antigua del panel puede guardar el horario sin conocer las fichas nuevas.
    delete patch.customArmados;
   }else{
    // Nunca aceptar fichas que dejarían de poder administrarse si falta su tabla de fotos.
    try{await sql.query("SELECT preset_id,version FROM public.uki_armados_fotos_extra_v1 WHERE store=$1 LIMIT 0",[store]);}
    catch{
     // Un panel ya abierto puede reenviar exactamente la lista que recibió, aun sin editarla.
     // Solo se tolera si la versión y el contenido guardado siguen siendo los mismos.
     const [prior]=await sql.query('SELECT config,version FROM public.uki_carta_config_v1 WHERE store=$1',[store]);
     if(Number(prior?.version||0)!==v)return fail(res,409,'La configuración cambió. Actualiza antes de guardar.');
     const actual=prior?.config?.customArmados;
     if(!validCustom(actual,store)||JSON.stringify(sanitize({...defaults(),customArmados:actual}).customArmados)!==JSON.stringify(patch.customArmados))
      return fail(res,503,'Las combinaciones adicionales aún no están disponibles. Actualiza antes de guardarlas.');
     delete patch.customArmados;
    }
   }
   if(v===0)result=await sql.query('INSERT INTO public.uki_carta_config_v1(store,config,version,updated_by) VALUES($1,$2::jsonb,1,$3) ON CONFLICT DO NOTHING RETURNING version',[store,JSON.stringify(patch),uid]);
   else result=await sql.query('UPDATE public.uki_carta_config_v1 SET config=config || $2::jsonb,version=version+1,updated_by=$3,updated_at=now() WHERE store=$1 AND version=$4 RETURNING version',[store,JSON.stringify(patch),uid,v]);
  }else if(action==='categoryPhoto'||action==='resetCategoryPhoto'){
   const key=req.body.categoryKey;
   if(!validCategory(store,key)||action==='categoryPhoto'&&!validPicture(mime,data_base64)||action==='resetCategoryPhoto'&&v===0)return fail(res,400,'Foto o categoría inválida');
   const rows=v>0?await sql.query("SELECT config->'categoryPhotos' AS photos,version FROM public.uki_carta_config_v1 WHERE store=$1",[store]):[];
   if(v>0&&Number(rows[0]?.version)!==v)return fail(res,409,'La configuración cambió. Actualiza antes de guardar.');
   const photos=categoryPhotos(store,rows[0]?.photos);
   if(action==='categoryPhoto')photos[key]={mime,data_base64,revision:v+1};else delete photos[key];
   const patch={categoryPhotos:photos};
   if(v===0)result=await sql.query('INSERT INTO public.uki_carta_config_v1(store,config,version,updated_by) VALUES($1,$2::jsonb,1,$3) ON CONFLICT DO NOTHING RETURNING version',[store,JSON.stringify({...sanitize(defaults()),...patch}),uid]);
   else result=await sql.query('UPDATE public.uki_carta_config_v1 SET config=config || $2::jsonb,version=version+1,updated_by=$3,updated_at=now() WHERE store=$1 AND version=$4 RETURNING version',[store,JSON.stringify(patch),uid,v]);
  }else if(action==='banner'){
   if(env.UKI_PORTADA_EDITOR_ENABLED!=='true')return fail(res,503,'Editor de portada no habilitado');
   // CAS usa la misma versión de la configuración y mantiene toda edición de horarios y armados.
   const rows=v>0?await sql.query("SELECT config->'portadaPhoto' AS photo,version FROM public.uki_carta_config_v1 WHERE store=$1",[store]):[];
   if(v>0&&Number(rows[0]?.version)!==v)return fail(res,409,'La configuración cambió. Actualiza antes de guardar.');
   let patch;
   try{patch=bannerPatch(req.body.banner,req.body.photo,rows[0]?.photo);}catch(e){return fail(res,400,e.message);}
   if(v===0)result=await sql.query('INSERT INTO public.uki_carta_config_v1(store,config,version,updated_by) VALUES($1,$2::jsonb,1,$3) ON CONFLICT DO NOTHING RETURNING version',[store,JSON.stringify({...sanitize(defaults()),...patch}),uid]);
   else result=await sql.query('UPDATE public.uki_carta_config_v1 SET config=config || $2::jsonb,version=version+1,updated_by=$3,updated_at=now() WHERE store=$1 AND version=$4 RETURNING version',[store,JSON.stringify(patch),uid,v]);
  }else if(action==='photo'&&SIZES.includes(size)&&validPicture(mime,data_base64)){
   if(v===0)result=await sql.query('INSERT INTO public.uki_armados_fotos_v1(store,size,mime,data_base64,version,updated_by) VALUES($1,$2,$3,$4,1,$5) ON CONFLICT DO NOTHING RETURNING version',[store,size,mime,data_base64,uid]);
   else result=await sql.query('UPDATE public.uki_armados_fotos_v1 SET mime=$3,data_base64=$4,version=version+1,updated_by=$5,updated_at=now() WHERE store=$1 AND size=$2 AND version=$6 RETURNING version',[store,size,mime,data_base64,uid,v]);
  }else if(action==='resetPhoto'&&SIZES.includes(size)&&v>0){
   result=await sql.query('UPDATE public.uki_armados_fotos_v1 SET mime=NULL,data_base64=NULL,version=version+1,updated_by=$4,updated_at=now() WHERE store=$1 AND size=$2 AND version=$3 RETURNING version',[store,size,v,uid]);
  }else if((action==='customPhoto'||action==='resetCustomPhoto')&&customId(presetId)){
   if(action==='customPhoto'&&!validPicture(mime,data_base64)||action==='resetCustomPhoto'&&v===0)return fail(res,400,'Foto inválida');
   // La ficha debe existir en la carta elegida tanto al consultar como al escribir.
   const exists="EXISTS (SELECT 1 FROM public.uki_carta_config_v1 c CROSS JOIN LATERAL jsonb_array_elements(COALESCE(c.config->'customArmados','[]'::jsonb)) x WHERE c.store=$1 AND x->>'id'=$2)";
   if(action==='customPhoto'&&v===0)result=await sql.query('INSERT INTO public.uki_armados_fotos_extra_v1(store,preset_id,mime,data_base64,version,updated_by) SELECT $1,$2,$3,$4,1,$5 WHERE '+exists+' ON CONFLICT DO NOTHING RETURNING version',[store,presetId,mime,data_base64,uid]);
   else if(action==='customPhoto')result=await sql.query('UPDATE public.uki_armados_fotos_extra_v1 SET mime=$3,data_base64=$4,version=version+1,updated_by=$5,updated_at=now() WHERE store=$1 AND preset_id=$2 AND version=$6 AND '+exists+' RETURNING version',[store,presetId,mime,data_base64,uid,v]);
   else result=await sql.query('UPDATE public.uki_armados_fotos_extra_v1 SET mime=NULL,data_base64=NULL,version=version+1,updated_by=$4,updated_at=now() WHERE store=$1 AND preset_id=$2 AND version=$3 AND '+exists+' RETURNING version',[store,presetId,v,uid]);
  }else return fail(res,400,'Datos inválidos');
  if(!result.length)return fail(res,409,'La configuración cambió. Actualiza antes de guardar.');
  return res.status(200).json({ok:true,version:Number(result[0].version)});
 }catch(e){console.error('Carta configuración',String(e?.code||e?.name||'error').slice(0,50));return fail(res,503,'No se pudo guardar o consultar.');}
};
module.exports._test={validCategory,categoryVersions,categoryPhotos,defaults,validConfig,sanitize,validBanner,bannerPublic,bannerPatch,validCustom,CUSTOM_SIZES,CUSTOM_OPTIONS};

