import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {calcularCobro,crearOperacionRomo,limpioMedios,totalesMediosRomoValidos} from '../public/romo-firebase/operacion.mjs';

test('Edenred y Junaeb no se registran como efectivo u otro medio ni duplican el total',()=>{
 for(const medio of ['Edenred','Junaeb']){
  const pagos=calcularCobro({total:7000},[{medio,monto:7000}]);
  assert.equal(pagos[medio],7000);
  assert.equal(pagos.Efectivo,0);assert.equal(pagos.Otro,0);
  assert.equal(Object.values(pagos).reduce((n,x)=>n+x,0),7000);
 }
 assert.throws(()=>calcularCobro({total:7000},[{medio:'Junaeb',monto:7001}]),/exactamente/);
 assert.throws(()=>calcularCobro({total:7000},[{medio:'Junaeb',monto:3500},{medio:'Transferencia',monto:3500}]),/revisaste/);
});

test('Un turno anterior no pierde los totales. El cierre nuevo separa ambos convenios del efectivo',async()=>{
 const now=()=>1796169600000,id=randomUUID(),pedidoId=randomUUID();
 const old={Efectivo:500,Transferencia:200,'Débito':100,Crédito:0,Otro:90};
 const turn='turnos/actual',pedido='pedidos/'+pedidoId;
 const docs=new Map([[turn,{id,marca:'romo',local:'serena',estado:'abierto',version:4,base:1000,ajustes:0,
  porCobrar:1,porEntregar:1,totales:old}],[pedido,{id:pedidoId,marca:'romo',local:'serena',turnoId:id,
  telefono:'',total:7000,cobrado:false,cancelado:false,entregado:false}]]);
 const db={async atomic(fn){
  const writes=new Map();
  const result=await fn({get:async p=>structuredClone(docs.get(p)),set:(p,data)=>writes.set(p,structuredClone(data))});
  for(const [p,d] of writes)docs.set(p,d);
  return result;
 }};
 assert.equal(totalesMediosRomoValidos(old),true);
 assert.equal(totalesMediosRomoValidos({...old,Edenred:null}),false);
 assert.equal(totalesMediosRomoValidos({...old,Junaeb:-5}),false);
 assert.equal(totalesMediosRomoValidos({...old,Efectivo:undefined}),false);
 const ops=crearOperacionRomo({db,now,actor:{uid:'duena-prueba',rol:'duena'}});
 const opId=randomUUID(),partes=[{medio:'Edenred',monto:4500},{medio:'Junaeb',monto:2500}];
 await ops.cobrar({id:pedidoId,opId,partes});
 const repetido=await ops.cobrar({id:pedidoId,opId,partes});
 assert.equal(repetido.repetido,true);
 assert.deepEqual(docs.get(turn).totales,{...limpioMedios(),...old,Edenred:4500,Junaeb:2500});
 const cierre=await ops.cerrar({opId:randomUUID(),contado:1500});
 assert.equal(cierre.esperado,1500);
 assert.equal(cierre.diferencia,0);
 assert.equal(Object.values(cierre.totales).reduce((n,x)=>n+x,0),7890);
});
