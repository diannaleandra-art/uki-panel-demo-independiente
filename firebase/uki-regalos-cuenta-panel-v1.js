(function(root){
'use strict';
const canales=Object.freeze({Delivery:'delivery',Retiro:'retiro','Consumo en local':'local'});
const varianteValida=x=>x==null||['pollo','kanicama','vegetariano'].includes(x);
const clp=x=>Number.isSafeInteger(x)&&x>=0&&x<=100000000;
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
function admisible(p,minimo=11001){
 return !!p&&['Uki La Serena','Uki Regimiento Arica'].includes(p.suc)&&p.estado==='Pendiente'&&p.pagado===false&&
 !p.esPremio&&!p.regaloPilotoV1&&!p.regaloCuentaConfirmadaV1&&!p.cartaSolicitudRemotaId&&!p.seguimientoSolicitudId&&
 !p.productosPagadosOtroLocal&&!p.envioPagadoOtroLocal&&!p.transferenciaManualQA&&!p.ajusteCobroPendiente&&
 !(p.pagosProductos||[]).length&&!(p.pagosEnvio||[]).length&&
 Object.hasOwn(canales,p.modalidad)&&clp(p.subtotal)&&p.subtotal>=minimo&&Number.isInteger(minimo)&&minimo>=100&&minimo<=11001&&
 Number.isSafeInteger(p.id)&&p.id>0&&Number.isSafeInteger(p.registradoEn);
}
function solicitud(p,{sinPago,manualSinPromos,tieneOtroBeneficio,variante,mesa,minimo=11001,min12=30001}={}){
 if(!admisible(p,minimo)||sinPago!==true||!varianteValida(variante))throw Error('Confirma que no has recibido el pago.');
 if(!Array.isArray(p.productos)||!p.productos.length||p.productos.length>200)throw Error('Revisa los productos antes de cobrar.');
 const canal=canales[p.modalidad],envio=canal==='delivery'?Number(p.envio||0):0;
 const propina=Number(p.propina||0),subtotal=Number(p.subtotal);
 if(!clp(envio)||!clp(propina)||p.total!==subtotal+envio+propina)throw Error('La cuenta tiene importes que no coinciden.');
 const items=p.productos.map(i=>({nombre:i.nombre,cantidad:Number(i.cantidad),
  precio:Number(i.precioUnit),detalle:String(i.detalle||''),skuCarta:String(i.skuCarta||'')}));
 if(items.some(i=>!Number.isSafeInteger(i.cantidad)||i.cantidad<1||!clp(i.precio)||i.precio<=0)||
    items.reduce((s,i)=>s+i.cantidad*i.precio,0)!==subtotal)
   throw Error('El subtotal no coincide con los productos.');
 const idsRondas=(Array.isArray(p.qrSolicitudes)?p.qrSolicitudes:[]).map(v=>String(v).replace(/^MESA-/i,'').toLowerCase());
 if(idsRondas.some(id=>!uuid.test(id))||new Set(idsRondas).size!==idsRondas.length||
    (idsRondas.length&&(!Number.isSafeInteger(mesa)||mesa<1||canal!=='local')))
   throw Error('No se identificaron las rondas QR de esta mesa.');
 // Petición de bienvenida del pedido previo: no superponer otro beneficio.
 const otro=tieneOtroBeneficio===true||/\*BENEFICIO CLIENTE NUEVO\*/i.test(String(p.textoOriginal||''));
 if(subtotal>=min12&&!otro&&!variante)throw Error('Elige pollo, kanicama o vegetariano.');
 return {sinPago:true,...(p.marcaCarta==='romo'?{marca:'romo'}:{}),numero:p.id,registradoEn:p.registradoEn,canal,subtotal,envio,
  variante:variante||null,manualSinPromos:manualSinPromos===true,tieneOtroBeneficio:otro,
  mesa:idsRondas.length?mesa:null,idsRondas,items};
}
function cambios(p,body,r,minimo=11001){
 const id=r?.id,beneficio=r?.beneficio,n=r?.subtotalNeto;
 const idValido=body.idsRondas.length?(typeof id==='string'&&id.startsWith('mesa:')&&uuid.test(id.slice(5))):
  id==='caja:'+(body.marca==='romo'?'romo':p.suc==='Uki Regimiento Arica'?'arica':'serena')+':'+body.numero+':'+body.registradoEn;
 if(!admisible(p,minimo)||!idValido||r.subtotal!==body.subtotal||r.envio!==body.envio||!clp(n)||n>body.subtotal||
    (beneficio!==null&&(!beneficio||beneficio.version!==1||beneficio.estado!=='confirmado')))
  throw Error('No se comprobó el beneficio. No se cambió el total.');
 const descuento=beneficio?.descuento??0;
 if(!clp(descuento)||descuento!==body.subtotal-n||(!beneficio&&descuento!==0)||
    (descuento>0&&(beneficio.tipo!=='5-porciento'||beneficio.regalo!==null)))
  throw Error('No coincide el descuento de esta cuenta.');
 return {subtotal:n,total:n+body.envio+Number(p.propina||0),
  regaloCuentaConfirmadaV1:{id,bruto:body.subtotal,envio:body.envio},
  ...(beneficio?{regaloPilotoV1:beneficio}:{})};
}
const api=Object.freeze({admisible,solicitud,cambios});
if(typeof module==='object'&&module.exports)module.exports=api;
else root.UkiRegalosCuentaPanelV1=api;
})(typeof window==='undefined'?globalThis:window);
