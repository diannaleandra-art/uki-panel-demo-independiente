'use strict';
// Ingredientes editables del ARMADO, no del inventario. Sin operaciones de caja.
const {randomUUID}=require('node:crypto');
const {url:dbUrl}=require('../lib/uki-inventario-db-live.cjs');
const ORIGINS=new Set(['https://diannaleandra-art.github.io','https://uki-sushi-pedidos.vercel.app']);
const BRANCHES=new Set(['arica','serena']),CATEGORIES=new Set(['vegetal','proteina','envoltura']);
const SURFACES=new Set(['classic','premium','monthly','handroll','burger','gohan']);
const QA_REF='preparacion/uki-publicacion-unificada-2026-11-07';
const QA_REF_ETAPA2='integracion/uki-promociones-ingredientes-seguros-qa-20261109';
const QA_MENU=/^https:\/\/(?:uki-sushi-pedidos-[a-z0-9-]+-diannaleandra-7046|uki-sushi-carta-prueba(?:-[a-z0-9-]+-diannaleandra-7046)?)\.vercel\.app$/;
const QA_PANEL=/^https:\/\/uki-sushi-inventario-[a-z0-9-]+-diannaleandra-7046\.vercel\.app$/;
const qa=e=>e.VERCEL_ENV==='preview'&&
 (e.VERCEL_GIT_COMMIT_REF===QA_REF||e.VERCEL_GIT_COMMIT_REF===QA_REF_ETAPA2)&&
 e.UKI_INVENTARIO_QA_ENABLED==='true';
