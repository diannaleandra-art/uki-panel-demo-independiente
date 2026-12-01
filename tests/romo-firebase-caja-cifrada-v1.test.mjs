import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {crearBovedaRomoFirebasePreparada,inspeccionarOriginalRomo} from '../lib/romo-firebase-caja-cifrada-v1.mjs';

const ROMO='romo-sushi-la-serena';
const ROOT='romo_bandeja_uki_v1/serena';
const MANIFEST=ROOT+'/operacion/estado';
const snapshot={formato:'uki-v813-browser',version:1,sucursal:'Romo’s Sushi La Serena',
 salt:randomBytes(16).toString('base64'),iv:randomBytes(12).toString('base64'),
 cifrado:randomBytes(882240).toString('base64')};
const src={revision:390,snapshot};
function fixture(){
 const records=new Map([['uki/no-tocar',{revision:44}]]);let pending=Promise.resolve(),fallo=false,writes=0;
 const db={projectId:ROMO,doc:path=>({path}),runTransaction(fn,{readOnly=false}={}){
  const job=pending.then(async()=>{
   const changes=new Map();
   const result=await fn({
    get:async({path})=>{
     assert.equal(changes.size,0);
     return {exists:records.has(path),data:()=>structuredClone(records.get(path))};
    },
    set({path},d){
     assert.equal(readOnly,false);
     assert.ok(path.startsWith(ROOT+'/'));
     assert.ok(Buffer.byteLength(JSON.stringify(d))<1048576);
     changes.set(path,structuredClone(d));
    }
   });
   if(fallo){fallo=false;throw Error('No se confirmó el commit');}
   for(const [path,doc] of changes){writes++;records.set(path,doc);}
   return result;
  });pending=job.catch(()=>{});return job;
 }};
 return {records,db,op:crearBovedaRomoFirebasePreparada({db}),fallar:()=>{fallo=true;},writes:()=>writes};
}
test('una copia realista de más de 1 MiB se conserva byte por byte dentro de Firebase de Romo',async()=>{
 const f=fixture();
 const m=await f.op.copiarOriginal(src);
 assert.equal(m.partes,3);assert.equal(m.revision,390);assert.equal(m.estado,'preparado');
 assert.equal(m.bytesCifrados,Buffer.byteLength(snapshot.cifrado));
 const {repetido,...metadata}=m;
 assert.equal(repetido,false);
 assert.deepEqual(await f.op.verificarOriginal(src),metadata);
 assert.equal(f.records.get(MANIFEST).sobre.salt,snapshot.salt);
 assert.equal(f.records.get(MANIFEST).sobre.iv,snapshot.iv);
 assert.equal(f.records.get(MANIFEST).estado,'preparado');
 assert.equal(f.records.get('uki/no-tocar').revision,44);assert.equal(f.writes(),4);
});
test('dos intentos o una respuesta perdida reutilizan la copia sin sobrescribir otra revisión',async()=>{
 const f=fixture();
 const [a,b]=await Promise.all([f.op.copiarOriginal(src),f.op.copiarOriginal(src)]);
 assert.equal(a.repetido,false);assert.equal(b.repetido,true);assert.equal(f.writes(),4);
 await assert.rejects(f.op.copiarOriginal({...src,revision:391}),/No se sobrescribió/);
 const cambiada={...snapshot,iv:randomBytes(12).toString('base64')};
 await assert.rejects(f.op.copiarOriginal({...src,snapshot:cambiada}),/No se sobrescribió/);
 assert.equal(f.writes(),4);
});
test('si falla la escritura no queda copia parcial y una pieza alterada nunca pasa la verificación',async()=>{
 const f=fixture();f.fallar();
 await assert.rejects(f.op.copiarOriginal(src),/commit/);
 assert.equal(f.records.has(MANIFEST),false);assert.equal(f.writes(),0);
 await f.op.copiarOriginal(src);
 const ruta=ROOT+'/operacion_partes/r390_1';
 const old=f.records.get(ruta);f.records.set(ruta,{...old,cifrado:old.cifrado.slice(1)+'X'});
 await assert.rejects(f.op.verificarOriginal(src),/parte del respaldo/);
});
test('lectura acotada a Romo y nunca acepta un proyecto o caja de Uki',async()=>{
 assert.throws(()=>crearBovedaRomoFirebasePreparada({db:{projectId:'uki'}}),/proyecto Firebase de Romo/);
 const r=await inspeccionarOriginalRomo({db:{query:async(sql,params)=>{
  assert.match(sql,/^SELECT revision,snapshot FROM public.romo_estado_operativo_v1/);
  assert.deepEqual(params,['romo:serena']);
  return [{revision:'390',snapshot}];
 }}});
 assert.equal(r.revision,390);assert.equal(r.metadatos.snapshot,undefined);
 const f=fixture();
 await assert.rejects(f.op.copiarOriginal({...src,snapshot:{...snapshot,sucursal:'Uki La Serena'}}),/otra sucursal/);
 assert.equal(f.writes(),0);
});
