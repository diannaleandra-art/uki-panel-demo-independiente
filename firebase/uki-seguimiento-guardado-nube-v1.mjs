import {comprobarCambio,pendienteManualSinCobro} from './rectificacion-pago-edicion-v2.mjs?v=transferencia-continua-v7';
import {comprobarRectificacionLocal,coincideConstancia} from './uki-rectificar-transferencia-v1.mjs';
/* Control del guardado habitual, no una segunda caja.
 * Firebase y Neon son servicios distintos: esta comprobación en el cliente
 * NO es una transacción distribuida ni protege contra un cliente modificado.
 * No activar hasta completar validación y reglas del servidor.
 */
const STORES=Object.freeze({'Uki Regimiento Arica':'uki:arica','Uki La Serena':'uki:serena'});
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[0-9a-f]{12}$/i;
const idOf=p=>String(p?.id??'');
const refOf=p=>String(p?.cartaSolicitudRemotaId||p?.seguimientoSolicitudId||'');
const fields=['medio','medioEnvio','pagosProductos','pagosEnvio','mixtoProductos','mixtoEnvio',
 'productosPagadosOtroLocal','envioPagadoOtroLocal','montoProductosOtroLocal','montoEnvioOtroLocal',
 'subtotal','envio','total','modalidad','propina','propinaModo','medioPropina','localPagoExterno'];
