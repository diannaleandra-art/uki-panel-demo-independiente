'use strict';
const STORE='romo:serena';
// Permite leer fotografías ya existentes incluso cuando aún falta la tabla
// de auditoría; nunca habilita una escritura sin ambas tablas.
async function fotosGestionListas(db,enabled){
 if(!enabled)return false;
 try{
  const rows=await db.query(`SELECT
   to_regclass('public.romo_fotos_productos_publicas_v1') IS NOT NULL
   AND to_regclass('public.romo_fotos_productos_auditoria_v1') IS NOT NULL AS ready`,[]);
  return rows[0]?.ready===true;
 }catch{return false;}
}
const validSku=s=>typeof s==='string'&&s.length<=100&&/^(classic|premium|monthly|dish|topping|extra):[A-Za-z0-9áéíóúñÁÉÍÓÚÑ _.-]{1,90}$/.test(s)&&s!=='dish:sushi-burger-promo'&&!/^monthly:romoq-/.test(s);
const customSku=s=>/^(dish|topping|extra):romoq-[a-f0-9-]{36}$/.test(s);
function jpeg(raw){
 if(typeof raw!=='string'||raw.length<1368||raw.length>410000||!/^[A-Za-z0-9+/]+={0,2}$/.test(raw)||raw.length%4!==0)return null;
 const bytes=Buffer.from(raw,'base64');
 return bytes.length>=1024&&bytes.length<=300000&&bytes[0]===255&&bytes[1]===216&&bytes[2]===255&&bytes.at(-2)===255&&bytes.at(-1)===217?bytes:null;
}
function productoPermitido(base,row,sku){
 if(!validSku(sku)||base?.storeId!==STORE||base?.readOnly!==true||!Array.isArray(base.products)||base.products.length!==40)return false;
 if(base.products.some(p=>p.sku===sku))return true;
 return customSku(sku)&&row?.storeId===STORE&&Array.isArray(row.gestion?.products)&&row.gestion.products.some(p=>p.sku===sku);
}
// Una foto de un producto personalizado eliminado deja de estar en el catálogo público.
// Las fotos de promociones nuevas siguen servidas por su ruta anterior.
const visibleSql="f.contenido IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.romo_carta_ediciones_v1 e WHERE e.store_id=f.store_id AND COALESCE(e.contenido->'gestion'->'archivedProducts','[]'::jsonb) ? f.sku) AND (NOT f.personalizado OR EXISTS(SELECT 1 FROM public.romo_carta_ediciones_v1 e, jsonb_array_elements(COALESCE(e.contenido->'gestion'->'products','[]'::jsonb)) p WHERE e.store_id=f.store_id AND p->>'sku'=f.sku))";
const listSql="SELECT f.sku,f.version FROM public.romo_fotos_productos_publicas_v1 f WHERE f.store_id=$1 AND "+visibleSql+" ORDER BY f.sku LIMIT 110";
const imageSql="SELECT encode(f.contenido,'base64') AS foto,f.version FROM public.romo_fotos_productos_publicas_v1 f WHERE f.store_id=$1 AND f.sku=$2 AND f.version=$3 AND "+visibleSql;
const saveSql=`WITH saved AS (
 INSERT INTO public.romo_fotos_productos_publicas_v1(store_id,sku,version,contenido,personalizado,responsable_uid)
 SELECT $1,$2,1,decode($3,'base64'),$4,$5 WHERE $6=0
 ON CONFLICT(store_id,sku) DO NOTHING RETURNING version
 ), updated AS (
 UPDATE public.romo_fotos_productos_publicas_v1 SET contenido=decode($3,'base64'),personalizado=$4,responsable_uid=$5,actualizado_en=now(),version=version+1
 WHERE store_id=$1 AND sku=$2 AND version=$6 AND $6>0 AND version<100000 RETURNING version
 ), changed AS (SELECT version FROM saved UNION ALL SELECT version FROM updated),
 audit AS (INSERT INTO public.romo_fotos_productos_auditoria_v1(event_id,store_id,sku,version,accion,responsable_uid,sha256)
 SELECT $7,$1,$2,version,'subir',$5,$8 FROM changed RETURNING version)
 SELECT version FROM audit`;
const removeSql=`WITH changed AS (
 UPDATE public.romo_fotos_productos_publicas_v1 SET contenido=NULL,responsable_uid=$4,actualizado_en=now(),version=version+1
 WHERE store_id=$1 AND sku=$2 AND version=$3 AND contenido IS NOT NULL AND version<100000 RETURNING version
 ), audit AS (INSERT INTO public.romo_fotos_productos_auditoria_v1(event_id,store_id,sku,version,accion,responsable_uid)
 SELECT $5,$1,$2,version,'quitar',$4 FROM changed RETURNING version)
 SELECT version FROM audit`;
module.exports={fotosGestionListas,STORE,validSku,customSku,jpeg,productoPermitido,listSql,imageSql,saveSql,removeSql};
