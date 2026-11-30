'use strict';

// Proyecciones de solo lectura para el acceso privado de dueños.
const turno=require('./fin-resumen-turno-v1.cjs');
const stores=['uki:arica','uki:serena','romo:serena'];
const warehouses=['arica','serena'];
const chile='America/Santiago';
const snapshotsSql="SELECT store_id,window_start,captured_at FROM public.fin_consumo_ventas_live_v1 WHERE store_id=ANY($1::text[])";
const reviewsSql=`SELECT DISTINCT ON (branch) branch,created_at,
 COALESCE(summary->>'fecha_inventario',summary->>'fecha_conteos_recuperada',
   to_char(created_at AT TIME ZONE 'America/Santiago','YYYY-MM-DD')) AS fecha
 FROM public.uki_inventario_revisiones_live WHERE branch=ANY($1::text[])
 ORDER BY branch,created_at DESC,id DESC`;
const entriesSql=`SELECT * FROM (
 SELECT m.id::text AS id,m.sku,COALESCE(i.name,m.sku) AS nombre,
  m.cantidad_base AS cantidad,m.unidad_base AS unidad,m.realizado_por AS responsable,m.creado_en AS fecha
 FROM public.uki_inventario_movimientos_live m
 LEFT JOIN public.uki_inventario_items_live i ON i.branch=m.branch AND i.sku=m.sku
 WHERE m.branch=$1 AND m.accion='entrada'
  AND m.creado_en >= ($2::date::timestamp AT TIME ZONE 'America/Santiago')
  AND m.creado_en < (($3::date+1)::timestamp AT TIME ZONE 'America/Santiago')
 UNION ALL
 SELECT m.id::text,m.sku,i.name,m.quantity,to_jsonb(m)->>'unidad_base',m.worker_name,m.created_at
 FROM public.uki_inventario_extras_movimientos_live m
 JOIN public.uki_inventario_extras_live i ON i.branch=m.branch AND i.sku=m.sku
 WHERE m.branch=$1 AND m.action='entrada'
  AND m.created_at >= ($2::date::timestamp AT TIME ZONE 'America/Santiago')
  AND m.created_at < (($3::date+1)::timestamp AT TIME ZONE 'America/Santiago')
 ) AS recepciones ORDER BY fecha DESC,sku,id LIMIT 201`;
const invoicesSql=`WITH recientes AS (
 SELECT rut_emisor,tipo_doc,folio,max(creado_en) AS ultima,
  (array_agg(trabajador ORDER BY creado_en DESC,linea DESC,entrega DESC))[1] AS responsable
 FROM public.uki_factura_recepciones_live
 WHERE branch=$1 AND creado_en >= ($2::date::timestamp AT TIME ZONE 'America/Santiago')
  AND creado_en < (($3::date+1)::timestamp AT TIME ZONE 'America/Santiago')
 GROUP BY rut_emisor,tipo_doc,folio ORDER BY ultima DESC,rut_emisor,tipo_doc,folio LIMIT 51
 )
 SELECT r.*,lines.articulos FROM recientes r
 CROSS JOIN LATERAL (
 SELECT jsonb_agg(jsonb_build_object('nombre',l.descripcion,'unidad',l.unidad_base,
 'facturado',l.cantidad_factura_base,'recibido',l.cantidad_recibida_base) ORDER BY l.linea) AS articulos
 FROM public.uki_factura_lineas_live l
 WHERE l.branch=$1 AND l.rut_emisor=r.rut_emisor AND l.tipo_doc=r.tipo_doc AND l.folio=r.folio
 ) lines ORDER BY r.ultima DESC,r.rut_emisor,r.tipo_doc,r.folio`;
const iso=v=>v&&Number.isFinite(Date.parse(v))?new Date(v).toISOString():null;
const dayPart=(v,locale='sv-SE')=>new Intl.DateTimeFormat(locale,{timeZone:chile,year:'numeric',month:'2-digit',day:'2-digit'}).format(v);
async function today(fin,inventory,shared,now=new Date(),liveEnabled=false){
 const [report,stock,live]=await Promise.allSettled([
  fin.query(snapshotsSql,[stores]),
  inventory?inventory.query(reviewsSql,[warehouses]):Promise.reject(Error('Sin conexión de inventario')),
  liveEnabled?turno.read(fin):Promise.resolve([])
 ]);
 const snapshotRows=report.status==='fulfilled'?report.value:[];
 const stockRows=stock.status==='fulfilled'?stock.value:[];
 const liveRows=live.status==='fulfilled'?live.value:[];
 return {
  dia:dayPart(now),consultado:now.toISOString(),compartida:shared===true,
  locales:stores.map(store=>{
   const row=snapshotRows.find(x=>x.store_id===store),fecha=iso(row?.captured_at);
   const resumen=turno.project(liveRows.find(x=>x.store_id===store));
   return {store,reportado:fecha,fuente:report.status==='fulfilled'?'consulta':'no_disponible',
    resumen,actividad:!liveEnabled?'sin_activar':live.status!=='fulfilled'?'no_disponible':resumen?'confirmada':'sin_datos'};
  }),
  bodegas:warehouses.map(branch=>{
   const row=stockRows.find(x=>x.branch===branch);
   return {branch,revision:iso(row?.created_at),dia_revision:row?.fecha||null,
    fuente:stock.status==='fulfilled'?'consulta':'no_disponible'};
  })
 };
}
function receptionParams(input){
 const {desde,hasta}=require('./inventario-movimientos-reporte-v1.cjs').range({...input,tipo:'entrada'});
 if(!warehouses.includes(input.bodega))throw Object.assign(Error('Selecciona una bodega válida.'),{status:400});
 return [input.bodega,desde,hasta];
}
async function receipts(db,params){
 const [entries,invoices]=await Promise.allSettled([db.query(entriesSql,params),db.query(invoicesSql,params)]);
 const limited=(result,count,project)=>result.status==='fulfilled'
  ?{disponible:true,limitado:result.value.length>count,filas:result.value.slice(0,count).map(project)}
  :{disponible:false,limitado:false,filas:[]};
 return {
  bodega:params[0],soloLectura:true,
  entradas:limited(entries,200,({nombre,cantidad,unidad,responsable,fecha})=>({nombre,cantidad:cantidad==null?null:Number(cantidad),unidad,responsable,fecha:iso(fecha)})),
  facturas:limited(invoices,50,({rut_emisor,tipo_doc,folio,ultima,responsable,articulos})=>({
   rut_emisor,tipo_doc,folio,ultima:iso(ultima),responsable,
   articulos:Array.isArray(articulos)?articulos.map(x=>({...x,pendiente:Math.max(0,Math.round((Number(x.facturado)-Number(x.recibido))*1000)/1000)})):[]
  }))
 };
}
module.exports={today,receptionParams,receipts,entriesSql};
