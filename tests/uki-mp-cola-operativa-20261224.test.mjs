import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {createRequire} from 'node:module';
import {crearSnapshotsUki} from '../firebase/uki-sushi-nube.js';
import {huellaOperativa} from '../firebase/uki-sushi-autoguardado.js';
const html=readFileSync(new URL('../firebase/uki-sushi-local.html',import.meta.url),'utf8');
const start=html.indexOf('/* Native panel candidate. This module never accepts WhatsApp text as proof of payment. */');
vm.runInThisContext(html.slice(start,html.indexOf('</script>',start)));
const model=globalThis.UkiNav24Operacion;
const {plan}=await import('../firebase/uki-mp-native-payment-plan.mjs');
const {createNativeFirebaseArrival}=await import('../firebase/uki-mp-native-arrival.mjs');
const {verifyNativeReceipts}=await import('../firebase/uki-mp-native-payment-guard.mjs');
const {vista,documentosParaImpresion}=createRequire(import.meta.url)('../firebase/uki-cocina-delivery.js');
const deferred=()=>{let resolve;const promise=new Promise(r=>resolve=r);return {promise,resolve}};
const tick=()=>new Promise(r=>setImmediate(r));
const source=html.slice(html.indexOf('const mpNativeCursor='),html.indexOf('async function recuperarLiquidacionConRevision'));
const now=Date.parse('2026-12-24T12:00:00-03:00');
function fixture(branch,manualAcceptance=false){
 const suc=branch==='arica'?'Uki Regimiento Arica':'Uki La Serena', dbBranch=branch==='arica'?'regimiento':'la-serena';
 const stores=branch==='arica'?['uki:arica','uki:arica']:['uki:serena','romo:serena'];
 const jobs=stores.map((store,i)=>{
  const id='11111111-1111-4111-8111-11111111111'+i,claimToken='22222222-2222-4222-8222-22222222222'+i,total=2500+i*500,code='MP-QA-'+branch+'-'+i;
  return {id,claimToken,store,code,customer:'Prueba',phone:'56900000000',message:code,grossSubtotal:total,subtotal:total,delivery:0,total,mode:'Retiro',receipt:{id:'mp:payment:4567'+i,orderId:id,store,reference:'UKI_MP_'+id,providerId:'4567'+i,kind:'completo',method:'Mercado Pago',source:'mp-server-confirmed',amount:total,recordedAt:now+i,verifiedAt:new Date(now+i).toISOString(),live:true}};
 });
 const manual={id:7,suc,marcaCarta:'uki',estado:'Pendiente',modalidad:'Retiro',medio:'Efectivo',pagado:true,subtotal:1000,envio:0,total:1000,productos:[{nombre:'Pedido anterior',cantidad:1,precioUnit:1000}],pagosProductos:[{medio:'Efectivo',monto:1000}]};
 const original={suc,nextId:8,pedidos:[manual],clientes:{},cajasDiarias:{},vista:'nuevo'};
 let state=structuredClone(original),revision=1,genN=1,locks=new Set(),draws=0,applies=0,transactions=0,uploads=0,fullReads=0,safe=false,guard=true;
 const draft={nota:'Roll sin cebollín',extras:['Soya']}, ctxKitchen={sucursal:suc,periodo:()=>true,esRomo:p=>p.marcaCarta==='romo',esTransferencia:p=>p.medio==='Transferencia'};
 const manifest='uki_operacion_v1/'+dbBranch,gen='a'.repeat(32);
 const db=new Map([[manifest,{branch:dbBranch,rev:1,schemaVersion:2,generacion:gen,salt:'x'.repeat(24),totalBloques:1,actualizadoPor:'qa'}],[manifest+'/bloques/'+gen+'_0000',{branch:dbBranch,generacion:gen,indice:0,formato:'uki-cloud-chunk-v1',paquete:JSON.stringify(original)}]]);
 const snap=k=>({exists:()=>db.has(k),data:()=>structuredClone(db.get(k)),metadata:{fromCache:false,hasPendingWrites:false}});
 let uploadGate=null,ackGate=null,failNextCommit=false;const events=[],queued=[],pending=new Set(jobs.map(j=>j.id)),acks=[],projections=[];
 const api={doc:(_, ...p)=>p.join('/'),getDocFromServer:async k=>snap(k),getDocFromCache:async k=>snap(k),
  writeBatch:()=>{const writes=[];return{set:(k,v)=>writes.push([k,v]),commit:async()=>{uploads++;assert.equal(locks.size,0);if(uploadGate){events.push('upload-wait');await uploadGate.promise;uploadGate=null}for(const [k,v] of writes)db.set(k,v)}}},
  runTransaction:async(_,fn,options)=>{assert.equal(options?.maxAttempts,1);assert.equal(locks.size,0,'la lectura de manifiesto no bloquea la interfaz');const writes=[];const ret=await fn({get:async k=>snap(k),set:(k,v)=>{assert.ok(locks.has('uki-mp-recibiendo'),'el manifiesto solo se escribe con bloqueo');writes.push([k,v])}});if(failNextCommit){failNextCommit=false;throw Object.assign(Error('transacción interrumpida'),{code:'unavailable'})}for(const [k,v] of writes){assert.ok(locks.has('uki-mp-recibiendo'));db.set(k,v)}transactions++;return ret}};
 const cloud=crearSnapshotsUki({db,auth:{currentUser:{uid:'qa'}},api,blocks:{dividirEstado:s=>[s],reunirEstado:([s])=>{fullReads++;return s}},codec:{nuevaSal:()=> 'x'.repeat(24),nuevaGeneracion:()=>String(genN++).padStart(32,'0'),derivarClave:async()=> 'key',cifrarBloque:async ({bloque})=>bloque,descifrarBloque:async ({registro})=>registro},controlGuardado:{activo:()=>true,validar:async({anterior,nuevo,sucursal,operacionMP})=>{assert.equal(operacionMP,true);await verifyNativeReceipts({anterior,nuevo,sucursal,model,verifyServerReceipt:async r=>({ok:true,...r})});return{ok:true}}}});
 const gateway={heartbeat:async()=>({ok:true}),list:async(_branch,omit=[])=>[...pending].filter(id=>!omit.includes(id)),readVerified:async({id})=>jobs.find(j=>j.id===id),reserve:async({id})=>({id,estado:'reservada'}),
  link:async({id,pedidoId})=>{assert.equal(locks.size,0);return{id,estado:'aceptada',pedido_interno:pedidoId}},
  ack:async({id,pedidoId,receiptId,revision:expected})=>{assert.equal(locks.size,0);assert.equal((await cloud.inspeccionar(suc)).revision,expected);assert.equal(state.pedidos.find(p=>p.id===Number(pedidoId)).pagado,true);{const p=state.pedidos.find(p=>p.id===Number(pedidoId));if(manualAcceptance)assert.equal(p.mpAceptacionPendienteV1,false)}acks.push(id);if(ackGate){events.push('ack-wait');await ackGate.promise;ackGate=null}pending.delete(id);return{ok:true,id,pedidoId,receiptId,firstAck:true}}};
 const worker=createNativeFirebaseArrival({cloud,source:gateway,parseNative:msg=>{const j=jobs.find(x=>x.message===msg);return{codigoCarta:j.code,cliente:j.customer,telefono:j.phone,productos:j.total,delivery:0,total:j.total,modalidad:'Retiro',pago:'Mercado Pago',lineasCocina:['Prueba'],items:[{nombre:'Producto de prueba',cant:1,precio:j.total}]}},folioNative:s=>({numero:s.nextId,clave:'turno-prueba'}),planPayment:plan,model,loyalty:(s,p)=>{const c=s.clientes.qa??={gastado:0,pedidos:0,ultimo:'',movimientos:[]};c.gastado+=p.subtotal;c.pedidos++;c.movimientos.push({tipo:'venta',pedidoId:p.id})},live:true,now:()=>now,splitStages:true,commitOnlyLock:true,deferAck:true,manualAcceptance,preparacionMpMs:1000});
 const window={ukiQAGet:()=>({suc,estado:structuredClone(state)}),ukiPuedeRecibirMP:()=>guard,ukiPuedeRecargarRemoto:()=>safe,ukiCancelacionNubeLista:()=>true,ukiAplicarRemotoLimpio:async(data,vigente)=>{assert.ok(vigente());state=structuredClone(data);applies++;return true},ukiRenderRemotoLimpio:()=>draws++,ukiQAPublishSavedState:s=>projections.push(s)};
 const context={window,huellaOperativa,S:{vista:'nuevo'},auth:{currentUser:{uid:'qa'}},mpNativeEnabled:()=>true,mpNativeRunning:false,ocupado:false,recargaRemotaEnCurso:false,ukiCierrePendiente:false,ukiRegistrandoIntentoCierre:false,ukiMesaBranch:()=>branch,auto:{resumen:()=>({revision}),activar:({rev})=>{revision=rev}},cloud,mpNativeGateway:gateway,mpNativeWorker:worker,claveNube:()=> 'fake',dejarDeVigilar(){},vigilarRevisiones(){},actualizarBloqueo:()=>locks.clear(),ukiReferenciaConCarta:()=> 'QA',ukiTimbreProyeccionPedido:p=>state.clientes.qa?.movimientos.filter(m=>m.pedidoId===p.id).length??0,console:{warn(){}},navigator:{onLine:true},document:{hidden:false,getElementById:()=>null,querySelector:()=>null,body:{classList:{add:(...c)=>c.forEach(x=>locks.add(x)),remove:(...c)=>c.forEach(x=>locks.delete(x))}}},setTimeout:(fn,ms)=>ms===0?(queued.push(fn),null):setTimeout(fn,ms),clearTimeout,revision:1,sucursalCargada:suc};
 vm.createContext(context);vm.runInContext(source,context);
 return {window,context,cloud,draft,jobs,manual,suc,ctxKitchen,locks,events,queued,acks,pending,projections,confirmAcceptance:id=>{const p=state.pedidos.find(p=>p.id===id);assert.equal(p.mpAceptacionPendienteV1,true);p.mpAceptacionPendienteV1=false;p.mpAceptadoEnV1=new Date(now).toISOString();const previous=db.get(manifest);const generation=String(genN++).padStart(32,'0');revision++;db.set(manifest,{...previous,rev:revision,generacion:generation});db.set(manifest+'/bloques/'+generation+'_0000',{branch:dbBranch,generacion:generation,indice:0,formato:'uki-cloud-chunk-v1',paquete:JSON.stringify(state)});},failNextCommit:()=>failNextCommit=true,holdUpload:()=>uploadGate=deferred(),holdAck:()=>ackGate=deferred(),setGuard:x=>guard=x,setSafe:x=>safe=x,state:()=>state,stats:()=>({revision,draws,applies,transactions,uploads,fullReads})};
}
async function until(fn){for(let i=0;i<100;i++){if(fn())return;await tick()}assert.fail('fixture did not reach expected state')}
for(const branch of ['arica','serena']){
 test(branch+' cola de dos cobros: carga lenta, borrador activo, caja y cocina, sin duplicados',async()=>{
  const e=fixture(branch),upload=e.holdUpload(),ack=e.holdAck(),originalDraft=structuredClone(e.draft);
  const staging=e.window.ukiProcesarMPNative();await until(()=>e.events.includes('upload-wait'));assert.equal(e.locks.size,0);
  e.draft.extras.push('Palta');upload.resolve();await staging;
  assert.equal(e.stats().revision,2);const staged=e.state().pedidos[1];assert.equal(vista(staged,e.ctxKitchen),null);assert.deepEqual(documentosParaImpresion(staged,e.ctxKitchen),[]);
  assert.equal(model.movementProjection(e.state().pedidos,e.suc,0).totals['Mercado Pago'],0);
  assert.equal(e.queued.length,1);e.queued.shift()();await until(()=>e.events.includes('ack-wait'));
  assert.equal(e.locks.size,0);assert.equal(e.stats().draws,0);assert.equal(vista(e.state().pedidos[1],e.ctxKitchen),'cocina');
  assert.equal(model.movementProjection(e.state().pedidos,e.suc,0).totals['Mercado Pago'],2500);
  e.draft.nota+=' + 1 salsa';ack.resolve();await until(()=>!e.context.mpNativeRunning);
  while(e.queued.length){e.queued.shift()();await until(()=>!e.context.mpNativeRunning)}
  assert.equal(e.pending.size,0);assert.equal(e.stats().revision,5);assert.equal(e.stats().transactions,4);assert.equal(e.stats().fullReads,1,"una lectura inicial; siguientes generaciones confirmadas reutilizan memoria cifrada verificada");
  assert.equal(e.state().pedidos.length,3);assert.deepEqual(e.state().pedidos[0],e.manual);
  const caja=model.movementProjection(e.state().pedidos,e.suc,0);assert.equal(caja.totals['Mercado Pago'],5500);assert.equal(caja.entries.length,2);
  if(branch==='serena'){assert.equal(caja.byBrand.uki['Mercado Pago'],2500);assert.equal(caja.byBrand.romo['Mercado Pago'],3000);}
  assert.ok(e.state().pedidos.slice(1).every(p=>vista(p,e.ctxKitchen)==='cocina'));assert.equal(e.state().clientes.qa.movimientos.length,2);assert.equal(e.acks.length,2);
  assert.deepEqual(e.draft,{nota:originalDraft.nota+' + 1 salsa',extras:[...originalDraft.extras,'Palta']});assert.equal(e.locks.size,0);
  e.setSafe(true);e.context.S.vista='pedidos';await e.window.ukiProcesarMPNative();assert.equal(e.stats().draws,1);
  assert.equal(e.projections.length,2);
 });
 test(branch+' caja se empieza a guardar durante carga: no sobrescribe ni bloquea, reintenta la misma cola',async()=>{
  const e=fixture(branch),gate=e.holdUpload();const first=e.window.ukiProcesarMPNative();await until(()=>e.events.includes('upload-wait'));
  e.setGuard(false);gate.resolve();await first;assert.equal(e.locks.size,0);assert.equal(e.stats().transactions,0);assert.equal(e.stats().revision,1);assert.deepEqual(e.state().pedidos,[e.manual]);assert.equal(e.pending.size,2);
  e.setGuard(true);await e.window.ukiProcesarMPNative();while(e.queued.length){e.queued.shift()();await until(()=>!e.context.mpNativeRunning)}
  // The existing queue cursor may rotate after a canceled attempt. Both still arrive once.
  assert.equal(e.pending.size,0);assert.equal(e.state().pedidos.length,3);assert.equal(e.state().clientes.qa.movimientos.length,2);assert.equal(e.locks.size,0);
 });
}

