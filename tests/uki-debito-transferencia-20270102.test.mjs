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
