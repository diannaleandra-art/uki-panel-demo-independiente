'use strict';
const {identidad}=require('./uki-inventario-facturas-live.cjs');
const ids={
 arica:['47278e71-42d5-4156-8d07-6d1d2101d50b'],
 serena:['94560de2-f0dd-4ea3-8a9c-b84dc7787cdc'],
 'serena-compartida':['94560de2-f0dd-4ea3-8a9c-b84dc7787cdc','e8c2323c-030c-48c6-8861-64029df112fe']
};
const err=(status,message)=>Object.assign(Error(message),{status});
const purchaseId=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const matchFolio="ltrim(substring(lower(trim(m.referencia)) from '^(?:(?:factura(?: electrónica| exenta| electrónica exenta)?|folio)\\s*[#n°º.:\\-]*\\s*)?([0-9]{1,15})$'),'0')=ltrim($4,'0')";
const matchSite=`(EXISTS (SELECT 1 FROM public.fin_compra_repartos r WHERE r.compra_id=m.id AND r.sucursal_id=ANY($5::uuid[]))
 OR (NOT EXISTS (SELECT 1 FROM public.fin_compra_repartos r WHERE r.compra_id=m.id)
  AND (m.sucursal_id=ANY($5::uuid[]) OR (m.sucursal_id IS NULL
   AND m.negocio_id IN (SELECT negocio_id FROM public.fin_sucursales WHERE id=ANY($5::uuid[]))))))`;
const keyWhere='bodega=$1 AND rut_emisor=$2 AND tipo_doc=$3 AND folio=$4';
const cols='m.id,m.proveedor,m.referencia,m.fecha::text AS fecha,m.monto,m.estado,b.nombre AS negocio,s.nombre AS local';
const display=r=>({id:r.id,proveedor:r.proveedor,referencia:r.referencia,fecha:r.fecha,monto:Number(r.monto),estado:r.estado,negocio:r.negocio,local:r.local});
async function manage(fin,inventory,input,shared,{action='consulta',uid=''}={}){
 const store=String(input.bodega||'');
 if(!['arica','serena'].includes(store))throw err(400,'Revisa la bodega de la recepción.');
 const {rut,tipo,folio}=identidad(input);
 if(!/[1-9]/.test(folio))throw err(400,'Revisa el folio de la recepción.');
 const key=[store,rut,tipo,folio];
 if(action!=='consulta'&&(!purchaseId.test(String(input.compra_id||''))||input.confirmado!==true))
  throw err(400,'Selecciona y confirma una compra.');
 const scope=[...key,ids[store==='serena'&&shared?'serena-compartida':store]];
 const inv=await inventory.query('SELECT 1 FROM public.uki_factura_recepciones_live WHERE branch=$1 AND rut_emisor=$2 AND tipo_doc=$3 AND folio=$4 LIMIT 1',key);
 if(!inv.length)throw err(404,'No se encontró una recepción de ese documento en esta bodega.');
 if(action==='desvincular'){
  const rows=await fin.query('DELETE FROM public.fin_compra_recepcion_v1 WHERE '+keyWhere+' AND compra_id=$5::uuid RETURNING compra_id',[...key,input.compra_id]);
  if(!rows.length)throw err(409,'El vínculo cambió. Consulta la recepción otra vez.');
  return {desvinculado:true};
 }
 if(action==='vincular'){
  // Una sola escritura, sin tocar el pago, el movimiento ni las cantidades de la bodega.
  const rows=await fin.query(`INSERT INTO public.fin_compra_recepcion_v1(bodega,rut_emisor,tipo_doc,folio,compra_id,vinculado_por)
    SELECT $1,$2,$3,$4,m.id,$7 FROM public.fin_movimientos m
    WHERE m.id=$6::uuid AND m.tipo='compra' AND m.fuente='factura' AND m.estado<>'anulado'
      AND ${matchFolio} AND ${matchSite}
    ON CONFLICT DO NOTHING RETURNING compra_id`,[...scope,input.compra_id,uid]);
  if(rows.length)return {vinculado:true};
  const [old]=await fin.query('SELECT compra_id FROM public.fin_compra_recepcion_v1 WHERE '+keyWhere,key);
  if(String(old?.compra_id)===input.compra_id)return {vinculado:true};
  throw err(409,'La compra ya está vinculada a otra recepción de esta bodega o dejó de coincidir. Consulta nuevamente.');
 }
 const relationships=' JOIN public.fin_negocios b ON b.id=m.negocio_id LEFT JOIN public.fin_sucursales s ON s.id=m.sucursal_id';
 const current=await fin.query(`SELECT ${cols} FROM public.fin_compra_recepcion_v1 v
   JOIN public.fin_movimientos m ON m.id=v.compra_id ${relationships}
   WHERE ${keyWhere}`,key);
 if(current.length)return {compra:display(current[0]),candidatas:[]};
 // El folio por sí solo no identifica al emisor. Nunca se vincula sin que la persona confirme.
 const options=await fin.query(`SELECT ${cols} FROM public.fin_movimientos m ${relationships}
  WHERE m.tipo='compra' AND m.fuente='factura' AND m.estado<>'anulado'
    AND $1::text IS NOT NULL AND $2::text IS NOT NULL AND $3::text IS NOT NULL
    AND ${matchFolio} AND ${matchSite}
    AND NOT EXISTS(SELECT 1 FROM public.fin_compra_recepcion_v1 v WHERE v.compra_id=m.id AND v.bodega=$1)
    ORDER BY m.fecha DESC,m.id LIMIT 31`,scope);
 return {compra:null,candidatas:options.slice(0,30).map(display),limitado:options.length>30};
}
module.exports={manage};
