import test from 'node:test';
import assert from 'node:assert/strict';
import {consultarResumenDetalleRomo,guardarPlanCierreRomo,proyectarPlanReparto} from '../lib/romo-resumen-turno-detalle.mjs';
import {ROMO_FIREBASE_PROJECT} from '../lib/romo-firestore-rest.mjs';
import {limpioMedios} from '../public/romo-firebase/operacion.mjs';
const id='00000000-0000-4000-8000-000000000001',propio={marca:'romo',local:'serena'};
const m=(i,tipo,monto,x={})=>({...propio,id:'00000000-0000-4000-8000-00000000000'+i,turnoId:id,tipo,monto,medio:'Efectivo',
 fechaMs:1796313000000+i,concepto:tipo,...x});
const orden=(i,x)=>({...propio,id:'10000000-0000-4000-8000-00000000000'+i,turnoId:id,folio:i,cliente:'Cliente '+i,
  modalidad:'Delivery',envio:2500,cancelado:false,cobrado:false,...x});
const pedidos=[orden(1,{cobrado:true,cobroTurno:id,entregado:true,detalleCobro:{externo:{local:'Otra caja',envio:1000}}}),
 orden(2,{}),orden(3,{cancelado:true})];
const anterior=orden(4,{turnoId:'00000000-0000-4000-8000-000000000099',cobroTurno:id,cobrado:true,envio:2000});
const u={...propio,id,fecha:'2026-12-03',estado:'abierto',base:10000,ajustes:-4000,porCobrar:1,porEntregar:1,
 totales:{...limpioMedios(),Efectivo:13000},desgloseMovimientos:{gastos:2000,gastosEfectivo:1000,retiros:0,repartidorDia:3000,
  repartidorDiaEfectivo:3000,repartidorAnterior:0,repartidorAnteriorEfectivo:0},
 complementosCobro:{propinas:1000,propinasEfectivo:1000,otroLocal:1000},
 movimientosExtra:{apps:{'Uber Eats':5000,PedidosYa:0,Rappi:0,Otros:0},deliveryManual:1500,chicaInicial:3000,chicaGastos:500}};
const movimientos=[m(1,'delivery-manual',1500),m(2,'delivery-manual',900,{reversado:true}),m(3,'gasto',1000),
 m(4,'gasto',1000,{medio:'Transferencia'}),m(5,'reparto-dia',3000),m(6,'chica-gasto',500),m(7,'propina-manual',1000)];
const db=(movs=movimientos)=>({projectId:ROMO_FIREBASE_PROJECT,doc:s=>s,runTransaction(fn,o){
 assert.equal(o.readOnly,true);
 return fn({get:async()=>({exists:true,data:()=>u}),query:async(_p,q)=>q.from[0].collectionId==='movimientos'?movs:
  q.where.fieldFilter.field.fieldPath==='turnoId'?pedidos:[pedidos[0],anterior]});
}});
test('entregas una por una: pendientes sí, cancelados no, manuales no son venta',async()=>{
 const {resumen:r}=await consultarResumenDetalleRomo({db:db()});
 assert.deepEqual(r.delivery.pedidos.map(p=>[p.folio,p.entregado]),[[1,true],[2,false]]);
 assert.equal(r.delivery.manuales.length,1);
 assert.equal(r.delivery.total,6500);
 assert.equal(r.delivery.cobradoEnRomo,3500);assert.equal(r.delivery.cobradoFuera,1000);
 assert.equal(r.venta,18000);assert.equal(r.ventaSinDelivery,14500);
 assert.equal(r.final,13000);assert.equal(r.efectivoEsperado,19000);
 assert.equal(r.movimientos.filter(m=>m.tipo==='gasto').length,2);
});
test('si el listado de gastos o delivery manual no reconcilia, no entrega un desglose parcial',async()=>{
 await assert.rejects(consultarResumenDetalleRomo({db:db(movimientos.slice(1))}),{status:409});
 await assert.rejects(consultarResumenDetalleRomo({db:db(movimientos.filter(m=>m.id!==movimientos[2].id))}),{status:409});
});
test('la base de reparto de Romo se guarda sin alterar saldos. Comparar versión y bandeja antes de cerrar.',async()=>{
 const saves=new Map(),arg={turnoId:id,revision:7,habitual:'Romo fijo',repartidor:'Apoyo',base:17000,responsable:'Jefa',
  observaciones:'Revisado\nSin diferencias',preparar:true,actor:'a'.repeat(64)};
 const fake=pending=>({projectId:ROMO_FIREBASE_PROJECT,doc:p=>p,runTransaction(fn){
  return fn({get:async()=>({exists:true,data:()=>({...u,version:7})}),set:(k,v)=>saves.set(k,v),query:async()=>pending});
 }});
 await assert.rejects(guardarPlanCierreRomo({...arg,revision:6,db:fake([])}),{status:409});
 await assert.rejects(guardarPlanCierreRomo({...arg,db:fake([{id,store_id:'romo:serena',branch:'serena',estado:'pendiente'}])}),{status:409});
 assert.equal(saves.size,0);
 const r=await guardarPlanCierreRomo({...arg,db:fake([])});
 const t=saves.get('romo_operacion_v1/serena/turnos/actual');
 assert.equal(r.revision,8);assert.equal(t.repartoPlan.base,17000);assert.equal(t.base,u.base);
 assert.deepEqual(t.totales,u.totales);assert.equal(t.ajustes,u.ajustes);
 const cfg=saves.get('romo_operacion_v1/serena/configuracion/reparto');
 assert.deepEqual(proyectarPlanReparto(u,cfg),{habitual:'Romo fijo',repartidor:'Romo fijo',base:17000,responsable:'',observaciones:''});
 assert.equal(proyectarPlanReparto({...u,estado:'cerrado'},cfg).base,null);
});
