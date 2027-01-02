import test from 'node:test';
import assert from 'node:assert/strict';
import {planEdicionCobroConSaldo,verificarGuardadoUki} from '../firebase/uki-seguimiento-guardado-nube-v1.mjs';
const medios=['Efectivo','Débito','Edenred','Otros','Transferencia'];
const noBanco=medios.slice(0,4);
const leer=(p,t,m)=>m===0?[]:t==='productos'&&p.pagosProductos?.length?p.pagosProductos:t==='envio'&&p.pagosEnvio?.length?p.pagosEnvio:[{medio:t==='productos'?p.medio:p.medioEnvio,monto:m}];
const importes=p=>({total:p.subtotal+(p.modalidad==='Delivery'?p.envio:0),montoTransferencia:[...leer(p,'productos',p.subtotal),...leer(p,'envio',p.envio)].filter(x=>x.medio==='Transferencia').reduce((s,x)=>s+x.monto,0)});
const ref='a4123456-1234-4234-9234-123456789abc';
const plan=(a,b)=>planEdicionCobroConSaldo(a,b,leer,importes);
const guard=(a,b,{manual=false,consultar=async()=>{throw Error('No debe consultar otro pedido')}}={})=>verificarGuardadoUki({
 anterior:{suc:a.suc,pedidos:[a]},nuevo:{suc:b.suc,pedidos:[b]},sucursal:a.suc,
 importes,leerLineasPago:leer,hayTransferencia:p=>importes(p).montoTransferencia>0,manualValido:()=>manual,consultar});

import {corregirDebitoVerificado} from '../firebase/uki-seguimiento-guardado-nube-v1.mjs';
for(const [suc,storeId,marcaCarta] of [['Uki Regimiento Arica','uki:arica','uki'],['Uki La Serena','uki:serena','uki'],['Uki La Serena','uki:serena','romo']]){
 const a={suc,marcaCarta,id:766,estado:'Pendiente',modalidad:'Delivery',subtotal:10000,envio:3600,total:13600,medio:'Débito',medioEnvio:'Débito',pagado:true,cartaSolicitudRemotaId:ref};
 const b={...a,medio:'Transferencia',transferenciaManualQA:{modo:'correccionDebito'}};
 const r={ok:true,permitido:false,storeId,orderId:ref,pedidoInterno:'766',razon:'El medio o monto de transferencia requiere revisión'};
 test(suc+marcaCarta+' por cobrar conserva el folio y no consulta abonos',async()=>{
  await guard({...a,pagado:false},{...b,pagado:false,transferenciaManualQA:null});
 });
 test(suc+marcaCarta+' corrección con verificación manual y mismo total',async()=>{
  for(const medioEnvio of ['Débito','Transferencia']){
   const p={...b,medioEnvio};
   assert(corregirDebitoVerificado(a,p,importes,r));
   await guard(a,p,{manual:true,consultar:async()=>r});
   await assert.rejects(guard(a,p,{manual:false,consultar:async()=>r}));
   for(const cambio of [{pedidoInterno:'777'},{codigo:'MP_PENDIENTE_VERIFICACION'},{orderId:'otro'},{razon:'Abono pendiente'}])
    await assert.rejects(guard(a,p,{manual:true,consultar:async()=>({...r,...cambio})}));
   for(const cambio of [{pagado:false},{mpReference:'x'},{qrSolicitudes:['x']},{total:14000},{pase:{}}])
    assert(!corregirDebitoVerificado({...a,...cambio},p,importes,r));
  }
 });
}

import fs from 'node:fs';
import vm from 'node:vm';
const html=fs.readFileSync('firebase/uki-sushi-local.html','utf8');
const ui=html.slice(html.indexOf(' function ukiSeguimientoFirmaManualQA('),html.indexOf('\nasync function ukiEntregarPedidoMP'));
for(const [suc,storeId,marcaCarta] of [['Uki Regimiento Arica','uki:arica','uki'],['Uki La Serena','uki:serena','uki'],['Uki La Serena','uki:serena','romo']]){
 test(suc+' '+marcaCarta+' #766 cambio del cliente con entrega $3600, formulario y respaldo',async()=>{
  const orig={suc,marcaCarta,id:766,estado:'Pendiente',pagado:true,modalidad:'Delivery',subtotal:10000,envio:3600,total:13600,medio:'Débito',medioEnvio:'Débito',cartaSolicitudRemotaId:ref};
  const r={ok:true,storeId,orderId:ref,pedidoInterno:'766',permitido:false,razon:'El panel informa transferencia pero el pedido registrado no coincide; revisa el pago'};
  let writes=0,acepta=false;
  const window={ukiMesasQAToken:async()=>'sesion-simulada-para-pruebas',ukiCorregirDebitoVerificado:corregirDebitoVerificado,
   ukiQASyncDistributionBeforePayment:async()=>{writes++;return false},ukiQAConfirmTransferBeforePayment:async()=>{writes++},confirm:()=>acepta};
  const c=vm.createContext({S:{suc,pedidos:[orig]},window,ukiSeguimientoImportesCajaQA:importes,ukiSeguimientoHayTransferenciaQA:p=>importes(p).montoTransferencia>0,
   ukiTimbreResponsableActual:()=>'Prueba',esDelPeriodo:()=>true,ukiCierreConfirmadoPedido:()=>false,fmt:String,aviso(){},URLSearchParams});
  vm.runInContext(ui,c);
  c.ukiConsultarSeguimientoGuardadoQA=async url=>({ok:true,status:200,json:async()=>new URL(url).searchParams.get('pedidoInterno')==='766'?r:null});
  for(const medioEnvio of ['Débito','Transferencia']){
   const d={...orig,id:undefined,editando:766,medio:'Transferencia',medioEnvio};
   acepta=false;
   assert.equal(await c.ukiSeguimientoPermitirCerrarQA(d,{revisionBancoMarcada:true}),false);
   assert.equal(d.transferenciaManualQA,undefined);
   acepta=true;
   assert.equal(await c.ukiSeguimientoPermitirCerrarQA(d,{revisionBancoMarcada:true}),true);
   const p={...orig,medio:d.medio,medioEnvio};
   c.ukiSeguimientoAnotarManualQA(p,d);
   assert.equal(p.transferenciaManualQA.firma.monto,medioEnvio==='Débito'?10000:13600);
   const manual=c.ukiSeguimientoManualValidaQA(p,importes(p),ref);
   assert.equal((await guard(orig,p,{manual,consultar:async()=>r})).ok,true);
   for(const change of [{pedidoInterno:'767'},{storeId:'otra'},{orderId:'otro'},{codigo:'MP_PENDIENTE_VERIFICACION'},{razon:'Abono pendiente'}]){
    await assert.rejects(guard(orig,p,{manual,consultar:async()=>({...r,...change})}));
   }
   await assert.rejects(guard(orig,p,{manual:false,consultar:async()=>r}));
   assert.equal(writes,0);
   assert.equal(orig.medio,'Débito');
  }
 });
}