// Model the operator's already-confirmed snapshot, not a second payment.
for(const branch of ['arica','serena'])test(branch+' acceptance: verified cash before kitchen, independent queue, one ack and stamp only',async()=>{
 const e=fixture(branch,true);
 await e.window.ukiProcesarMPNative();while(e.queued.length){e.queued.shift()();await until(()=>!e.context.mpNativeRunning)}
 assert.equal(e.state().pedidos.length,3);const paid=e.state().pedidos.slice(1);
 assert.ok(paid.every(p=>p.pagado===true&&p.mpAceptacionPendienteV1===true));
 assert.ok(paid.every(p=>vista(p,e.ctxKitchen)===null&&documentosParaImpresion(p,e.ctxKitchen).length===0));
 assert.equal(e.acks.length,0);assert.equal(e.pending.size,2);
 assert.equal(model.movementProjection(e.state().pedidos,e.suc,0).totals['Mercado Pago'],5500);
 const original=JSON.stringify(e.state().clientes.qa.movimientos);
 await e.window.ukiProcesarMPNative();assert.equal(e.acks.length,0);
 e.confirmAcceptance(paid[0].id);await e.window.ukiProcesarMPNative();
 assert.equal(e.acks.length,1);assert.equal(e.pending.size,1);
 assert.equal(vista(e.state().pedidos[1],e.ctxKitchen),'cocina');assert.equal(vista(e.state().pedidos[2],e.ctxKitchen),null);
 e.confirmAcceptance(paid[1].id);await e.window.ukiProcesarMPNative();
 assert.equal(e.acks.length,2);assert.equal(e.pending.size,0);
 await e.window.ukiProcesarMPNative();assert.equal(e.acks.length,2);
 assert.equal(JSON.stringify(e.state().clientes.qa.movimientos),original);
 assert.equal(e.state().pedidos.length,3);assert.deepEqual(e.state().pedidos[0],e.manual);
});

