'use strict';
// Administración de Carta y precios (nunca inventario, caja ni pedidos).
const {randomUUID}=require('node:crypto');
const {url:dbUrl}=require('../lib/uki-inventario-db-live.cjs');
const {baseItems}=require('../lib/uki-catalogo-v1.cjs');
const {nombreCategoria,claveCategoria,descuentoValido,categoriaValida,mostrarDescuento}=require('../lib/uki-categorias-descuentos-v1.cjs');
const BRANCHES=new Set(['arica','serena']);
const ALLOWED=new Set(['https://diannaleandra-art.github.io','https://uki-sushi-pedidos.vercel.app']);
const QA_REF='feature/uki-disponibilidad-manual-live-2026-11-06';
const QA_REF_ETAPA2='integracion/uki-promociones-ingredientes-seguros-qa-20261109';
const QA_REF_TIPOS='qa/uki-promos-tipos-producto-20261110';
const QA_REF_CATALOGO='ui/uki-carta-promociones-categorias-descuentos-qa-20261111';
const QA_MENU='https://uki-sushi-pedidos-git-feature-uki-dis-eb0d72-diannaleandra-7046.vercel.app';
const QA_PANEL='https://uki-sushi-inventario-git-feature-uki-34d457-diannaleandra-7046.vercel.app';
const QA_PANEL_CATEGORIAS='https://uki-sushi-inventario-git-ui-uki-carta-5531d1-diannaleandra-7046.vercel.app';
const qa=env=>env.VERCEL_ENV==='preview'&&(env.VERCEL_GIT_COMMIT_REF===QA_REF||(env.VERCEL_GIT_COMMIT_REF===QA_REF_ETAPA2||env.VERCEL_GIT_COMMIT_REF===QA_REF_TIPOS||env.VERCEL_GIT_COMMIT_REF===QA_REF_CATALOGO))&&env.UKI_INVENTARIO_QA_ENABLED==='true';
const qaOrigin=(origin,env=process.env)=>qa(env)&&!!env.VERCEL_URL&&origin==='https://'+env.VERCEL_URL;
// Esta publicación requiere migración aditiva y carta compatible.
// APAGADO por defecto: el servidor conserva EXACTAMENTE la conducta previa.
const promocionesHabilitadas=(env=process.env)=>
 env.UKI_PROMOS_VISIBILIDAD_ENABLED==='true'&&
 env.UKI_INGREDIENTES_ARMADO_ENABLED==='true'&&
 (env.VERCEL_ENV==='production'&&env.UKI_INVENTARIO_LIVE_ENABLED==='true'||qa(env));
// Control de activación: nunca usa categorías ni descuentos si no está lista la base y la carta.
const categoriasDescuentosHabilitados=(env=process.env)=>
 env.UKI_CATEGORIAS_DESCUENTOS_ENABLED==='true'&&
 (env.VERCEL_ENV==='production'&&env.UKI_INVENTARIO_LIVE_ENABLED==='true'||qa(env));
const adicionalesHabilitados=(env=process.env)=>promocionesHabilitadas(env)&&categoriasDescuentosHabilitados(env)&&env.UKI_ADICIONALES_PRODUCTOS_ENABLED==='true';
// El interruptor no garantiza que la migración esté instalada. Solo lectura;
// si falta la restricción o el índice válido, se conserva el catálogo vigente.
async function adicionalesListos(sql,env=process.env){
 if(!adicionalesHabilitados(env))return false;
 try{
  const rows=await sql.query(`SELECT
   EXISTS(SELECT 1 FROM pg_catalog.pg_constraint
     WHERE conrelid=to_regclass('public.uki_carta_productos_custom_v1')
       AND conname='uki_carta_productos_custom_v1_tipos_adicionales_v4' AND contype='c' AND convalidated)
   AND EXISTS(SELECT 1 FROM pg_catalog.pg_index
     WHERE indrelid=to_regclass('public.uki_carta_productos_custom_v1')
       AND indexrelid=to_regclass('public.uki_carta_adicionales_nombre_uq_v4')
       AND indisunique AND indisvalid AND indisready) AS ready`,[]);
  return rows[0]?.ready===true;
 }catch{return false;}
}

// Nombres comerciales independientes del SKU y de las recetas, apagados hasta
// publicar el panel, la carta y el cotizador con la misma configuración.
const textosHabilitados=(env=process.env)=>promocionesHabilitadas(env)&&env.UKI_TEXTOS_ORIGINALES_ENABLED==='true';
const tiposTexto=new Set(['dish','pizza','monthly','topping']);
const textoEditable=i=>!!i&&!i.custom&&tiposTexto.has(i.kind);
const textoValido=(x,min,max)=>typeof x==='string'&&x.trim().length>=min&&x.trim().length<=max&&!/[\u0000-\u001f*]/.test(x);
async function textosOriginales(sql,branch,enabled=textosHabilitados()){
 if(!enabled)return {ready:false,rows:[]};
 try{return {ready:true,rows:await sql.query('SELECT sku,name,description,active,version FROM public.uki_carta_textos_originales_v1 WHERE branch=$1',[branch])};}
 catch(ex){if(ex?.code==='42P01')return {ready:false,rows:[]};throw ex;}
}
function aplicarTextosOriginales(items,{ready,rows}){
 const map=new Map(rows.map(x=>[x.sku,x]));
 return items.map(i=>{
  if(!textoEditable(i))return i;
  const row=map.get(i.sku),version=Number(row?.version||0);
  const valid=!!row&&row.active===true&&textoValido(row.name,2,90)&&textoValido(row.description,0,500)&&Number.isSafeInteger(version)&&version>0;
  return {...i,baseName:i.name,baseDescription:i.description,textoEditable:ready,textoVersion:version,textoOriginal:valid,
   ...(valid?{name:row.name,...(i.kind!=='topping'?{description:row.description}:{})}:{})};
 });
}
async function guardarTextoOriginal(sql,branch,entry,body,uid){
 const version=body.expected_text_version;
 if(!entry.textoEditable||!Number.isSafeInteger(version)||version<0||version!==entry.textoVersion)return {status:409,error:'Actualiza la lista antes de editar el texto.'};
 if(body.action==='restaurar-texto-original'){
  if(!entry.textoOriginal||version<1)return {status:409,error:'No hay texto personalizado para restaurar.'};
  const rows=await sql.query('UPDATE public.uki_carta_textos_originales_v1 SET active=false,version=version+1,updated_by=$4,updated_at=now() WHERE branch=$1 AND sku=$2 AND version=$3 AND active=true RETURNING sku,version',[branch,entry.sku,version,uid]);
  return rows.length?{status:200,item:rows[0]}:{status:409,error:'El texto cambió en otro dispositivo.'};
 }
 const description=entry.kind==='topping'?'':body.description;
 if(!textoValido(body.name,2,90)||!textoValido(description,0,500))return {status:400,error:'Revisa el nombre y la descripción.'};
 if(entry.kind==='monthly'&&entry.config?.size&&desajustePiezasPromo({name:body.name,promoType:'sushi',rollCount:entry.config.rollCount,piecesPerRoll:entry.config.piecesPerRoll||entry.config.size/entry.config.rollCount}))return {status:400,error:'Las piezas del nombre no coinciden con el armado original.'};
 const rows=await sql.query(`INSERT INTO public.uki_carta_textos_originales_v1(branch,sku,name,description,active,version,updated_by)
 SELECT $1,$2,$3,$4,true,1,$6 WHERE $5=0 OR EXISTS(SELECT 1 FROM public.uki_carta_textos_originales_v1 WHERE branch=$1 AND sku=$2 AND version=$5)
 ON CONFLICT(branch,sku) DO UPDATE SET name=$3,description=$4,active=true,version=public.uki_carta_textos_originales_v1.version+1,updated_by=$6,updated_at=now()
 WHERE public.uki_carta_textos_originales_v1.version=$5 RETURNING sku,version`,[branch,entry.sku,body.name.trim(),description.trim(),version,uid]);
 return rows.length?{status:200,item:rows[0]}:{status:409,error:'El texto cambió en otro dispositivo.'};
}

