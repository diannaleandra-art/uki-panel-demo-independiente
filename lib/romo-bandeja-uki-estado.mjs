import op from './seguimiento-operacion-unificada-qa.cjs';
import fuente from './seguimiento-solicitudes-fuente-v1.cjs';

const STORE='romo:serena';
export const errorSeguimiento=(status,message)=>Object.assign(Error(message),{status});
const dinero=x=>Number.isSafeInteger(x)&&x>=0&&x<=100000000;
const estados=['Pendiente','Entregado','Cancelado'];
const modos=['retiro','delivery','consumo en local'];
const minutos=[20,30,45,60,90];

export function flujoRomoVigente(row){
 const f=row.flujo_uki;
 return f&&f.modalidad===row.seguimiento_uki?.modalidad?f:null;
}

// La preparación no altera el estado comercial ni el cobro guardado en Uki.
// expected evita aplicar dos veces una demora o guardar sobre otra modalidad.
export function avanzarFlujoRomo(row,{accion,valor,modalidad,esperado,revision,ahora}){
 const guardado=row.seguimiento_uki;
 if(row.estado!=='aceptada'||guardado?.estado!=='Pendiente'||guardado.modalidad!==modalidad||
    guardado.revision!==revision)
  throw errorSeguimiento(409,'El pedido cambió. Actualiza el panel antes de avisar.');
 const f=flujoRomoVigente(row),version=f?.version??0;
 if(esperado!==version)throw errorSeguimiento(409,'Otro equipo cambió el aviso. Actualiza el pedido.');
 if(accion==='marcar_en_camino'){
  if(modalidad!=='delivery')throw errorSeguimiento(409,'El pedido no es de delivery');
  if(f?.enCamino===true)return f;
  return {version:version+1,modalidad,preparacion:f?.preparacion??null,enCamino:true};
 }
 if(accion!=='actualizar_preparacion'||!modos.includes(modalidad)||![...minutos,'demora','lista'].includes(valor))
  throw errorSeguimiento(400,'Selecciona un aviso válido');
 const previo=f?.preparacion;
 if(f?.enCamino||previo?.lista)throw errorSeguimiento(409,'El pedido ya salió o está listo');
 if(valor==='lista'&&modalidad!=='retiro')throw errorSeguimiento(409,'Solo está disponible para retiro');
 const anterior=Date.parse(previo?.estimadoEn);
 if(valor==='demora'&&!Number.isFinite(anterior))throw errorSeguimiento(409,'Primero selecciona un tiempo estimado');
 const fecha=valor==='lista'?null:valor==='demora'?Math.max(ahora,anterior)+15*60000:ahora+valor*60000;
 if(fecha!==null&&fecha>ahora+180*60000)throw errorSeguimiento(409,'El tiempo supera tres horas; revisa el pedido');
 const preparacion={estimadoEn:fecha===null?null:new Date(fecha).toISOString(),
  minutosSeleccionados:minutos.includes(valor)?valor:minutos.includes(previo?.minutosSeleccionados)?previo.minutosSeleccionados:null,
  demora:valor==='demora',lista:valor==='lista',actualizadoEn:new Date(ahora).toISOString()};
 return {version:version+1,modalidad,preparacion,enCamino:false};
}

export function estadoGuardadoRomo({revision,generacion,total,pagos,montoOtroLocal,propinaTransferencia,estado,pagado,
 transferenciaVerificada,modalidad}={}){
 if(!Number.isSafeInteger(revision)||revision<1||revision>1000000000||
    typeof generacion!=='string'||! /^[a-f0-9]{32}$/.test(generacion)||
    !dinero(total)||!total||!dinero(montoOtroLocal)||!dinero(propinaTransferencia)||
    !Array.isArray(pagos)||pagos.length>16||
    pagos.some(x=>!x||Object.keys(x).sort().join('|')!=='medio|monto'||
     !['efectivo','transferencia','debito','credito','edenred','junaeb','otro'].includes(x.medio))||
    !estados.includes(estado)||!modos.includes(modalidad)||
    typeof pagado!=='boolean'||typeof transferenciaVerificada!=='boolean')
  throw errorSeguimiento(400,'Estado guardado de Romo inválido');
 const d=fuente.paymentFromSavedData({pagos,montoOtroLocalSeguimiento:montoOtroLocal,
  propinaTransferenciaSeguimiento:propinaTransferencia},total);
 if(!d||!dinero(d.transferAmount)||((pagado||estado==='Entregado')&&estado!=='Cancelado'&&
    (d.transferAmount>0&&!transferenciaVerificada||estado==='Entregado'&&!pagado)))
  throw errorSeguimiento(409,'El pago del pedido aún no está verificado');
 return {revision,generacion,total,modalidad,metodo:d.method,montoTransferencia:d.transferAmount,estado,
  pagado:estado!=='Cancelado'&&pagado,transferenciaVerificada:estado!=='Cancelado'&&pagado&&d.transferAmount>0&&transferenciaVerificada};
}

export function vistaClienteRomo(row,bank){
 const saved=row.estado==='aceptada'?row.seguimiento_uki:null;
 const flujo=saved?.estado==='Pendiente'?flujoRomoVigente(row):null;
 const order={orderId:row.id,storeId:STORE,branch:'serena',estado:row.estado,
  estadoTexto:{pendiente:'Esperando confirmación del local',aceptada:'Pedido aceptado',rechazada:'Solicitud rechazada'}[row.estado],
  codigo:String(row.codigo_pedido||'').slice(0,60), total:saved?.total??row.total_indicado,
  metodoPago:saved?.metodo??null,montoTransferencia:saved?.montoTransferencia??null,pagoSinDeterminar:!saved,
  pagoDeclarado:saved?null:row.pago_declarado??null,seguimientoGuardado:saved,
  calificacion:row.calificacion_uki??null,modalidad:saved?.modalidad??null,
  enCamino:flujo?.enCamino===true,preparacion:flujo?.preparacion??null};
 const paymentStatus=saved?.transferenciaVerificada?'confirmada':
  saved?.montoTransferencia>0&&row.aviso_uki?.monto===saved.montoTransferencia?'avisada':'pendiente';
 return op.view({order,paymentStatus,bank});
}

export function vistaOperativaRomo(row){
 const e=vistaClienteRomo(row,null),saved=row.seguimiento_uki, f=flujoRomoVigente(row);
 return {id:row.id,marca:'romo',estadoPedido:['lista','en_camino'].includes(e.estadoPedido)?'aceptada':e.estadoPedido,
  enCamino:saved?.estado==='Pendiente'&&f?.enCamino===true,preparacion:saved?.estado==='Pendiente'?f?.preparacion??null:null,
  revision:saved?.revision??0,version:f?.version??0,modalidad:saved?.modalidad??null,
  calificacion:e.calificacion,estadoPago:e.estadoPago,montoTransferencia:e.montoTransferencia,pagoDeclarado:e.pagoDeclarado};
}
