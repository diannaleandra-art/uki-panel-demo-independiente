'use strict';
const chile="(now() AT TIME ZONE 'America/Santiago')::date";
const pagosFecha="(pagado_en AT TIME ZONE 'America/Santiago')::date";
const actions=new Set(['clientes','crear_cliente','vincular','abonar','cuenta']);
async function handleCuenta(sql,store,uid,b,{date,uuid,error,clean,money,fields}){
 const qry=(q,params=[])=>sql.query(q,[store,...params]);
 const checkId=id=>{if(typeof id!=='string'||!uuid.test(id))throw error(400,'Selecciona una referencia válida.');return id;};
 if(b.action==='clientes'){
  const rows=await qry(`WITH v AS (
    SELECT cliente_id,SUM(subtotal) AS compras,SUM(subtotal+delivery) AS compras_total,
     COALESCE(SUM(subtotal+delivery) FILTER(WHERE pagado_en IS NOT NULL),0) AS pagado
    FROM public.ventas_fondo_aparte_v1 WHERE sucursal=$1 AND cliente_id IS NOT NULL AND anulado_en IS NULL GROUP BY cliente_id
   ), a AS (SELECT cliente_id,SUM(monto) AS total FROM public.ventas_fondo_abonos_v1 WHERE sucursal=$1 AND anulado_en IS NULL GROUP BY cliente_id)
   SELECT c.id,c.nombre,COALESCE(v.compras,0) AS compras,COALESCE(v.compras_total,0) AS compras_total,
    COALESCE(v.pagado,0)+COALESCE(a.total,0) AS pagado,
    COALESCE(v.compras_total,0)-COALESCE(v.pagado,0)-COALESCE(a.total,0) AS saldo
   FROM public.ventas_fondo_clientes_v1 c
   LEFT JOIN v ON v.cliente_id=c.id LEFT JOIN a ON a.cliente_id=c.id
   WHERE c.sucursal=$1 ORDER BY lower(c.nombre),c.id`);
  return {clientes:rows,incluye_delivery_en_saldo:true};
 }
 if(b.action==='crear_cliente'){
  const id=checkId(b.id),nombre=clean(b.nombre,100);
  if(nombre.length<2||nombre.length>100)throw error(400,'Escribe el nombre del cliente.');
  const [created]=await qry('INSERT INTO public.ventas_fondo_clientes_v1 (sucursal,id,nombre,creado_por) VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING RETURNING id,nombre',[id,nombre,uid]);
  if(created)return {cliente:created};
  const [previous]=await qry('SELECT id,nombre FROM public.ventas_fondo_clientes_v1 WHERE sucursal=$1 AND id=$2',[id]);
  if(previous?.nombre===nombre)return {cliente:previous};
  throw error(409,'Ya hay un cliente con ese nombre. Selecciónalo o usa un nombre que lo distinga.');
 }
 const clienteId=checkId(b.cliente_id);
 const [cliente]=await qry('SELECT id,nombre FROM public.ventas_fondo_clientes_v1 WHERE sucursal=$1 AND id=$2',[clienteId]);
 if(!cliente)throw error(404,'El cliente no pertenece a este local.');
 if(b.action==='vincular'){
  const id=checkId(b.id),responsable=clean(b.responsable,100);
  if(responsable&&(responsable.length<2||responsable.length>100))throw error(400,'Revisa el nombre del responsable.');
  const [venta]=await qry(`UPDATE public.ventas_fondo_aparte_v1 SET cliente_id=$3,responsable=COALESCE(responsable,NULLIF($4,''))
   WHERE sucursal=$1 AND id=$2 AND anulado_en IS NULL AND (cliente_id IS NULL OR cliente_id=$3) RETURNING `+fields,[id,clienteId,responsable]);
  if(!venta)throw error(409,'No se encontró la venta o ya está vinculada a otro cliente.');
  return {venta};
 }
 if(b.action==='abonar'){
  const id=checkId(b.id),{fecha,monto}=b,nota=clean(b.nota,100);
  if(!date(fecha)||!money(monto,1,100000000)||nota.length>100)throw error(400,'Revisa la fecha, el monto o la nota del abono.');
  const cols='id,cliente_id,fecha::text,monto,nota';
  const [created]=await qry(`INSERT INTO public.ventas_fondo_abonos_v1 (sucursal,id,cliente_id,fecha,monto,nota,creado_por)
   SELECT $1,$2,$3,$4::date,$5,$6,$7 WHERE $4::date<=`+chile+' ON CONFLICT DO NOTHING RETURNING '+cols,[id,clienteId,fecha,monto,nota,uid]);
  if(created)return {abono:created};
  const [prev]=await qry('SELECT '+cols+' FROM public.ventas_fondo_abonos_v1 WHERE sucursal=$1 AND id=$2',[id]);
  if(prev&&prev.cliente_id===clienteId&&prev.fecha===fecha&&Number(prev.monto)===monto&&prev.nota===nota)return {abono:prev};
  throw error(409,'El abono no se registró. Revisa la fecha y el historial antes de repetir.');
 }
 const {desde,hasta}=b;
 if(!date(desde)||!date(hasta)||hasta<desde)throw error(400,'Revisa el rango de fechas.');
 const [r]=await qry(`WITH mov AS (
  SELECT 'compra' AS tipo,id,fecha_entrega AS fecha,hora_entrega AS hora,subtotal AS cargo,
    0 AS abono,delivery,partidas,recibe,responsable,''::text AS nota,revision_fondo,false AS automatico
   FROM public.ventas_fondo_aparte_v1 WHERE sucursal=$1 AND cliente_id=$2 AND anulado_en IS NULL AND fecha_entrega<=$4::date
  UNION ALL
   SELECT 'abono',id,${pagosFecha},to_char(pagado_en AT TIME ZONE 'America/Santiago','HH24:MI'),0,subtotal+delivery,0,
    NULL::jsonb,NULL,NULL,'Pago total registrado antes de vincular la venta',NULL::integer,true
   FROM public.ventas_fondo_aparte_v1 WHERE sucursal=$1 AND cliente_id=$2 AND anulado_en IS NULL AND pagado_en IS NOT NULL AND ${pagosFecha}<=$4::date
  UNION ALL
   SELECT 'abono',id,fecha,NULL,0,monto,0,NULL::jsonb,NULL,NULL,nota,revision_fondo,false
   FROM public.ventas_fondo_abonos_v1 WHERE sucursal=$1 AND cliente_id=$2 AND anulado_en IS NULL AND fecha<=$4::date
 ), periodo AS (
  SELECT * FROM mov WHERE fecha >= $3::date ORDER BY fecha,hora NULLS LAST,tipo DESC,id LIMIT 601
 ), correcciones AS (
   SELECT tipo,accion,movimiento_id,motivo,creado_en,
    COALESCE(anterior->>'fecha_entrega',anterior->>'fecha') AS fecha_anterior,
    COALESCE(nuevo->>'fecha_entrega',nuevo->>'fecha') AS fecha_nueva,
    CASE WHEN tipo='compra' THEN (anterior->>'subtotal')::bigint+COALESCE((anterior->>'delivery')::bigint,0)
      ELSE (anterior->>'monto')::bigint END AS monto_anterior
   FROM public.ventas_fondo_correcciones_v1
   WHERE sucursal=$1 AND cliente_id=$2 AND (
    COALESCE(anterior->>'fecha_entrega',anterior->>'fecha')::date BETWEEN $3::date AND $4::date OR
    COALESCE(nuevo->>'fecha_entrega',nuevo->>'fecha')::date BETWEEN $3::date AND $4::date
   ) ORDER BY creado_en DESC LIMIT 100
 )
 SELECT COALESCE((SELECT SUM(cargo::bigint+delivery-abono) FROM mov WHERE fecha<$3::date),0) AS saldo_anterior,
  COALESCE((SELECT SUM(cargo) FROM mov WHERE fecha>=$3::date),0) AS compras,
  COALESCE((SELECT SUM(cargo::bigint+delivery) FROM mov WHERE fecha>=$3::date),0) AS compras_total,
  COALESCE((SELECT SUM(abono) FROM mov WHERE fecha>=$3::date),0) AS pagado,
  COALESCE((SELECT SUM(cargo::bigint+delivery-abono) FROM mov),0) AS saldo,
  COALESCE((SELECT jsonb_agg(to_jsonb(correcciones) ORDER BY creado_en DESC) FROM correcciones),'[]'::jsonb) AS correcciones,
  COALESCE((SELECT jsonb_agg(to_jsonb(periodo) ORDER BY fecha,hora NULLS LAST,tipo DESC,id) FROM periodo),'[]'::jsonb) AS movimientos`,[clienteId,desde,hasta]);
 if(!Array.isArray(r?.movimientos)||r.movimientos.length>600)
  throw error(400,'El rango tiene demasiados movimientos. Elige un periodo más corto para compartir una cuenta completa.');
 return {cliente,...r,incluye_delivery_en_saldo:true};
}
module.exports={actions,handleCuenta};