test('respaldo MP de 40 bloques: cuatro lotes paralelos, manifiesto solo tras completar y caché restringida a revisión y clave',async()=>{
 const suc='Uki La Serena',branch='la-serena',root='uki_operacion_v1/'+branch;
 const state={suc,marker:1},originalGen='a'.repeat(32),newGen='b'.repeat(32),salt='x'.repeat(24);
 const db=new Map([[root,{branch,rev:1,schemaVersion:2,generacion:originalGen,salt,totalBloques:1}],[root+'/bloques/'+originalGen+'_0000',{branch,generacion:originalGen,indice:0,formato:'uki-cloud-chunk-v1',paquete:JSON.stringify(state)}]]);
 const snap=k=>({exists:()=>db.has(k),data:()=>structuredClone(db.get(k)),metadata:{fromCache:false,hasPendingWrites:false}});
 let active=0,peak=0,done=0,reassembled=0,commits=0,failUpload=false;
 const api={doc:(_, ...p)=>p.join('/'),getDocFromServer:async k=>snap(k),getDocFromCache:async k=>snap(k),
  writeBatch:()=>{const pending=[];return {set:(k,v)=>pending.push([k,v]),commit:async()=>{active++;peak=Math.max(peak,active);try{await tick();if(failUpload)throw Error('net');for(const [k,v] of pending)db.set(k,v);done++;}finally{active--;}}}},
  runTransaction:async(_,fn)=>{assert.equal(active,0);assert.equal(done,5);const writes=[];const r=await fn({get:async k=>snap(k),set:(k,v)=>writes.push([k,v])});for(const [k,v] of writes)db.set(k,v);commits++;return r;}};
 const auth={currentUser:{uid:'qa'}};
 const cloud=crearSnapshotsUki({db,auth,api,blocks:{dividirEstado:s=>Array.from({length:40},()=>structuredClone(s)),reunirEstado:p=>{reassembled++;return p[0]}},codec:{nuevaSal:()=>salt,nuevaGeneracion:()=>newGen,derivarClave:async p=>p,cifrarBloque:async({clave,bloque})=>{assert.equal(clave,'correct');return bloque},descifrarBloque:async({clave,registro})=>{if(clave!=='correct')throw Error('clave');return registro}},controlGuardado:{activo:()=>true,validar:async()=>({ok:true})}});
 const base=await cloud.cargar(suc,'correct');
 assert.equal(reassembled,1);
 assert.equal((await cloud.cargar(suc,'correct',{reutilizarBloquesMP:true})).estado.marker,1);
 assert.equal(reassembled,1,'la carga normal prepara la recepción MP');
 failUpload=true;
 await assert.rejects(cloud.guardar({sucursal:suc,password:'correct',revisionEsperada:1,estado:{suc,marker:2},preparacionMpMs:1000,mpVigente:()=>true,mpBaseConfirmada:base,mpAntesCommit:()=>true}));
 assert.equal(commits,0);assert.equal(db.get(root).rev,1);
 failUpload=false;done=0;
 const result=await cloud.guardar({sucursal:suc,password:'correct',revisionEsperada:1,estado:{suc,marker:2},preparacionMpMs:1000,mpVigente:()=>true,mpBaseConfirmada:base,mpAntesCommit:()=>true});
 assert.equal(result.revision,2);assert.equal(peak,4);assert.equal(commits,1);
 const cached=await cloud.cargar(suc,'correct',{reutilizarBloquesMP:true});assert.equal(cached.estado.marker,2);assert.equal(reassembled,1);
 cached.estado.marker=123;
 assert.equal((await cloud.cargar(suc,'correct',{reutilizarBloquesMP:true})).estado.marker,2);
 await assert.rejects(cloud.cargar(suc,'wrong',{reutilizarBloquesMP:true}));
 auth.currentUser={uid:'other'};
 assert.equal((await cloud.cargar(suc,'correct',{reutilizarBloquesMP:true})).estado.marker,2);assert.equal(reassembled,2);
});