const armadoOriginalHabilitado=(env=process.env)=>promocionesHabilitadas(env)&&env.UKI_ARMADO_PROMOS_ORIGINALES_ENABLED==='true';
async function aplicarArmadosOriginales(sql,branch,items){
 if(!armadoOriginalHabilitado())return items;
 const {isOriginalPromo,leerArmadoOriginal}=require('../lib/uki-promo-armado-original-v1.cjs');
 let rows;
 try{rows=await sql.query('SELECT sku,data,active,version FROM public.uki_carta_armado_original_v1 WHERE branch=$1',[branch]);}
 catch(e){if(e?.code==='42P01')return items;throw e;}
 const map=new Map();
 for(const r of rows){const row=leerArmadoOriginal(r,branch);if(!row)throw Error('Configuración de armado no válida');map.set(row.sku,row);}
 return items.map(i=>{
  if(i.custom||i.kind!=='monthly'||!isOriginalPromo(i.sku)||!i.config?.size)return i;
  const row=map.get(i.sku),base={...i,baseName:i.baseName??i.name,baseDescription:i.baseDescription??i.description,armadoEditable:true,armadoVersion:row?.version||0,armadoRef:row?.ref||'',armadoOriginal:row?.active===true,textoEditable:false};
  if(!row?.active)return base;
  const {name,description,...config}=row.data;
  return {...base,name,description,textoOriginal:true,config:{...i.config,...config,promoType:'sushi',customizable:true}};
 });
}
async function guardarArmadoOriginal(sql,branch,entry,body,uid){
 const {validarArmadoOriginal}=require('../lib/uki-promo-armado-original-v1.cjs');
 const version=body.expected_armado_version;
 if(!entry.armadoEditable||!Number.isSafeInteger(version)||version<0||version!==entry.armadoVersion)return {status:409,error:'Actualiza la promoción antes de guardar.'};
 if(body.fotoRevisada!==true)return {status:400,error:'Revisa que la foto y el banner correspondan al armado.'};
 if(body.action==='restaurar-armado-original'){
  if(!entry.armadoOriginal||version<1)return {status:409,error:'No hay armado personalizado para restaurar.'};
  const rows=await sql.query('UPDATE public.uki_carta_armado_original_v1 SET active=false,version=version+1,updated_by=$4,updated_at=now() WHERE branch=$1 AND sku=$2 AND version=$3 AND active=true RETURNING sku,version',[branch,entry.sku,version,uid]);
  return rows.length?{status:200,item:rows[0]}:{status:409,error:'El armado cambió en otro dispositivo.'};
 }
 const data=validarArmadoOriginal(body.item);
 if(!data)return {status:400,error:'Revisa las cantidades del título, armado, descripción y medios de pago.'};
 const params=[branch,entry.sku,JSON.stringify(data),version,uid];
 const rows=version===0?
  await sql.query('INSERT INTO public.uki_carta_armado_original_v1(branch,sku,data,active,version,updated_by) VALUES($1,$2,$3::jsonb,true,1,$4) ON CONFLICT(branch,sku) DO NOTHING RETURNING sku,version',[branch,entry.sku,params[2],uid]):
  await sql.query('UPDATE public.uki_carta_armado_original_v1 SET data=$3::jsonb,active=true,version=version+1,updated_by=$5,updated_at=now() WHERE branch=$1 AND sku=$2 AND version=$4 RETURNING sku,version',params);
 return rows.length?{status:200,item:rows[0]}:{status:409,error:'El armado cambió en otro dispositivo.'};
}

const qaMenuAllowed=(origin,env=process.env)=>qa(env)&&
 /^https:\/\/uki-sushi-pedidos-[a-z0-9-]+-diannaleandra-7046\.vercel\.app$/.test(origin);
const originAllowed=(origin,env=process.env)=>ALLOWED.has(origin)||
 (qa(env)&&(qaMenuAllowed(origin,env)||origin===QA_PANEL||
  (env.VERCEL_GIT_COMMIT_REF===QA_REF_CATALOGO&&origin===QA_PANEL_CATEGORIAS)))||qaOrigin(origin,env);
