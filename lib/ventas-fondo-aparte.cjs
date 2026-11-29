'use strict';
const {createHash}=require('node:crypto');
const STORES=new Set(['uki:arica','uki:serena','romo:serena']);
const uuid=/^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i;
const fields='id,fecha_entrega::text,hora_entrega,recibe,partidas,subtotal,delivery,creado_en,pagado_en';
const error=(status,message)=>Object.assign(new Error(message),{status});
const clean=(s,max)=>typeof s==='string'?s.trim().replace(/\s+/g,' ').slice(0,max+1):'';
const money=(n,min,max)=>Number.isSafeInteger(n)&&n>=min&&n<=max;
function date(s){
 if(typeof s!=='string'||!/^20\d{2}-\d{2}-\d{2}$/.test(s))return false;
 const d=new Date(s+'T12:00:00Z');return !isNaN(+d)&&d.toISOString().slice(0,10)===s;
}
function validate(body){
 const id=body.id,fecha=body.fecha,hora=body.hora,recibe=clean(body.recibe,100),delivery=body.delivery,partidas=body.partidas;
 if(typeof id!=='string'||!uuid.test(id)||!date(fecha)||typeof hora!=='string'||!/^([01]\d|2[0-3]):[0-5]\d$/.test(hora)||recibe.length<2||recibe.length>100)
  throw error(400,'Indica fecha, hora y nombre de quien recibe.');
 if(!Array.isArray(partidas)||!partidas.length||partidas.length>30||!money(delivery,0,1000000))
  throw error(400,'Completa al menos un producto y revisa el valor de delivery.');
 let subtotal=0;
 const items=partidas.map(x=>{
  const concepto=clean(x?.concepto,100),cantidad=x?.cantidad,unitario=x?.unitario;
  if(!concepto||concepto.length>100||!money(cantidad,1,10000)||!money(unitario,1,10000000))
   throw error(400,'Revisa el concepto, la cantidad y el precio de cada línea.');
  subtotal+=cantidad*unitario;return {concepto,cantidad,unitario};
 });
 if(subtotal>100000000)throw error(400,'Revisa el subtotal de productos.');
 return {id,fecha,hora,recibe,partidas:items,subtotal,delivery};
}
async function handle(sql,store,uid,body){
 if(!STORES.has(store)||!uid)throw error(403,'Sucursal o sesión no autorizada.');
 if(body.action==='listar'){
  const month=body.mes;
  if(typeof month!=='string'||!date(month+'-01'))throw error(400,'Elige un mes válido.');
  const p=[store,month+'-01'];
  const where=" WHERE sucursal=$1 AND fecha_entrega >= $2::date AND fecha_entrega < $2::date+interval '1 month'";
  const [rows,tot]=await Promise.all([
   sql.query('SELECT '+fields+' FROM public.ventas_fondo_aparte_v1'+where+' ORDER BY fecha_entrega DESC,hora_entrega DESC,creado_en DESC,id LIMIT 200',p),
   sql.query('SELECT COUNT(*)::int AS cantidad,COALESCE(SUM(subtotal) FILTER(WHERE pagado_en IS NULL),0) AS por_cobrar,COALESCE(SUM(subtotal) FILTER(WHERE pagado_en IS NOT NULL),0) AS pagado FROM public.ventas_fondo_aparte_v1'+where,p)
  ]);
  return {rows,totales:tot[0],limitado:tot[0].cantidad>rows.length};
 }
 if(body.action==='guardar'){
  const r=validate(body);
  const fingerprint=createHash('sha256').update(JSON.stringify(r)).digest('hex');
  const saved=await sql.query('INSERT INTO public.ventas_fondo_aparte_v1(sucursal,id,fecha_entrega,hora_entrega,recibe,partidas,subtotal,delivery,creado_por,huella) VALUES($1,$2,$3,$4,$5,$6::jsonb,$7,$8,$9,$10) ON CONFLICT(sucursal,id) DO NOTHING RETURNING '+fields,
   [store,r.id,r.fecha,r.hora,r.recibe,JSON.stringify(r.partidas),r.subtotal,r.delivery,uid,fingerprint]);
  if(saved[0])return {venta:saved[0]};
  const rows=await sql.query('SELECT '+fields+',huella FROM public.ventas_fondo_aparte_v1 WHERE sucursal=$1 AND id=$2',[store,r.id]);
  if(rows[0]?.huella!==fingerprint)throw error(409,'Esa referencia ya existe con un detalle distinto. Revisa el historial antes de guardar otra.');
  const {huella,...venta}=rows[0];return {venta};
 }
 if(body.action==='pagar'){
  const id=body.id;
  if(typeof id!=='string'||!uuid.test(id))throw error(400,'Selecciona una venta del fondo.');
  const saved=await sql.query('UPDATE public.ventas_fondo_aparte_v1 SET pagado_en=now(),pagado_por=$3 WHERE sucursal=$1 AND id=$2 AND pagado_en IS NULL RETURNING '+fields,[store,id,uid]);
  if(saved[0])return {venta:saved[0]};
  const rows=await sql.query('SELECT '+fields+' FROM public.ventas_fondo_aparte_v1 WHERE sucursal=$1 AND id=$2 AND pagado_en IS NOT NULL',[store,id]);
  if(!rows[0])throw error(404,'No se encontró esta venta en el fondo de la sucursal.');
  return {venta:rows[0]};
 }
 throw error(400,'Acción no permitida.');
}
module.exports={validate,handle};
