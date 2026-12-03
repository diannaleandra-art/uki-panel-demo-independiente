import test from 'node:test';
import assert from 'node:assert/strict';
import {consultarReporteRomo} from '../lib/romo-reportes-desde-uki-v1.mjs';
import {consultarCajaRomoDueños} from '../lib/romo-duenos-firebase-live.mjs';
import {ROMO_FIREBASE_PROJECT} from '../lib/romo-firestore-rest.mjs';
import {limpioMedios} from '../public/romo-firebase/operacion.mjs';

const id='11111111-1111-4111-8111-111111111111',fecha='2026-12-03',ts=1796300000000;
const extra={apps:{'Uber Eats':3000,PedidosYa:2000,Rappi:0,Otros:0},deliveryManual:1800,chicaInicial:5000,chicaGastos:2000};
const t={id,marca:'romo',local:'serena',fecha,estado:'abierto',base:10000,ajustes:-1200,totales:{...limpioMedios(),Efectivo:4500,Crédito:2000},
 abiertoMs:ts,emitidos:3,porCobrar:1,porEntregar:2,version:8,movimientosExtra:extra};
const esperado=13300;
const cerrado={...t,estado:'cerrado',cerradoMs:ts+1000,esperado,contado:13000,diferencia:-300};
function db({falla=false}={}){
 return {projectId:ROMO_FIREBASE_PROJECT,doc:path=>path,runTransaction(fn,opts){
  assert.equal(opts.readOnly,true);
  return fn({get:async()=>({exists:true,data:()=>t}),query:async(_p,q)=>{
   if(q.from[0].collectionId==='cierres'){if(falla)throw Error('Falla de prueba');return [cerrado];}return [];
  }});
 }};
}
test('lee el turno y los cierres en solo lectura, sin pasar apps, repartos o caja chica al efectivo',async()=>{
 const r=await consultarCajaRomoDueños({db:db(),desde:fecha,hasta:fecha});
 assert.equal(r.turno.venta,11500);assert.equal(r.turno.efectivoEsperado,esperado);
 assert.equal(r.cierres[0].venta_total,11500);assert.equal(r.cierres[0].diferencia_efectivo,-300);
 assert.equal(r.cierres[0].movimientos_extra.chicaGastos,2000);
 assert.equal(r.cierres[0].fuente,'firebase');
});
test('si fallan los cierres, no se inventa un total y se puede revisar el turno',async()=>{
 const r=await consultarCajaRomoDueños({db:db({falla:true}),desde:fecha,hasta:fecha});
 assert.equal(r.cierres,null);assert.equal(r.turnoDisponible,true);assert.equal(r.turno.venta,11500);
});

test('el historial operativo mantiene la fecha del turno, hora real e identidad sin requerir el turno actual',async()=>{
 const archivado={...cerrado,fecha:'2026-12-01'};
 const dbArchivo={projectId:ROMO_FIREBASE_PROJECT,runTransaction(fn,opts){
  assert.equal(opts.readOnly,true);
  return fn({query:async (path,q)=>{
   assert.equal(path,'romo_operacion_v1/serena');
   assert.equal(q.from[0].collectionId,'cierres');
   const [a,b]=q.where.compositeFilter.filters.map(f=>f.fieldFilter.value.stringValue);
   return a<=archivado.fecha&&archivado.fecha<=b?[archivado]:[];
  }});
 }};
 const diaSinCierre=await consultarReporteRomo({db:dbArchivo,desde:'2026-12-02',hasta:'2026-12-02'});
 const recientes=await consultarReporteRomo({db:dbArchivo,desde:'2026-11-03',hasta:'2026-12-03'});
 assert.deepEqual(diaSinCierre.cierres,[]);
 assert.deepEqual(recientes.cierres.map(c=>[c.fecha,c.cerradoMs,c.id,c.contado]),[[archivado.fecha,archivado.cerradoMs,id,archivado.contado]]);
 assert.equal(recientes.cierres[0].abiertoMs,undefined);
 assert.equal(recientes.cierres[0].version,undefined);
});