const fail=(res,status,error)=>res.status(status).json({ok:false,error});
async function authorized(req,env=process.env){
 const token=String(req.headers?.authorization||'').match(/^Bearer ([A-Za-z0-9_.-]+)$/)?.[1];
 if(!token||token.startsWith('UKIDEV1.'))return null;
 const {createRemoteJWKSet,jwtVerify}=await import('jose');
 const jwks=createRemoteJWKSet(new URL('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com'));
 const {payload}=await jwtVerify(token,jwks,{issuer:'https://securetoken.google.com/uki-panel-f4909',audience:'uki-panel-f4909',algorithms:['RS256']});
 if(payload.firebase?.sign_in_provider!=='google.com')return null;
 const emails=String(env.UKI_INVENTARIO_LIVE_ALLOWED_EMAILS||'').split(',').map(x=>x.trim().toLowerCase());
 const ids=String(env.UKI_INVENTARIO_LIVE_ALLOWED_UIDS||'').split(',').map(x=>x.trim());
 if(!ids.includes(payload.sub)&&!(payload.email_verified===true&&emails.includes(String(payload.email||'').toLowerCase())))return null;
 return {uid:String(payload.sub)};
}
// Estado legible para la dueña: un borrador nunca publicado no es lo mismo
// que una promoción retirada después de haberse ofrecido a clientes.
function estadoPromocion(visible,primeraPublicacion){
 return visible===true?'Publicada':primeraPublicacion?'Retirada':'Borrador';
}
function goodPrice(x){return Number.isSafeInteger(x)&&x>=1&&x<=1000000;}
function goodText(value,max=100){return typeof value==='string'&&value.trim().length>=2&&value.trim().length<=max;}
function getSKU(kind,name){return kind+':'+String(name).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,62)+'-'+randomUUID().slice(0,8);}
function validNew(input,branch){
 if(!input||typeof input!=='object'||Array.isArray(input))return null;
 const kind=['pizza','dish','extra','topping'].includes(input.kind)?input.kind:null;
 const groups={pizza:'pizzas',dish:'entradas',extra:'salsas',topping:'fusion'};
 if(!kind||kind==='pizza'&&branch!=='arica'||input.group!==groups[kind])return null;
 if(!goodText(input.name)||!goodPrice(input.price)||typeof input.description!=='string'||input.description.length>500)return null;
 if(['extra','topping'].includes(kind)&&!nombreAdicionalValido(input.name))return null;
 return {kind,group:input.group,name:input.name.trim(),description:input.description.trim(),price:input.price};
}
const slugNombre=x=>String(x??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,70);
function nombreAdicionalValido(name){return goodText(name,70)&&!/[\r\n\u0000-\u001f*]/.test(name)&&!!slugNombre(name)&&!['__proto__','constructor','prototype','toString','valueOf','hasOwnProperty'].includes(name.trim());}
function nombreAdicionalDuplicado(items,kind,name,sku=''){const normalized=slugNombre(name);return items.some(x=>x.kind===kind&&x.sku!==sku&&(slugNombre(x.name)===normalized||(kind==='extra'&&!x.custom&&slugNombre(x.name.replace(/ adicional$/i,''))===normalized)));}
function desajustePiezasPromo(p){
 if(p?.promoType!=='sushi')return false;
 const m=String(p.name||'').match(/\b(\d{1,3})\s*(?:piezas|pzas)\b/i),size=Number(p.rollCount)*Number(p.piecesPerRoll);
 return !!m&&Number.isSafeInteger(size)&&size!==Number(m[1]);
}
function validPromo(input){
 if(!input||typeof input!=='object'||Array.isArray(input)||!goodText(input.name)||
   !goodPrice(input.price)||typeof input.description!=='string'||input.description.length>500)return null;
 // La promoción no tiene por qué contener rolls: pizza, gohan y combo son tipos distintos.
 const promoType=input.promoType||'sushi',customizable=input.customizable!==false;
 if(!['sushi','gohan','pizza','combo'].includes(promoType))return null;
 const isSushi=promoType==='sushi';
 // Los productos no-sushi aún no se exponen como armables hasta validar su
 // constructor de pedidos, precios y QR. No ofrecer una personalización falsa.
 if(!isSushi&&(customizable||input.description.trim().length<2))return null;
 const count=isSushi?Number(input.rollCount):0,per=isSushi?Number(input.piecesPerRoll):12,
  sauce=Number(input.sauceCount??0),korokes=isSushi?Number(input.korokes):0;
 if((isSushi&&(!Number.isSafeInteger(count)||count<1||count>20||![10,12].includes(per)))||
   !Number.isSafeInteger(sauce)||sauce<0||sauce>(isSushi?20:1)||!Number.isSafeInteger(korokes)||korokes<0||korokes>30)
   return null;
 const allowed=new Set(['efectivo','transferencia','debito','credito','edenred']);
 const payments=Array.isArray(input.payments)?[...new Set(input.payments)]:[];
 if(payments.length<1||payments.length>5||payments.some(v=>!allowed.has(v))||!payments.some(v=>v!=='credito'))return null;
 return {name:input.name.trim(),description:input.description.trim(),price:input.price,
  rollCount:count,piecesPerRoll:per,sauceCount:sauce,korokes,payments,
  promoType,customizable:isSushi?true:false};
}
async function listing(sql,branch,conPromos=promocionesHabilitadas()){
 const [base,overrides,custom,promos,vis]=await Promise.all([
  baseItems(branch),
  sql.query("SELECT sku,price,available,version FROM public.uki_carta_items_v1 WHERE branch=$1 AND kind<>'ingredient'",[branch]),
  sql.query("SELECT sku,kind,group_key,name,description,price,available,version FROM public.uki_carta_productos_custom_v1 WHERE branch=$1 ORDER BY group_key,name",[branch]),
  conPromos?sql.query("SELECT sku,name,description,price,available,visible,published_at,version,roll_count,pieces_per_roll,size,sauce_count,korokes,payments,promo_type,customizable FROM public.uki_carta_promos_custom_v1 WHERE branch=$1 ORDER BY name",[branch]):Promise.resolve([]),
  conPromos?sql.query("SELECT sku,visible,version FROM public.uki_carta_visibilidad_v1 WHERE branch=$1",[branch]):Promise.resolve([])
 ]);
 const map=new Map(overrides.map(o=>[String(o.sku),o]));
 const visMap=new Map(vis.map(v=>[String(v.sku),v]));
 const visibility=sku=>({visible:visMap.get(sku)?.visible!==false,
   visibilityVersion:Number(visMap.get(sku)?.version||0)});
 const normal=base.filter(i=>i.kind!=='ingredient').map(i=>{
  const o=map.get(i.sku);return {sku:i.sku,kind:i.kind,group:i.group_key,name:i.name,description:i.description||'',
   price:o&&o.price!==null?Number(o.price):i.price,available:o?o.available===true:true,version:o?Number(o.version):0,custom:false,
   ...visibility(i.sku),...(i.kind==='monthly'&&i.config?{config:i.config}:{})};
 });
 const all=[...normal,...custom.map(x=>({sku:x.sku,kind:x.kind,group:x.group_key,name:x.name,
  description:x.description,price:Number(x.price),available:x.available===true,version:Number(x.version),custom:true,
  ...visibility(x.sku)})),...promos.map(x=>({sku:x.sku,kind:'monthly',group:'promos',name:x.name,
   description:x.description,price:Number(x.price),available:x.available===true,
   visible:x.visible===true,visibilityVersion:Number(x.version),version:Number(x.version),custom:true,
   estadoPublicacion:estadoPromocion(x.visible,x.published_at),
   config:{rollCount:Number(x.roll_count),piecesPerRoll:Number(x.pieces_per_roll),size:Number(x.size),
    sauceCount:Number(x.sauce_count),korokes:Number(x.korokes),payments:x.payments,
    promoType:x.promo_type||'sushi',customizable:x.customizable===true}}))];
 const items=textosHabilitados()?aplicarTextosOriginales(all,await textosOriginales(sql,branch)):all;
 return aplicarArmadosOriginales(sql,branch,items);
}
// Metadatos aparte: ninguna categoría toca el tipo o armado del producto.
async function listarConMetadatos(sql,branch,publico=false,activo=categoriasDescuentosHabilitados()){
 const items=await listing(sql,branch);
 if(!activo)return {items,categorias:[],categoriasDescuentosHabilitados:false};
 const [cats,assigns,discounts]=await Promise.all([
  sql.query('SELECT slug,nombre FROM public.uki_carta_categorias_personalizadas_v1 WHERE branch=$1 ORDER BY nombre',[branch]),
  sql.query('SELECT sku,category_slug FROM public.uki_carta_producto_categoria_v1 WHERE branch=$1',[branch]),
  sql.query('SELECT sku,discount_percent,version FROM public.uki_carta_descuentos_v1 WHERE branch=$1',[branch])
 ]);
 const names=new Map(cats.map(r=>[String(r.slug),String(r.nombre)]));
 const categories=new Map(assigns.map(r=>[String(r.sku),String(r.category_slug)]));
 const offers=new Map(discounts.map(r=>[String(r.sku),r]));
 const mapped=items.map(i=>{
  const slug=categories.get(String(i.sku))||'';
  const offer=offers.get(String(i.sku));
  const changed=mostrarDescuento(i,offer);
  return {...i,
   // Administración edita el precio ORIGINAL. La carta pública recibe el final.
   ...(publico?{price:changed.precioFinal||i.price}:{}),
   precioOriginal:Number(i.price),precioFinal:changed.precioFinal||Number(i.price),
   descuentoPorcentaje:changed.descuentoPorcentaje||0,
   descuentoVersion:Number(offer?.version||0),
   categoriaSlug:slug,categoriaNombre:names.get(slug)||''};
 });
 return {items:mapped,categorias:cats,categoriasDescuentosHabilitados:true};
}
async function guardarCategoria(sql,branch,name,user){
 const nombre=nombreCategoria(name),slug=claveCategoria(nombre);
 if(!nombre||!categoriaValida(slug))return null;
 const list=await sql.query('SELECT COUNT(*)::integer AS n FROM public.uki_carta_categorias_personalizadas_v1 WHERE branch=$1',[branch]);
 if(Number(list[0]?.n||0)>=50)return {error:'Máximo 50 categorías por sucursal'};
 const rows=await sql.query('INSERT INTO public.uki_carta_categorias_personalizadas_v1(branch,slug,nombre,updated_by) VALUES($1,$2,$3,$4) ON CONFLICT(branch,slug) DO UPDATE SET nombre=excluded.nombre,updated_by=excluded.updated_by,updated_at=NOW() RETURNING slug,nombre',[branch,slug,nombre,user.uid]);
 return rows[0]||null;
}
// Renombrar conserva el identificador estable y las asignaciones.
async function renombrarCategoria(sql,branch,slug,nombre,user){
 const valido=nombreCategoria(nombre);
 if(!categoriaValida(slug)||!valido)return null;
 const rows=await sql.query(
  `UPDATE public.uki_carta_categorias_personalizadas_v1 c
   SET nombre=$3,updated_by=$4,updated_at=NOW()
   WHERE c.branch=$1 AND c.slug=$2
    AND NOT EXISTS(SELECT 1 FROM public.uki_carta_categorias_personalizadas_v1 otra
     WHERE otra.branch=$1 AND otra.slug<>$2 AND lower(otra.nombre)=lower($3))
   RETURNING slug,nombre`,
  [branch,slug,valido,user.uid]);
 return rows[0]||null;
}
// Borrar categoría desvincula sus productos, sin borrarlos.
async function eliminarCategoria(sql,branch,slug){
 if(!categoriaValida(slug))return null;
 const rows=await sql.query(
  `WITH enlaces_quitados AS (
    DELETE FROM public.uki_carta_producto_categoria_v1
     WHERE branch=$1 AND category_slug=$2 RETURNING sku
   ), categoria_borrada AS (
    DELETE FROM public.uki_carta_categorias_personalizadas_v1
     WHERE branch=$1 AND slug=$2
      AND (SELECT COUNT(*) FROM enlaces_quitados)>=0
     RETURNING slug
   )
   SELECT slug, (SELECT COUNT(*)::integer FROM enlaces_quitados) AS productos_desvinculados
   FROM categoria_borrada`,[branch,slug]);
 return rows[0]||null;
}
// El borrado definitivo requiere un producto propio y antes retirado.
function eliminable(item,adicionales=adicionalesHabilitados()){
 return Boolean(item&&item.custom===true&&item.visible===false&&
  (['pizza','dish','monthly'].includes(item.kind)||(adicionales&&['extra','topping'].includes(item.kind))));
}
// Producto y metadatos se borran en UNA sentencia atómica; no toca ventas,
// pedidos, timbres, caja, inventario o cierres.
async function eliminarCustom(sql,branch,item,expectedVersion,expectedVisibilityVersion){
 const esPromo=item.kind==='monthly';
 const tabla=esPromo?'public.uki_carta_promos_custom_v1':'public.uki_carta_productos_custom_v1';
 // Bloquear la retirada vigente antes de borrar: si otro administrador
 // restaura el producto primero, se rechaza el borrado con la versión vieja.
 const lock=esPromo?'':`vis_retirada AS MATERIALIZED (
  SELECT sku FROM public.uki_carta_visibilidad_v1
  WHERE branch=$1 AND sku=$2 AND visible=FALSE AND version=$4 FOR UPDATE
 ), `;
 const guard=esPromo?'visible=FALSE':'EXISTS (SELECT 1 FROM vis_retirada)';
 const query=`WITH ${lock}eliminado AS (
  DELETE FROM ${tabla}
  WHERE branch=$1 AND sku=$2 AND version=$3 AND ${guard}
  RETURNING sku
 ), sin_categoria AS (
  DELETE FROM public.uki_carta_producto_categoria_v1
  WHERE branch=$1 AND sku IN (SELECT sku FROM eliminado) RETURNING sku
 ), sin_descuento AS (
  DELETE FROM public.uki_carta_descuentos_v1
  WHERE branch=$1 AND sku IN (SELECT sku FROM eliminado) RETURNING sku
 ), sin_foto AS (
  DELETE FROM public.uki_carta_fotos_v1
  WHERE branch=$1 AND sku IN (SELECT sku FROM eliminado) RETURNING sku
 ), sin_visibilidad AS (
  DELETE FROM public.uki_carta_visibilidad_v1
  WHERE branch=$1 AND sku IN (SELECT sku FROM eliminado) RETURNING sku
 )
 SELECT sku FROM eliminado`;
 return sql.query(query,esPromo?[branch,item.sku,expectedVersion]:
  [branch,item.sku,expectedVersion,expectedVisibilityVersion]);
}
async function modifyPrice(sql,branch,item,price,version,uid){
 if(item.custom){
  if(item.kind==='monthly')
   return sql.query('UPDATE public.uki_carta_promos_custom_v1 SET price=$3,version=version+1,updated_by=$5,updated_at=NOW() WHERE branch=$1 AND sku=$2 AND version=$4 AND price IS DISTINCT FROM $3 RETURNING sku,price,version',[branch,item.sku,price,version,uid]);
  return sql.query("UPDATE public.uki_carta_productos_custom_v1 SET price=$3,version=version+1,updated_by=$5,updated_at=NOW() WHERE branch=$1 AND sku=$2 AND version=$4 AND price IS DISTINCT FROM $3 RETURNING sku,price,version",[branch,item.sku,price,version,uid]);
 }
 return sql.query(`INSERT INTO public.uki_carta_items_v1
 (branch,sku,kind,group_key,custom,name,description,price,available,stock_qty,stock_unit,version,updated_by)
 SELECT $1,$2,$3,$4,FALSE,$5,$6,$7,TRUE,0,'un',1,$8
 WHERE $9=0 OR EXISTS (SELECT 1 FROM public.uki_carta_items_v1 WHERE branch=$1 AND sku=$2 AND version=$9)
 ON CONFLICT(branch,sku) DO UPDATE SET price=$7,version=public.uki_carta_items_v1.version+1,updated_by=$8,updated_at=NOW()
 WHERE public.uki_carta_items_v1.version=$9 AND public.uki_carta_items_v1.price IS DISTINCT FROM $7
 RETURNING sku,price,version`,[branch,item.sku,item.kind,item.group,item.baseName??item.name,item.baseDescription??item.description,price,uid,version]);
}
module.exports=async function(req,res){
 res.setHeader('Cache-Control','no-store');res.setHeader('Vary','Origin');
 res.setHeader('X-Content-Type-Options','nosniff');
 const origin=String(req.headers?.origin||'');
 if(origin&&originAllowed(origin)){res.setHeader('Access-Control-Allow-Origin',origin);
  res.setHeader('Access-Control-Allow-Methods','GET,POST,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers','Authorization,Content-Type');}
 if(req.method==='OPTIONS')return res.status(originAllowed(origin)?204:403).end();
 if(!['GET','POST'].includes(req.method))return fail(res,405,'Método no permitido');
 if(origin&&!originAllowed(origin))return fail(res,403,'Origen no autorizado');
 const branch=String(req.method==='GET'?req.query?.branch||'':req.body?.branch||'');
 if(!BRANCHES.has(branch))return fail(res,400,'Sucursal inválida');
 const url=dbUrl();if(!url)return fail(res,503,'Servicio de carta no disponible');
 let sql;try{sql=require('@neondatabase/serverless').neon(url);}catch{return fail(res,503,'Servicio no disponible');}
 try{
  if(req.method==='GET'){
   // Incluir visibilidad explícita para que la carta pueda ocultar también
   // promociones originales, sin borrar los pedidos que las utilizaron.
   const nuevos=promocionesHabilitadas();
   const payload=await listarConMetadatos(sql,branch,true);
   const items=payload.items.filter(i=>nuevos||!i.custom||i.available);
   return res.status(200).json({ok:true,branch,items,...(branch==="arica"&&(process.env.UKI_ESTACION??(process.env.VERCEL_ENV==="production"?"true":"false"))==="true"?{estacion:await require("../lib/estacion.cjs").read(sql).catch(()=>null)}:{}),promocionesHabilitadas:nuevos,
    categorias:payload.categorias,categoriasDescuentosHabilitados:payload.categoriasDescuentosHabilitados,adicionalesHabilitados:await adicionalesListos(sql)});
  }
  if(origin!=='https://diannaleandra-art.github.io'&&!(qa(process.env)&&origin===QA_PANEL)&&!qaOrigin(origin))
   return fail(res,403,'Solo administración');
  if(String(req.headers?.['content-type']||'').split(';')[0]!=='application/json')return fail(res,415,'Se requiere JSON');
  if(!req.body||JSON.stringify(req.body).length>(req.body.action==='guardar-estacion'?3200000:1800))return fail(res,400,'Solicitud inválida');
  const user=await authorized(req).catch(()=>null);if(!user)return fail(res,403,'Solo administración Google autorizada');
  const action=String(req.body.action||'');
  if(action==='guardar-estacion'||action==='leer-estacion'){
   if(branch!=='arica'||(process.env.UKI_ESTACION??(process.env.VERCEL_ENV==="production"?"true":"false"))!=="true")return fail(res,403,'Estación no disponible');
   const m=require('../lib/estacion.cjs');
   try{const estacion=action==='leer-estacion'?await m.read(sql):await m.save(sql,req.body.estacion);
   return res.status(200).json({ok:true,branch,estacion})}catch{return fail(res,409,'Revisa el catálogo y recarga antes de guardar.')}
  }
  if(action==='listar'){
   const payload=await listarConMetadatos(sql,branch,false);
   return res.status(200).json({ok:true,branch,...payload,promocionesHabilitadas:promocionesHabilitadas(),adicionalesHabilitados:await adicionalesListos(sql)});
  }
  if(['crear-categoria','editar-categoria','eliminar-categoria','asignar-categoria','guardar-descuento'].includes(action)){
   if(!categoriasDescuentosHabilitados())return fail(res,503,'Categorías y descuentos todavía no están activados.');
   if(action==='crear-categoria'){
    const item=await guardarCategoria(sql,branch,req.body.nombre,user);
    if(!item)return fail(res,400,'Nombre de categoría inválido');
    if(item.error)return fail(res,409,item.error);
    return res.status(200).json({ok:true,branch,item});
   }
   if(action==='editar-categoria'){
    const slug=String(req.body.categoriaSlug||'');
    const nombre=nombreCategoria(req.body.nombre);
    if(!categoriaValida(slug)||!nombre)return fail(res,400,'Revisa el nombre de la categoría (2 a 45 caracteres).');
    const item=await renombrarCategoria(sql,branch,slug,nombre,user);
    if(!item)return fail(res,409,'La categoría no existe o el nombre ya está utilizado. Actualiza la lista.');
    return res.status(200).json({ok:true,branch,item});
   }
   if(action==='eliminar-categoria'){
    const slug=String(req.body.categoriaSlug||'');
    if(!categoriaValida(slug))return fail(res,400,'Categoría inválida');
    const item=await eliminarCategoria(sql,branch,slug);
    if(!item)return fail(res,404,'Categoría no encontrada. Actualiza la lista.');
    return res.status(200).json({ok:true,branch,item,
     message:'Categoría eliminada. Los productos quedaron disponibles sin esa categoría.'});
   }
   const sku=String(req.body.sku||'');
   const current=(await listing(sql,branch)).find(i=>i.sku===sku);
   if(!current)return fail(res,404,'Producto no encontrado en esta sucursal');
   if(action==='asignar-categoria'){
    const category=String(req.body.categoriaSlug||'');
    if(category&&!categoriaValida(category))return fail(res,400,'Categoría inválida');
    if(!category){
     await sql.query('DELETE FROM public.uki_carta_producto_categoria_v1 WHERE branch=$1 AND sku=$2',[branch,sku]);
     return res.status(200).json({ok:true,branch,sku,categoriaSlug:''});
    }
    const rows=await sql.query(`INSERT INTO public.uki_carta_producto_categoria_v1(branch,sku,category_slug,updated_by)
     SELECT $1,$2,$3,$4 WHERE EXISTS(SELECT 1 FROM public.uki_carta_categorias_personalizadas_v1 WHERE branch=$1 AND slug=$3)
     ON CONFLICT(branch,sku) DO UPDATE SET category_slug=excluded.category_slug,updated_by=excluded.updated_by,updated_at=NOW()
     RETURNING sku,category_slug`,[branch,sku,category,user.uid]);
    if(!rows.length)return fail(res,404,'Esta categoría ya no existe');
    return res.status(200).json({ok:true,branch,sku,categoriaSlug:category});
   }
   const pct=req.body.porcentaje,expected=req.body.expected_discount_version;
   if(!descuentoValido(pct)||!Number.isSafeInteger(expected)||expected<0)
    return fail(res,400,'Descuento inválido. Usa un porcentaje entero entre 0 y 99.');
   if(pct===0){
    const rows=await sql.query('DELETE FROM public.uki_carta_descuentos_v1 WHERE branch=$1 AND sku=$2 AND version=$3 RETURNING sku',[branch,sku,expected]);
    if(!rows.length){
     const live=await sql.query('SELECT version FROM public.uki_carta_descuentos_v1 WHERE branch=$1 AND sku=$2',[branch,sku]);
     if(live.length)return fail(res,409,'El descuento cambió. Actualiza la lista.');
    }
    return res.status(200).json({ok:true,branch,sku,porcentaje:0,precioFinal:Number(current.price),version:0});
   }
   const rows=await sql.query(`INSERT INTO public.uki_carta_descuentos_v1(branch,sku,discount_percent,version,updated_by)
    SELECT $1,$2,$3,1,$5 WHERE $4=0 OR EXISTS(SELECT 1 FROM public.uki_carta_descuentos_v1 WHERE branch=$1 AND sku=$2 AND version=$4)
    ON CONFLICT(branch,sku) DO UPDATE SET discount_percent=excluded.discount_percent,version=public.uki_carta_descuentos_v1.version+1,
     updated_by=excluded.updated_by,updated_at=NOW()
    WHERE public.uki_carta_descuentos_v1.version=$4
    RETURNING sku,discount_percent,version`,[branch,sku,pct,expected,user.uid]);
   if(!rows.length)return fail(res,409,'El descuento cambió. Actualiza la lista.');
   const offered=mostrarDescuento(current,rows[0]);
   return res.status(200).json({ok:true,branch,sku,porcentaje:pct,precioFinal:offered.precioFinal,version:rows[0].version});
  }
  if(!promocionesHabilitadas()&&['crear-promocion','editar-promocion','publicar-promocion'].includes(action))
   return fail(res,503,'Promociones aún no habilitadas: falta publicación conjunta de carta y servidor.');
  if(action==='crear-promocion'){
   const p=validPromo(req.body.item);if(!p||p.promoType==='pizza'&&branch==='serena')return fail(res,400,'Revisa el tipo de promoción, sus condiciones y precio.');
   if(desajustePiezasPromo(p))return fail(res,400,'Las piezas del nombre no coinciden con el armado.');
   const sku=getSKU('monthly',p.name);
   const rows=await sql.query(`INSERT INTO public.uki_carta_promos_custom_v1
    (branch,sku,name,description,price,roll_count,pieces_per_roll,sauce_count,korokes,payments,promo_type,customizable,visible,updated_by)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::text[],$11,$12,false,$13)
    RETURNING sku,version,visible`,
    [branch,sku,p.name,p.description,p.price,p.rollCount,p.piecesPerRoll,p.sauceCount,p.korokes,p.payments,p.promoType,p.customizable,user.uid]);
   return res.status(201).json({ok:true,branch,item:rows[0],
    message:'Promoción creada como borrador. Agrega fotografía para publicarla.'});
  }
  if(action==='crear-producto'){
   const input=validNew(req.body.item,branch);if(!input)return fail(res,400,'Revisa el tipo de producto, nombre y precio');
   const adicional=['extra','topping'].includes(input.kind);
   if(adicional&&!await adicionalesListos(sql))return fail(res,503,'La administración de adicionales todavía no está preparada. Los productos existentes no cambian.');
   if(adicional&&nombreAdicionalDuplicado(await listing(sql,branch),input.kind,input.name))return fail(res,409,'Ya existe un adicional con ese nombre en esta sucursal');
   const sku=getSKU(input.kind,adicional?input.name.slice(0,45):input.name);
   const rows=await sql.query(`INSERT INTO public.uki_carta_productos_custom_v1
   (branch,sku,kind,group_key,name,description,price,updated_by)
   VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
   RETURNING sku,kind,group_key,name,description,price,available,version`,
   [branch,sku,input.kind,input.group,input.name,input.description,input.price,user.uid]);
   return res.status(201).json({ok:true,branch,item:rows[0]});
  }
  if(['editar-armado-original','restaurar-armado-original'].includes(action)){
   if(!armadoOriginalHabilitado())return fail(res,503,'Edición de armado original todavía no habilitada.');
   const entry=(await listing(sql,branch)).find(x=>x.sku===req.body.sku);
   if(!entry?.armadoEditable)return fail(res,400,'Esta referencia conserva su preparación original o el editor no está habilitado.');
   const result=await guardarArmadoOriginal(sql,branch,entry,req.body,user.uid);
   return result.item?res.status(result.status).json({ok:true,branch,item:result.item}):fail(res,result.status,result.error);
  }
  if(['editar-texto-original','restaurar-texto-original'].includes(action)){
   if(!textosHabilitados())return fail(res,503,'Edición de textos originales todavía no habilitada.');
   const item=(await listing(sql,branch)).find(x=>x.sku===req.body.sku);
   if(!textoEditable(item))return fail(res,400,'Este producto conserva su nombre estructural.');
   if(item.armadoEditable)return fail(res,409,'Edita el nombre y el armado desde el editor completo de la promoción.');
   if(!item.textoEditable)return fail(res,503,'La nueva configuración de textos aún no está disponible.');
   const result=await guardarTextoOriginal(sql,branch,item,req.body,user.uid);
   return result.item?res.status(result.status).json({ok:true,branch,item:result.item}):fail(res,result.status,result.error);
  }
  if(!['editar-precio','editar-producto','editar-promocion','publicar-promocion','retirar-producto','restaurar-producto','eliminar-producto'].includes(action))return fail(res,400,'Acción no permitida');
  const sku=String(req.body.sku||''),version=req.body.expected_version;
  if(!Number.isSafeInteger(version)||version<0||!sku||sku.length>120)return fail(res,400,'Actualiza la lista y vuelve a intentar');
  const items=await listing(sql,branch),entry=items.find(x=>x.sku===sku);
  if(!entry)return fail(res,404,'Producto no encontrado');
  if(action==='eliminar-producto'){
   if(!categoriasDescuentosHabilitados())return fail(res,503,'Eliminación de productos no habilitada.');
   if(!eliminable(entry,['extra','topping'].includes(entry.kind)?await adicionalesListos(sql):false))return fail(res,409,'Solo puedes eliminar definitivamente productos creados desde el panel y previamente retirados.');
   if(version!==entry.version)return fail(res,409,'El producto cambió. Actualiza la lista antes de eliminar.');
   const visibility=req.body.expected_visibility_version;
   if(entry.kind!=='monthly'&&(!Number.isSafeInteger(visibility)||visibility<1||visibility!==entry.visibilityVersion))
    return fail(res,409,'La visibilidad cambió. Actualiza la lista antes de eliminar.');
   const deleted=await eliminarCustom(sql,branch,entry,version,visibility);
   if(!deleted.length)return fail(res,409,'El producto cambió o volvió a publicarse. Actualiza la lista.');
   return res.status(200).json({ok:true,branch,sku,eliminado:true});
  }
  if(!promocionesHabilitadas()&&(action==='retirar-producto'||action==='restaurar-producto')){
   // Compatibilidad operativa con el panel anterior, sin tabla de visibilidad.
   if(!entry.custom)return fail(res,400,'Los productos originales se controlan con Disponible/Agotado; solo puedes retirar los agregados.');
   const disponible=action==='restaurar-producto';
   if(entry.available===disponible)return fail(res,409,'El producto ya tiene ese estado.');
   const changed=await sql.query('UPDATE public.uki_carta_productos_custom_v1 SET available=$3,version=version+1,updated_by=$5,updated_at=NOW() WHERE branch=$1 AND sku=$2 AND available IS DISTINCT FROM $3 AND version=$4 RETURNING sku,available,version',
    [branch,sku,disponible,version,user.uid]);
   if(!changed.length)return fail(res,409,'El producto cambió. Actualiza antes de continuar.');
   return res.status(200).json({ok:true,branch,item:changed[0]});
  }
  if(action==='retirar-producto'||action==='restaurar-producto'||action==='publicar-promocion'){
   const visible=action!=='retirar-producto';
   if(action==='publicar-promocion'&&entry.kind!=='monthly')return fail(res,400,'Solo una promoción puede publicarse con fotografía');
   if(entry.visible===visible)return fail(res,409,'El producto ya tiene ese estado. Actualiza la lista.');
   // Las promos nuevas se publican solamente con una foto guardada en Neon.
   if(entry.kind==='monthly'&&entry.custom&&visible){
    if(desajustePiezasPromo({name:entry.name,...entry.config}))return fail(res,409,'Revisa las piezas del nombre y el armado antes de publicar.');
    if(!entry.config?.payments?.some(v=>['efectivo','transferencia','debito','edenred'].includes(v)))return fail(res,409,'Selecciona un medio de pago disponible antes de publicar.');
    const photo=await sql.query('SELECT 1 FROM public.uki_carta_fotos_v1 WHERE branch=$1 AND sku=$2 LIMIT 1',[branch,sku]);
    if(!photo.length)return fail(res,409,'Primero sube la fotografía de la promoción.');
   }
   if(entry.kind==='monthly'&&entry.custom){
    const changed=await sql.query('UPDATE public.uki_carta_promos_custom_v1 SET visible=$3,published_at=CASE WHEN $3 THEN COALESCE(published_at,NOW()) ELSE published_at END,version=version+1,updated_by=$5,updated_at=NOW() WHERE branch=$1 AND sku=$2 AND version=$4 AND visible IS DISTINCT FROM $3 RETURNING sku,visible,published_at,version',
      [branch,sku,visible,version,user.uid]);
    if(!changed.length)return fail(res,409,'La promoción cambió. Actualiza antes de continuar.');
    return res.status(200).json({ok:true,branch,item:changed[0]});
   }
   const visVersion=req.body.expected_visibility_version;
   if(!Number.isSafeInteger(visVersion)||visVersion<0||visVersion!==entry.visibilityVersion)
    return fail(res,409,'Actualiza la lista antes de cambiar su visibilidad.');
   // Primera retirada crea una fila, cambios posteriores actualizan la
   // versión vigente. INSERT ... SELECT WHERE version=0 por sí solo nunca
   // ejecutaba ON CONFLICT cuando la visibilidad ya tenía versión > 0.
   const changed=visVersion===0?
    await sql.query(`INSERT INTO public.uki_carta_visibilidad_v1
     (branch,sku,visible,version,updated_by) VALUES($1,$2,$3,1,$4)
     ON CONFLICT(branch,sku) DO NOTHING RETURNING sku,visible,version`,[branch,sku,visible,user.uid]):
    await sql.query(`UPDATE public.uki_carta_visibilidad_v1
     SET visible=$3,version=version+1,updated_by=$5,updated_at=now()
     WHERE branch=$1 AND sku=$2 AND version=$4 AND visible IS DISTINCT FROM $3
     RETURNING sku,visible,version`,[branch,sku,visible,visVersion,user.uid]);
   if(!changed.length)return fail(res,409,'La visibilidad cambió en otro dispositivo. Actualiza y repite.');
   return res.status(200).json({ok:true,branch,item:changed[0]});
  }
  if(action==='editar-promocion'){
   if(!entry.custom||entry.kind!=='monthly')return fail(res,400,'Esta opción es exclusiva de promociones agregadas.');
   const p=validPromo(req.body.item);if(!p||p.promoType==='pizza'&&branch==='serena')return fail(res,400,'Revisa la composición de la promoción.');
   if(desajustePiezasPromo(p))return fail(res,400,'Las piezas del nombre no coinciden con el armado.');
   const changed=await sql.query(`UPDATE public.uki_carta_promos_custom_v1
     SET name=$3,description=$4,price=$5,roll_count=$6,pieces_per_roll=$7,sauce_count=$8,
       korokes=$9,payments=$10::text[],promo_type=$11,customizable=$12,
       version=version+1,updated_by=$14,updated_at=now()
     WHERE branch=$1 AND sku=$2 AND version=$13
     RETURNING sku,version`,[branch,sku,p.name,p.description,p.price,p.rollCount,p.piecesPerRoll,p.sauceCount,p.korokes,p.payments,p.promoType,p.customizable,version,user.uid]);
   if(!changed.length)return fail(res,409,'La promoción cambió. Actualiza la lista.');
   return res.status(200).json({ok:true,branch,item:changed[0]});
  }
  if(!goodPrice(req.body.price))return fail(res,400,'Precio inválido');
  let rows;
  if(action==='editar-precio')rows=await modifyPrice(sql,branch,entry,req.body.price,version,user.uid);
  else{
   if(!entry.custom||entry.kind==='monthly'||!goodText(req.body.name)||typeof req.body.description!=='string'||req.body.description.length>500)
    return fail(res,400,'Solo se puede renombrar un producto agregado desde aquí');
   if(['extra','topping'].includes(entry.kind)&&(!nombreAdicionalValido(req.body.name)||nombreAdicionalDuplicado(await listing(sql,branch),entry.kind,req.body.name,sku)))return fail(res,409,'Revisa el nombre: puede estar repetido o no ser válido');
   rows=await sql.query(`UPDATE public.uki_carta_productos_custom_v1 SET name=$3,description=$4,price=$5,
     version=version+1,updated_by=$7,updated_at=NOW()
    WHERE branch=$1 AND sku=$2 AND version=$6
    RETURNING sku,name,description,price,version`,
   [branch,sku,req.body.name.trim(),req.body.description.trim(),req.body.price,version,user.uid]);
  }
  if(!rows.length)return fail(res,409,'El producto cambió o ya tiene ese precio. Actualiza la lista.');
  return res.status(200).json({ok:true,branch,item:rows[0]});
 }catch(e){console.error('Carta precios',String(e?.code||e?.name||'error').slice(0,60));
  return fail(res,503,'No se pudo completar la operación. Inventario y caja siguen intactos');}
};
module.exports._testing={armadoOriginalHabilitado,aplicarArmadosOriginales,guardarArmadoOriginal,desajustePiezasPromo,textosHabilitados,textoEditable,textosOriginales,aplicarTextosOriginales,guardarTextoOriginal,goodPrice,validNew,nombreAdicionalDuplicado,adicionalesHabilitados,adicionalesListos,validPromo,originAllowed,getSKU,listing,modifyPrice,eliminable,eliminarCustom,promocionesHabilitadas,estadoPromocion,categoriasDescuentosHabilitados,listarConMetadatos,guardarCategoria,renombrarCategoria,eliminarCategoria};
