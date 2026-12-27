import test from 'node:test';
import assert from 'node:assert/strict';
import {cobroManualRegistradoSinCambioImporte as valido,verificarGuardadoUki} from '../firebase/uki-seguimiento-guardado-nube-v1.mjs';
const leer=(p,t,m)=>!m?[]:(t==='productos'?p.pagosProductos:p.pagosEnvio)||[{medio:t==='productos'?p.medio:p.medioEnvio,monto:m}];
const importes=p=>({total:p.subtotal+p.envio,montoTransferencia:[...leer(p,'productos',p.subtotal),...leer(p,'envio',p.envio)].filter(l=>l.medio==='Transferencia').reduce((s,l)=>s+l.monto,0)});
const ref='a4123456-1234-4234-9234-123456789abc';
for(const [suc,marcaCarta] of [['Uki Regimiento Arica','uki'],['Uki La Serena','uki'],['Uki La Serena','romo']]){
 const p={id:638,suc,marcaCarta,estado:'Pendiente',pagado:true,modalidad:'Delivery',subtotal:16000,envio:3900,total:19900,medio:'Efectivo',medioEnvio:'Efectivo',cartaSolicitudRemotaId:ref};
 const mixed={...p,medio:'Edenred',pagosProductos:[{medio:'Edenred',monto:12000},{medio:'Efectivo',monto:4000}]};
 const guard=(a,b)=>verificarGuardadoUki({anterior:{suc,pedidos:[a]},nuevo:{suc,pedidos:[b]},sucursal:suc,importes,leerLineasPago:leer,hayTransferencia:x=>importes(x).montoTransferencia>0,manualValido:()=>false,consultar:async()=>{throw Error('Servicio no disponible')}});
 test(suc+' '+marcaCarta+' corrige pago manual mixto y entrega sin depender de carta',async()=>{
  assert.equal(valido(p,mixed,leer,importes),true);
  assert.equal((await guard(p,mixed)).ok,true);
  assert.equal((await guard(mixed,{...mixed,estado:'Entregado'})).ok,true);
 });
 test(suc+' '+marcaCarta+' no confunde corrección con dinero nuevo o pago externo',async()=>{
  for(const x of [{...mixed,pagado:false},{...mixed,total:20000},{...mixed,id:639},{...mixed,marcaCarta:'otra'},{...mixed,cartaSolicitudRemotaId:'otra'},{...mixed,medio:'Transferencia',pagosProductos:[{medio:'Transferencia',monto:16000}]},{...mixed,pagosProductos:[{medio:'Edenred',monto:12000}]},{...mixed,mpReference:'mp'},{...mixed,qrSolicitudes:[{}]},{...mixed,ajusteCobroPendiente:{estado:'pendiente'}}])assert.equal(valido(p,x,leer,importes),false);
  await assert.rejects(()=>guard({...p,pagado:false},p),/Servicio no disponible/);
 });
}
