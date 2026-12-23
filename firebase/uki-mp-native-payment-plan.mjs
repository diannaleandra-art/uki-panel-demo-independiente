'use strict';
// Draft for native panel integration: these transitions may only be called
// inside the trusted server / authenticated native writer. No HTTP route here.
const M=globalThis.UkiNav24Operacion;
const amount=x=>typeof x==='number'?x:typeof x==='string'&&/^\d+(?:\.0+)?$/.test(x)?Number(x):NaN;
const int=n=>Number.isSafeInteger(n)&&n>0;
const idOK=s=>typeof s==='string'&&/^[-\w:]{12,120}$/.test(s);
const stores=['uki:arica','uki:serena','romo:serena'];
const branchOf=s=>s==='uki:arica'?'arica':'serena';
const iso=n=>new Date(n).toISOString();
const fail=msg=>{throw Error(msg)};
// Las reservas gestionadas por WhatsApp pueden no tener UUID de carta.
// El folio interno y sucursal identifican solamente esa reserva local.
function identity(p){const remote=String(p?.cartaSolicitudRemotaId||'');if(remote)return remote;return M.fromOrder(p)?.reservation&&M.scope(p)&&/^[1-9][0-9]{0,11}$/.test(String(p.id))?'reserva:'+M.scope(p)+':'+p.id:''}
function findOrder(orders,{store,orderId}){
 if(!stores.includes(store)||!idOK(orderId))fail('invalid_order_identity');
 const matches=orders.filter(p=>M.scope(p)===store&&identity(p)===orderId);
 if(matches.length!==1)fail('native_order_missing_or_duplicate');
 return matches[0]
}
// Payment object is fetched by trusted backend from provider. Attempt is read
// from its persisted server-side quote, never from checkout or return URL.
function plan(orders,receipt,{live=false}={}){
 const p=findOrder(orders,receipt);
 const existing=orders.flatMap(o=>(o.nav24CobrosV1||[]).filter(e=>e.id===receipt.id).map(e=>({p:o,e})));
 if(existing.length){
  const x=existing[0];
  if(existing.length!==1||x.p!==p||x.e.amount!==receipt.amount||x.e.method!==receipt.method||x.e.store!==receipt.store||x.e.kind!==receipt.kind||x.e.reference!==receipt.reference||x.e.recordedAt!==receipt.recordedAt)fail('receipt_already_used');
  M.ledger(p);return {state:'already_applied',orders,p}
 }
 const total=M.total(p),meta=M.fromOrder(p),rows=M.ledger(p)||[];
 const gp=p.mpRegaloConfirmadoV1,g=p.regaloPilotoV1;
 const allowedGift=!!g&&receipt.method==='Mercado Pago'&&gp?.orderId===receipt.orderId&&gp?.reference===receipt.reference&&g.version===1&&g.estado==='confirmado'&&Number.isSafeInteger(g.descuento)&&g.descuento>=0&&gp.grossSubtotal-g.descuento===p.subtotal&&p.productos.reduce((n,x)=>n+x.cantidad*x.precioUnit,0)===gp.grossSubtotal;
 if(!Number.isSafeInteger(total)||total<1||p.estado==='Cancelado'||p.esPremio||p.pagado||p.ajusteCobroPendiente||p.productosPagadosOtroLocal||p.envioPagadoOtroLocal||Number(p.propina||0)!==0||p.regaloPilotoV1&&!allowedGift||p.pagoDiferidoRegaloV1||(!rows.length&&(p.pagosProductos?.length||p.pagosEnvio?.length)))fail('native_order_needs_review');
 if(receipt.method==='Mercado Pago'){
  if(!p.cartaSolicitudRemotaId||meta?.reservation||rows.length||receipt.kind!=='completo'||receipt.live!==live||receipt.source!=='mp-server-confirmed'||p.mpReference!==receipt.reference||p.medio!=='Mercado Pago'||receipt.amount!==total)fail('mp_order_mismatch')
 }else if(!meta?.reservation||!['abono','saldo'].includes(receipt.kind)||(!rows.length&&receipt.kind!=='abono')||(rows.length&&receipt.kind!=='saldo'))fail('reservation_order_mismatch');
 const saved={...receipt};delete saved.orderId;delete saved.live;
 const entries=[...rows,saved],paid=entries.reduce((n,e)=>n+e.amount,0);
 const updated={...p,nav24CobrosV1:entries,pagado:paid===total};
 // Keep the native payment breakdown consistent with what was actually paid.
 if(updated.pagado){
  let remaining=Number(p.subtotal);const products=[],delivery=[];
  for(const e of entries){const part=Math.min(remaining,e.amount);if(part)products.push({medio:e.method,monto:part});if(e.amount>part)delivery.push({medio:e.method,monto:e.amount-part});remaining-=part}
  updated.medio=products[0]?.medio||p.medio;
  updated.medioEnvio=delivery[0]?.medio||updated.medio;
  updated.pagosProductos=products;updated.pagosEnvio=delivery;
  if(receipt.method==='Mercado Pago')updated.mercadoPago={providerId:receipt.providerId,reference:receipt.reference,amount:receipt.amount,approvedAt:receipt.verifiedAt}
 }
 M.ledger(updated);
 return {state:'applied',orders:orders.map(o=>o===p?updated:o),p:updated}
}
// Adapt only to a native revisioned transaction. The ack must be a re-read
// of the persisted record. A missing/ambiguous cloud ack never triggers kitchen.
async function commitExisting({repository,receipt,live=false}){
 for(let k=0;k<4;k++){
  const r=await repository.read();
  if(!r||!Number.isSafeInteger(r.revision)||!Array.isArray(r.orders))fail('native_state_unavailable');
  const result=plan(r.orders,receipt,{live});
  if(result.state==='applied'&&!await repository.compareAndSwap(r.revision,result.orders))continue;
  const ack=await repository.read();
  if(!ack||ack.revision<r.revision+(result.state==='applied'?1:0))fail('native_cloud_ack_missing');
  const check=plan(ack.orders,receipt,{live});
  if(check.state!=='already_applied')fail('native_cloud_ack_missing');
  return {state:result.state,nativeOrder:check.p,revision:ack.revision,kitchenReady:check.p.pagado===true&&!M.fromOrder(check.p),scheduled:M.fromOrder(check.p)||null};
 }
 fail('native_cloud_revision_conflict')
}
export {plan};
