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
test('historial por rango usa fechas inclusivas y filtra estado y sucursal en el servidor',async()=>{
 const calls=[];
 const sql={query:async(q,p)=>{calls.push([q,p]);return q.startsWith('SELECT COUNT')?[{cantidad:0}]:[];}};
 await assert.rejects(handle(sql,'uki:arica','worker',{action:'historial_rango',desde:'2026-12-04',hasta:'2026-11-01'}),{status:400});
 await assert.rejects(handle(sql,'uki:arica','worker',{action:'historial_rango',estado:'desconocido'}),{status:400});
 assert.equal(calls.length,0);
 await handle(sql,'uki:arica','worker',{action:'historial_rango',desde:'2026-11-01',hasta:'2026-12-04',estado:'en_cuenta'});
 for(const [q,p] of calls){
  assert.match(q,/v\.sucursal=\$1 AND v\.anulado_en IS NULL AND v\.fecha_entrega >= \$2::date AND v\.fecha_entrega <= \$3::date AND v\.cliente_id IS NOT NULL/);
  assert.deepEqual(p,['uki:arica','2026-11-01','2026-12-04']);
 }
});
test('el historial completo permite pedir páginas siguientes sin recortar al mes ni volver a contar',async()=>{
 const rows=Array.from({length:121},(_,i)=>({id,fecha_entrega:'2026-11-01',hora_entrega:'13:20',n:i}));
 const calls=[];
 const sql={query:async(q,p)=>{calls.push([q,p]);return q.startsWith('SELECT COUNT')?[{cantidad:121}]:p.length===1?rows:[rows[120]];}};
 const first=await handle(sql,'uki:arica','worker',{action:'historial_rango'});
 assert.equal(first.rows.length,120);assert.equal(first.totales.cantidad,121);
 const last=await handle(sql,'uki:arica','worker',{action:'historial_rango',cursor:first.siguiente});
 assert.equal(last.rows[0].n,120);assert.equal(last.siguiente,null);assert.equal(last.totales,null);
 assert.equal(calls.length,3);
 assert.match(calls[2][0],/\(v\.fecha_entrega,v\.hora_entrega,v\.id\) < \(\$2::date,\$3::text,\$4::uuid\)/);
 assert.deepEqual(calls[2][1],['uki:arica','2026-11-01','13:20',id]);
});
test('el documento de historial detalla compras de varios meses, delivery y el total en un solo archivo',()=>{
 const vm=require('node:vm'),fs=require('node:fs');
 const s=fs.readFileSync('firebase/ventas-fondo-aparte.js','utf8');
 const f=vm.runInNewContext(s.slice(s.indexOf(' const money='),s.indexOf(' const shareText='))+'\nlineasHistorial;');
 const docs=f([
  {fecha_entrega:'2026-12-03',hora_entrega:'17:00',partidas:[{concepto:'Handroll',cantidad:17,unitario:1500}],
   subtotal:25500,delivery:3500,cliente_nombre:'Alejandro prueba',recibe:'Ejemplo',responsable:'Local'},
  {fecha_entrega:'2026-11-28',hora_entrega:'14:00',partidas:[{concepto:'Adicional',cantidad:2,unitario:1000}],
   subtotal:2000,delivery:0,recibe:'Ejemplo B'}
 ],'Uki Regimiento Arica',{desde:'',hasta:'',estado:''},{productos:27500,delivery:3500}).join('\n');
 assert.match(docs,/Todo el historial/);
 assert.match(docs,/03\/12\/2026/);assert.match(docs,/28\/11\/2026/);
 assert.match(docs,/Cliente · Alejandro prueba/);assert.match(docs,/17 × Handroll/);assert.match(docs,/2 × Adicional/);
 assert.match(docs,/Delivery · \$3\.500/);assert.match(docs,/TOTAL DE PEDIDOS CON DELIVERY · \$31\.000/);
});
