'use strict';
// Solo agregados por caja. No se reciben pedidos, datos de clientes ni medios de pago.
const stores=['uki:arica','uki:serena','romo:serena'];
const kind='resumen_turno_v1';
const maxOrders=100000,maxMoney=1000000000000;
const integer=(value,max,min=0)=>Number.isSafeInteger(value)&&value>=min&&value<=max;
function date(value){
 return typeof value==='string'&&/^20\d{2}-\d{2}-\d{2}$/.test(value)&&
  Number.isFinite(Date.parse(value))&&new Date(value).toISOString().slice(0,10)===value;
}
function validate(b,allowed){
 if(!b||Array.isArray(b)||Object.keys(b).sort().join('|')!=='cobrado|en_curso|fecha_operativa|kind|por_cobrar|revision|store'||
   b.kind!==kind||!allowed.has(b.store)||!stores.includes(b.store)||
   !integer(b.revision,Number.MAX_SAFE_INTEGER,1)||!date(b.fecha_operativa)||
   !integer(b.en_curso,maxOrders)||!integer(b.por_cobrar,maxOrders)||!integer(b.cobrado,maxMoney)){
  throw Error('Resumen de turno inválido.');
 }
 return b;
}
async function save(sql,b){
 validate(b,new Set(stores));
 const rows=await sql.query(`INSERT INTO public.fin_resumen_turno_duenos_v1 AS actual
  (store_id,revision,fecha_operativa,en_curso,por_cobrar,cobrado)
  VALUES ($1,$2,$3,$4,$5,$6)
  ON CONFLICT(store_id) DO UPDATE SET revision=excluded.revision,fecha_operativa=excluded.fecha_operativa,
   en_curso=excluded.en_curso,por_cobrar=excluded.por_cobrar,cobrado=excluded.cobrado,recibido_en=now()
  WHERE actual.revision<excluded.revision RETURNING revision`,
 [b.store,b.revision,b.fecha_operativa,b.en_curso,b.por_cobrar,b.cobrado]);
 return {ok:true,guardado:rows.length===1};
}
async function read(sql){
 return sql.query(`SELECT store_id,fecha_operativa::text AS fecha_operativa,en_curso,por_cobrar,cobrado,recibido_en
  FROM public.fin_resumen_turno_duenos_v1 WHERE store_id=ANY($1::text[])`,[stores]);
}
function project(row){
 if(!row||!date(row.fecha_operativa)||!row.recibido_en||!Number.isFinite(Date.parse(row.recibido_en)))return null;
 const {en_curso,por_cobrar,cobrado}=row;
 if([en_curso,por_cobrar,cobrado].some(x=>x==null||x===''))return null;
 if(!integer(Number(en_curso),maxOrders)||!integer(Number(por_cobrar),maxOrders)||!integer(Number(cobrado),maxMoney))return null;
 return {fecha:row.fecha_operativa,confirmado:new Date(row.recibido_en).toISOString(),
  en_curso:Number(en_curso),por_cobrar:Number(por_cobrar),cobrado:Number(cobrado)};
}
module.exports={validate,save,read,project,kind};
