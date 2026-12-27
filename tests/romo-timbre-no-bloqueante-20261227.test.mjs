import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {crearOperacionRomo,limpioMedios} from '../public/romo-firebase/operacion.mjs';
function f(){
 const id=randomUUID(),turnoId=randomUUID(); const p={id,turnoId,marca:'romo',local:'serena',cartaSolicitudId:id,telefono:'+56912345678',cliente:'Prueba',subtotal:16000,envio:3900,total:19900,modalidad:'Delivery',timbre:false,cobrado:false,entregado:false,cancelado:false};
 const records=new Map([['pedidos/'+id,p],['turnos/actual',{id:turnoId,marca:'romo',local:'serena',estado:'abierto',version:1,totales:limpioMedios(),base:0,ajustes:0,porCobrar:1,porEntregar:1}]]);
 let chain=Promise.resolve();
 const db={atomic:fn=>{const job=chain.then(async()=>{const w=new Map();const res=await fn({get:async k=>structuredClone(records.get(k)),set:(k,v)=>w.set(k,structuredClone(v))});for(const [k,v] of w)records.set(k,v);return res;});chain=job.catch(()=>{});return job;}};
 return {id,records,ops:crearOperacionRomo({db,actor:{uid:'prueba',rol:'equipo'}})};
}
test('Romo: editar pendiente, confirmar mixto, reintentar y entregar sin timbre, enviar después sin duplicar',async()=>{
 const {id,records,ops}=f();
 await ops.editar({id,opId:randomUUID(),responsable:'Prueba',borrador:{cliente:'Prueba',telefono:'+56912345678',modalidad:'Delivery',comanda:'Pedido corregido',subtotal:16000,envio:3900}});
 const c={id,opId:randomUUID(),partes:[{medio:'Edenred',monto:12000},{medio:'Efectivo',monto:7900}]};
 const [p,r]=await Promise.all([ops.cobrar(c),ops.cobrar(c)]);
 assert.equal(p.cobrado,true);assert.equal(p.timbre,false);assert.equal(r.repetido,true);
 await assert.rejects(ops.cobrar({...c,opId:randomUUID()}),/ya está cobrado/);
 await ops.entregar({id,opId:randomUUID()});
 const t=records.get('turnos/actual');assert.equal(t.porCobrar,0);assert.equal(t.porEntregar,0);assert.equal(t.totales.Edenred,12000);assert.equal(t.totales.Efectivo,7900);
 await ops.timbre({id,opId:randomUUID()});assert.equal(records.get('pedidos/'+id).timbre,true);assert.deepEqual(records.get('turnos/actual').totales,t.totales);
});
test('Romo: transferencias reales requieren confirmación; medios incorrectos no registran dinero',async()=>{
 const {id,records,ops}=f();
 await assert.rejects(ops.cobrar({id,opId:randomUUID(),partes:[{medio:'Transferencia',monto:19900}]}),/revisaste la transferencia/);
 await assert.rejects(ops.cobrar({id,opId:randomUUID(),partes:[{medio:'Efectivo',monto:16000}]}),/exactamente/);
 assert.deepEqual(records.get('turnos/actual').totales,limpioMedios());assert.equal(records.get('pedidos/'+id).cobrado,false);
});
