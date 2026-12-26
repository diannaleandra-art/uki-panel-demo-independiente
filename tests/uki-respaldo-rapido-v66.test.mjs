import {test} from 'node:test';
import assert from 'node:assert/strict';
import {crearSnapshotsUki} from '../firebase/uki-sushi-nube.js';
const tick=()=>new Promise(r=>setImmediate(r));
for(const [suc,branch] of [['Uki Regimiento Arica','regimiento'],['Uki La Serena','la-serena']]){
 function fixture(){
  const root='uki_operacion_v1/'+branch,gen='a'.repeat(32),salt='x'.repeat(24),old={suc,pedidos:[{id:1528,total:20300,pagado:false}]};
  let generation=1,reads=0,peak=0,active=0,commits=0,checks=0,failBatch=false,verified=true;
  const db=new Map([[root,{branch,rev:7,schemaVersion:2,generacion:gen,salt,totalBloques:40}]]);
  for(let i=0;i<40;i++) db.set(root+'/bloques/'+gen+'_'+String(i).padStart(4,'0'),{branch,generacion:gen,indice:i,formato:'uki-cloud-chunk-v1',paquete:JSON.stringify(old)});
  const snap=k=>({exists:()=>db.has(k),data:()=>structuredClone(db.get(k)),metadata:{fromCache:false,hasPendingWrites:!verified}});
  const auth={currentUser:{uid:'staff'}};
  const api={doc:(_,...p)=>p.join('/'),getDocFromServer:async k=>{if(k!==root)reads++;return snap(k)},writeBatch:()=>{const batch=[];return {set:(k,v)=>batch.push([k,v]),commit:async()=>{active++;peak=Math.max(active,peak);try{await tick();if(failBatch)throw Error('network');for(const [k,v] of batch)db.set(k,v)}finally{active--}}}},runTransaction:async(_,fn)=>{assert.equal(active,0);let pending;const rev=await fn({get:async()=>snap(root),set:(_,v)=>pending=v});db.set(root,pending);commits++;return rev}};
  const cloud=crearSnapshotsUki({db,auth,api,blocks:{dividirEstado:s=>Array.from({length:40},()=>structuredClone(s)),reunirEstado:a=>a[0]},codec:{derivarClave:async p=>p,nuevaSal:()=>salt,nuevaGeneracion:()=>String(generation++).padStart(32,'0'),cifrarBloque:async({clave,bloque})=>{assert.equal(clave,'correct');return bloque},descifrarBloque:async({clave,registro})=>{if(clave!=='correct')throw Error('clave');return registro}},controlGuardado:{activo:()=>true,validar:async({anterior,nuevo,operacionMP})=>{assert.equal(operacionMP,false);assert.equal(anterior.pedidos[0].id,nuevo.pedidos[0].id);checks++;return {ok:true}}}});
  return {old,cloud,auth,db,root,get stats(){return {reads,peak,commits,checks}},fail:()=>failBatch=true,unfail:()=>failBatch=false,pendiente:()=>verified=false};
 }
 test(suc+' — 40 bloques de historial: no releer el historial confirmado ni repetir cobro, 4 lotes paralelos',async()=>{
  const f=fixture(),base=await f.cloud.cargar(suc,'correct');assert.equal(f.stats.reads,40);
  base.estado.pedidos[0].pagado=true;
  await f.cloud.guardar({sucursal:suc,password:'correct',revisionEsperada:7,estado:base.estado});
  assert.deepEqual(f.stats,{reads:40,peak:4,commits:1,checks:2});
  const after=await f.cloud.cargar(suc,'correct',{reutilizarBloquesMP:true});
  assert.equal(after.estado.pedidos.length,1);assert.equal(after.estado.pedidos[0].pagado,true);
  await assert.rejects(f.cloud.guardar({sucursal:suc,password:'wrong',revisionEsperada:8,estado:after.estado}),{code:'CLAVE'});
  assert.equal(f.stats.commits,1);
 });
 test(suc+' — un fallo en lote paralelo no publica caja parcial; reintento único',async()=>{
  const f=fixture(),base=await f.cloud.cargar(suc,'correct');base.estado.pedidos[0].pagado=true;
  f.fail();await assert.rejects(f.cloud.guardar({sucursal:suc,password:'correct',revisionEsperada:7,estado:base.estado}));assert.equal(f.stats.commits,0);assert.equal(f.db.get(f.root).rev,7);
  f.unfail();await f.cloud.guardar({sucursal:suc,password:'correct',revisionEsperada:7,estado:base.estado});assert.equal(f.stats.commits,1);
 });
 test(suc+' — revisión distinta o pendiente no permite utilizar la caché para sobreescribir',async()=>{
  const f=fixture(),base=await f.cloud.cargar(suc,'correct');base.estado.pedidos[0].pagado=true;
  f.pendiente();await assert.rejects(f.cloud.guardar({sucursal:suc,password:'correct',revisionEsperada:7,estado:base.estado}),{code:'PENDIENTE'});assert.equal(f.stats.commits,0);
 });
}