const sameQAOrigin=(origin,e)=>qa(e)&&!!e.VERCEL_URL&&origin==='https://'+e.VERCEL_URL;
const enabled=e=>(e.VERCEL_ENV==='production'&&e.UKI_INGREDIENTES_ARMADO_ENABLED==='true')||qa(e);
const allow=(origin,e)=>!origin||ORIGINS.has(origin)||(qa(e)&&(QA_MENU.test(origin)||QA_PANEL.test(origin)||sameQAOrigin(origin,e)));
const error=(res,s,msg)=>res.status(s).json({ok:false,error:msg});
const normalizeName=x=>String(x).normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toLowerCase();
function validateItem(v){
 if(!v||typeof v!=='object'||Array.isArray(v))return null;
 const name=String(v.name||'').trim().replace(/\s+/g,' ');
 const category=String(v.category||''),surcharge=v.surcharge,available=v.available;
 if(name.length<2||name.length>70||!CATEGORIES.has(category)||
    !Number.isSafeInteger(surcharge)||surcharge<0||surcharge>50000||
    typeof available!=='boolean'||!Array.isArray(v.surfaces))return null;
 const surfaces=[...new Set(v.surfaces)];
 const allowedCategory={vegetal:SURFACES,proteina:new Set(['classic','premium','monthly','handroll','burger']),envoltura:new Set(['classic','premium','monthly','handroll'])};
 if(!surfaces.length||surfaces.length>6||surfaces.some(s=>!SURFACES.has(s)||!allowedCategory[category].has(s)))return null;
 // No llamar un ingrediente como opción estructural de armado.
 if(['mixta','sin vegetal','solo proteina','vegetariano','sin nori','sin queso'].includes(normalizeName(name)))return null;
 return {name,category,surcharge,surfaces,available};
}
// Referencias originales aprobadas. No convertir opciones estructurales (Mixta, sin nori) en ingredientes.
// Se admiten ajustes por preparación; no se inventa precio cuando la receta usa beneficios.
const V=['Cebollín','Ciboulette','Palta','Pepino','Pimentón','Tomate','Aceituna amarga','Aceituna sin amargo','Choclo','Cilantro','Cebolla caramelizada','Champiñón','Piña','Palmito'];
const VP=[...V,'Albahaca','Maní','Ralladura de limón','Zanahoria','Frutilla','Pepinillo','Ají verde'];
const P=['Pollo','Kanicama','Berenjena crispy','Cerdo','Camarón','Carne','Salmón','Pulpo'];
const W=['Tempura','Panko','Ciboulette','Sésamo','Merkén','Pepino','Nori','Queso','Palta','Queso maní','Queso ciboulette','Queso sésamo','Queso panko','Jamón serrano','Palta queso','Salmón ahumado','Salmón palta'];
const ORIGINALS={
 vegetal:{classic:V,premium:VP,monthly:V,handroll:V,burger:V,gohan:V.filter(n=>n!=='Palta'),burgerExtraVegetal:V},
 proteina:{classic:P,premium:P.filter(n=>n!=='Berenjena crispy'),monthly:P.filter(n=>n!=='Berenjena crispy'),handroll:P.filter(n=>n!=='Berenjena crispy'),burger:P.filter(n=>n!=='Pulpo'),burgerExtraProtein:P.filter(n=>n!=='Pulpo')},
 envoltura:{classic:W,premium:W.filter(n=>n!=='Pepino'),monthly:W,handroll:['Panko','Tempura']}
};
function originalName(category,scope,name){
 if(!CATEGORIES.has(category)||!Object.hasOwn(ORIGINALS[category],scope))return undefined;
 return ORIGINALS[category][scope].find(n=>normalizeName(n)===normalizeName(name));
}
function validateOriginal(body){
 const category=String(body?.category||''),scope=String(body?.scope||''),name=originalName(category,scope,body?.name||'');
 const version=body?.expected_version;
 if(!name||!Number.isSafeInteger(version)||version<0)return null;
 if(body.action==='original-reset')return {category,scope,name,nameKey:normalizeName(name),version};
 const {surcharge,available}=body;
 if(typeof available!=='boolean'||!Number.isSafeInteger(surcharge)||surcharge<0||surcharge>50000)return null;
 return {category,scope,name,nameKey:normalizeName(name),version,surcharge,available};
}
const extraScope={vegetal:'burgerExtraVegetal',proteina:'burgerExtraProtein'};
const anyOriginal=(cat,name)=>Object.values(ORIGINALS[cat]||{}).some(names=>names.some(n=>normalizeName(n)===normalizeName(name)));
function validateExtra(body){
 const category=String(body?.category||''),scope=Object.hasOwn(extraScope,category)?extraScope[category]:null,name=String(body?.name||'').trim().replace(/\s+/g,' '),version=body?.expected_version;
 if(!scope||name.length<2||name.length>70||/[\x00-\x1f*]/.test(String(body.name))||anyOriginal(category,name)||
   ['mixta','sin vegetal','solo proteina','vegetariano','sin nori','sin queso'].includes(normalizeName(name))||!Number.isSafeInteger(version)||version<0)return null;
 if(body.action==='extra-delete')return version>0?{category,scope,name,nameKey:normalizeName(name),version}:null;
 const {surcharge,available}=body;
 if(!Number.isSafeInteger(surcharge)||surcharge<0||surcharge>50000||typeof available!=='boolean')return null;
 const previous=String(body.previous_name||name).trim();
 if(version>0&&(previous.length<2||previous.length>70||anyOriginal(category,previous)))return null;
 return {category,scope,name,nameKey:normalizeName(name),previousKey:normalizeName(previous),version,surcharge,available};
}
const contextKey=(c,n,scope)=>c+'|'+normalizeName(n)+'|'+scope;
function project(items,overrides){
 // Las filas de usuario existentes conservan su versión y toda preparación no ajustada.
 const active=overrides.filter(x=>x.active),keys=new Set(active.map(x=>contextKey(x.category,x.name,x.scope)));
 const out=items.map(x=>({...x,surfaces:x.surfaces.filter(scope=>!keys.has(contextKey(x.category,x.name,scope)))})).filter(x=>x.surfaces.length);
 for(const x of active)out.push({sku:'original:'+x.category+':'+normalizeName(x.name)+':'+x.scope,category:x.category,name:x.name,surcharge:x.surcharge,surfaces:[x.scope],available:x.available,version:x.version,originalContext:!!originalName(x.category,x.scope,x.name)});
 return out;
}
async function userFromToken(req,e=process.env){
 const raw=String(req.headers?.authorization||'').match(/^Bearer ([A-Za-z0-9_.-]+)$/)?.[1];
 if(!raw||raw.startsWith('UKIDEV1.'))return null;
 const {createRemoteJWKSet,jwtVerify}=await import('jose');
 const jwks=createRemoteJWKSet(new URL('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com'));
 const {payload}=await jwtVerify(raw,jwks,{issuer:'https://securetoken.google.com/uki-panel-f4909',audience:'uki-panel-f4909',algorithms:['RS256']});
 if(payload.firebase?.sign_in_provider!=='google.com')return null;
 const ids=String(e.UKI_INVENTARIO_LIVE_ALLOWED_UIDS||'').split(',').map(x=>x.trim()).filter(Boolean);
 const emails=String(e.UKI_INVENTARIO_LIVE_ALLOWED_EMAILS||'').split(',').map(x=>x.trim().toLowerCase()).filter(Boolean);
 const email=String(payload.email||'').toLowerCase();
 if(!ids.includes(payload.sub)&&!(email&&payload.email_verified===true&&emails.includes(email)))return null;
 return String(payload.sub);
}
async function listing(sql,branch){
 // Una consulta por sucursal. Las filas activas nuevas solo se proyectan al catálogo público.
 const base="SELECT sku,category,name,surcharge,to_jsonb(surfaces) AS surfaces,available,version,NULL::text AS scope,NULL::boolean AS active FROM public.uki_armado_ingredientes_v1 WHERE branch=$1";
 let r,recargosReady=true;
 try{
  r=await sql.query(base+" UNION ALL SELECT NULL::text AS sku,category,name,surcharge,jsonb_build_array(scope) AS surfaces,available,version,scope,active FROM public.uki_armado_recargos_original_v1 WHERE branch=$1 ORDER BY category,name",[branch]);
 }catch(ex){
  // Solo compatibilidad con una instalación anterior a la migración. Errores de permisos,
  // conexión o estructura no se convierten en una lista vacía.
  if(ex?.code!=='42P01')throw ex;
  r=await sql.query(base+" ORDER BY category,name",[branch]);
  recargosReady=false;
 }
 const items=[],overrides=[];
 for(const x of r){
  const data={category:x.category,name:x.name,surcharge:Number(x.surcharge),available:x.available===true,version:Number(x.version)};
  if(x.scope)overrides.push({...data,scope:x.scope,active:x.active===true,customExtra:extraScope[x.category]===x.scope&&!originalName(x.category,x.scope,x.name)});
  else items.push({...data,sku:x.sku,surfaces:x.surfaces});
 }
 return {items,overrides,recargosReady};
}
module.exports=async function(req,res){
 const e=process.env,origin=String(req.headers?.origin||'');
 res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Vary','Origin');
 if(!allow(origin,e))return error(res,403,'Origen no autorizado');
 if(origin)res.setHeader('Access-Control-Allow-Origin',origin);
 res.setHeader('Access-Control-Allow-Methods','GET,POST,OPTIONS');
 res.setHeader('Access-Control-Allow-Headers','Content-Type,Authorization');
 if(req.method==='OPTIONS')return res.status(204).end();
 if(!['GET','POST'].includes(req.method))return error(res,405,'Método no permitido');
 if(!enabled(e))return error(res,503,'Administrador de ingredientes aún no habilitado');
 const branch=String(req.method==='GET'?req.query?.branch||'':req.body?.branch||'');
 if(!BRANCHES.has(branch))return error(res,400,'Sucursal incorrecta');
 const url=dbUrl(e);if(!url)return error(res,503,'Base de carta no disponible');
 let sql;try{sql=require('@neondatabase/serverless').neon(url)}
 catch{return error(res,503,'No se pudo abrir base de datos')}
 try{
  if(req.method==='GET'){
   const data=await listing(sql,branch);
   // Un cliente anterior no conoce los recargos de adicionales ni la regla de beneficio
   // de las referencias originales; impedir cotizar con un cálculo incompatible.
   if(data.overrides.some(x=>x.active)&&String(req.query?.context||'')!=='1')return error(res,409,'Actualiza la carta para consultar los precios vigentes');
   return res.status(200).json({ok:true,branch,items:project(data.items,data.overrides)});
  }
  if(origin!=='https://diannaleandra-art.github.io'&&!(qa(e)&&QA_PANEL.test(origin))&&!sameQAOrigin(origin,e))
   return error(res,403,'Solo administración');
  if(String(req.headers?.['content-type']||'').split(';')[0]!=='application/json')
   return error(res,415,'Se requiere JSON');
  if(!req.body||JSON.stringify(req.body).length>2000)return error(res,400,'Solicitud inválida');
  const uid=await userFromToken(req,e).catch(()=>null);
  if(!uid)return error(res,403,'Solo administración Google autorizada');
  const action=String(req.body.action||'');
  if(action==='listar'){
   const data=await listing(sql,branch);
   return res.status(200).json({ok:true,branch,...data,originals:data.recargosReady?ORIGINALS:null,originalEditorVersion:data.recargosReady?1:0,extraEditorVersion:data.recargosReady?1:0});
  }
  if(['extra-save','extra-delete'].includes(action)){
   const x=validateExtra(req.body);if(!x)return error(res,400,'Revisa el nombre y el recargo; usa el editor original para ingredientes existentes.');
   const data=await listing(sql,branch);
   if(!data.recargosReady)return error(res,503,'Los nuevos recargos aún no están disponibles. Los ingredientes existentes siguen activos.');
   const previous=data.overrides.find(o=>o.customExtra&&o.category===x.category&&normalizeName(o.name)===(x.previousKey||x.nameKey));
   if(x.version===0&&previous?.active)return error(res,409,'Este adicional ya existe. Edita el registro.');
   if(x.version>0&&(!previous||previous.version!==x.version||!previous.active))return error(res,409,'El adicional cambió. Actualiza la lista.');
   if(action==='extra-save'){
    if(data.items.some(o=>o.category===x.category&&normalizeName(o.name)===x.nameKey))return error(res,409,'Este ingrediente ya está creado. Usa otro nombre.');
    const destination=data.overrides.find(o=>o.category===x.category&&o.scope===x.scope&&normalizeName(o.name)===x.nameKey);
    if(destination&&destination!==previous)return error(res,409,'Ya existe un registro con ese nombre.');
    const next=[...data.overrides.filter(o=>o!==previous),{...x,active:true}];
    if(project(data.items,next).length>200)return error(res,400,'La carta alcanzó el límite de opciones de armado');
   }
   let result;
   if(action==='extra-delete')result=await sql.query('UPDATE public.uki_armado_recargos_original_v1 SET active=false,version=version+1,updated_by=$6,updated_at=now() WHERE branch=$1 AND category=$2 AND name_key=$3 AND scope=$4 AND version=$5 AND active=true RETURNING version',[branch,x.category,x.nameKey,x.scope,x.version,uid]);
   else if(x.version===0&&!previous)result=await sql.query('INSERT INTO public.uki_armado_recargos_original_v1(branch,category,name_key,scope,name,surcharge,available,active,version,updated_by) VALUES($1,$2,$3,$4,$5,$6,$7,true,1,$8) ON CONFLICT DO NOTHING RETURNING version',[branch,x.category,x.nameKey,x.scope,x.name,x.surcharge,x.available,uid]);
   else if(x.version===0)result=await sql.query('UPDATE public.uki_armado_recargos_original_v1 SET name=$5,surcharge=$6,available=$7,active=true,version=version+1,updated_by=$9,updated_at=now() WHERE branch=$1 AND category=$2 AND name_key=$3 AND scope=$4 AND version=$8 AND active=false RETURNING version',[branch,x.category,x.nameKey,x.scope,x.name,x.surcharge,x.available,previous.version,uid]);
   else result=await sql.query('UPDATE public.uki_armado_recargos_original_v1 SET name_key=$5,name=$6,surcharge=$7,available=$8,version=version+1,updated_by=$10,updated_at=now() WHERE branch=$1 AND category=$2 AND name_key=$3 AND scope=$4 AND version=$9 AND active=true RETURNING version',[branch,x.category,x.previousKey,x.scope,x.nameKey,x.name,x.surcharge,x.available,x.version,uid]);
   if(!result.length)return error(res,409,'El adicional cambió. Actualiza la lista.');
   return res.status(200).json({ok:true,branch,version:Number(result[0].version)});
  }
  if(action==='original-set'||action==='original-reset'){
   const x=validateOriginal(req.body);if(!x)return error(res,400,'Revisa la preparación, precio o versión del ingrediente original');
   if(action==='original-reset'&&x.version===0)return error(res,400,'No hay un ajuste guardado para restaurar');
   const data=await listing(sql,branch);
   if(!data.recargosReady)return error(res,503,'Los nuevos recargos aún no están disponibles. Los ingredientes existentes siguen activos.');
   if(action==='original-set'){
    const next=[...data.overrides.filter(o=>contextKey(o.category,o.name,o.scope)!==contextKey(x.category,x.name,x.scope)),{...x,active:true}];
    // Los clientes anteriores verifican un máximo de 200 fichas; no permitir saltarse ese límite.
    if(project(data.items,next).length>200)return error(res,400,'Hay demasiadas opciones de armado en esta carta. Retira ajustes antes de agregar otros.');
   }
   let changed;
   const key=[branch,x.category,x.nameKey,x.scope];
   if(action==='original-reset')changed=await sql.query('UPDATE public.uki_armado_recargos_original_v1 SET active=false,version=version+1,updated_by=$6,updated_at=now() WHERE branch=$1 AND category=$2 AND name_key=$3 AND scope=$4 AND version=$5 AND active=true RETURNING version',[...key,x.version,uid]);
   else if(x.version===0)changed=await sql.query('INSERT INTO public.uki_armado_recargos_original_v1(branch,category,name_key,scope,name,surcharge,available,active,version,updated_by) VALUES($1,$2,$3,$4,$5,$6,$7,true,1,$8) ON CONFLICT DO NOTHING RETURNING version',[...key,x.name,x.surcharge,x.available,uid]);
   else changed=await sql.query('UPDATE public.uki_armado_recargos_original_v1 SET surcharge=$5,available=$6,active=true,version=version+1,updated_by=$8,updated_at=now() WHERE branch=$1 AND category=$2 AND name_key=$3 AND scope=$4 AND version=$7 RETURNING version',[...key,x.surcharge,x.available,x.version,uid]);
   if(!changed.length)return error(res,409,'El ajuste cambió en otro equipo. Actualiza la lista.');
   return res.status(200).json({ok:true,branch,version:Number(changed[0].version)});
  }
  if(action==='eliminar'){
   const sku=String(req.body.sku||''),version=req.body.expected_version;
   if(!/^armado:(vegetal|proteina|envoltura):[0-9a-f-]{13}$/i.test(sku)||!Number.isSafeInteger(version)||version<1)return error(res,400,'Actualiza antes de eliminar');
   const changed=await sql.query('DELETE FROM public.uki_armado_ingredientes_v1 WHERE branch=$1 AND sku=$2 AND version=$3 RETURNING sku',[branch,sku,version]);
   if(!changed.length)return error(res,409,'El ingrediente cambió. Actualiza la lista.');
   return res.status(200).json({ok:true,branch,sku});
  }
  // Retirar no borra una preparación antigua ni altera stock/caja.
  // La carta usa available=false para ocultar esta opción, el editor permite restaurarla.
  if(action==='retirar'||action==='restaurar'){
   const sku=String(req.body.sku||''),version=req.body.expected_version;
   if(!/^armado:(vegetal|proteina|envoltura):[0-9a-f-]{13}$/i.test(sku)||!Number.isSafeInteger(version)||version<1)
    return error(res,400,'Actualiza el ingrediente antes de continuar');
   const available=action==='restaurar';
   const changed=await sql.query('UPDATE public.uki_armado_ingredientes_v1 SET available=$4,version=version+1,updated_by=$5,updated_at=now() WHERE branch=$1 AND sku=$2 AND version=$3 AND available IS DISTINCT FROM $4 RETURNING sku,available,version',
    [branch,sku,version,available,uid]);
   if(!changed.length)return error(res,409,'La opción ya cambió. Actualiza la lista.');
   return res.status(200).json({ok:true,branch,sku,available,version:Number(changed[0].version)});
  }
  const item=validateItem(req.body.item);
  if(!item)return error(res,400,'Revisa ingrediente, categoría, recargo y preparaciones');
  if(action==='crear'){
   const current=await listing(sql,branch);
   if(project([...current.items,item],current.overrides).length>200)return error(res,400,'La carta alcanzó el límite de opciones de armado');
   const sku='armado:'+item.category+':'+randomUUID().slice(0,13);
   const r=await sql.query('INSERT INTO public.uki_armado_ingredientes_v1(branch,sku,category,name,surcharge,surfaces,available,updated_by) VALUES($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT DO NOTHING RETURNING sku,version',
    [branch,sku,item.category,item.name,item.surcharge,item.surfaces,item.available,uid]);
   if(!r.length)return error(res,409,'El ingrediente ya existe. Edita el registro existente.');
   return res.status(201).json({ok:true,branch,sku,version:Number(r[0].version)});
  }
  if(action!=='editar')return error(res,400,'Acción no permitida');
  const sku=String(req.body.sku||''),version=req.body.expected_version;
  if(!/^armado:(vegetal|proteina|envoltura):[0-9a-f-]{13}$/i.test(sku)||
     !Number.isSafeInteger(version)||version<1)return error(res,400,'Actualiza antes de editar');
  const current=await listing(sql,branch);
  const next=current.items.map(x=>x.sku===sku?{...x,...item}:x);
  if(project(next,current.overrides).length>200)return error(res,400,'La carta alcanzó el límite de opciones de armado');
  const r=await sql.query('UPDATE public.uki_armado_ingredientes_v1 SET name=$4,category=$5,surcharge=$6,surfaces=$7,available=$8,version=version+1,updated_by=$9,updated_at=now() WHERE branch=$1 AND sku=$2 AND version=$3 RETURNING sku,version',
   [branch,sku,version,item.name,item.category,item.surcharge,item.surfaces,item.available,uid]);
  if(!r.length)return error(res,409,'El ingrediente cambió. Actualiza la lista.');
  return res.status(200).json({ok:true,branch,sku,version:Number(r[0].version)});
 }catch(ex){
  if(ex?.code==='23505')return error(res,409,'Ya existe un ingrediente con ese nombre en la sucursal');
  console.error('Ingredientes de armado',String(ex?.code||ex?.name||'error').slice(0,70));
  return error(res,503,'No se guardó. Los pedidos, caja e inventario permanecen sin cambios');
 }
};
module.exports._test={validateItem,normalizeName,enabled,allow,ORIGINALS,validateOriginal,validateExtra,project};
