import test from 'node:test';
import assert from 'node:assert/strict';
import {crearPrecierresRomo} from '../lib/romo-precierres-desde-uki-v1.mjs';
import {ROMO_FIREBASE_PROJECT} from '../lib/romo-firestore-rest.mjs';
import {limpioMedios} from '../public/romo-firebase/operacion.mjs';

const time=Date.parse('2026-12-03T20:00:00Z'),prefix='romo_operacion_v1/serena/';
const id='10000000-0000-4000-8000-000000000001',old='10000000-0000-4000-8000-000000000002';
const args={opId:id,nombre:'Agendador de ensayo',inicioMs:time,actor:'a'.repeat(64)};
function setup(estado='cerrado'){
 const anterior={id:old,marca:'romo',local:'serena',fecha:'2026-12-02',estado,version:9,base:5200,ajustes:0,emitidos:5,
  porCobrar:2,porEntregar:0,totales:{...limpioMedios(),Efectivo:1000},cerradoMs:time-3600000};
 const data=new Map([[prefix+'turnos/actual',anterior],[prefix+'cierres/'+old,structuredClone(anterior)]]);
 const api=crearPrecierresRomo({now:()=>time,db:{projectId:ROMO_FIREBASE_PROJECT,doc:p=>p,runTransaction:async fn=>{
  const staged=new Map();
  const res=await fn({get:async p=>{assert.equal(staged.size,0);return {exists:data.has(p),data:()=>data.get(p)};},
   query:async()=>[],set:(p,v)=>staged.set(p,v)});
  for(const [p,v] of staged)data.set(p,v);
  return res;
 }}});
 return {data,api,anterior};
}

test('Un solo inicio crea el turno operativo de Romo sin arrastrar ventas ni fondo cerrado',async()=>{
 const {data,api,anterior}=setup();
 assert.equal((await api.compartir(args)).cajaId,id);
 assert.equal(data.get(prefix+'turnos/actual').base,0);
 assert.equal(data.get(prefix+'turnos/actual').emitidos,0);
 assert.equal(data.get(prefix+'turnos_trabajador/'+id).activo.nombre,args.nombre);
 assert.deepEqual(data.get(prefix+'cierres/'+old),anterior);
 assert.equal((await api.compartir({...args,actor:'b'.repeat(64)})).cajaId,id);
 assert.equal([...data.keys()].filter(p=>p.includes('/eventos/')).length,1);
 data.set(prefix+'turnos/actual',{...data.get(prefix+'turnos/actual'),estado:'cerrado',cerradoMs:time+10});
 assert.equal((await api.compartir(args)).abierta,false);
 assert.equal(data.get(prefix+'turnos/actual').estado,'cerrado');
});

test('Si Romo ya tiene caja abierta, vincula al trabajador sin resetearla',async()=>{
 const {data,api,anterior}=setup('abierto');
 assert.equal((await api.compartir(args)).cajaId,old);
 assert.deepEqual(data.get(prefix+'turnos/actual'),anterior);
 assert.equal(data.get(prefix+'turnos_trabajador/'+old).activo.base.efectivoEsperado,6200);
});

test('No reabre un cierre posterior al inicio ni admite un operador o turno inválidos',async()=>{
 const {data,api,anterior}=setup();
 await assert.rejects(api.compartir({...args,inicioMs:time-7200000}),/ya cerró/);
 await assert.rejects(api.compartir({...args,inicioMs:time-48*3600000}),/confirmar el inicio/);
 await assert.rejects(api.compartir({...args,actor:'sin permiso'}),/no autorizada/);
 assert.deepEqual(data.get(prefix+'turnos/actual'),anterior);
});