test('respaldo real cifra solicitudes WhatsApp y conserva texto Unicode',async()=>{
 const {dividirEstado,reunirEstado}=await import('../firebase/uki-particion-local.js');
 const {derivarClave,nuevaSal,nuevaGeneracion,cifrarBloque,descifrarBloque}=await import('../firebase/uki-cifrado-bloques.js');
 const suc='Uki La Serena',branch='la-serena',generacion=nuevaGeneracion();
 const estado={suc,pedidos:[],gastos:[],retiros:[],propinas:[],cierres:[],deliveriesManuales:[],incidencias:[],ajustesHistoricos:[],borradores:[],solicitudesWhatsApp:[{suc,id:'qa',estado:'pendiente',datos:{nota:'🍣 Camarón\nÑ'}}],clientes:{},cajasDiarias:{}};
 const clave=await derivarClave('prueba-segura-larga-123',nuevaSal());
 const bloques=dividirEstado(estado,suc);
 const recuperados=await Promise.all(bloques.map(async bloque=>descifrarBloque({clave,branch,generacion,registro:await cifrarBloque({clave,branch,generacion,bloque})})));
 assert.deepEqual(reunirEstado(recuperados,suc),estado);
});

test('MP reserva y vincula con identidad Google aunque el equipo disponga de QR; pedidos normales conservan QR',async()=>{
 const remotas=readFileSync(new URL('../firebase/uki-carta-remotas-panel.js',import.meta.url),'utf8');
 const a=remotas.indexOf('async function ukiCartaApiCambio('),b=remotas.indexOf('async function ukiCartaReservarRegistro(',a);
 const calls=[];
 const ctx={ukiMesaBranch:()=> 'serena',ukiCartaApiSesion:async()=> 'qr-equipo',UKI_CARTA_REMOTAS_API:'https://example.test/carta',window:{},AbortSignal,fetch:async(_,opts)=>{calls.push({token:opts.headers.Authorization,body:JSON.parse(opts.body)});return{ok:true,json:async()=>({ok:true,id:'original',estado:'aceptada'})}}};
 vm.createContext(ctx);vm.runInContext(remotas.slice(a,b),ctx);
 const gateway=html.slice(html.indexOf('const mpNativeGateway=createReceiptGateway({'),html.indexOf('const mpNativeWorker=createNativeFirebaseArrival'));
 Object.assign(ctx,{auth:{currentUser:{uid:'qa',getIdToken:async()=> 'google-staff'}},mpNativeEnabled:()=>true,createReceiptGateway:opts=>opts,cloud:{}});
 vm.runInContext(gateway+';globalThis.mpGateway=mpNativeGateway;',ctx);
 await ctx.ukiCartaApiCambio('normal','aceptada','',{},'serena');
 await ctx.mpGateway.change('original','prevalidar','',{claimToken:'same'},'serena');
 await ctx.mpGateway.change('original','aceptada','',{claimToken:'same',pedidoId:'42'},'serena');
 assert.deepEqual(calls.map(x=>x.token),['Bearer qr-equipo','Bearer google-staff','Bearer google-staff']);
 assert.equal(calls[2].body.pedidoId,'42');
 ctx.auth.currentUser=null;
 await assert.rejects(ctx.mpGateway.change('original','aceptada','',{claimToken:'same',pedidoId:'42'},'serena'));
 assert.equal(calls.length,3);
});

test('un commit ambiguo libera la pantalla antes de repetir; el mismo pago entra una única vez',async()=>{
 const e=fixture('serena',true);
 await e.window.ukiProcesarMPNative();
 assert.equal(e.stats().revision,2);
 e.failNextCommit();
 const uploads=e.stats().uploads;
 e.queued.shift()();await until(()=>!e.context.mpNativeRunning);
 assert.equal(e.stats().uploads,uploads+1,'no iniciar otro envío bajo el bloqueo');
 assert.equal(e.locks.size,0);
 assert.equal(e.stats().revision,2);
 assert.equal(e.state().pedidos[1].pagado,false);
 await e.window.ukiProcesarMPNative();while(e.queued.length){e.queued.shift()();await until(()=>!e.context.mpNativeRunning)}
 assert.equal(e.state().pedidos.length,3);
 assert.equal(e.state().clientes.qa.movimientos.length,2);
 assert.equal(model.movementProjection(e.state().pedidos,e.suc,0).totals['Mercado Pago'],5500);
 assert.equal(e.locks.size,0);
});
