import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {crearMovimientosRomo} from '../lib/romo-movimientos-desde-uki-v1.mjs';
import {ROMO_FIREBASE_PROJECT} from '../lib/romo-firestore-rest.mjs';
import {limpioMedios,totalesVentaRomo} from '../public/romo-firebase/operacion.mjs';

const raiz='romo_operacion_v1/serena',actual=raiz+'/turnos/actual',actor='a'.repeat(64);
function setup(){
 const turnoId=randomUUID(),pid=randomUUID(),propio={marca:'romo',local:'serena'},pedido=raiz+'/pedidos/'+pid;
 const turn={...propio,id:turnoId,fecha:'2026-12-03',estado:'abierto',version:1,base:20000,ajustes:0,totales:limpioMedios()};
 const records=new Map([[actual,turn],[pedido,{...propio,id:pid,turnoId,folio:4,cartaCodigo:'R-321',cobrado:true,cancelado:false}]]);
 const db={projectId:ROMO_FIREBASE_PROJECT,doc:p=>p,async runTransaction(fn){
  const writes=new Map();
  const x=await fn({get:async p=>({exists:records.has(p),data:()=>structuredClone(records.get(p))}),
   set:(p,v)=>writes.set(p,structuredClone(v)),
   query:async(p,q)=>[...records].filter(([k,v])=>k.startsWith(p+'/'+q.from[0].collectionId+'/')&&
    (!q.where||v.turnoId===q.where.fieldFilter.value.stringValue)).map(([,v])=>structuredClone(v))});
  for(const [k,v] of writes)records.set(k,v);
  return x;
 }};
 const api=crearMovimientosRomo({db});
 const datos=(tipo,monto,extra={})=>({opId:randomUUID(),turnoId,actor,tipo,monto,medio:'Efectivo',concepto:'Movimiento ficticio',responsable:'',confirmado:true,...extra});
 const reversar=id=>api.reversar({turnoId,opId:randomUUID(),id,actor,razon:'Corrección ficticia',responsable:'Dueña',rectificador:true});
 return {api,datos,records,pedido,reversar};
}
test('Apps fija el total por plataforma una sola vez y no lo convierte en efectivo',async()=>{
 const {api,datos,records}=setup(),a=datos('app',10000,{medio:'Uber Eats'});
 await api.registrar(a); assert.equal((await api.registrar(a)).repetido,true);
 await api.registrar(datos('app',7000,{medio:'Uber Eats'}));
 await api.registrar(datos('app',3000,{medio:'Rappi'}));
 const t=records.get(actual);
 assert.equal(totalesVentaRomo(t)['Uber Eats'],7000);assert.equal(totalesVentaRomo(t).Rappi,3000);
 assert.equal((await api.consultar()).caja.efectivoEsperado,20000);
 await api.registrar(datos('app',0,{medio:'Rappi'}));
 assert.equal(totalesVentaRomo(records.get(actual)).Rappi,0);
});
test('Delivery manual y caja chica quedan aparte. Solo gasto, retiro y pago efectivo restan al cajón',async()=>{
 const {api,datos,reversar}=setup();
 await api.registrar(datos('delivery-manual',2500));
 await assert.rejects(api.registrar(datos('chica-gasto',1000)),{status:409});
 await api.registrar(datos('chica-inicial',5000));
 const g=await api.registrar(datos('chica-gasto',1500));
 await assert.rejects(api.registrar(datos('chica-inicial',1000)),{status:409});
 const previo=(await api.consultar()).caja;
 assert.equal(previo.efectivoEsperado,20000);assert.equal(previo.movimientosExtra.chicaGastos,1500);
 assert.equal(previo.movimientosExtra.deliveryManual,2500);
 await reversar(g.id);
 await api.registrar(datos('reparto-dia',2500));
 await api.registrar(datos('retiro',1000));
 await api.registrar(datos('gasto',500,{medio:'Transferencia'}));
 const fin=(await api.consultar()).caja;
 assert.equal(fin.movimientosExtra.chicaGastos,0);assert.equal(fin.efectivoEsperado,16500);assert.equal(fin.desgloseMovimientos.gastos,500);
});
test('La propina manual se vincula al pedido pagado, no se duplica y no aumenta ventas',async()=>{
 const {api,datos,records,pedido,reversar}=setup(),d=datos('propina-manual',1500,{referencia:'Interno 04'});
 const a=await api.registrar(d);
 assert.equal((await api.registrar(d)).repetido,true);
 await assert.rejects(api.registrar(datos('propina-manual',1500,{referencia:'Carta R-321'})),{status:409});
 assert.equal(records.get(pedido).propinaManualMovimiento,a.id);
 const x=(await api.consultar()).caja;
 assert.equal(x.complementosCobro.propinas,1500);assert.equal(x.efectivoEsperado,20000);
 await reversar(a.id);
 assert.equal((await api.consultar()).caja.complementosCobro.propinas,0);
 const p=records.get(pedido);records.set(pedido,{...p,detalleCobro:{propina:{monto:1000,medio:'Efectivo'}}});
 await assert.rejects(api.registrar(datos('propina-manual',1500,{referencia:'Carta R-321'})),{status:409});
});
