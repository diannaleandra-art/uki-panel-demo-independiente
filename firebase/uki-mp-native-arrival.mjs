import {validateGift} from './gift-contract.mjs';
// Adapter to the ORIGINAL encrypted snapshot protocol. Only server-verified
// complete MP orders; ordinary cash/card/transfer and WhatsApp reservations
// stay on their existing flows. Never execute unless a configured, authenticated
// branch session, real queue and receipt verification are available.
const stores={'uki:arica':'Uki Regimiento Arica','uki:serena':'Uki La Serena','romo:serena':'Uki La Serena'};
const branches={'Uki Regimiento Arica':'arica','Uki La Serena':'serena'};
const uuid=s=>typeof s==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(s);
const pos=n=>Number.isSafeInteger(n)&&n>0;
const textOK=(v,n)=>typeof v==='string'&&v.trim()===v&&v.length>0&&v.length<=n;
const fail=msg=>{throw Error(msg)};
const canon=x=>JSON.stringify(x,(_,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.entries(v).sort(([a],[b])=>a.localeCompare(b))):v);
const code=p=>String(p.codigoCarta||'').toLowerCase();
function recoverableQaGift(p,job){
 return !!p&&job.receipt.live===false&&job.gift&&p.mpIngresoPendienteV1===true&&p.pagado===false&&p.estado==='Pendiente'&&!p.regaloPilotoV1&&!p.mpRegaloConfirmadoV1&&!p.nav24CobrosV1?.length&&!p.mercadoPago&&!p.pagosProductos?.length&&!p.pagosEnvio?.length&&p.medio==='Mercado Pago'&&p.subtotal===job.subtotal&&p.envio===job.delivery&&p.textoOriginal===job.message&&p.cliente===job.customer&&p.telefono===job.phone&&Array.isArray(p.productos)&&p.productos.reduce((s,x)=>s+x.cantidad*x.precioUnit,0)===job.grossSubtotal;
}
function relevant(state,job){
 const exact=state.pedidos.filter(p=>p.cartaSolicitudRemotaId===job.id);
 if(exact.length>1)fail('pedido_duplicado');
 if(!exact.length&&state.pedidos.some(p=>code(p)===job.code.toLowerCase()))fail('folio_existente_revisar');
 const p=exact[0];
 if(p&&(p.suc!==state.suc||(p.marcaCarta||'uki')!==job.store.split(':')[0]||code(p)!==job.code.toLowerCase()||p.mpReference!==job.receipt.reference||p.estado==='Cancelado'||p.esPremio||p.cartaReservaToken!==job.claimToken||p.total!==job.total||(canon(p.regaloPilotoV1??null)!==canon(job.gift??null)&&!recoverableQaGift(p,job))))fail('pedido_existente_revisar');
 return p
}
function validateJob(job,suc){
 if(!job||stores[job.store]!==suc||!uuid(job.id)||!uuid(job.claimToken)||!textOK(job.code,60)||!textOK(job.message,12000)||!textOK(job.customer,60)||!textOK(job.phone,30)||!pos(job.subtotal)||!Number.isSafeInteger(job.delivery)||job.delivery<0||job.total!==job.subtotal+job.delivery||!['Retiro','Delivery','Consumo en local'].includes(job.mode)||job.mode!=='Delivery'&&job.delivery!==0||!job.receipt||job.receipt.store!==job.store||job.receipt.orderId!==job.id||job.receipt.kind!=='completo'||job.receipt.method!=='Mercado Pago'||job.receipt.source!=='mp-server-confirmed'||job.receipt.amount!==job.total||typeof job.receipt.live!=='boolean')fail('pedido_mp_no_verificado');
 if(!validateGift(job.gift??null,job.grossSubtotal??job.subtotal,job.subtotal))fail('regalo_mp_no_verificado');
 if(job.special==='reservation'||job.giftRequiresManual===true)fail('reserva_o_beneficio_requiere_revision');
}
function createOriginal(state,job,{parseNative,folioNative,now,manualAcceptance=false}){
 const d=parseNative(job.message);
 if(!d||d.codigoCarta!==job.code||String(d.cliente).trim()!==job.customer||String(d.telefono).trim()!==job.phone||d.productos!==(job.grossSubtotal??job.subtotal)||Number(d.delivery||0)!==job.delivery||d.total!=null&&d.total!==job.total||d.modalidad!==job.mode||d.pago!=='Mercado Pago'||!d.lineasCocina?.length||!d.items?.length)fail('detalle_original_no_coincide');
 state=structuredClone(state);
 const folio=folioNative(state),id=state.nextId;
 if(!pos(id)||state.pedidos.some(p=>p.id===id)||!pos(folio?.numero)||!textOK(folio.clave,100))fail('folio_no_disponible');
 const produtos=d.items.map(x=>({nombre:x.nombre,cantidad:x.cant,precioUnit:x.precio,detalle:x.det||'',...Object.fromEntries(Object.entries(x).filter(([k])=>['nav24PromoV1','nav24PromoOriginalV1','catalogoId','catalogoTipo'].includes(k)))}));
 if(produtos.reduce((n,x)=>n+x.cantidad*x.precioUnit,0)!==(job.grossSubtotal??job.subtotal))fail('productos_no_coinciden');
 const fechaMs=now(),parts=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:'America/Santiago',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(new Date(fechaMs)).map(x=>[x.type,x.value])),fecha=parts.year+'-'+parts.month+'-'+parts.day+'T'+parts.hour+':'+parts.minute;
 const p={id,numeroTurno:folio.numero,turnoClave:folio.clave,suc:state.suc,fechaISO:fecha,registradoEn:fechaMs,cliente:job.customer,telefono:job.phone,codigoCarta:job.code,codigoCliente:String(d.codigoCliente||'').slice(-4),cartaSolicitudRemotaId:job.id,cartaReservaToken:job.claimToken,qrSolicitudes:[],sucursalCarta:d.sucursal||state.suc,mesaReferencia:job.tableReference||'',modalidad:job.mode,envio:job.delivery,kmRecorrido:job.km??'',medio:'Mercado Pago',medioEnvio:'Mercado Pago',pagado:false,estado:'Pendiente',productos:produtos,total:job.total,subtotal:job.subtotal,propina:0,propinaModo:'ninguna',medioPropina:'Efectivo',textoOriginal:job.message,esPremio:false,marcaCarta:job.store.split(':')[0],mpReference:job.receipt.reference,mpIngresoPendienteV1:true,...(manualAcceptance?{mpAceptacionPendienteV1:true}:{}),...(job.gift?{regaloPilotoV1:job.gift,mpRegaloConfirmadoV1:{orderId:job.id,reference:job.receipt.reference,grossSubtotal:job.grossSubtotal}}:{})};
 return {...state,nextId:id+1,pedidos:[...state.pedidos,p]}
}
export function createNativeFirebaseArrival({cloud,source,parseNative,folioNative,planPayment,model,loyalty,live=false,now=Date.now,readDeadline=p=>p,preparacionMpMs=0,splitStages=false,commitOnlyLock=false,deferAck=false,manualAcceptance=false}){
 if(!cloud||!source||!model||[parseNative,folioNative,planPayment,loyalty].some(x=>typeof x!=='function'))fail('configuracion_incompleta');
 // Re-read after any possible commit, including a network failure after write.
 const saveAndRead=async(ctx,base,state)=>{
  if(!ctx.vigente())fail('panel_no_disponible');
  let confirmed;
  try{confirmed=await cloud.guardar({sucursal:ctx.suc,password:ctx.password,revisionEsperada:base.revision,estado:state,...(preparacionMpMs>0?{preparacionMpMs,mpVigente:ctx.vigente,mpBaseConfirmada:base,...(commitOnlyLock?{mpAntesCommit:ctx.antesCommit}:{})}:{})})}
  catch(e){if(commitOnlyLock||!['CONFLICTO','PENDIENTE'].includes(e?.code))throw e}
  if(!ctx.vigente())fail('panel_no_disponible');
  // El protocolo cifrado confirma los lotes inmutables ANTES de publicar el
  // manifiesto. Si el commit fue inequívoco y el servidor devuelve exactamente
  // esa generación nueva, la propuesta es la foto publicada. No volver a
  // descargar todo el historial cifrado bajo el bloqueo de caja.
  if(commitOnlyLock&&confirmed?.revision===base.revision+1&&
     /^[a-f0-9]{32}$/.test(confirmed.generacion||'')&&typeof cloud.inspeccionar==='function'){
   const actual=await readDeadline(cloud.inspeccionar(ctx.suc));
   if(!ctx.vigente())fail('panel_no_disponible');
   if(actual.revision===confirmed.revision&&actual.generacion===confirmed.generacion)
    return {estado:state,revision:actual.revision,generacion:actual.generacion};
  }
  // Resultado ambiguo o concurrente: verificar una sola vez. No iniciar otra
  // escritura bajo el bloqueo de la primera transacción. El controlador
  // exterior conciliará la revisión y liberará la interfaz antes de reintentar.
  const leida=await readBase(ctx);
  if(commitOnlyLock&&leida.revision!==base.revision+1)throw Object.assign(Error('Guardado no confirmado; se conciliará antes de reintentar.'),{code:'PENDIENTE'});
  return leida;
 };
 const preparedJobs=new WeakMap(),pendingAcks=new WeakMap();
 const readBase=ctx=>readDeadline(cloud.cargar(ctx.suc,ctx.password,{reutilizarBloquesMP:true}));
 async function prepare(ctx,jobId){
  if(!ctx?.vigente?.()||!branches[ctx.suc]||!uuid(jobId))return null;
  // source.readVerified must be authenticated and return immutable server quote
  // generated from the cart, NOT text/price/approved flags from public browser.
  // Consulta autenticada y lectura cifrada son independientes y de solo lectura.
  const [job,base]=await Promise.all([source.readVerified({branch:branches[ctx.suc],id:jobId}),readBase(ctx)]);
  validateJob(job,ctx.suc);
  if(job.receipt.live!==live)fail("entorno_de_pago_no_coincide");
  if(job.id!==jobId)fail('pedido_no_coincide');
  // Read and reserve the immutable request before blocking the operator.
  if(!ctx.vigente())return null;
  if(!base.estado||!ctx.vigente())return null;
  const existing=relevant(base.estado,job);
  let reserved=false;
  if(!existing&&typeof cloud.inspeccionar==='function'){
   const claim=await source.reserve({branch:branches[ctx.suc],id:job.id,claimToken:job.claimToken});
   if(claim?.id!==job.id||claim.estado!=='reservada'||!ctx.vigente())return null;
   reserved=true;
  }
  let linked=false;
  if(splitStages&&existing){
   const r=await source.link({branch:branches[ctx.suc],id:job.id,claimToken:job.claimToken,pedidoId:String(existing.id)});
   if(r?.id!==job.id||r.estado!=='aceptada'||String(r.pedido_interno)!==String(existing.id)||!ctx.vigente())return null;
   linked=true;
  }
  const token={};preparedJobs.set(token,{ctx,jobId,job,base,reserved,linked});return token;
 }
 async function receive(ctx,jobId,prepared){
  if(!ctx?.vigente?.()||!branches[ctx.suc]||!uuid(jobId))return {state:'waiting'};
  const token=prepared||await prepare(ctx,jobId),entry=token&&preparedJobs.get(token);
  if(!entry||entry.ctx!==ctx||entry.jobId!==jobId||!ctx.vigente())return {state:'waiting'};
  preparedJobs.delete(token);const job=entry.job;
  let base=entry.base;
  if(typeof cloud.inspeccionar==='function'){
   const actual=await readDeadline(cloud.inspeccionar(ctx.suc));
   if(actual.revision!==base.revision||!ctx.vigente())return {state:'waiting'};
  }else base=await readBase(ctx);
  if(!base.estado||!ctx.vigente())return {state:'waiting'};
  let p=relevant(base.estado,job);
  if(!p){
   // same existing claim protocol used by the native manual import (server-side
   // prevalidar and reservar), with durable token for retry after a disconnect.
   if(!entry.reserved){
    const claim=await source.reserve({branch:branches[ctx.suc],id:job.id,claimToken:job.claimToken});
    if(claim?.id!==job.id||claim.estado!=='reservada')return {state:'waiting'};
   }
   for(let i=0;i<4&&!p;i++){
    const proposed=createOriginal(base.estado,job,{parseNative,folioNative,now,manualAcceptance});
    base=await saveAndRead(ctx,base,proposed);p=relevant(base.estado,job);
   }
   if(!p)return {state:'waiting'};
  }
  // A stale QA worker may have created the exact verified pending test order
  // without its gift fields. Only repair in QA, never a real/past/paid order.
  for(let i=0;i<4&&recoverableQaGift(p,job);i++){
   const fixed={...p,regaloPilotoV1:job.gift,mpRegaloConfirmadoV1:{orderId:job.id,reference:job.receipt.reference,grossSubtotal:job.grossSubtotal}};
   base=await saveAndRead(ctx,base,{...base.estado,pedidos:base.estado.pedidos.map(o=>o.id===p.id?fixed:o)});p=relevant(base.estado,job);
  }
  if(!p||recoverableQaGift(p,job))return {state:'waiting'};
  // The same order is initially unpaid. No kitchen or customer success before
  // the second, verified payment save and the original request acknowledgement.
  if(splitStages&&!entry.linked)return {state:'staged',order:p,revision:base.revision,estado:base.estado,generacion:base.generacion};
  if(!entry.linked){
   const linked=await source.link({branch:branches[ctx.suc],id:job.id,claimToken:job.claimToken,pedidoId:String(p.id)});
   if(linked?.id!==job.id||linked.estado!=='aceptada'||String(linked.pedido_interno)!==String(p.id))return {state:'waiting'};
  }
  for(let i=0;i<4;i++){
   const applied=planPayment(base.estado.pedidos,job.receipt,{live:job.receipt.live});
   if(applied.state==='already_applied'){p=applied.p;break}
   const proposed={...base.estado,pedidos:applied.orders};
   // same loyalty operation, committed with payment and not called on repeat
   loyalty(proposed,applied.p,job.receipt.recordedAt);
   base=await saveAndRead(ctx,base,proposed);p=relevant(base.estado,job);
   if(p?.pagado===true&&planPayment(base.estado.pedidos,job.receipt,{live:job.receipt.live}).state==='already_applied')break;
  }
  if(!p?.pagado||!model.ledger(p)?.some(e=>e.id===job.receipt.id))return {state:'waiting'};
  if(!ctx.vigente())return {state:'waiting'};
  if(p.mpAceptacionPendienteV1===true)return {state:'awaiting_acceptance',order:p,revision:base.revision,estado:base.estado,generacion:base.generacion};
  const schedule=model.fromOrder(p);
  const result={state:'saved',order:p,revision:base.revision,estado:base.estado,generacion:base.generacion,schedule};
  pendingAcks.set(result,{ctx,args:{id:job.id,store:job.store,pedidoId:String(p.id),receiptId:job.receipt.id,revision:base.revision}});
  return deferAck?result:acknowledge(ctx,result);
 }
 async function acknowledge(ctx,result){
  const entry=pendingAcks.get(result);
  if(!entry||entry.ctx!==ctx||(deferAck?ctx.ackVigente?.()!==true:!ctx.vigente()))return {state:'waiting'};
  pendingAcks.delete(result);
  const args=entry.args,confirmed=await readDeadline(source.ack(args));
  if(confirmed?.ok!==true||confirmed.id!==args.id||String(confirmed.pedidoId)!==args.pedidoId||confirmed.receiptId!==args.receiptId)return {state:'waiting'};
  return {...result,state:result.schedule?'scheduled':'kitchen',firstAck:confirmed.firstAck===true};
 }
 return {receive,prepare,acknowledge,commitOnlyLock}
}
