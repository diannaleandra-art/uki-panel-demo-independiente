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
const ajuste=(p,recibido,saldo)=>({...p,ajusteCobroPendiente:{estado:'pendiente',recibido,saldo,fechaISO:'2026-12-27T12:00:00Z'}});
for(const [suc,marcaCarta] of [['Uki Regimiento Arica','uki'],['Uki La Serena','uki'],['Uki La Serena','romo']]){
 const original=(medio,pagado=true,extra={})=>({id:616,suc,marcaCarta,estado:'Pendiente',pagado,modalidad:'Retiro',subtotal:10000,envio:0,total:10000,medio,medioEnvio:'Efectivo',...extra});
 for(const de of medios)for(const a of medios){
  test(suc+' '+marcaCarta+' por cobrar '+de+' → '+a+' y nuevo importe',async()=>{
   const prev=original(de,false),p={...prev,medio:a,subtotal:8000,total:8000};
   assert.equal((await guard(prev,p)).ok,true,'puede cambiar previsión sin cobrar');
   assert.equal((await guard(prev,{...p,pagado:true},{manual:a==='Transferencia'})).ok,true);
   if(a==='Transferencia')await assert.rejects(()=>guard(prev,{...p,pagado:true}),/confirmación manual/);
  });
 }
 for(const de of noBanco)for(const a of noBanco){
  test(suc+' '+marcaCarta+' pagado '+de+' → '+a+' con aumento o rebaja y recibo conservado',async()=>{
   const prev=original(de,true,{cartaSolicitudRemotaId:ref});
   for(const total of [8000,12500]){
    const siguiente={...prev,medio:a,subtotal:total,total};
    const recibido={[de]:10000},saldo=10000-total;
    assert.deepEqual(plan(prev,siguiente),{recibido,saldo});
    assert.equal((await guard(prev,ajuste(siguiente,recibido,saldo))).ok,true);
    await assert.rejects(()=>guard(prev,ajuste(siguiente,{[a]:total},0)));
   }
  });
 }
 test(suc+' '+marcaCarta+' mixto: delivery agregado y reparto corregido sin duplicar',async()=>{
  const prev=original('Efectivo',true,{cartaSolicitudRemotaId:ref,pagosProductos:[{medio:'Efectivo',monto:4000},{medio:'Edenred',monto:6000}]});
  const next={...prev,modalidad:'Delivery',envio:3000,total:13000,medioEnvio:'Débito',pagosProductos:[{medio:'Edenred',monto:10000}]};
  const recibido={Efectivo:4000,Edenred:6000};
  assert.deepEqual(plan(prev,next),{recibido,saldo:-3000});
  assert.equal((await guard(prev,ajuste(next,recibido,-3000))).ok,true);
 });
 test(suc+' '+marcaCarta+' transferencia real y Mercado Pago no se convierten en pago manual sin verificación',async()=>{
  const prev=original('Transferencia',true,{cartaSolicitudRemotaId:ref});
  const next={...prev,medio:'Efectivo',subtotal:8000,total:8000};
  assert.equal(plan(prev,next),null);await assert.rejects(()=>guard(prev,next),/corrección autorizada/);
  const efectivo=original('Efectivo',true,{cartaSolicitudRemotaId:ref});
  assert.equal(plan(efectivo,{...efectivo,medio:'Transferencia',subtotal:8000,total:8000}),null);
  const mp=original('Efectivo',true,{mpReference:'mp-acreditado'});
  assert.equal(plan(mp,{...mp,subtotal:8000,total:8000}),null);
 });
}