const firma=p=>JSON.stringify(fields.map(k=>p?.[k]??null));
function firmaCobroReal(p,leer,importes){
 if(!p||typeof leer!=='function'||typeof importes!=='function')return null;
 try{
  const i=importes(p),sub=Number(p.subtotal),env=p.modalidad==='Delivery'?Number(p.envio):0,propina=Number(p.propina||0);
  if(!i||![sub,env,propina].every(n=>Number.isSafeInteger(n)&&n>=0)||
     i.total!==sub+env||Number(p.total)!==sub+env+propina)return null;
  const bloque=(tipo,monto)=>{
   const sumas=new Map();
   for(const l of leer(p,tipo,monto)){
    if(typeof l.medio!=='string'||!l.medio||!Number.isSafeInteger(Number(l.monto))||Number(l.monto)<=0)throw Error('Distribución inválida');
    sumas.set(l.medio,(sumas.get(l.medio)||0)+Number(l.monto));
   }
   if([...sumas.values()].reduce((n,x)=>n+x,0)>monto)throw Error('Distribución inválida');
   return [...sumas].sort(([a],[b])=>a<b?-1:a>b?1:0);
  };
  return JSON.stringify([p.modalidad||'',sub,env,propina,propina?String(p.medioPropina||''):'',
   i.montoTransferencia,bloque('productos',sub),bloque('envio',env),
   String(p.localPagoExterno||''),String(p.cartaSolicitudRemotaId||''),String(p.seguimientoSolicitudId||'')]);
 }catch{return null;}
}
// Un cobro MANUAL no bancario ya persistido no necesita otra consulta para
// corregir su clasificación o confirmar entrega. Nunca autoriza un primer
// pago, un importe nuevo, una transferencia ni un pago externo.
export function cobroManualRegistradoSinCambioImporte(prev,p,leer,importes){
 if(!prev||!p||prev.pagado!==true||p.pagado!==true||!STORES[prev.suc]||prev.suc!==p.suc||
    !/^[1-9][0-9]{0,11}$/.test(idOf(prev))||idOf(prev)!==idOf(p)||
    !['Pendiente','Entregado'].includes(prev.estado)||
    !(p.estado===prev.estado||prev.estado==='Pendiente'&&p.estado==='Entregado')||
    ['cartaSolicitudRemotaId','seguimientoSolicitudId','marcaCarta','localPagoExterno'].some(k=>String(prev[k]||'')!==String(p[k]||''))||
    ['esPremio','regaloPilotoV1','pagoDiferidoRegaloV1','mpReference','mpIngresoPendienteV1','mpAceptacionPendienteV1','mercadoPago','transferenciaManualQA','rectificacionTransferenciaDeliveryV1','ajusteCobroPendiente','productosPagadosOtroLocal','envioPagadoOtroLocal','localPagoExterno'].some(k=>prev[k]||p[k])||
    ['qrSolicitudes','nav24CobrosV1','rectificacionesTransferenciaV2'].some(k=>(prev[k]||[]).length||(p[k]||[]).length)||
    Number(prev.propina||0)!==0||Number(p.propina||0)!==0||
    !Number.isSafeInteger(Number(prev.total))||Number(prev.total)<1||Number(prev.total)!==Number(p.total)||
    typeof leer!=='function'||typeof importes!=='function')return false;
 const medios=new Set(['Efectivo','Débito','Edenred','Otros']);
 try{
  return [prev,p].every(x=>{
   const i=importes(x),sub=Number(x.subtotal),env=x.modalidad==='Delivery'?Number(x.envio):0;
   if(!i||i.montoTransferencia!==0||i.total!==Number(x.total)||sub+env!==i.total||
      !Number.isSafeInteger(sub)||sub<1||!Number.isSafeInteger(env)||env<0)return false;
   return [['productos',sub],['envio',env]].every(([tipo,monto])=>{
    const lines=leer(x,tipo,monto);
    return lines.every(l=>medios.has(l.medio)&&Number.isSafeInteger(Number(l.monto))&&Number(l.monto)>0)&&
     lines.reduce((n,l)=>n+Number(l.monto),0)===monto;
   });
  });
 }catch{return false;}
}
// Una edición operativa pagada conserva íntegro el dinero recibido.
// Conserva el dinero recibido y permite corregir el reparto manual previsto.
// No regulariza automáticamente diferencias ni altera pagos externos acreditados.
export function planEdicionCobroConSaldo(prev,p,leer,importes){
 if(!prev||!p||prev.pagado!==true||p.pagado!==true||prev.suc!==p.suc||!STORES[p.suc]||
    idOf(prev)!==idOf(p)||! /^[1-9][0-9]{0,11}$/.test(idOf(p))||refOf(prev)!==refOf(p)||
    ['cartaSolicitudRemotaId','seguimientoSolicitudId','marcaCarta'].some(k=>String(prev[k]||'')!==String(p[k]||''))||
    prev.estado!==p.estado||!['Pendiente','Entregado'].includes(prev.estado)||
    prev.esPremio||p.esPremio||prev.regaloPilotoV1||p.regaloPilotoV1||
    prev.pagoDiferidoRegaloV1||p.pagoDiferidoRegaloV1||
    prev.mpReference||p.mpReference||(prev.nav24CobrosV1||[]).length||(p.nav24CobrosV1||[]).length||
    (prev.qrSolicitudes||[]).length||(p.qrSolicitudes||[]).length||
    prev.productosPagadosOtroLocal||prev.envioPagadoOtroLocal||p.productosPagadosOtroLocal||p.envioPagadoOtroLocal||
    Number(prev.propina||0)!==0||Number(p.propina||0)!==0||
    String(prev.localPagoExterno||'')!==String(p.localPagoExterno||'')||
    Number(prev.total)===Number(p.total)||
    typeof leer!=='function'||typeof importes!=='function')return null;
 const montos=x=>{
  const i=importes(x),sub=Number(x.subtotal),env=x.modalidad==='Delivery'?Number(x.envio):0;
  if(!i||!Number.isSafeInteger(sub)||sub<=0||!Number.isSafeInteger(env)||env<0||
     i.total!==sub+env||Number(x.total)!==sub+env)return null;
  const map={};
  for(const [t,m] of [['productos',sub],['envio',env]]){
   let total=0;
   for(const l of leer(x,t,m)){
    if(!['Efectivo','Transferencia','Débito','Edenred','Otros'].includes(l.medio)||
       !Number.isSafeInteger(l.monto)||l.monto<=0)return null;
    total+=l.monto;map[l.medio]=(map[l.medio]||0)+l.monto;
   }
   if(total!==m)return null;
  }
  if((map.Transferencia||0)!==i.montoTransferencia)return null;
  return map;
 };
 try{
  const antes=montos(prev),despues=montos(p);
  if(!antes||!despues)return null;
  const suma=x=>Object.values(x).reduce((n,v)=>n+v,0);
  const anteriorAjuste=prev.ajusteCobroPendiente;
  const recibido=anteriorAjuste?.estado==='pendiente'?anteriorAjuste.recibido:antes;
  if(!recibido||!Object.keys(recibido).length||Object.entries(recibido).some(([k,v])=>
    !['Efectivo','Transferencia','Débito','Edenred','Otros'].includes(k)||!Number.isSafeInteger(v)||v<=0))return null;
  if(anteriorAjuste?.estado==='pendiente'&&anteriorAjuste.saldo!==suma(recibido)-suma(antes))return null;
  // Permitir una redistribución de medios manuales (efectivo, débito,
  // Edenred, Otros) al cambiar el importe. La caja conserva el reparto
  // realmente recibido hasta que el responsable confirme la diferencia.
  // No usar esta vía para añadir, retirar ni reclasificar una transferencia.
  // Si el banco cambia, se conserva la vía antigua de diferencia del mismo
  // medio; un cambio de clasificación requiere la constancia bancaria.
  if((recibido.Transferencia||0)!==(despues.Transferencia||0)||
     (antes.Transferencia||0)!==(despues.Transferencia||0)){
   if(Object.keys(despues).some(k=>!Object.hasOwn(recibido,k)))return null;
   const diferencias=Object.keys(recibido).map(k=>(despues[k]||0)-recibido[k]);
   if(diferencias.some(n=>n>0)&&diferencias.some(n=>n<0))return null;
  }
  const saldo=suma(recibido)-suma(despues);
  return {recibido:{...recibido},saldo};
 }catch{return null;}
}
function mismoAjuste(p,plan){
 const a=p.ajusteCobroPendiente;
 if(plan.saldo===0)return a==null;
 if(a?.estado!=='pendiente'||a.saldo!==plan.saldo||!a.recibido||
    !Number.isFinite(Date.parse(a.fechaISO)))return false;
 const pares=x=>JSON.stringify(Object.entries(x).sort(([a],[b])=>a.localeCompare(b)));
 return pares(a.recibido)===pares(plan.recibido);
}
const fail=message=>{throw Object.assign(Error(message),{code:'TRANSFERENCIA_PENDIENTE'});};
function index(estado,suc){
 if(!estado||estado.suc!==suc||!Array.isArray(estado.pedidos))fail('No se pudo comprobar la copia de esta sucursal');
 const map=new Map(),refs=new Set();
 for(const p of estado.pedidos){
  const key=idOf(p),ref=refOf(p);
  if(!p||p.suc!==suc||! /^[1-9][0-9]{0,11}$/.test(key)||map.has(key))fail('Pedido duplicado o de otra sucursal');
  if(ref&&refs.has(ref))fail('La misma solicitud tiene dos pedidos');
  if(ref)refs.add(ref);
  map.set(key,p);
 }
 return map;
}
// Contingencia de una transferencia MANUAL de un pedido de carta ya guardado.
// No autoriza cambiar totales, identidad, sucursal, modalidad, QR o reparto externo.
export function transferenciaManualMismoPedido(prev,p,importes){
 if(!prev||!p||typeof importes!=='function'||p.pagado!==true||prev.esPremio||p.esPremio||
    !['Pendiente','Entregado'].includes(prev.estado)||p.estado==='Cancelado'||
    !STORES[prev.suc]||(p.suc&&p.suc!==prev.suc)||
    !/^[1-9][0-9]{0,11}$/.test(String(prev.id))||String(p.id??p.editando??'')!==String(prev.id)||
    !UUID.test(refOf(prev))||refOf(prev)!==refOf(p)||prev.modalidad!==p.modalidad||
    prev.productosPagadosOtroLocal||prev.envioPagadoOtroLocal||p.productosPagadosOtroLocal||p.envioPagadoOtroLocal||
    prev.ajusteCobroPendiente?.estado==='pendiente'||p.ajusteCobroPendiente?.estado==='pendiente'||
    (prev.qrSolicitudes||[]).length||(p.qrSolicitudes||[]).length||
    String(prev.localPagoExterno||'')!==String(p.localPagoExterno||''))return false;
 try{
  const a=importes(prev),b=importes(p);
  return !!(a&&b&&Number.isSafeInteger(b.total)&&b.total>0&&Number.isSafeInteger(b.montoTransferencia)&&
   b.montoTransferencia>0&&a.total===b.total&&a.montoTransferencia===b.montoTransferencia&&
   Number(a.propinaTransferencia||0)===Number(b.propinaTransferencia||0));
 }catch{return false;}
}

