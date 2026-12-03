import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {crearOperacionRomo,fechaChile,prepararPedido} from '../public/romo-firebase/operacion.mjs';

const ts=Date.parse('2026-12-01T02:00:00Z');
const order=(extras={})=>({cliente:'Pedido de ensayo',detalle:'24 piezas\nSoya',modalidad:'Retiro',envio:0,subtotal:6000,minutos:35,...extras});
const op=()=>({opId:randomUUID()});
function setup(){
 const records=new Map();let chain=Promise.resolve(),fault=false;
 const db={atomic:fn=>{
  const call=chain.then(async()=>{
   const pending=new Map();let wrote=false;
   const res=await fn({get:async p=>{assert.equal(wrote,false);return records.has(p)?structuredClone(records.get(p)):null;},
    set(p,r){wrote=true;pending.set(p,structuredClone(r));}});
   if(fault){fault=false;throw Error('Operación no confirmada');}
   for(const [k,v] of pending)records.set(k,v);
   return res;
  });chain=call.catch(()=>{});return call;
 }};
 const owners=crearOperacionRomo({db,now:()=>ts,actor:{uid:'titular-romo',rol:'duena'}});
 const staff=crearOperacionRomo({db,now:()=>ts,actor:{uid:'trabajadora',rol:'equipo'}});
 return {records,owners,staff,failNext:()=>{fault=true;}};
}
test('Un turno limpio de Romo hace pedido por cobrar, timbre, cobro mixto, salida, entrega y cierre',async()=>{
 const {owners:own,staff,records}=setup();
 await assert.rejects(staff.registrar({...op(),input:order()}),/abre caja/);
 assert.throws(()=>staff.abrir({...op(),base:5000}),/Solo administración/);
 const caja=await own.abrir({...op(),base:5000});assert.equal(caja.fecha,'2026-11-30');assert.equal(fechaChile(ts),'2026-11-30');
 const create={...op(),input:order({telefono:'+56 9 0000 0000',oferta:'retiro24',proteina:'Pollo'})};
 const pedido=await staff.registrar(create);assert.equal(pedido.cobrado,false);assert.equal(pedido.folio,1);
 assert.equal((await staff.registrar(create)).repetido,true);
 assert.equal(records.get('turnos/actual').emitidos,1);
 const pay={...op(),id:pedido.id,partes:[{medio:'Efectivo',monto:1000},{medio:'Transferencia',monto:5000}]};
 await assert.rejects(staff.cobrar(pay),/revisaste la transferencia/);
 await assert.rejects(staff.cobrar({...pay,transferenciaRevisada:true}),/Confirma el timbre/);
 await staff.timbre({...op(),id:pedido.id});
 assert.equal((await staff.cobrar({...pay,transferenciaRevisada:true})).cobrado,true);
 assert.equal((await staff.cobrar({...pay,transferenciaRevisada:true})).repetido,true);
 await assert.rejects(staff.cobrar({...pay,...op(),transferenciaRevisada:true}),/ya está cobrado/);
 await staff.ajustar({...op(),tipo:'gasto',monto:300,concepto:'Insumo de ensayo'});
 await staff.entregar({...op(),id:pedido.id});
 const closeOp={...op(),contado:5600};
 assert.throws(()=>staff.cerrar(closeOp),/Solo administración/);
 const closed=await own.cerrar(closeOp);
 assert.equal(closed.esperado,5700);assert.equal(closed.diferencia,-100);assert.equal(closed.porCobrar,0);assert.equal(closed.porEntregar,0);
 assert.deepEqual(await own.cerrar(closeOp),closed);assert.equal(records.get('cierres/'+caja.id).id,caja.id);
 assert.equal([...records.values()].filter(x=>x.tipo==='cobro').length,1);
 assert.ok([...records.values()].every(x=>x.marca==='romo'&&x.local==='serena'));
});

test('Dos teléfonos emiten folios diferentes y no pueden cobrar dos veces',async()=>{
 const {owners,staff,records}=setup();await owners.abrir({...op(),base:0});
 const [a,b]=await Promise.all([owners.registrar({...op(),input:order()}),staff.registrar({...op(),input:order()})]);
 assert.deepEqual([a.folio,b.folio],[1,2]);
 const cobro=()=>({...op(),id:a.id,partes:[{medio:'Débito',monto:6000}]});
 const results=await Promise.allSettled([owners.cobrar(cobro()),staff.cobrar(cobro())]);
 assert.deepEqual(results.map(r=>r.status),['fulfilled','rejected']);
 assert.equal(records.get('turnos/actual').totales.Débito,6000);
});

test('Un cobro pendiente puede pasar a un nuevo turno sin modificar el cierre anterior',async()=>{
 const {owners,staff}=setup();await owners.abrir({...op(),base:0});
 const p=await staff.registrar({...op(),input:order()});const first=await owners.cerrar({...op(),contado:0});
 assert.equal(first.porCobrar,1);
 const next=await owners.abrir({...op(),base:5000});
 const paid=await staff.cobrar({...op(),id:p.id,partes:[{medio:'Efectivo',monto:6000}]});
 assert.equal(paid.cobroTurno,next.id);
 assert.equal((await owners.cerrar({...op(),contado:11000})).porCobrar,0);
});

test('No se cancela un cobro, no se inventa efectivo y una escritura fallida deja todo sin cambios',async()=>{
 const f=setup();await f.owners.abrir({...op(),base:0});
 const cmd={...op(),input:order()};f.failNext();await assert.rejects(f.staff.registrar(cmd),/no confirmada/);
 assert.equal(f.records.get('turnos/actual').numero,0);assert.equal(f.records.has('pedidos/'+cmd.opId),false);
 const p=await f.staff.registrar(cmd);
 await assert.rejects(f.staff.ajustar({...op(),tipo:'retiro',monto:100,concepto:'Ensayo'}),/supera el efectivo/);
 await f.staff.cobrar({...op(),id:p.id,partes:[{medio:'Efectivo',monto:6000}]});
 await assert.rejects(f.staff.cancelar({...op(),id:p.id,motivo:'Prueba'}),/ya fue cobrado/);
 assert.throws(()=>prepararPedido(order({oferta:'retiro24',proteina:'Camarón'})),/solo retiro/);
 assert.throws(()=>prepararPedido(order({modalidad:'Delivery'})),/Revisa/);
});

test('Los $300 de la carta no se suman al cálculo que corresponde al repartidor',async()=>{
 const {deliveryParaRepartidorRomo}=await import('../public/romo-firebase/operacion.mjs');
 const p={modalidad:'Delivery',envio:1800,tarifaCartaConRecargo:1800};
 assert.equal(deliveryParaRepartidorRomo(p),1500);
 assert.equal(p.envio,1800);
 assert.equal(deliveryParaRepartidorRomo({modalidad:'Delivery',envio:1800}),1800);
 assert.equal(deliveryParaRepartidorRomo({...p,envio:2200}),2200);
});
