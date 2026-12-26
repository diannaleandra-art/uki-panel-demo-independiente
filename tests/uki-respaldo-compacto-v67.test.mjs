import {test} from 'node:test';
import assert from 'node:assert/strict';
import {dividirEstado,reunirEstado} from '../firebase/uki-particion-local.js';
import * as codec from '../firebase/uki-cifrado-bloques.js';
import {crearSubidaBloquesRest} from '../firebase/uki-firebase-bloques-rest.mjs';
import {crearSnapshotsUki} from '../firebase/uki-sushi-nube.js';
import {crearAutoGuardadoOperativo} from '../firebase/uki-sushi-autoguardado.js';
for(const [suc,branch] of [['Uki Regimiento Arica','regimiento'],['Uki La Serena','la-serena']]){
 test(suc+' — compactación compatible con formato previo, todos los pedidos, pagos, clientes y cajas intactos',async()=>{
  const estado={suc,pedidos:Array.from({length:120},(_,i)=>({id:i,suc,fechaISO:'2026-'+String(i%12+1).padStart(2,'0')+'-01',total:i===0?20300:1000,pagado:i===0,cobros:[{medio:'Efectivo',monto:i===0?20300:1000}]})),clientes:Object.fromEntries(Array.from({length:150},(_,i)=>['cliente'+i,{timbres:i}])),cajasDiarias:{'2026-12-25':{efectivo:20300}},gastos:[],retiros:[],propinas:[],cierres:[],deliveriesManuales:[],incidencias:[],ajustesHistoricos:[],borradores:[],solicitudesWhatsApp:[]};
  const prev=dividirEstado(estado,suc),compact=dividirEstado(estado,suc,{compactar:true});
  assert.ok(compact.length<prev.length/3);assert.deepEqual(reunirEstado(compact,suc),estado);
  const generacion=codec.nuevaGeneracion(),clave=await codec.derivarClave('clave-ficticia-QA',codec.nuevaSal());
  const decoded=await Promise.all(compact.map(async bloque=>codec.descifrarBloque({clave,branch,generacion,registro:await codec.cifrarBloque({clave,branch,generacion,bloque})})));
  assert.deepEqual(reunirEstado(decoded,suc),estado);
 });
 test(suc+' — REST usa únicamente bloques cifrados, mismo usuario y mismos nombres',async()=>{
  const generacion='a'.repeat(32),auth={currentUser:{uid:'qa',getIdToken:async()=> 'token-ficticio'}};
  const registros=[{branch,generacion,indice:4,formato:'uki-cloud-chunk-v1',paquete:'cifrado-ficticio'}];
  let count=0;
  const enviar=crearSubidaBloquesRest({auth,projectId:'proyecto-qa',fetchImpl:async(url,opts)=>{
   count++;assert.equal(url,'https://firestore.googleapis.com/v1/projects/proyecto-qa/databases/(default)/documents:commit');
   assert.equal(opts.headers.Authorization,'Bearer token-ficticio');
   const w=JSON.parse(opts.body).writes[0].update;
   assert.equal(w.name,'projects/proyecto-qa/databases/(default)/documents/uki_operacion_v1/'+branch+'/bloques/'+generacion+'_0004');
   assert.deepEqual(w.fields.indice,{integerValue:'4'});assert.equal(w.fields.paquete.stringValue,'cifrado-ficticio');
   return {ok:true,status:200,json:async()=>({commitTime:'2026-12-26T00:00:00Z',writeResults:[{}]})};
  }});
  await enviar({uid:'qa',branch,generacion,registros});assert.equal(count,1);
  await assert.rejects(enviar({uid:'otro',branch,generacion,registros}),{code:'LOGIN'});assert.equal(count,1);
 });
 test(suc+' — error de cuota impide publicar una caja parcial, recuperación no repite automáticamente',async()=>{
  const branchId='b'.repeat(32),auth={currentUser:{uid:'qa',getIdToken:async()=> 'token-ficticio'}};
  let llamadas=0,cuota=true,publicaciones=0,rev=0,manifest=null;
  const subirLoteManual=crearSubidaBloquesRest({auth,projectId:'proyecto-qa',fetchImpl:async()=>{
   llamadas++;return cuota?{ok:false,status:429,json:async()=>({error:{status:'RESOURCE_EXHAUSTED'}})}:{ok:true,status:200,json:async()=>({commitTime:'now',writeResults:[{}]})};
  }});
  const api={doc:(_,...args)=>args.join('/'),getDocFromServer:async()=>({exists:()=>!!manifest,data:()=>manifest,metadata:{fromCache:false,hasPendingWrites:false}}),writeBatch:()=>{throw Error('No encolar la escritura manual')},runTransaction:async(_,fn)=>{const v=await fn({get:async()=>({exists:()=>!!manifest,data:()=>manifest}),set:(_,data)=>{manifest=data}});publicaciones++;rev=v;return v}};
  const cloud=crearSnapshotsUki({db:{},auth,api,blocks:{dividirEstado:s=>[s],reunirEstado:x=>x[0]},codec:{nuevaSal:()=> 'a'.repeat(24),nuevaGeneracion:()=>branchId,derivarClave:async()=> 'key',cifrarBloque:async({bloque})=>bloque,descifrarBloque:async({registro})=>registro},subirLoteManual,compactarManual:true});
  let estado={suc,pedidos:[{id:1528,pagado:false,total:20300}]},scheduled=0;
  const auto=crearAutoGuardadoOperativo({guardar:x=>cloud.guardar({...x,password:'ficticia'}),getEstado:()=>estado,avisar:()=>{},leerRemoto:async()=>({sucursal:suc,revision:rev,generacion:manifest?.generacion}),scheduler:()=>++scheduled,cancel:()=>{}});
  auto.activar({suc,rev:0,estadoBase:estado});estado={...estado,pedidos:[{...estado.pedidos[0],pagado:true}]};
  await auto.enviar();assert.equal(publicaciones,0);assert.equal(llamadas,1);assert.equal(scheduled,0);
  assert.equal(auto.resumen().recuperable,true);await auto.recuperar();assert.equal(llamadas,1);
  cuota=false;assert.equal(await auto.recuperar({manual:true}),true);assert.equal(publicaciones,1);assert.equal(rev,1);assert.equal(estado.pedidos.length,1);assert.equal(estado.pedidos[0].total,20300);
 });
}
test('REST cancela una solicitud sin respuesta y no declara éxito',async()=>{
 let signal;const auth={currentUser:{uid:'qa',getIdToken:async()=> 'fake'}};
 const subir=crearSubidaBloquesRest({auth,projectId:'qa',timeoutMs:5,fetchImpl:async(_,opts)=>{signal=opts.signal;return new Promise(()=>{})}});
 const generacion='a'.repeat(32),branch='regimiento';
 await assert.rejects(subir({uid:'qa',branch,generacion,registros:[{branch,generacion,indice:0,formato:'uki-cloud-chunk-v1',paquete:'test'}]}),{code:'PENDIENTE'});assert.equal(signal.aborted,true);
});
