import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInThisContext} from 'node:vm';
const html=readFileSync(new URL('../firebase/uki-sushi-local.html',import.meta.url),'utf8');
const marker='/* Native panel candidate. This module never accepts WhatsApp text as proof of payment. */';
const start=html.indexOf(marker);assert.ok(start>=0);
const end=html.indexOf('</script>',start);assert.ok(end>start);
runInThisContext(html.slice(start,end));
const model=globalThis.UkiNav24Operacion;
const {plan}=await import('../firebase/uki-mp-native-payment-plan.mjs');
const {createNativeFirebaseArrival}=await import('../firebase/uki-mp-native-arrival.mjs');
const {verifyNativeReceipts}=await import('../firebase/uki-mp-native-payment-guard.mjs');
const {projectGift}=await import('../firebase/gift-contract.mjs');
const id='11111111-1111-4111-8111-111111111111',claimToken='22222222-2222-4222-8222-222222222222',t=Date.parse('2026-12-23T12:00:00-03:00');
for(const [store,suc,brand,gross,delivery,award,preparation] of [
 ['uki:arica','Uki Regimiento Arica','uki',22500,2000,{tipo:'2-korokes',descuento:0},undefined],
 ['uki:serena','Uki La Serena','uki',22500,0,{tipo:'5-porciento',descuento:1125,porcentaje:5},undefined],
 ['romo:serena','Uki La Serena','romo',37500,2500,{tipo:'12-piezas',descuento:0},'pollo-palta-panko']
]){
 test(store+' receive, gift, verified cash and repeat without duplicate',async()=>{
 const gift=projectGift(award,gross,gross,preparation),subtotal=gross-gift.descuento,total=subtotal+delivery;
 const receipt={id:'mp:payment:12345',orderId:id,store,reference:'UKI_MP_'+id,providerId:'12345',kind:'completo',method:'Mercado Pago',source:'mp-server-confirmed',amount:total,recordedAt:t,verifiedAt:new Date(t).toISOString(),live:true};
 const job={id,claimToken,store,code:'DEMO123',customer:'Prueba',phone:'56900000000',message:'Prueba',grossSubtotal:gross,subtotal,delivery,total,mode:delivery?'Delivery':'Retiro',gift,receipt};
 let snapshot={revision:1,estado:{suc,nextId:1,pedidos:[]}},linked=false,ack=false,loyaltyCount=0;
 const cloud={cargar:async()=>structuredClone(snapshot),guardar:async({revisionEsperada,estado})=>{assert.equal(revisionEsperada,snapshot.revision);await verifyNativeReceipts({anterior:snapshot.estado,nuevo:estado,sucursal:suc,model,verifyServerReceipt:async r=>({ok:true,...r})});snapshot={revision:snapshot.revision+1,estado:structuredClone(estado)}}};
 const source={readVerified:async()=>job,reserve:async()=>({id,estado:'reservada'}),link:async()=>{linked=true;return{id,estado:'aceptada',pedido_interno:'1'}},ack:async()=>{assert.equal(linked,true);assert.equal(snapshot.estado.pedidos[0].pagado,true);const firstAck=!ack;ack=true;return{ok:true,id,pedidoId:'1',receiptId:receipt.id,firstAck}}};
 const worker=createNativeFirebaseArrival({cloud,source,parseNative:()=>({codigoCarta:job.code,cliente:job.customer,telefono:job.phone,productos:gross,delivery,total,modalidad:job.mode,pago:'Mercado Pago',lineasCocina:['Pedido'],items:[{nombre:'Producto de ensayo',cant:1,precio:gross}]}),folioNative:()=>({numero:1,clave:'turno-prueba'}),planPayment:plan,model,loyalty:()=>{loyaltyCount++},live:true,now:()=>t});
 // Persisted job exists while receiver is unavailable; no local payment before reconnect.
 assert.equal(snapshot.estado.pedidos.length,0);
 const ctx={suc,password:'fake',vigente:()=>true};let first=await worker.receive(ctx,id);assert.equal(first.state,'kitchen');assert.equal(first.firstAck,true);assert.equal(first.order.marcaCarta,brand);assert.equal(first.order.total,total);assert.deepEqual(first.order.regaloPilotoV1,gift);
 assert.equal(first.order.pagosProductos[0].monto,subtotal);assert.equal(first.order.pagosEnvio[0]?.monto??0,delivery);
 let twice=await worker.receive(ctx,id);assert.equal(twice.firstAck,false);assert.equal(snapshot.estado.pedidos.length,1);assert.equal(loyaltyCount,1);const closed=model.movementProjection(snapshot.estado.pedidos,suc,0);assert.equal(closed.totals['Mercado Pago'],total);assert.equal(closed.byBrand[brand]['Mercado Pago'],total);
 });
}

