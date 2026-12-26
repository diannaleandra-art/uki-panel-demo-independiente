import {test} from 'node:test';
import assert from 'node:assert/strict';
import {crearSnapshotsUki} from '../firebase/uki-sushi-nube.js';
import {crearAutoGuardadoOperativo} from '../firebase/uki-sushi-autoguardado.js';
const deferred=()=>{let resolve;const promise=new Promise(r=>resolve=r);return {promise,resolve}};
const pause=ms=>new Promise(r=>setTimeout(r,ms));
for(const [suc,branch] of [['Uki Regimiento Arica','regimiento'],['Uki La Serena','la-serena']]){
 function fixture(){
  const original={suc,pedidos:[{id:'test-498',total:20300,pagado:false,entrega:'2026-12-24'}]};
  const paid={suc,pedidos:[{...original.pedidos[0],pagado:true,metodo:'Efectivo'}]};
  const gen='a'.repeat(32), path='uki_operacion_v1/'+branch, salt='x'.repeat(24);
  let n=1,commits=0,remote={branch,schemaVersion:2,rev:7,generacion:gen,salt,totalBloques:1};
  const blocks=new Map([[path+'/bloques/'+gen+'_0000',{branch,generacion:gen,indice:0,formato:'uki-cloud-chunk-v1',paquete:JSON.stringify(original)}]]);
  const gates={read:null,batch:null,tx:null};
  const snap=x=>({exists:()=>!!x,data:()=>x,metadata:{fromCache:false,hasPendingWrites:false}});
  const api={doc:(_,...p)=>p.join('/'),getDocFromServer:async p=>{if(gates.read)await gates.read.promise;return snap(p===path?remote:blocks.get(p))},writeBatch:()=>{const writes=[];return {set:(...a)=>writes.push(a),commit:async()=>{if(gates.batch)await gates.batch.promise;for(const [p,v] of writes)blocks.set(p,v)}}},runTransaction:async(_,fn)=>{if(gates.tx)await gates.tx.promise;let proposed;const v=await fn({get:async()=>snap(remote),set:(_,m)=>{proposed=m}});remote=proposed;commits++;return v}};
  const cloud=crearSnapshotsUki({db:{},auth:{currentUser:{uid:'test'}},api,blocks:{dividirEstado:s=>[s],reunirEstado:x=>x[0]},codec:{derivarClave:async()=> 'key',nuevaSal:()=>salt,nuevaGeneracion:()=>String(n++).padStart(32,'0'),cifrarBloque:async({bloque})=>bloque,descifrarBloque:async({registro})=>registro},preparacionManualMs:15});
  return {paid,original,cloud,gates,commits:()=>commits,revision:()=>remote.rev};
 }
 test(suc+' — lote tardío no contabiliza; recuperación conserva ID y registra una sola vez',async()=>{
  const f=fixture();f.gates.batch=deferred();const gate=f.gates.batch;
  const auto=crearAutoGuardadoOperativo({getEstado:()=>f.paid,avisar(){},scheduler:()=>1,cancel(){},guardar:a=>f.cloud.guardar({...a,password:'test'}),leerRemoto:s=>f.cloud.inspeccionar(s)});
  auto.activar({suc,rev:7,estadoBase:f.original});
  assert.equal(await auto.confirmar(suc,s=>s.pedidos[0].pagado),false);
  assert.equal(auto.resumen().recuperable,true);assert.equal(f.commits(),0);assert.equal(f.revision(),7);
  f.gates.batch=null;gate.resolve();await pause(2);assert.equal(f.commits(),0);
  assert.equal(await auto.recuperar(),true);assert.equal(f.commits(),1);
  const result=await f.cloud.cargar(suc,'test');assert.deepEqual(result.estado.pedidos,f.paid.pedidos);
  assert.equal(await auto.confirmar(suc,s=>s.pedidos[0].pagado),true);assert.equal(f.commits(),1);
 });
 test(suc+' — el commit final no se abandona ni se confirma antes de tiempo',async()=>{
  const f=fixture();const gate=deferred();f.gates.tx=gate;
  let done=false;const p=f.cloud.guardar({sucursal:suc,password:'test',revisionEsperada:7,estado:f.paid}).then(r=>{done=true;return r});
  await pause(35);assert.equal(done,false);assert.equal(f.commits(),0);
  gate.resolve();assert.equal((await p).revision,8);assert.equal(f.commits(),1);
 });
 test(suc+' — lectura bloqueada no escribe caja',async()=>{
  const f=fixture();const gate=deferred();f.gates.read=gate;
  await assert.rejects(f.cloud.guardar({sucursal:suc,password:'test',revisionEsperada:7,estado:f.paid}),{code:'PENDIENTE'});
  gate.resolve();await pause(2);assert.equal(f.commits(),0);assert.equal(f.revision(),7);
 });
}
