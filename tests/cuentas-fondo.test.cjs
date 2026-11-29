'use strict';
const assert=require('node:assert/strict'),test=require('node:test'),vm=require('node:vm'),fs=require('node:fs');
const {handle,validate}=require('../lib/ventas-fondo-aparte.cjs');
const client='00000000-0001-4000-8000-000000000002',id='00000000-0001-4000-8000-000000000003',store='uki:arica';
test('ventas de cuenta piden responsable, sin sumar delivery al cargo',()=>{
 const sale={id,fecha:'2026-11-30',hora:'21:30',recibe:'Ejemplo',cliente_id:client,responsable:'Fernanda',delivery:2000,
 partidas:[{concepto:'Handroll',cantidad:31,unitario:1500}]};
 assert.equal(validate(sale).subtotal,46500);assert.equal(validate(sale).responsable,'Fernanda');
 assert.throws(()=>validate({...sale,responsable:''}),/quién envía/);
});
test('cuentas separadas por local y abonos con referencia reutilizable',async()=>{
 const body={action:'abonar',cliente_id:client,id,fecha:'2026-11-29',monto:20000,nota:''};
 const abono={id,cliente_id:client,fecha:body.fecha,monto:body.monto,nota:''};
 const db={query:async(q,p)=>{
  assert.equal(p[0],store);
  if(q.includes('ventas_fondo_clientes'))return [{id:client,nombre:'Cliente ejemplo'}];
  if(q.startsWith('INSERT')){assert.match(q,/ON CONFLICT DO NOTHING/);return [];}
  return [abono];
 }};
 assert.deepEqual((await handle(db,store,'worker',body)).abono,abono);
 await assert.rejects(handle(db,store,'worker',{...body,monto:1000}),{status:409});
 await assert.rejects(handle({query:async()=>[]},'uki:serena','worker',body),{status:404});
});
test('estado de cuenta conserva bloques por día, abono, local y excluye delivery del saldo',async()=>{
 const script=fs.readFileSync(fs.existsSync('firebase/ventas-fondo-aparte.js')?'firebase/ventas-fondo-aparte.js':'public/romo-panel-qa/ventas-fondo-aparte.js','utf8');
 const src=script.slice(script.indexOf(' const money='),script.indexOf(' const shareText='));
 const fn=vm.runInNewContext(src+'\nlineasCuenta;');
 const c={cliente:{id:client,nombre:'Cuenta de prueba'},saldo_anterior:0,compras:46500,pagado:20000,saldo:26500,movimientos:[
  {tipo:'compra',fecha:'2026-11-23',hora:'18:30',recibe:'Cliente',responsable:'Fernanda',cargo:15000,delivery:2000,partidas:[{concepto:'Clásico',cantidad:10,unitario:1500}]},
  {tipo:'compra',fecha:'2026-11-24',hora:'18:00',recibe:'Cliente',responsable:'Fernanda',cargo:31500,delivery:0,partidas:[{concepto:'Clásico',cantidad:21,unitario:1500}]},
  {tipo:'abono',fecha:'2026-11-25',abono:20000,nota:''}
 ]};
 const t=fn(c,'Uki Regimiento Arica','2026-11-23','2026-11-25').join('\n');
 assert.match(t,/lunes/);assert.match(t,/martes/);assert.match(t,/miércoles/);
 assert.match(t,/Sale de Uki Regimiento Arica/);assert.match(t,/Responsable del envío · Fernanda/);
 assert.match(t,/Delivery · \$2\.000 \(fuera del saldo/);assert.match(t,/SALDO FINAL · Por pagar \$26\.500/);
});
test('pago directo no se registra sobre una venta de cuenta',async()=>{
 const db={query:async(q,p)=>q.startsWith('UPDATE')?(assert.match(q,/AND cliente_id IS NULL/),[]):[{id,cliente_id:client}]};
 await assert.rejects(handle(db,store,'worker',{action:'pagar',id}),{status:409});
});
