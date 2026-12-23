// Additive verification for the existing encrypted cloud save. No active routes.
const canon=x=>JSON.stringify(x,(_,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.entries(v).sort(([a],[b])=>a.localeCompare(b))):v);
const financial=new Set(['nav24CobrosV1','pagado','medio','medioEnvio','pagosProductos','pagosEnvio','mercadoPago']);
const nonPayment=p=>Object.fromEntries(Object.entries(p).filter(([k])=>!financial.has(k)));
const fingerprint=p=>Object.fromEntries([...financial].map(k=>[k,p?.[k]??null]));
const fail=()=>{throw Error('El cobro requiere una constancia autorizada del servidor; no se modificó la caja.')};
export async function verifyNativeReceipts({anterior,nuevo,sucursal,model,verifyServerReceipt}){
 if(!model||typeof verifyServerReceipt!=='function')fail();
 const old=new Map(anterior.pedidos.map(p=>[String(p.id),p])),next=new Map(nuevo.pedidos.map(p=>[String(p.id),p]));
 const checked=new Set(),seen=new Set();
 for(const p of anterior.pedidos)if(p.nav24CobrosV1!==undefined&&!next.has(String(p.id)))fail();
 for(const p of nuevo.pedidos){
  const prev=old.get(String(p.id)),before=prev?.nav24CobrosV1,after=p.nav24CobrosV1;
  if(before===undefined&&after===undefined)continue;
  if(!prev||!after||p.suc!==sucursal||prev.suc!==p.suc||model.scope(prev)!==model.scope(p))fail();
  let rows;try{rows=model.ledger(p);if(before!==undefined)model.ledger(prev)}catch{fail()}
  for(const r of rows){if(seen.has(r.id))fail();seen.add(r.id)}
  const oldRows=before||[];
  if(oldRows.some((e,i)=>canon(e)!==canon(rows[i])))fail();
  if(rows.length===oldRows.length){
   if(canon(prev.regaloPilotoV1??null)!==canon(p.regaloPilotoV1??null)||canon(prev.mpRegaloConfirmadoV1??null)!==canon(p.mpRegaloConfirmadoV1??null))fail();
   // Operational product edits that do not alter amounts remain on normal path.
   if(canon(fingerprint(prev))!==canon(fingerprint(p))||Number(prev.total)!==Number(p.total)||Number(prev.subtotal)!==Number(p.subtotal)||Number(prev.envio||0)!==Number(p.envio||0))fail();
   continue;
  }
  // An authenticated receipt can authorize only appending one payment to
  // this exact existing order, not simultaneous product or identity edits.
  if(rows.length!==oldRows.length+1||canon(nonPayment(prev))!==canon(nonPayment(p)))fail();
  const receipt=rows.at(-1),scope=model.scope(p);
  const proof=await verifyServerReceipt({storeId:scope,internalId:String(p.id),remoteId:String(p.cartaSolicitudRemotaId||''),receipt,total:p.total,...(p.mpRegaloConfirmadoV1?{gift:p.regaloPilotoV1,grossSubtotal:p.mpRegaloConfirmadoV1.grossSubtotal}:{})});
  if(!proof||proof.ok!==true||proof.storeId!==scope||proof.internalId!==String(p.id)||proof.remoteId!==String(p.cartaSolicitudRemotaId||'')||proof.total!==p.total||canon(proof.receipt)!==canon(receipt)||canon(proof.gift??null)!==canon(p.mpRegaloConfirmadoV1?p.regaloPilotoV1:null)||p.mpRegaloConfirmadoV1&&proof.grossSubtotal!==p.mpRegaloConfirmadoV1.grossSubtotal)fail();
  // Recreate expected payment allocation; prevent adding a verified receipt
  // while changing the declared accounting amounts/methods.
  const paid=rows.reduce((n,e)=>n+e.amount,0);
  if(paid===p.total){
   let remaining=Number(p.subtotal);const products=[],delivery=[];
   for(const e of rows){const part=Math.min(remaining,e.amount);if(part)products.push({medio:e.method,monto:part});if(e.amount>part)delivery.push({medio:e.method,monto:e.amount-part});remaining-=part}
   if(remaining!==0||canon(products)!==canon(p.pagosProductos)||canon(delivery)!==canon(p.pagosEnvio)||p.medio!==products[0]?.medio||p.medioEnvio!==(delivery[0]?.medio||p.medio))fail();
   if(receipt.method==='Mercado Pago'){
    const m=p.mercadoPago;if(m?.providerId!==receipt.providerId||m.reference!==receipt.reference||m.amount!==receipt.amount||m.approvedAt!==receipt.verifiedAt)fail();
   }else if(canon(p.mercadoPago??null)!==canon(prev.mercadoPago??null))fail()
  }else for(const k of ['medio','medioEnvio','pagosProductos','pagosEnvio','mercadoPago'])if(canon(p[k]??null)!==canon(prev[k]??null))fail();
  checked.add(String(p.id));
 }
 return checked;
}
