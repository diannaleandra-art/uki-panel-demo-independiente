import test from 'node:test';
import assert from 'node:assert/strict';
import {crearLecturaCompartidaRomo} from '../lib/romo-bandeja-lectura-compartida.mjs';
import {crearConexionRomoFirestoreREST,diagnosticoFirestoreRomo} from '../lib/romo-firestore-rest.mjs';

const completo=n=>({orders:[n],turnoCompleto:true,manualDisponible:true,cierre:{deliverys:0}});

test('valida la revisión en cada consulta, reutiliza en paralelo y lee tras una modificación o vencimiento',async()=>{
 let revision='a',ahora=1,lecturas=0,comprobaciones=0;
 const leer=crearLecturaCompartidaRomo({leerRevision:async()=>{comprobaciones++;return revision;},
  leerCompleta:async()=>completo(++lecturas),clock:()=>ahora,ttlMs:50});
 assert.deepEqual(await Promise.all([leer(),leer(),leer()]),[completo(1),completo(1),completo(1)]);
 assert.equal(comprobaciones,1);
 assert.deepEqual(await leer(),completo(1));assert.equal(comprobaciones,2);
 revision='b';
 assert.deepEqual(await leer(),completo(2));
 ahora=51;
 assert.deepEqual(await leer(),completo(3));
});

test('no muestra una copia si Firestore rechaza la verificación ni guarda resultados incompletos',async()=>{
 let falla=false,lecturas=0;
 const leer=crearLecturaCompartidaRomo({leerRevision:async()=>{
  if(falla)throw Error('sin conexión');return 'A';
 },leerCompleta:async()=>++lecturas===1?{...completo(1),turnoCompleto:false}:completo(lecturas)});
 assert.equal((await leer()).turnoCompleto,false);
 assert.deepEqual(await leer(),completo(2));
 falla=true;
 await assert.rejects(leer(),/sin conexión/);assert.equal(lecturas,2);
});

const cuenta='projects/romo-sushi-la-serena/databases/(default)/documents/';
const pedido='romo_bandeja_uki_v1/serena/solicitudes/ejemplo';
const marca='romo_bandeja_uki_v1/serena/meta/cambios';
const turno='romo_operacion_v1/serena/turnos/actual';
const json=(data,opts)=>new Response(JSON.stringify(data),opts);
test('solo las escrituras de pedidos avanzan la señal atómicamente y la lectura de revisión no modifica nada',async()=>{
 const llamadas=[];
 const db=crearConexionRomoFirestoreREST({getAccessToken:async()=>'demo',fetchFn:async(url,req)=>{
  const action=url.split(':').at(-1),body=JSON.parse(req.body);
  llamadas.push({action,body});
  if(action==='batchGet')return json([
   {found:{name:cuenta+turno,updateTime:'2026-12-03T22:00:00.002Z'}},
   {missing:cuenta+marca}
  ]);
  if(action==='beginTransaction')return json({transaction:'tx'});
  if(action==='commit')return json({writeResults:body.writes.map(()=>({})),commitTime:'simulado'});
  throw Error('operación inesperada');
 }});
 assert.equal(await db.revisionBandeja(),'ausente|2026-12-03T22:00:00.002Z');
 assert.deepEqual(llamadas.map(x=>x.action),['batchGet']);
 await db.runTransaction(tx=>tx.set(db.doc(pedido),{estado:'pendiente'}));
 const [original,senal]=llamadas.at(-1).body.writes;
 assert.deepEqual(original.update,{name:cuenta+pedido,fields:{estado:{stringValue:'pendiente'}}});
 assert.equal(senal.update.name,cuenta+marca);
 assert.match(senal.update.fields.revision.stringValue,/^[\w-]{36}$/);
 await db.runTransaction(tx=>tx.set(db.doc(turno),{version:2}));
 assert.equal(llamadas.at(-1).body.writes.length,1);
});

test('el error de lectura por cuota en una respuesta de streaming no expone datos internos',async()=>{
 const db=crearConexionRomoFirestoreREST({getAccessToken:async()=>'demo',fetchFn:async()=>json([
  {error:{message:'Quota exceeded for a private service',status:'RESOURCE_EXHAUSTED'}}
 ],{status:429})});
 await assert.rejects(db.doc(pedido).get(),e=>e.code==='FIRESTORE_429'&&
  diagnosticoFirestoreRomo(e)==='{"action":"batchGet","http":429,"status":"RESOURCE_EXHAUSTED","reason":"QUOTA_EXCEEDED"}');
});
