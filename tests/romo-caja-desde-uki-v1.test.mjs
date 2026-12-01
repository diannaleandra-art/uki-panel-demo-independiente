import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {crearAceptacionRomoDesdeUki} from '../lib/romo-caja-desde-uki-v1.mjs';
import {crearOperacionRomo,limpioMedios} from '../public/romo-firebase/operacion.mjs';
import {ROMO_FIREBASE_PROJECT} from '../lib/romo-firestore-rest.mjs';
import {vistaClienteRomo} from '../lib/romo-bandeja-uki-estado.mjs';

const now=Date.parse('2026-12-01T20:00:00Z');
const caja='romo_operacion_v1/serena/',solicitudes='romo_bandeja_uki_v1/serena/solicitudes/';
const turno=caja+'turnos/actual',actor='a'.repeat(64);
function base(extra={}){
 const id=randomUUID(),turnoId=randomUUID();
 const p={id,store_id:'romo:serena',branch:'serena',estado:'pendiente',reserva_hash:'',
  codigo_pedido:'R-007',cliente:'Demostración',telefono:'+56900000000',total_indicado:7500,
  cotizacion_caja_v1:{modalidad:'delivery',subtotal:6000,envio:1500},
  mensaje:'R-007 Demostración\n\n*COCINA*\n24 piezas de pollo\n1 soya\n\n*ENTREGA*\nDelivery\n\n*PAGO*\nPago declarado',...extra};
 const records=new Map([[solicitudes+id,p],[turno,{id:turnoId,marca:'romo',local:'serena',estado:'abierto',
  version:2,numero:3,emitidos:3,porCobrar:1,porEntregar:1,totales:{...limpioMedios(),Débito:5000},base:0,ajustes:0}],
  ['uki/turno',{saldo:8500}]]);
 let queue=Promise.resolve(),fail=false,writes=0;
 const db={projectId:ROMO_FIREBASE_PROJECT,doc:path=>({path}),runTransaction(fn,{readOnly=false}={}){
  const job=queue.then(async()=>{
   const cambios=new Map();
   const receipt=await fn({get:async({path})=>{
    assert.equal(cambios.size,0,'las lecturas preceden a las escrituras');
    return {exists:records.has(path),data:()=>structuredClone(records.get(path))};
   },set({path},data){assert.equal(readOnly,false);cambios.set(path,structuredClone(data));}});
   if(fail){fail=false;throw Error('Commit no confirmado');}
   for(const [k,v] of cambios){writes++;records.set(k,v);}
   return receipt;
  });
  queue=job.catch(()=>{});return job;
 }};
 const api=crearAceptacionRomoDesdeUki({db,clock:()=>now});
 const ops=crearOperacionRomo({now:()=>now,actor:{uid:'equipo-romo',rol:'equipo'},db:{atomic:fn=>db.runTransaction(tx=>fn({
  get:async path=>{const s=await tx.get(db.doc(caja+path));return s.exists?s.data():null;},
  set:(path,data)=>tx.set(db.doc(caja+path),data)
 }))}});
 return {api,ops,id,turnoId,records,comando:{id,actor,turnoId,minutos:45},fallar:()=>{fail=true;},writes:()=>writes};
}
test('revisar es solo lectura; aceptar guarda el pedido y su comanda por cobrar en la caja existente de Romo',async()=>{
 const f=base(),antes=structuredClone(f.records);
 const r=await f.api.revisar(f.comando);
 assert.equal(r.total,7500);assert.equal(r.envio,1500);assert.equal(r.modalidad,'Delivery');
 assert.equal(r.turnoId,f.turnoId);assert.equal(f.writes(),0);
 const res=await f.api.aceptar(f.comando);
 assert.equal(res.folio,4);assert.equal(res.porCobrar,true);
 const p=f.records.get(caja+'pedidos/'+f.id),t=f.records.get(turno),s=f.records.get(solicitudes+f.id);
 assert.equal(p.cobrado,false);assert.equal(p.timbre,false);assert.equal(p.detalle,'24 piezas de pollo\n1 soya');
 assert.equal(p.minutos,45);assert.equal(p.creadoMs,now);assert.equal(p.cartaSolicitudId,s.id);
 assert.deepEqual(t.totales,antes.get(turno).totales);
 assert.equal(t.porCobrar,2);assert.equal(s.estado,'aceptada');
 assert.equal(s.flujo_uki.preparacion.estimadoEn,'2026-12-01T20:45:00.000Z');
 assert.equal(s.seguimiento_uki.metodo,null);
 assert.equal(vistaClienteRomo(s,null).estadoPedido,'aceptada');
 assert.deepEqual(f.records.get('uki/turno'),antes.get('uki/turno'));
});
test('dos teléfonos y respuesta perdida usan el mismo folio y escriben un solo pedido',async()=>{
 const f=base();
 const [a,b]=await Promise.all([
  f.api.aceptar(f.comando),f.api.aceptar({...f.comando,actor:'b'.repeat(64)})
 ]);
 assert.equal(a.folio,b.folio);assert.equal(a.repetido,false);assert.equal(b.repetido,true);
 assert.equal(f.records.get(turno).emitidos,4);assert.equal(f.writes(),4);
});
test('si no se confirma la transacción ni se acepta ni se escribe en caja',async()=>{
 const f=base(),antes=structuredClone(f.records);f.fallar();
 await assert.rejects(f.api.aceptar(f.comando),/Commit no confirmado/);
 assert.deepEqual(f.records,antes);
 assert.equal((await f.api.aceptar(f.comando)).folio,4);
});
test('rechaza otra caja, otro turno, cotización ausente o modificada y reserva existente',async()=>{
 const tarjas=[
  [base({store_id:'uki:serena'}),/no pertenece/],
  [base({total_indicado:1}),/total original/],
  [base({cotizacion_caja_v1:undefined}),/total original/],
  [base({reserva_hash:'ocupado'}),/otro equipo/]
 ];
 for(const [f,msg] of tarjas){await assert.rejects(f.api.aceptar(f.comando),msg);assert.equal(f.writes(),0);}
 const f=base();
 await assert.rejects(f.api.aceptar({...f.comando,turnoId:randomUUID()}),/turno de Romo cambió/);
 f.records.get(turno).estado='cerrado';
 await assert.rejects(f.api.revisar(f.comando),/turno abierto y confirmado/);
 assert.equal(f.writes(),0);
 assert.throws(()=>crearAceptacionRomoDesdeUki({db:{projectId:'uki'}}),/proyecto de Romo/);
});
test('el mismo pedido se puede timbrar y cobrar después con el escritor original sin sumar a Uki',async()=>{
 const f=base();await f.api.aceptar(f.comando);
 const pagos=[{medio:'Transferencia',monto:7500}];
 await assert.rejects(f.ops.cobrar({id:f.id,opId:randomUUID(),partes:pagos}),/revisaste la transferencia/);
 await assert.rejects(f.ops.cobrar({id:f.id,opId:randomUUID(),partes:pagos,transferenciaRevisada:true}),/timbre/);
 await f.ops.timbre({id:f.id,opId:randomUUID()});
 const p=await f.ops.cobrar({id:f.id,opId:randomUUID(),partes:pagos,transferenciaRevisada:true});
 assert.equal(p.cobrado,true);assert.equal(f.records.get(turno).totales.Transferencia,7500);
 assert.equal(f.records.get('uki/turno').saldo,8500);
 await assert.rejects(f.ops.cobrar({id:f.id,opId:randomUUID(),partes:pagos,transferenciaRevisada:true}),/ya está cobrado/);
});
test('la comanda larga no se pierde y la ficha base sigue dentro del límite de la caja',async()=>{
 const comanda='Roll de prueba · salsa y especificación\n'.repeat(50).trim();
 const f=base({mensaje:'R-007 Demostración\n\n*COCINA*\n'+comanda+'\n\n*ENTREGA*\nDelivery\n\n*PAGO*\nPago declarado'});
 await f.api.aceptar(f.comando);
 const p=f.records.get(caja+'pedidos/'+f.id);
 assert.equal(p.detalle.length,1500);
 assert.equal(p.cartaComanda,comanda);
});
