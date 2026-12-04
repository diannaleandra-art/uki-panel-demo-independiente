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
test('estado de cuenta conserva bloques por día, abono y local, con saldo que incluye delivery',async()=>{
 const script=fs.readFileSync(fs.existsSync('firebase/ventas-fondo-aparte.js')?'firebase/ventas-fondo-aparte.js':'public/romo-panel-qa/ventas-fondo-aparte.js','utf8');
 const src=script.slice(script.indexOf(' const money='),script.indexOf(' const shareText='));
 const fn=vm.runInNewContext(src+'\nlineasCuenta;');
 const c={cliente:{id:client,nombre:'Cuenta de prueba'},incluye_delivery_en_saldo:true,saldo_anterior:0,compras:46500,pagado:20000,saldo:28500,movimientos:[
  {tipo:'compra',fecha:'2026-11-23',hora:'18:30',recibe:'Cliente',responsable:'Fernanda',cargo:15000,delivery:2000,
   partidas:[{concepto:'Clásico',cantidad:9,unitario:1500},{concepto:'Adicional camarón',cantidad:2,unitario:750}]},
  {tipo:'compra',fecha:'2026-11-24',hora:'18:00',recibe:'Cliente',responsable:'Fernanda',cargo:31500,delivery:0,partidas:[{concepto:'Clásico',cantidad:21,unitario:1500}]},
  {tipo:'abono',fecha:'2026-11-25',abono:20000,nota:''}
 ]};
 const t=fn(c,'Uki Regimiento Arica','2026-11-23','2026-11-25').join('\n');
 assert.match(t,/lunes/);assert.match(t,/martes/);assert.match(t,/miércoles/);
 assert.match(t,/Sale de Uki Regimiento Arica/);assert.match(t,/Responsable del envío · Fernanda/);
 assert.match(t,/Delivery · \$2\.000/);assert.match(t,/SALDO FINAL CON DELIVERY · Por pagar \$28\.500/);
 assert.match(t,/2 × Adicional camarón.*\$1\.500/);
 assert.match(t,/TOTAL DEL PEDIDO CON DELIVERY · \$17\.000/);
 assert.match(t,/TOTAL DE PEDIDOS CON DELIVERY · \$48\.500/);
});
test('en el historial del cliente el total queda visible y los adicionales se pueden desplegar juntos',()=>{
 const script=fs.readFileSync('firebase/ventas-fondo-aparte.js','utf8');
 const src=script.slice(script.indexOf(' const money='),script.indexOf(' const shareText='));
 const node=tag=>({tag,textContent:'',children:[],append(x){this.children.push(x);}});
 const {muestraCuenta,lineasCuenta}=vm.runInNewContext(src+'\n({muestraCuenta,lineasCuenta});',{document:{createElement:node}});
 const cuenta={cliente:{nombre:'Cliente'},incluye_delivery_en_saldo:true,saldo_anterior:102900,compras:63300,pagado:10000,saldo:158700,movimientos:[
  {tipo:'compra',fecha:'2026-12-03',hora:'17:00',cargo:63300,delivery:2500,abono:0,recibe:'Cliente',
   responsable:'Camila',partidas:[{concepto:'Handroll',cantidad:40,unitario:1500},{concepto:'Adicional queso',cantidad:3,unitario:1100}]},
  {tipo:'abono',fecha:'2026-12-04',cargo:0,abono:10000,nota:'Primer abono'}
 ]};
 const copia=structuredClone(cuenta);
 const panel=node('div');
 muestraCuenta(panel,cuenta,'Uki Regimiento Arica');
 const aplanar=x=>[x,...x.children.flatMap(aplanar)];
 const elementos=aplanar(panel);
 const detalle=elementos.find(x=>x.tag==='details');
 const mostrar=elementos.find(x=>x.tag==='button');
 const compra=elementos.find(x=>x.tag==='article');
 assert.match(compra.children[1].textContent,/Total del pedido con delivery · \$65\.800/);
 assert.ok(aplanar(detalle).some(x=>x.textContent==='3 × Adicional queso · $1.100 c/u = $3.300'));
 mostrar.onclick();assert.equal(detalle.open,true);mostrar.onclick();assert.equal(detalle.open,false);
 assert.ok(elementos.some(x=>x.textContent.includes('Saldo con delivery después de este movimiento · Por pagar $168.700')));
 assert.ok(elementos.some(x=>x.textContent.includes('Saldo final con delivery · Por pagar $158.700')));
 assert.ok(elementos.some(x=>x.textContent==='Primer abono'));
 assert.match(lineasCuenta(cuenta,'Uki Regimiento Arica','2000-01-01','2026-12-04').join('\n'),/Historial completo hasta 04\/12\/2026/);
 assert.deepEqual(cuenta,copia);
});
test('un delivery no registrado no se muestra como gratis ni cambia el saldo',()=>{
 const script=fs.readFileSync('firebase/ventas-fondo-aparte.js','utf8');
 const src=script.slice(script.indexOf(' const money='),script.indexOf(' const shareText='));
 const compartir=vm.runInNewContext(src+'\nlineasCuenta;');
 const c={cliente:{nombre:'Cliente'},saldo_anterior:0,compras:10000,pagado:0,saldo:10000,movimientos:[
  {tipo:'compra',fecha:'2026-12-01',cargo:10000,delivery:null,partidas:[]}
 ]};
 const t=compartir(c,'Uki Regimiento Arica','2026-12-01','2026-12-04').join('\n');
 assert.match(t,/Delivery · No registrado/);
 assert.match(t,/TOTAL DEL PEDIDO CON DELIVERY · No disponible/);
 assert.match(t,/SALDO FINAL DEL FONDO \(SIN DELIVERY\) · Por pagar \$10\.000/);
});
test('omitir un movimiento solo oculta el detalle en el documento y conserva el saldo',()=>{
 const script=fs.readFileSync('firebase/ventas-fondo-aparte.js','utf8');
 const src=script.slice(script.indexOf(' const money='),script.indexOf(' const shareText='));
 const compartir=vm.runInNewContext(src+'\nlineasCuenta;');
 const c={cliente:{nombre:'Cliente'},incluye_delivery_en_saldo:true,saldo_anterior:0,compras:10000,pagado:2000,saldo:9000,movimientos:[
  {id,tipo:'compra',fecha:'2026-12-01',cargo:10000,delivery:1000,
   partidas:[{concepto:'Nombre para ocultar',cantidad:1,unitario:10000}]},
  {id,tipo:'abono',fecha:'2026-12-01',abono:2000}
 ]};
 const t=compartir(c,'Uki Regimiento Arica','2026-12-01','2026-12-04',new Set(['compra:'+id])).join('\n');
 assert.doesNotMatch(t,/Nombre para ocultar/);
 assert.match(t,/Movimientos omitidos del detalle · 1/);
 assert.match(t,/Abono recibido/);
 assert.match(t,/SALDO FINAL CON DELIVERY · Por pagar \$9\.000/);
 assert.equal(c.movimientos.length,2);
});
test('edición valida el contenido, usa revisión y guarda la auditoría en la misma sentencia',async()=>{
 const op='00000000-0001-4000-8000-000000000004';
 const body={action:'editar_movimiento',tipo:'compra',id,operacion_id:op,cliente_id:client,
  revision_fondo:0,motivo:'Fecha equivocada',fecha:'2026-11-30',hora:'20:00',recibe:'Marta',responsable:'Luz',
  delivery:1000,partidas:[{concepto:'Producto',cantidad:2,unitario:1500}]};
 const queries=[];
 const sql={query:async(q,p)=>{
  queries.push([q,p]);
  return q.startsWith('WITH')?[{id:op,movimiento_id:id,tipo:'compra',accion:'editar'}]:[];
 }};
 await assert.rejects(handle(sql,store,'worker',{...body,fecha:'2026-11-31'}),{status:400});
 assert.equal(queries.length,0);
 await handle(sql,store,'worker',body);
 assert.match(queries[1][0],/sucursal=\$1 AND v\.id=\$2 AND v\.cliente_id=\$3 AND v\.revision_fondo=\$4 AND v\.anulado_en IS NULL FOR UPDATE/);
 assert.match(queries[1][0],/v\.pagado_en IS NULL OR v\.subtotal\+v\.delivery=\$14::integer\+\$15::integer/);
 assert.match(queries[1][0],/INSERT INTO public\.ventas_fondo_correcciones_v1/);
 assert.equal(queries[1][1][13],3000);
 assert.doesNotMatch(queries[1][0],/DELETE FROM/);
});
test('pago directo no se registra sobre una venta de cuenta',async()=>{
 const db={query:async(q,p)=>q.startsWith('UPDATE')?(assert.match(q,/AND cliente_id IS NULL/),[]):[{id,cliente_id:client}]};
 await assert.rejects(handle(db,store,'worker',{action:'pagar',id}),{status:409});
});
