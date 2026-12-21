'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const code=fs.readFileSync(path.join(__dirname,'../firebase/uki-seguimiento-operativo-panel-v1.mjs'),'utf8').split('window.ukiQASyncDistributionBeforePayment=')[1].split('/* Confirmación bancaria desde')[0];
const id='a4123456-1234-4234-9234-123456789abc';
function fixture(suc='Uki La Serena',{pagado=false,misma=false,existe=true,coincide=true}={}){
 const storeId=suc.includes('Arica')?'uki:arica':'uki:serena',calls=[];
 const pedido={editando:519,cartaSolicitudRemotaId:id};
 const original={id:519,suc,pagado,estado:'Pendiente',cartaSolicitudRemotaId:id};
 const window={UKI_SEGUIMIENTO_AUTO_PAGO_QA_ENABLED:true,ukiQAGet:()=>({suc,estado:{pedidos:existe?[original]:[]}})};
 const ctx={window,store:()=>storeId,UUID:/^[a-f0-9-]{36}$/i,seguimientoDistribucionRealQA:()=>({totalValidado:13900,pagos:[{medio:'efectivo',monto:13900}]}),
 query:async(method,body,orderId)=>{
  calls.push({method,body,orderId});
  if(body.action==='confirmar_distribucion_pago'){if(misma)return {ok:true};throw Error('importe distinto');}
  if(method==='GET')return {orderId:coincide?id:'otro',totalPedido:12100,pedido:{storeId}};
  return {ok:true,orderId:id,edicionImporte:{pedidoInterno:'519',totalNuevo:13900}};
 }};
 vm.runInNewContext('window.ukiQASyncDistributionBeforePayment='+code,ctx);
 return {run:()=>window.ukiQASyncDistributionBeforePayment(pedido),calls};
}
test('Uki Arica y caja compartida Uki/Romo: la edición pendiente sincroniza el nuevo importe sin confirmar el abono',async()=>{
 for(const suc of ['Uki Regimiento Arica','Uki La Serena']){
  const f=fixture(suc);assert.equal(await f.run(),true);
  assert.deepEqual(f.calls.map(c=>c.body.action||c.method),['confirmar_distribucion_pago','GET','editar_importe_pendiente']);
  assert.equal(f.calls[2].body.pedidoInterno,'519');assert.equal(f.calls[2].body.totalAnterior,12100);
  assert.equal(f.calls[2].body.totalValidado,13900);
 }
});
test('los pedidos normales no hacen consultas adicionales y los ya pagados no reescriben el importe',async()=>{
 const normal=fixture('Uki La Serena',{misma:true});assert.equal(await normal.run(),true);assert.equal(normal.calls.length,1);
 for(const opts of [{pagado:true},{existe:false},{coincide:false}]){
  const f=fixture('Uki La Serena',opts);assert.equal(await f.run(),false);
  assert.equal(f.calls.some(c=>c.body.action==='editar_importe_pendiente'),false);
 }
});