test('automatic worker polls and resumes without requiring heartbeat success',()=>{
 const start=html.indexOf('window.ukiProcesarMPNative=async()=>');
 const end=html.indexOf('async function recuperarLiquidacionConRevision',start);
 const worker=html.slice(start,end);
 assert.match(worker,/void mpActualizarConexion\(\)/);
 assert.match(html,/await mpConPlazo\(mpNativeGateway\.heartbeat\(branch,rev,manifest\.generacion\),20000\)/);
 assert.doesNotMatch(worker,/ready\?\.ready|ready\.enabled/);
 assert.match(worker,/await mpConPlazo\(mpNativeGateway\.list\(branch,omit\),22000\)/);
 assert.match(html,/MP_CHECK_MS=5000/);
 assert.match(html,/setInterval\(\(\)=>\{if\(mpNativeEnabled\(\).*ukiProcesarMPNative[^\n]+MP_CHECK_MS/);
 for(const event of ['online','focus','pageshow'])assert.ok(html.includes("window.addEventListener('"+event+"',mpRetomarRecepcion);"));
 assert.match(html,/await retomarCajaTrasConexion\(\);\}catch[\s\S]*?void window.ukiProcesarMPNative\?\.\(\)/);
 assert.match(html,/MP_HEARTBEAT_MAX_AGE_MS=60000/);
 assert.match(worker,/if\(continuarCola&&auth.currentUser\?\.uid===uid/);
});

test('post-payment WhatsApp notice cannot be imported or saved as a new sale',()=>{
 const start=html.indexOf('function ukiEsAvisoPagoMP('),end=html.indexOf('function ukiProcesarTextoPedido(',start);
 const guard=runInThisContext(html.slice(start,end)+'\n;({ukiEsAvisoPagoMP,ukiBloquearAvisoPagoMP})');
 const notice='*AVISO MERCADO PAGO — NO CREAR OTRO PEDIDO*\nPedido MP-ARICA-123\n*COCINA*';
 let errors=0;assert.equal(guard.ukiBloquearAvisoPagoMP(notice,()=>errors++),true);assert.equal(errors,1);
 assert.equal(guard.ukiBloquearAvisoPagoMP('UKI SUSHI\nPedido normal\nPago: Efectivo',()=>errors++),false);
 assert.match(html,/if\(ukiBloquearAvisoPagoMP\(t,mostrarError\)\)return false/);
 assert.match(html,/if\(!D.editando&&ukiBloquearAvisoPagoMP\(D.texto\)\)return/);
 assert.match(html,/if\(romoForm\)\{if\(ukiBloquearAvisoPagoMP/);
});


for(const [store,suc,brand,gross,delivery,award,preparation] of [
 ['uki:arica','Uki Regimiento Arica','uki',22500,2000,{tipo:'2-korokes',descuento:0},undefined],
 ['uki:serena','Uki La Serena','uki',22500,0,{tipo:'5-porciento',descuento:1125,porcentaje:5},undefined],
 ['romo:serena','Uki La Serena','romo',37500,2500,{tipo:'12-piezas',descuento:0},'pollo-palta-panko']
]){
 test(store+' staged reception releases before linking, same receipt and single stamp',async()=>{
 const gift=projectGift(award,gross,gross,preparation),subtotal=gross-gift.descuento,total=subtotal+delivery;
 const receipt={id:'mp:payment:12345',orderId:id,store,reference:'UKI_MP_'+id,providerId:'12345',kind:'completo',method:'Mercado Pago',source:'mp-server-confirmed',amount:total,recordedAt:t,verifiedAt:new Date(t).toISOString(),live:true};
 const job={id,claimToken,store,code:'DEMO123',customer:'Prueba',phone:'56900000000',message:'Prueba',grossSubtotal:gross,subtotal,delivery,total,mode:delivery?'Delivery':'Retiro',gift,receipt};
 let snapshot={revision:1,estado:{suc,nextId:1,pedidos:[]}},linked=false,ack=false,loyaltyCount=0;
 let locked=false;
 const cloud={inspeccionar:async()=>({revision:snapshot.revision}),cargar:async()=>structuredClone(snapshot),guardar:async({revisionEsperada,estado})=>{assert.equal(revisionEsperada,snapshot.revision);await verifyNativeReceipts({anterior:snapshot.estado,nuevo:estado,sucursal:suc,model,verifyServerReceipt:async r=>({ok:true,...r})});snapshot={revision:snapshot.revision+1,estado:structuredClone(estado)}}};
 const source={readVerified:async()=>job,reserve:async()=>({id,estado:'reservada'}),link:async()=>{assert.equal(locked,false);linked=true;return{id,estado:'aceptada',pedido_interno:'1'}},ack:async()=>{assert.equal(linked,true);assert.equal(snapshot.estado.pedidos[0].pagado,true);const firstAck=!ack;ack=true;return{ok:true,id,pedidoId:'1',receiptId:receipt.id,firstAck}}};
 const worker=createNativeFirebaseArrival({cloud,source,parseNative:()=>({codigoCarta:job.code,cliente:job.customer,telefono:job.phone,productos:gross,delivery,total,modalidad:job.mode,pago:'Mercado Pago',lineasCocina:['Pedido'],items:[{nombre:'Producto de ensayo',cant:1,precio:gross}]}),folioNative:()=>({numero:1,clave:'turno-prueba'}),planPayment:plan,model,loyalty:()=>{loyaltyCount++},live:true,now:()=>t,splitStages:true});
 // Persisted job exists while receiver is unavailable; no local payment before reconnect.
 assert.equal(snapshot.estado.pedidos.length,0);
 const ctx={suc,password:'fake',vigente:()=>true};let prepared=await worker.prepare(ctx,id);locked=true;const stage=await worker.receive(ctx,id,prepared);locked=false;assert.equal(stage.state,'staged');assert.equal(linked,false);assert.equal(snapshot.estado.pedidos[0].pagado,false);assert.equal(loyaltyCount,0);prepared=await worker.prepare(ctx,id);locked=true;let first=await worker.receive(ctx,id,prepared);locked=false;assert.equal(first.state,'kitchen');assert.equal(first.firstAck,true);assert.equal(first.order.marcaCarta,brand);assert.equal(first.order.total,total);assert.deepEqual(first.order.regaloPilotoV1,gift);
 assert.equal(first.order.pagosProductos[0].monto,subtotal);assert.equal(first.order.pagosEnvio[0]?.monto??0,delivery);
 prepared=await worker.prepare(ctx,id);locked=true;let twice=await worker.receive(ctx,id,prepared);locked=false;assert.equal(twice.firstAck,false);assert.equal(snapshot.estado.pedidos.length,1);assert.equal(loyaltyCount,1);const closed=model.movementProjection(snapshot.estado.pedidos,suc,0);assert.equal(closed.totals['Mercado Pago'],total);assert.equal(closed.byBrand[brand]['Mercado Pago'],total);
 });
}


// Cross-module reception under delayed network and lost acknowledgement. All
// data and providers are simulated; no production payment or database.
const {createRequire}=await import('node:module');
const {vista,documentosParaImpresion}=createRequire(import.meta.url)('../firebase/uki-cocina-delivery.js');
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
for(const [store,suc,brand] of [
 ['uki:arica','Uki Regimiento Arica','uki'],
 ['uki:serena','Uki La Serena','uki'],
 ['romo:serena','Uki La Serena','romo']
]){
 test(store+' verified receipt reaches kitchen and cash before delayed ACK, retry preserves original order and stamp',async()=>{
  const total=2500;
  const receipt={id:'mp:payment:98765',orderId:id,store,reference:'UKI_MP_'+id,providerId:'98765',kind:'completo',method:'Mercado Pago',source:'mp-server-confirmed',amount:total,recordedAt:t,verifiedAt:new Date(t).toISOString(),live:true};
  const verified={id,claimToken,store,code:'MP-QA-98765',customer:'Prueba',phone:'56900000000',message:'Prueba',grossSubtotal:total,subtotal:total,delivery:0,total,mode:'Retiro',receipt};
  let job=verified;
  const previous={id:7,suc,marcaCarta:'uki',estado:'Pendiente',modalidad:'Retiro',medio:'Efectivo',pagado:true,subtotal:1000,envio:0,total:1000,productos:[{nombre:'Pedido anterior',cantidad:1,precioUnit:1000}],pagosProductos:[{medio:'Efectivo',monto:1000}]};
  const kitchenCtx={sucursal:suc,periodo:()=>true,esRomo:p=>p.marcaCarta==='romo',esTransferencia:p=>p.medio==='Transferencia'};
  let snapshot={revision:1,estado:{suc,nextId:8,pedidos:[previous],clientes:{}}},locked=false,links=0,writes=0,ackCalls=0;
  const cloud={inspeccionar:async()=>({revision:snapshot.revision}),cargar:async()=>structuredClone(snapshot),
   guardar:async({revisionEsperada,estado,mpAntesCommit,mpVigente})=>{
    assert.equal(locked,false);await delay(12);assert.equal(locked,false);
    await verifyNativeReceipts({anterior:snapshot.estado,nuevo:estado,sucursal:suc,model,verifyServerReceipt:async r=>({ok:true,...r})});
    assert.equal(mpVigente(),true);assert.equal(mpAntesCommit(),true);assert.equal(locked,true);
    assert.equal(revisionEsperada,snapshot.revision);writes++;
    snapshot={revision:snapshot.revision+1,estado:structuredClone(estado)};
   }};
  let releaseAck;const gate=new Promise(r=>{releaseAck=r});
  const source={readVerified:async()=>job,reserve:async()=>({id,estado:'reservada'}),
   link:async()=>{assert.equal(locked,false);links++;return{id,estado:'aceptada',pedido_interno:'8'}},
   ack:async()=>{assert.equal(locked,false);ackCalls++;assert.equal(vista(snapshot.estado.pedidos[1],kitchenCtx),'cocina');
    if(ackCalls===1){await gate;throw Error('simulated ACK timeout')}
    return{ok:true,id,pedidoId:'8',receiptId:receipt.id,firstAck:true}}};
  const worker=createNativeFirebaseArrival({cloud,source,parseNative:()=>({codigoCarta:verified.code,cliente:verified.customer,telefono:verified.phone,productos:total,delivery:0,total,modalidad:'Retiro',pago:'Mercado Pago',lineasCocina:['Pedido'],items:[{nombre:'Producto de ensayo',cant:1,precio:total}]}),folioNative:()=>({numero:8,clave:'turno-prueba'}),planPayment:plan,model,loyalty:(state,p)=>{const c=state.clientes.qa??={movimientos:[]};c.movimientos.push({tipo:'venta',pedidoId:p.id})},live:true,now:()=>t,splitStages:true,commitOnlyLock:true,deferAck:true,preparacionMpMs:1000});
  const ctx={suc,password:'fake',vigente:()=>true,ackVigente:()=>true,antesCommit:()=>{locked=true;return true}};
  // Altered or unconfirmed payment is not a new sale.
  for(const invalid of [{...receipt,amount:total-1},{...receipt,source:'redirect-approved'}]){
   job={...verified,receipt:invalid};await assert.rejects(worker.prepare(ctx,id),/no_verificado/);
   assert.equal(writes,0);assert.equal(snapshot.estado.pedidos.length,1);
  }
  job=verified;
  let stage=await worker.receive(ctx,id,await worker.prepare(ctx,id));locked=false;
  assert.equal(stage.state,'staged');assert.equal(vista(stage.order,kitchenCtx),null);
  assert.deepEqual(documentosParaImpresion(stage.order,kitchenCtx),[]);
  assert.equal(model.movementProjection(snapshot.estado.pedidos,suc,0).totals['Mercado Pago'],0);
  assert.deepEqual(snapshot.estado.clientes,{});
  const paid=await worker.receive(ctx,id,await worker.prepare(ctx,id));locked=false;
  assert.equal(paid.state,'saved');assert.equal(vista(paid.order,kitchenCtx),'cocina');
  assert.deepEqual(documentosParaImpresion(paid.order,kitchenCtx),['cocina','cuenta']);
  assert.equal(model.movementProjection(paid.estado.pedidos,suc,0).byBrand[brand]['Mercado Pago'],total);
  assert.equal(paid.estado.clientes.qa.movimientos.length,1);assert.deepEqual(paid.estado.pedidos[0],previous);
  const pendingAck=worker.acknowledge(ctx,paid);await delay(5);assert.equal(locked,false);assert.equal(ackCalls,1);
  releaseAck();await assert.rejects(pendingAck,/ACK timeout/);
  const retry=await worker.receive(ctx,id,await worker.prepare(ctx,id));locked=false;
  assert.equal(retry.state,'saved');assert.equal(retry.order.id,paid.order.id);assert.equal(retry.order.numeroTurno,paid.order.numeroTurno);
  assert.equal((await worker.acknowledge(ctx,retry)).state,'kitchen');
  assert.equal(writes,2);assert.equal(links,2);assert.equal(snapshot.estado.pedidos.length,2);assert.equal(snapshot.estado.clientes.qa.movimientos.length,1);
  assert.equal(model.movementProjection(snapshot.estado.pedidos,suc,0).entries.length,1);assert.deepEqual(snapshot.estado.pedidos[0],previous);
 });
}
