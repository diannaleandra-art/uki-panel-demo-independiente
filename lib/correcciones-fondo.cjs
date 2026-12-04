'use strict';
const {createHash}=require('node:crypto');
const actions=new Set(['editar_movimiento','anular_movimiento']);
async function corregir(sql,store,uid,b,{date,uuid,error,clean,money,validate}){
 const accion=b.action==='editar_movimiento'?'editar':'anular';
 const esCompra=b.tipo==='compra';
 if((!esCompra&&b.tipo!=='abono')||![b.id,b.cliente_id,b.operacion_id].every(v=>typeof v==='string'&&uuid.test(v))||
   !Number.isInteger(b.revision_fondo)||b.revision_fondo<0||b.revision_fondo>=2147483647)
  throw error(400,'No se identificó la versión del movimiento. Actualiza la cuenta.');
 const motivo=clean(b.motivo,200);
 if(motivo.length<3||motivo.length>200)throw error(400,'Escribe el motivo de la corrección (3 a 200 caracteres).');
 const params=[store,b.id,b.cliente_id,b.revision_fondo,b.operacion_id,uid,b.tipo,accion,motivo];
 const tabla=esCompra?'ventas_fondo_aparte_v1':'ventas_fondo_abonos_v1';
 let valores='anulado_en=now()',condicion='';
 if(accion==='editar'){
  if(esCompra){
   const v=validate({...b,id:b.id,cliente_id:b.cliente_id});
   valores='fecha_entrega=$10::date,hora_entrega=$11,recibe=$12,partidas=$13::jsonb,subtotal=$14,delivery=$15,responsable=$16';
   params.push(v.fecha,v.hora,v.recibe,JSON.stringify(v.partidas),v.subtotal,v.delivery,v.responsable);
   // Una venta marcada pagada ya tiene un pago completo. La edición no debe cambiar su monto.
   condicion=' AND (v.pagado_en IS NULL OR v.subtotal+v.delivery=$14::integer+$15::integer)';
  }else{
   const nota=clean(b.nota,100);
   if(!date(b.fecha)||!money(b.monto,1,100000000)||nota.length>100)
    throw error(400,'Revisa la fecha, el monto y la nota del abono.');
   valores='fecha=$10::date,monto=$11,nota=$12';
   params.push(b.fecha,b.monto,nota);
   condicion=" AND $10::date<=(now() AT TIME ZONE 'America/Santiago')::date";
  }
 }
 const firma=createHash('sha256').update(JSON.stringify(params)).digest('hex');
 const anterior=await sql.query(`SELECT movimiento_id,tipo,accion,nuevo->>'firma_operacion' AS firma
  FROM public.ventas_fondo_correcciones_v1 WHERE sucursal=$1 AND cliente_id=$2 AND id=$3`,[store,b.cliente_id,b.operacion_id]);
 if(anterior.length){
  if(anterior[0].firma!==firma)throw error(409,'Esa corrección ya se usó con otro contenido.');
  return {correccion:{id:b.operacion_id,movimiento_id:b.id,tipo:b.tipo,accion}};
 }
 params.push(firma);
 const paramFirma='$'+params.length;
 const rows=await sql.query(`WITH previo AS (
   SELECT v.id,to_jsonb(v) AS anterior FROM public.${tabla} v
   WHERE v.sucursal=$1 AND v.id=$2 AND v.cliente_id=$3 AND v.revision_fondo=$4 AND v.anulado_en IS NULL FOR UPDATE
  ), cambio AS (
   UPDATE public.${tabla} v SET ${valores},revision_fondo=v.revision_fondo+1
   FROM previo p WHERE v.sucursal=$1 AND v.id=p.id AND v.cliente_id=$3 AND v.revision_fondo=$4
    AND v.anulado_en IS NULL${condicion}
   RETURNING v.id,p.anterior,to_jsonb(v) AS nuevo
  )
  INSERT INTO public.ventas_fondo_correcciones_v1(sucursal,id,cliente_id,movimiento_id,tipo,accion,motivo,actor,anterior,nuevo)
  SELECT $1,$5,$3,c.id,$7,$8,$9,$6,c.anterior,c.nuevo||jsonb_build_object('firma_operacion',${paramFirma}::text) FROM cambio c
  RETURNING id,movimiento_id,tipo,accion`,params);
 if(!rows.length)throw error(409,esCompra&&accion==='editar'
  ?'No se guardó. Si la compra ya tenía un pago completo, su total con delivery no se puede cambiar. Si el registro cambió, actualiza la cuenta.'
  :'No se guardó. Revisa la fecha y actualiza la cuenta por si el movimiento cambió.');
 return {correccion:rows[0]};
}
module.exports={actions,corregir};