// Solo reclasifica un ingreso ya contabilizado. Nunca autoriza cobrar o entregar.
export function corregirDebitoVerificado(prev,p,importes,r){
 if(!prev||!p||prev.pagado!==true||p.pagado!==true||!STORES[prev.suc]||
    (p.suc&&p.suc!==prev.suc)||String(p.editando??p.id)!==String(prev.id)||
    !['Pendiente','Entregado'].includes(prev.estado)||(p.estado&&p.estado!==prev.estado)||
    !UUID.test(refOf(prev))||refOf(prev)!==refOf(p)||prev.modalidad!==p.modalidad||
    prev.transferenciaManualQA||r?.ok!==true||r.permitido!==false||r.codigo||r.sinEnlaceAnterior||
    r.storeId!==STORES[prev.suc]||r.orderId!==refOf(prev)||r.pedidoInterno!==String(prev.id)||
    !['El medio o monto de transferencia requiere revisión',
      'El panel informa transferencia pero el pedido registrado no coincide; revisa el pago'].includes(r.razon))return false;
 for(const x of [prev,p]){
  if(x.mpReference||x.mercadoPago?.reference||x.mpIngresoPendienteV1||x.esPremio||x.pase||
     x.productosPagadosOtroLocal||x.envioPagadoOtroLocal||x.ajusteCobroPendiente||x.regaloPilotoV1||
     x.qrSolicitudes?.length||x.rectificacionesTransferenciaV2?.length||x.rectificacionTransferenciaDeliveryV1||
     x.mixtoProductos||x.mixtoEnvio||x.pagosProductos?.length||x.pagosEnvio?.length||Number(x.propina||0))return false;
 }
 const a=importes(prev),b=importes(p),env=prev.modalidad==='Delivery'?Number(prev.envio):0;
 return !!(a&&b&&Number.isSafeInteger(a.total)&&a.total>0&&a.total===b.total&&a.total===Number(prev.total)&&
  a.montoTransferencia===0&&prev.medio==='Débito'&&p.medio==='Transferencia'&&
  (!env||(['Débito','Efectivo'].includes(prev.medioEnvio)&&[prev.medioEnvio,'Transferencia'].includes(p.medioEnvio)))&&
  env===Number(p.envio||0)&&b.montoTransferencia===a.total-(p.medioEnvio==='Transferencia'?0:env)&&b.montoTransferencia>0);
}
export async function verificarGuardadoUki({anterior,nuevo,sucursal,importes,hayTransferencia,manualValido,consultar,leerLineasPago,leerLineasPagoAnterior,verificarRectificacion}={}){
 const storeId=STORES[sucursal];
 if(!storeId||[importes,hayTransferencia,manualValido,consultar].some(x=>typeof x!=='function'))
  fail('Faltan controles de pago para esta sucursal');
 const old=index(anterior,sucursal),next=index(nuevo,sucursal);
 let checked=0;
 for(const [pedidoInterno,p] of next){
  const prev=old.get(pedidoInterno),ref=refOf(p),oldRef=refOf(prev);
  if(prev&&oldRef!==ref&&(oldRef||prev.pagado===true||prev.estado==='Entregado'))
   fail('No se puede cambiar la identidad de un pedido registrado');
  if(prev?.esPremio!==true&&p.esPremio===true&&prev)fail('Un pedido existente no se convierte en premio');
  if(p.esPremio===true)continue;
  const oldTransfer=!!prev&&hayTransferencia(prev),transfer=hayTransferencia(p);
  const cambioRectificado=JSON.stringify(prev?.rectificacionesTransferenciaV2??[])!==
   JSON.stringify(p.rectificacionesTransferenciaV2??[]);
  if(cambioRectificado){
   const prueba=comprobarCambio(prev,p,leerLineasPago,leerLineasPagoAnterior);
   if(!prueba||await verificarRectificacion?.(prueba)!==true)
    fail('No se confirmó la corrección autorizada de este pago');
   checked++;continue;
  }
  const diferencia=planEdicionCobroConSaldo(prev,p,leerLineasPago,importes);
  if(diferencia){
   // La revisión nueva solo conserva los cobros ya registrados en la
   // revisión anterior. No mutar constancias ni aceptar dinero ficticio.
   if(!mismoAjuste(p,diferencia)||
      ['transferenciaManualQA','rectificacionTransferenciaDeliveryV1','cambioRetiroSinAbonoQA','cambioDeliverySinAbonoQA']
       .some(k=>JSON.stringify(prev?.[k]??null)!==JSON.stringify(p?.[k]??null)))
    fail('La edición no conserva el cobro anterior y su diferencia pendiente.');
   checked++;continue;
  }
  const anteriorMonto=oldTransfer?importes(prev)?.montoTransferencia:null;
  const nuevoMonto=importes(p)?.montoTransferencia;
  // Quitar únicamente el delivery antes del cobro exige constancia del
  // servidor, ligada al pedido interno. No autoriza una transferencia pendiente.
  let retiroVerificado=false;
  const constancia=p.cambioRetiroSinAbonoQA??null;
  const nuevaConstancia=JSON.stringify(prev?.cambioRetiroSinAbonoQA??null)!==JSON.stringify(constancia);
  const retiro=prev?.pagado===false&&prev.estado==='Pendiente'&&p.modalidad==='Retiro'&&
   ref&&oldRef===ref&&UUID.test(ref)&&Number(p.envio||0)===0&&Number(prev.subtotal)===Number(p.subtotal)&&
   Number(prev.propina||0)===0&&Number(p.propina||0)===0&&p.estado!=='Cancelado'&&
   (prev.modalidad==='Delivery'&&Number(prev.envio)>0||
    prev.modalidad==='Retiro'&&nuevaConstancia&&constancia&&Number(prev.envio||0)===0&&Number(prev.total)===Number(p.subtotal));
  if(nuevaConstancia&&(!retiro||!constancia||prev.cambioRetiroSinAbonoQA))fail('No se puede modificar el historial del cambio a retiro.');
  if(retiro){
   const m=importes(p);
   const proof=await consultar({storeId,id:ref,pedidoInterno,requiereTransferencia:transfer});
   const c=proof?.cambioRetiro;
   const delivery=prev.modalidad==='Delivery'?Number(prev.envio):constancia.delivery;
   retiroVerificado=proof?.ok===true&&proof.storeId===storeId&&proof.orderId===ref&&proof.pedidoInterno===pedidoInterno&&
    Number.isSafeInteger(delivery)&&delivery>0&&c?.pedidoInterno===pedidoInterno&&
    c.totalAnterior===Number(prev.subtotal)+delivery&&c.delivery===delivery&&
    c.totalNuevo===Number(p.subtotal)&&m&&c.montoTransferencia===m.montoTransferencia&&
    (!constancia||['pedidoInterno','totalAnterior','totalNuevo','delivery','montoTransferencia'].every(k=>c[k]===constancia[k]));
   if(!retiroVerificado)fail('No se confirmó el cambio a retiro en la solicitud original.');
  }
  // Aumentar el total de un retiro pendiente exige la constancia del mismo
  // servidor. No sustituye la confirmación del abono si después se paga.
  const entrega=p.cambioDeliverySinAbonoQA??null;
  const nuevaEntrega=JSON.stringify(prev?.cambioDeliverySinAbonoQA??null)!==JSON.stringify(entrega);
  const cambiaADelivery=prev?.pagado===false&&prev.estado==='Pendiente'&&prev.modalidad==='Retiro'&&p.modalidad==='Delivery'&&
   ref&&oldRef===ref&&!prev.cambioRetiroSinAbonoQA&&Number(prev.subtotal)===Number(p.subtotal)&&
   Number(prev.propina||0)===0&&Number(p.propina||0)===0&&!prev.productosPagadosOtroLocal&&!prev.envioPagadoOtroLocal&&
   !p.productosPagadosOtroLocal&&!p.envioPagadoOtroLocal&&!(prev.qrSolicitudes||[]).length&&!(p.qrSolicitudes||[]).length;
  if(cambiaADelivery&&!nuevaEntrega)fail('El cambio a delivery requiere confirmar el total de la solicitud original.');
  if(nuevaEntrega){
   const originalRetiro=prev?.modalidad==='Retiro'&&Number(prev.envio||0)===0&&Number(prev.total)===Number(prev.subtotal);
   const recuperacion=prev?.modalidad==='Delivery'&&Number(prev.envio)===Number(p.envio)&&Number(prev.total)===Number(p.total);
   const valida=prev?.pagado===false&&prev.estado==='Pendiente'&&(originalRetiro||recuperacion)&&p.modalidad==='Delivery'&&
    p.estado!=='Cancelado'&&ref&&oldRef===ref&&UUID.test(ref)&&!prev.cambioDeliverySinAbonoQA&&
    !!entrega&&entrega.pedidoInterno===pedidoInterno&&
    Number(prev.subtotal)===Number(p.subtotal)&&
    Number.isSafeInteger(Number(p.envio))&&Number(p.envio)>0&&Number(p.envio)<=100000&&
    Number(p.total)===Number(p.subtotal)+Number(p.envio)&&Number(prev.propina||0)===0&&Number(p.propina||0)===0&&
    !prev.productosPagadosOtroLocal&&!prev.envioPagadoOtroLocal&&!p.productosPagadosOtroLocal&&!p.envioPagadoOtroLocal&&
    Number.isSafeInteger(nuevoMonto)&&nuevoMonto>=0&&transfer===(nuevoMonto>0)&&
    (!oldTransfer||!Number.isSafeInteger(anteriorMonto)||nuevoMonto>=anteriorMonto)&&
    entrega.totalAnterior===Number(prev.subtotal)&&entrega.delivery===Number(p.envio)&&
    entrega.totalNuevo===Number(p.total)&&entrega.montoTransferencia===nuevoMonto;
   if(!valida)fail('El cambio a delivery no coincide con el pedido original.');
   const proof=await consultar({storeId,id:ref,pedidoInterno,requiereTransferencia:transfer});
   const c=proof?.cambioDelivery;
   if(proof?.ok!==true||proof.storeId!==storeId||proof.orderId!==ref||proof.pedidoInterno!==pedidoInterno||
      !c||['pedidoInterno','totalAnterior','delivery','totalNuevo','montoTransferencia'].some(k=>c[k]!==entrega[k]))
    fail('No se confirmó el cambio a delivery en la solicitud original.');
  }
  let cotizacionVerificada=false;
  if(!retiroVerificado&&prev?.pagado===false&&prev.estado==='Pendiente'&&p.estado==='Pendiente'&&oldTransfer&&
     Number.isSafeInteger(anteriorMonto)&&Number.isSafeInteger(nuevoMonto)&&nuevoMonto<anteriorMonto&&
     UUID.test(ref)&&oldRef===ref&&prev.modalidad===p.modalidad&&
     String(prev.marcaCarta||'')===String(p.marcaCarta||'')&&!prev.transferenciaManualQA&&!prev.ajusteCobroPendiente&&
     !prev.regaloPilotoV1&&!p.regaloPilotoV1&&!prev.pagoDiferidoRegaloV1&&!p.pagoDiferidoRegaloV1&&
     !(prev.qrSolicitudes||[]).length&&!(p.qrSolicitudes||[]).length&&
     !prev.productosPagadosOtroLocal&&!prev.envioPagadoOtroLocal&&!p.productosPagadosOtroLocal&&!p.envioPagadoOtroLocal&&
     Number(prev.propina||0)===0&&Number(p.propina||0)===0){
   let proof=null;try{proof=await consultar({storeId,id:ref,pedidoInterno,requiereTransferencia:transfer});}catch{/* Conservar validaciones existentes si no hay constancia. */}
   const e=proof?.edicionImporte,m=importes(p),a=importes(prev);
   cotizacionVerificada=proof?.ok===true&&proof.storeId===storeId&&proof.orderId===ref&&proof.pedidoInterno===pedidoInterno&&
    e?.pedidoInterno===pedidoInterno&&e.sinAbonoConfirmado===true&&e.totalAnterior===a?.total&&
    e.totalNuevo===m?.total&&(e.montoTransferenciaAnterior===anteriorMonto||e.montoTransferenciaAnterior===null)&&e.distribucion?.montoTransferencia===nuevoMonto;
  }
  const medioPrevisto=cotizacionVerificada||pendienteManualSinCobro(prev,p);
  if(!retiroVerificado&&!medioPrevisto&&oldTransfer&&transfer&&Number.isSafeInteger(anteriorMonto)&&Number.isSafeInteger(nuevoMonto)&&nuevoMonto<anteriorMonto)
   fail('Reducir una transferencia registrada requiere una corrección autorizada');
  if(!retiroVerificado&&!medioPrevisto&&oldTransfer&&!transfer){
   const plan=comprobarRectificacionLocal(prev,p);
   if(!plan)fail('La transferencia requiere una corrección autorizada');
   const proof=await consultar({storeId,id:ref,pedidoInterno,requiereTransferencia:false});
   if(!coincideConstancia(plan,proof))fail('No se confirmó la rectificación autorizada para este pedido');
   checked++;continue;
  }
  if(JSON.stringify(prev?.rectificacionTransferenciaDeliveryV1??null)!==
     JSON.stringify(p.rectificacionTransferenciaDeliveryV1??null))
   fail('No se puede modificar el historial de una rectificación');
  // No impedir una cancelación normal sin cobro ni una copia histórica sin cambios.
  if(p.estado==='Cancelado'&&p.pagado!==true)continue;
  const pagar=p.pagado===true&&prev?.pagado!==true;
  const entregar=p.estado==='Entregado'&&prev?.estado!=='Entregado';
  let reclasificar=p.pagado===true&&!!prev&&firma(prev)!==firma(p);
  if(reclasificar){
   const antes=firmaCobroReal(prev,leerLineasPago,importes),despues=firmaCobroReal(p,leerLineasPago,importes);
   if(antes!==null&&antes===despues)reclasificar=false;
  }
  if(!pagar&&!entregar&&!reclasificar)continue;
  // El cobro anterior continúa en la misma caja; solo cambia entrega o
  // clasificación interna no bancaria, sin generar ningún movimiento nuevo.
  if(!pagar&&cobroManualRegistradoSinCambioImporte(prev,p,leerLineasPago,importes)){
   checked++;continue;
  }
  if(!ref&&!transfer)continue;
  const monto=importes(p);
  if(!monto||!Number.isSafeInteger(monto.total)||monto.total<1||
     !Number.isSafeInteger(monto.montoTransferencia)||monto.montoTransferencia<0||
     transfer!== (monto.montoTransferencia>0))
   fail('Los importes no coinciden con el pedido');
  if(transfer&&p.pagado!==true)fail('Confirma el abono antes de finalizar el pedido');
  if(!ref){
   if(transfer&&manualValido(p,monto,'')!==true)fail('Falta la confirmación manual de la transferencia');
   checked++;continue;
  }
  if(!UUID.test(ref))fail('Solicitud de carta sin identificación válida');
  // Una constatación reciente del MISMO abono, registrada desde el control
  // de caja autenticado, evita repetir la consulta remota en cada respaldo.
  // Los cambios de importe, identidad y rectificaciones conservan sus controles.
  const comprobada=p.transferenciaManualQA;
  if(transfer&&['contingencia','servidor','correccionDebito'].includes(comprobada?.modo)&&
     transferenciaManualMismoPedido(prev,p,importes)&&manualValido(p,monto,ref)===true){
   checked++;continue;
  }
  const r=await consultar({storeId,id:ref,pedidoInterno,requiereTransferencia:transfer});
  if(!r||r.ok!==true||r.storeId!==storeId||r.orderId!==ref||r.pedidoInterno!==pedidoInterno)
   fail('No se pudo verificar el pedido original en el servidor');
  if(!pagar&&!entregar&&reclasificar&&comprobada?.modo==='correccionDebito'&&
     corregirDebitoVerificado(prev,p,importes,r)&&manualValido(p,monto,ref)===true){checked++;continue;}
  if(r.sinEnlaceAnterior===true){
   if(transfer?(r.requiereConfirmacionManual!==true||manualValido(p,monto,ref)!==true):r.permitido!==true)
    fail('Pedido anterior: falta verificar el pago');
  }else if(r.permitido!==true||r.total!==monto.total||r.montoTransferencia!==monto.montoTransferencia)
   fail('Transferencia pendiente o importe modificado. No se confirmó el guardado.');
  checked++;
 }
 return {ok:true,checked};
}

