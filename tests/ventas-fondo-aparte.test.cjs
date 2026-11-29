'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {validate,handle}=require('../lib/ventas-fondo-aparte.cjs');
const id='896bd7de-7dc0-40ab-8f6c-6017fd21c520';
const body={action:'guardar',id,fecha:'2026-11-29',hora:'18:30',recibe:'Camila',delivery:2000,
 partidas:[{concepto:'Handroll clásico',cantidad:10,unitario:1500},{concepto:'Handroll premium',cantidad:5,unitario:1800}]};
function database(){
 const rows=new Map(),queries=[];
 return {rows,queries,query:async (q,p)=>{
  assert.match(q,/public\.ventas_fondo_aparte_v1/);queries.push(q);
  const k=p[0]+'|'+p[1],v=rows.get(k);
  if(q.startsWith('INSERT')){
   if(v)return [];
   const row={id:p[1],fecha_entrega:p[2],hora_entrega:p[3],recibe:p[4],partidas:JSON.parse(p[5]),subtotal:p[6],delivery:p[7],huella:p[9],pagado_en:null};
   rows.set(k,row);return [row];
  }
  if(q.startsWith('UPDATE')){if(!v||v.pagado_en)return [];v.pagado_en='2026-11-29T19:30:00Z';return [v];}
  if(q.includes('COUNT(*)'))return [{cantidad:0,por_cobrar:0,pagado:0}];
  return v?[v]:[];
 }};
}
test('calcula 24000 para el fondo y 26000 para cliente, sin aceptar subtotal del navegador',()=>{
 const v=validate({...body,subtotal:1});
 assert.equal(v.subtotal,24000);assert.equal(v.subtotal+v.delivery,26000);
 for(const update of [{fecha:'2026-02-30'},{hora:'25:00'},{delivery:-1},{recibe:' '},{partidas:[]},{partidas:[{concepto:'x',cantidad:0,unitario:1500}]}])
  assert.throws(()=>validate({...body,...update}));
});
test('reintentar guardar y pagar actualiza un solo registro y no permite cruzar sucursal',async()=>{
 const sql=database();
 const save=await handle(sql,'uki:arica','worker',body);
 const retry=await handle(sql,'uki:arica','worker',body);
 assert.equal(save.venta.id,retry.venta.id);assert.equal(sql.rows.size,1);
 assert.equal(save.venta.pagado_en,null);
 await assert.rejects(handle(sql,'uki:arica','worker',{...body,delivery:1000}),{status:409});
 await assert.rejects(handle(sql,'uki:serena','worker',{action:'pagar',id}),{status:404});
 const pago=await handle(sql,'uki:arica','worker',{action:'pagar',id});
 const otro=await handle(sql,'uki:arica','worker',{action:'pagar',id});
 assert.equal(pago.venta.pagado_en,otro.venta.pagado_en);assert.equal(sql.rows.size,1);
});
test('solo suma productos y rechaza acciones de caja o de pedido',async()=>{
 const sql=database();
 await handle(sql,'romo:serena','worker',{action:'listar',mes:'2026-11'});
 assert.ok(sql.queries.some(x=>x.includes('SUM(subtotal)')&&!x.includes('SUM(delivery)')));
 await assert.rejects(handle(sql,'romo:serena','worker',{action:'guardar_cierre'}),{status:400});
 await assert.rejects(handle(sql,'romo:arica','worker',body),{status:403});
});
