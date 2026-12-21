import test from 'node:test';
import assert from 'node:assert/strict';
import {planEdicionCobroConSaldo,verificarGuardadoUki} from '../firebase/uki-seguimiento-guardado-nube-v1.mjs';
const leer=(p,t,m)=>m===0?[]:t==='productos'&&p.mixtoProductos?p.pagosProductos:[{medio:t==='productos'?p.medio:p.medioEnvio,monto:m}];
const importes=p=>({total:p.subtotal+(p.modalidad==='Delivery'?p.envio:0),montoTransferencia:[...leer(p,'productos',p.subtotal),...leer(p,'envio',p.modalidad==='Delivery'?p.envio:0)].filter(l=>l.medio==='Transferencia').reduce((n,l)=>n+l.monto,0)});
const pedido=(suc,marcaCarta,medio)=>({id:519,suc,marcaCarta,estado:'Pendiente',pagado:true,medio,medioEnvio:medio,subtotal:10000,total:10000,envio:0,modalidad:'Retiro'});
const conAjuste=(p,total,recibido,saldo)=>({...p,subtotal:total,total,ajusteCobroPendiente:{estado:'pendiente',recibido,saldo,fechaISO:'2026-12-21T12:00:00Z'}});
const verificar=(a,b)=>verificarGuardadoUki({anterior:{suc:a.suc,pedidos:[a]},nuevo:{suc:b.suc,pedidos:[b]},sucursal:a.suc,importes,leerLineasPago:leer,hayTransferencia:p=>importes(p).montoTransferencia>0,manualValido:()=>false,consultar:async()=>{throw Error('no debe consultar el banco')}})
for(const [suc,marca] of [['Uki Regimiento Arica','uki'],['Uki La Serena','uki'],['Uki La Serena','romo']]){
 for(const medio of ['Efectivo','Transferencia','Débito','Edenred','Otros']){
  test(suc+' '+marca+' '+medio+' conserva pago confirmado al modificar importe',async()=>{
   const a=pedido(suc,marca,medio), recibido={[medio]:10000};
   const b=conAjuste(a,12500,recibido,-2500), c=conAjuste(b,9000,recibido,1000);
   assert.deepEqual(planEdicionCobroConSaldo(a,b,leer,importes),{recibido,saldo:-2500});
   await verificar(a,b);await verificar(b,c);
   await verificar(c,{...a,ajusteCobroPendiente:null});
   await assert.rejects(verificar(a,conAjuste(a,12500,{[medio]:12500},0)));
  });
 }
}
test('no se confunde una reclasificación de medio con una diferencia de precio',()=>{
 const a=pedido('Uki La Serena','romo','Transferencia');
 assert.equal(planEdicionCobroConSaldo(a,{...a,medio:'Efectivo',total:12500,subtotal:12500},leer,importes),null);
 assert.equal(planEdicionCobroConSaldo(a,{...a,marcaCarta:'uki',total:12500,subtotal:12500},leer,importes),null);
 assert.equal(planEdicionCobroConSaldo(a,{...a,qrSolicitudes:['qr'],total:12500,subtotal:12500},leer,importes),null);
});
