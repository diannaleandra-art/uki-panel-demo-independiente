import {ACUM_CUENTA,ACUM_MOV,incorporarCierreNuevoRomo} from './acumulado.mjs';
export const MARCA='romo',LOCAL='serena';
const MEDIOS_BASE=Object.freeze(['Efectivo','Transferencia','Débito','Crédito','Otro']);
const MEDIOS_ALIMENTACION=Object.freeze(['Edenred','Junaeb']);
export const MEDIOS=Object.freeze([...MEDIOS_BASE.slice(0,-1),...MEDIOS_ALIMENTACION,'Otro']);
export const MODOS=Object.freeze(['Retiro','Delivery','Consumo en local']);
export const TIEMPO=Object.freeze({min:5,max:180,base:40});
const monto=(n,min=0,max=3000000)=>Number.isSafeInteger(n)&&n>=min&&n<=max;
const idOk=id=>typeof id==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(id);
const uidOk=id=>typeof id==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(id);
const tOk=t=>Number.isSafeInteger(t)&&t>=1;
const key=(v,n=100)=>typeof v==='string'&&v.trim().length>0&&v.trim().length<=n;
const fail=s=>{throw Error(s);};
export const limpioMedios=()=>Object.fromEntries(MEDIOS.map(x=>[x,0]));
// La tarifa cobrada al cliente y el cálculo para el repartidor son distintos.
// Los pedidos anteriores o manuales conservan su envío registrado.
export function deliveryParaRepartidorRomo(p){
 const envio=Number.isSafeInteger(p?.envio)?p.envio:0;
 return p?.modalidad==='Delivery'&&p.tarifaCartaConRecargo===envio&&envio>=1300?envio-300:envio;
}

const totalValido=n=>monto(n,0,100000000);
export const saldoMedioRomo=(totales,medio)=>
 MEDIOS_ALIMENTACION.includes(medio)&&Object.hasOwn(totales??{},medio)===false?0:totales?.[medio];
export const totalesMediosRomoValidos=totales=>Boolean(totales&&
 Object.keys(totales).every(x=>MEDIOS.includes(x))&&MEDIOS.every(x=>totalValido(saldoMedioRomo(totales,x))));
export const CAMPOS_COMPLEMENTOS=Object.freeze(['propinas','propinasEfectivo','otroLocal']);
export const CAMPOS_MOVIMIENTOS=Object.freeze(['gastos','gastosEfectivo','retiros','repartidorDia','repartidorDiaEfectivo',
 'repartidorAnterior','repartidorAnteriorEfectivo']);
export const APPS_ROMO=Object.freeze(['Uber Eats','PedidosYa','Rappi','Otros']);
const exactos=(o,ks)=>!!o&&typeof o==='object'&&!Array.isArray(o)&&
 Object.keys(o).length===ks.length&&ks.every(k=>Object.hasOwn(o,k));
export function totalesComplementosRomo(turno){
 const v=turno.complementosCobro;
 if(v===undefined)return {propinas:0,propinasEfectivo:0,otroLocal:0};
 if(!exactos(v,CAMPOS_COMPLEMENTOS)||!CAMPOS_COMPLEMENTOS.every(k=>totalValido(v[k]))||v.propinasEfectivo>v.propinas)
  fail('No se pudo comprobar el registro de propinas y otros locales.');
 return v;
}
export function totalesMovimientosRomo(turno){
 const v=turno.desgloseMovimientos;
 if(v===undefined)return Object.fromEntries(CAMPOS_MOVIMIENTOS.map(k=>[k,0]));
 if(!exactos(v,CAMPOS_MOVIMIENTOS)||!CAMPOS_MOVIMIENTOS.every(k=>totalValido(v[k]))||
    v.gastosEfectivo>v.gastos||v.repartidorDiaEfectivo>v.repartidorDia||v.repartidorAnteriorEfectivo>v.repartidorAnterior)
  fail('No se pudo comprobar el desglose de movimientos de Romo.');
 return v;
}
export function extrasMovimientosRomo(turno){
 const x=turno.movimientosExtra;
 if(x===undefined)return {apps:Object.fromEntries(APPS_ROMO.map(m=>[m,0])),deliveryManual:0,chicaInicial:null,chicaGastos:0};
 if(!exactos(x,['apps','deliveryManual','chicaInicial','chicaGastos'])||!exactos(x.apps,APPS_ROMO)||
    !APPS_ROMO.every(m=>totalValido(x.apps[m]))||!totalValido(x.deliveryManual)||!totalValido(x.chicaGastos)||
    (x.chicaInicial===null?x.chicaGastos!==0:!totalValido(x.chicaInicial)||x.chicaInicial<x.chicaGastos))
  fail('No se pudo comprobar el registro de Apps, delivery o caja chica.');
 return x;
}
export function totalesVentaRomo(turno){
 return {...Object.fromEntries(MEDIOS.map(m=>[m,saldoMedioRomo(turno.totales,m)])),...extrasMovimientosRomo(turno).apps};
}
export const fechaChile=ms=>{
 const d=new Intl.DateTimeFormat('es-CL',{timeZone:'America/Santiago',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(ms);
 return ['year','month','day'].map(k=>d.find(x=>x.type===k).value).join('-');
};

function usuario(x){
 if(!uidOk(x?.uid)||!['duena','equipo'].includes(x.rol))fail('Esta cuenta Google no tiene acceso al panel de Romo.');
 return x;
}
const duena=x=>{if(usuario(x).rol!=='duena')fail('Solo administración puede abrir o cerrar la caja.');};
const actualPath='turnos/actual';
const pedidoPath=id=>'pedidos/'+id;
const eventoPath=id=>'eventos/'+id;
const cierrePath=id=>'cierres/'+id;
const pendiente=p=>!p.cancelado&&(!p.cobrado||!p.entregado);

function verificarTurno(t){
 if(!t||t.marca!==MARCA||t.local!==LOCAL||t.estado!=='abierto')fail('Primero confirma la base y abre caja.');
 return t;
}
const version=(t,eventId)=>({...t,version:t.version+1,ultimoEvento:eventId});
function auditoria({opId,turno,pedidoId=null,tipo,actor,ts}){
 return {opId,turnoId:turno.id,pedidoId,tipo,actor:actor.uid,fechaMs:ts,marca:MARCA,local:LOCAL};
}
const mismaAccion=(prev,{tipo,pedidoId=null})=>prev?.tipo===tipo&&prev.pedidoId===pedidoId;
const comprobarEvento=(prev,action)=>{if(prev&&!mismaAccion(prev,action))fail('Esta operación ya corresponde a otro cambio.');};
function texto(v,max){return String(v??'').trim().slice(0,max);}

export function prepararPedido(input){
 const {modalidad,subtotal,envio=0,minutos=TIEMPO.base,oferta='',proteina=''}=input??{};
 const cliente=texto(input?.cliente,80),detalle=texto(input?.detalle,1500),telefono=texto(input?.telefono,30);
 if(!key(cliente,80)||!key(detalle,1500)||!MODOS.includes(modalidad)||!monto(subtotal,1)||!monto(envio,0,4000)||
    !monto(subtotal+envio,1)||!monto(minutos,TIEMPO.min,TIEMPO.max)||
    (modalidad!=='Delivery'&&envio!==0)||(modalidad==='Delivery'&&envio===0))
   fail('Revisa el cliente, el detalle, los valores, la modalidad y el tiempo de cocina.');
 if(oferta!==''&&(oferta!=='retiro24'||modalidad!=='Retiro'||subtotal!==6000||!['Pollo','Kanicama'].includes(proteina)))
   fail('La promo de 24 por $6.000 es solo retiro y solo pollo o kanicama.');
 return {cliente,telefono,detalle,modalidad,subtotal,envio,total:subtotal+envio,minutos,oferta,proteina:oferta?proteina:''};
}

export function aplicarDatosOperativosRomo(p,input){
 const campos=['cliente','telefono','modalidad','comanda','subtotal','envio'];
 if(!input||Object.keys(input).length!==campos.length||!campos.every(k=>Object.hasOwn(input,k))||
    !key(input.cliente,80)||typeof input.telefono!=='string'||!/^[-+0-9 ()]*$/.test(input.telefono)||input.telefono.length>30||
    !key(input.comanda,1500)||!MODOS.includes(input.modalidad)||!monto(input.subtotal,1)||!monto(input.envio,0,4000)||
    !monto(input.subtotal+input.envio,1)||(input.modalidad==='Delivery')!==(input.envio>0))
  fail('Revisa el cliente, la comanda, los importes y la modalidad.');
 if(p.timbre&&input.telefono.replace(/\D/g,'')!==String(p.telefono||'').replace(/\D/g,''))
  fail('No se puede cambiar el WhatsApp de un timbre que ya fue enviado.');
 const {cliente,telefono,modalidad,comanda,subtotal,envio}=input;
 if(p.cobrado&&(p.subtotal!==subtotal||p.envio!==envio||p.modalidad!==modalidad))
  fail('Para corregir un importe ya pagado, concilia el cobro antes de editarlo.');
 const correccionCatalogo=Array.isArray(p.productosCatalogo)&&(p.detalle!==comanda.trim()||p.subtotal!==subtotal);
 return {...p,...(correccionCatalogo?{productosCatalogo:null,revisionCarta:null}:{}),cliente:cliente.trim(),telefono:telefono.trim(),modalidad,detalle:comanda.trim(),
  cartaComanda:comanda.trim(),subtotal,envio,total:subtotal+envio};
}

// Shared cash writer plan. The ordinary Romo panel and the signed Uki relay
// must allocate folios, pending counters and audit records identically.
export function prepararAltaRomoPorCobrar({turno,info,actor,opId,ts}){
 usuario(actor);
 if(!idOk(opId)||!tOk(ts))fail('La operación no tiene una referencia válida.');
 verificarTurno(turno);
 const pedido={...info,id:opId,marca:MARCA,local:LOCAL,turnoId:turno.id,folio:turno.numero+1,creadoMs:ts,creadoPor:actor.uid,
  cobrarMs:0,cobrado:false,entregado:false,timbre:false,cancelado:false,pendiente:true,ultimoEvento:opId};
 return {pedido,turno:{...version(turno,opId),numero:pedido.folio,emitidos:turno.emitidos+1,
  porCobrar:turno.porCobrar+1,porEntregar:turno.porEntregar+1},
  evento:auditoria({opId,turno,pedidoId:opId,tipo:'pedido',actor,ts})};
}

export function detalleCobroRomo(p,detalle){
 if(detalle===undefined)return null;
 if(!exactos(detalle,['propina','externo']))fail('Revisa la propina y el pago de otro local.');
 const {propina,externo}=detalle;
 if(propina!==null&&(!exactos(propina,['monto','medio'])||!monto(propina.monto,1,1000000)||!MEDIOS_BASE.includes(propina.medio)))
  fail('Revisa el monto y el medio de la propina.');
 if(externo!==null&&(!exactos(externo,['local','productos','envio'])||!key(externo.local,80)||
     !monto(externo.productos,0,p.subtotal)||!monto(externo.envio,0,p.envio)||externo.productos+externo.envio<=0||
     /[\x00-\x1f\x7f]/.test(externo.local)))fail('Revisa qué local cobró los productos o el envío y el importe.');
 return {propina:propina&&{monto:propina.monto,medio:propina.medio},
  externo:externo&&{local:externo.local.trim(),productos:externo.productos,envio:externo.envio}};
}
const externoTotal=d=>(d?.externo?.productos||0)+(d?.externo?.envio||0);
function calcularComplementos(turno,d,signo){
 const a=totalesComplementosRomo(turno),m=d?.propina?.monto||0;
 const v={propinas:a.propinas+signo*m,propinasEfectivo:a.propinasEfectivo+(d?.propina?.medio==='Efectivo'?signo*m:0),
  otroLocal:a.otroLocal+signo*externoTotal(d)};
 return totalesComplementosRomo({complementosCobro:v});
}
export function calcularCobro(p,partes,transferenciaRevisada=false,detalle){
 const d=detalleCobroRomo(p,detalle),local=p.total-externoTotal(d);
 if(!Array.isArray(partes)||partes.length>MEDIOS.length||partes.some(x=>!x||!MEDIOS.includes(x.medio)||!monto(x.monto,1))||
  new Set(partes.map(x=>x.medio)).size!==partes.length||partes.reduce((n,pago)=>n+pago.monto,0)!==local)
   fail('Los medios de pago deben sumar exactamente lo recibido en Romo, sin la propina.');
 if((partes.some(x=>x.medio==='Transferencia')||d?.propina?.medio==='Transferencia')&&transferenciaRevisada!==true)
  fail('Antes de cobrar, confirma que revisaste la transferencia en la cuenta bancaria.');
 return Object.fromEntries(MEDIOS.map(m=>[m,partes.find(x=>x.medio===m)?.monto??0]));
}

/** Read-only calculations and transactional operations for a new Romo shift.
 * db.atomic runs a Firestore transaction. Readers never overwrite a draft.
 */
export function crearOperacionRomo({db,actor,now=Date.now}={}){
 usuario(actor);
 if(typeof db?.atomic!=='function')fail('No se confirmó la conexión con Firebase.');
 function validar(opId,ts=now()){
  if(!idOk(opId)||!tOk(ts))fail('La operación no tiene una referencia válida.');
  return ts;
 }
 function abrir({opId,base}){
  duena(actor);const ts=validar(opId);
  if(!monto(base,0,10000000))fail('Escribe la base real de efectivo del turno.');
  return db.atomic(async tx=>{
   const [prev,t]=await Promise.all([tx.get(eventoPath(opId)),tx.get(actualPath)]);
   comprobarEvento(prev,{tipo:'abrir'});
   if(prev)return {id:prev.turnoId,repetido:true};
   if(t?.estado==='abierto')fail('Ya hay una caja abierta.');
   const nuevo={modelo:1,marca:MARCA,local:LOCAL,id:opId,fecha:fechaChile(ts),abiertoMs:ts,abiertoPor:actor.uid,estado:'abierto',
    base,numero:0,emitidos:0,porCobrar:0,porEntregar:0,totales:limpioMedios(),ajustes:0,version:1,ultimoEvento:opId};
   tx.set(actualPath,nuevo);
   tx.set(eventoPath(opId),auditoria({opId,turno:nuevo,tipo:'abrir',actor,ts}));
   return nuevo;
  });
 }
 function registrar({opId,input}){
  const ts=validar(opId),info=prepararPedido(input);
  return db.atomic(async tx=>{
   const [prev,t,existente]=await Promise.all([tx.get(eventoPath(opId)),tx.get(actualPath),tx.get(pedidoPath(opId))]);
   comprobarEvento(prev,{tipo:'pedido',pedidoId:opId});
   if(prev&&existente)return {...existente,repetido:true};
   if(prev||existente)fail('No se confirmó el estado de este pedido. Revisa la bandeja antes de repetir.');
   const alta=prepararAltaRomoPorCobrar({turno:t,info,actor,opId,ts});
   tx.set(pedidoPath(opId),alta.pedido);
   tx.set(actualPath,alta.turno);
   tx.set(eventoPath(opId),alta.evento);
   return alta.pedido;
  });
 }
 function mutar(tipo,{opId,id,partes,transferenciaRevisada=false,motivo='',responsable='',borrador,detalleCobro,
  montoRectificado,medio,confirmado}){
  const ts=validar(opId);if(!idOk(id))fail('Pedido inválido.');
  if(tipo==='rectificar-pago'){
   duena(actor);
   if(!monto(montoRectificado,1)||!MEDIOS.includes(medio)||medio==='Transferencia'||!key(motivo,240)||
      motivo.trim().length<3||!key(responsable,80)||confirmado!==true||typeof transferenciaRevisada!=='boolean')
    fail('Indica los datos reales del pago, el motivo y quién autoriza la rectificación.');
  }
  return db.atomic(async tx=>{
   const [prev,t,p]=await Promise.all([tx.get(eventoPath(opId)),tx.get(actualPath),tx.get(pedidoPath(id))]);
   comprobarEvento(prev,{tipo,pedidoId:id});
   if(!p||p.marca!==MARCA||p.local!==LOCAL)fail('No se encontró el pedido de Romo.');
   if(prev){
    if(tipo==='rectificar-pago'&&(prev.actor!==actor.uid||prev.monto!==montoRectificado||prev.medio!==medio||
      prev.motivo!==motivo.trim()||prev.responsable!==responsable.trim()||prev.transferenciaRevisada!==transferenciaRevisada))
     fail('La referencia pertenece a otra rectificación.');
    return {...p,repetido:true};
   }
   if(p.cancelado)fail('Este pedido ya está cancelado.');
   const turno=verificarTurno(t),deEsteTurno=turno.id===p.turnoId;
   let pedido={...p,ultimoEvento:opId};
   const updated=version(turno,opId);
   if(['editar','quitar-cobro'].includes(tipo)&&((!p.cartaSolicitudId&&p.origen!=='manual-uki')||!deEsteTurno||!key(responsable,80)))
    fail('Identifica al responsable y verifica que el pedido pertenezca al turno abierto.');
   if(tipo==='cobro'){
    if(p.cobrado)fail('Este pedido ya está cobrado. No repitas el pago.');
    const detalle=detalleCobroRomo(p,detalleCobro);
    if(detalle?.propina&&p.propinaManualMovimiento)fail('Este pedido ya tiene una propina registrada en Movimientos.');
    const pagos=calcularCobro(p,partes,transferenciaRevisada,detalleCobro);
    if(!detalle?.externo?.productos&&p.telefono.replace(/\D/g,'').length>=8&&p.timbre!==true)
     fail('Confirma el timbre de WhatsApp antes de cobrar.');
    pedido.cobrado=true;pedido.pagos=pagos;pedido.cobroTurno=turno.id;pedido.cobrarMs=ts;pedido.transferenciaRevisada=transferenciaRevisada===true;
    if(detalle?.propina||detalle?.externo){
     pedido.detalleCobro=detalle;
     updated.complementosCobro=calcularComplementos(turno,detalle,1);
    }
    if(!totalesMediosRomoValidos(turno.totales))fail('No se pudo comprobar el desglose de caja.');
    updated.totales=Object.fromEntries(MEDIOS.map(m=>[m,saldoMedioRomo(turno.totales,m)+pagos[m]]));
    if(!totalesMediosRomoValidos(updated.totales))fail('El cobro supera el límite del importe de caja.');
    if(deEsteTurno)updated.porCobrar--;
   }else if(tipo==='rectificar-pago'){
    if(!p.cobrado||p.cobroTurno!==turno.id||!totalesMediosRomoValidos(p.pagos)||
       !totalesMediosRomoValidos(turno.totales)||montoRectificado>p.pagos.Transferencia||
       MEDIOS.reduce((s,m)=>s+saldoMedioRomo(p.pagos,m),0)!==p.total-externoTotal(p.detalleCobro))
     fail('Solo se rectifica una transferencia de este turno abierto. El cierre original no cambia.');
    const nuevo=Object.fromEntries(MEDIOS.map(m=>[m,saldoMedioRomo(p.pagos,m)]));
    nuevo.Transferencia-=montoRectificado;nuevo[medio]+=montoRectificado;
    const pagos=calcularCobro(p,MEDIOS.filter(m=>nuevo[m]>0).map(m=>({medio:m,monto:nuevo[m]})),transferenciaRevisada,p.detalleCobro);
    updated.totales=Object.fromEntries(MEDIOS.map(m=>[m,saldoMedioRomo(turno.totales,m)-saldoMedioRomo(p.pagos,m)+pagos[m]]));
    if(!totalesMediosRomoValidos(updated.totales)||turno.base+updated.totales.Efectivo+turno.ajustes<0)
     fail('La rectificación no cuadra con la caja de Romo.');
    pedido.pagos=pagos;
    pedido.transferenciaRevisada=transferenciaRevisada;
    pedido.ultimaRectificacionPago={opId,medio,monto:montoRectificado,fechaMs:ts,motivo:motivo.trim(),responsable:responsable.trim()};
   }else if(tipo==='quitar-cobro'){
    if(!p.cobrado||p.cobroTurno!==turno.id||!key(motivo,240)||motivo.trim().length<3||
       !totalesMediosRomoValidos(turno.totales)||!totalesMediosRomoValidos(p.pagos)||
       MEDIOS.reduce((n,m)=>n+saldoMedioRomo(p.pagos,m),0)!==p.total-externoTotal(p.detalleCobro))
     fail('El cobro no se puede corregir en este turno. Revisa el registro original.');
    updated.totales=Object.fromEntries(MEDIOS.map(m=>[m,saldoMedioRomo(turno.totales,m)-saldoMedioRomo(p.pagos,m)]));
    if(!totalesMediosRomoValidos(updated.totales)||turno.base+updated.totales.Efectivo+turno.ajustes<0)
     fail('La corrección no cuadra con el saldo del turno. Revisa la caja antes de continuar.');
    Object.assign(pedido,{cobrado:false,cobrarMs:0,cobroTurno:null,pagos:limpioMedios(),transferenciaRevisada:false,
     entregado:false,entregaMs:0});
    if(p.detalleCobro){
     updated.complementosCobro=calcularComplementos(turno,detalleCobroRomo(p,p.detalleCobro),-1);
     delete pedido.detalleCobro;
    }
    delete pedido.ultimaRectificacionPago;
    updated.porCobrar++;
    if(p.entregado)updated.porEntregar++;
   }else if(tipo==='editar'){
    pedido={...aplicarDatosOperativosRomo(p,borrador),ultimoEvento:opId};
    if(p.entregado&&pedido.modalidad!==p.modalidad)fail('La entrega ya está registrada.');
   }else if(tipo==='entrega'){
    if(p.entregado)fail('El pedido ya figura como entregado.');
    pedido.entregado=true;pedido.entregaMs=ts;
    if(deEsteTurno)updated.porEntregar--;
   }else if(tipo==='timbre'){
    if(p.timbre)fail('El timbre ya está confirmado.');
    if(p.detalleCobro?.externo?.productos>0)fail('El pago de productos corresponde a otro local. No envíes otro timbre.');
    pedido.timbre=true;pedido.timbreMs=ts;
   }else if(tipo==='cancelar'){
    if(p.cobrado)fail('El pedido ya fue cobrado. Debe conciliarse con administración antes de cancelar.');
    if(!key(motivo,240))fail('Indica el motivo de la cancelación.');
    pedido.cancelado=true;pedido.cancelacionMotivo=motivo.trim();pedido.canceladoMs=ts;
    if(deEsteTurno){updated.porCobrar--;if(!p.entregado)updated.porEntregar--;}
   }else fail('Operación no reconocida.');
   if(updated.porCobrar<0||updated.porEntregar<0)fail('Los pendientes no cuadran. Revisa antes de modificar el turno.');
   pedido.pendiente=pendiente(pedido);
   tx.set(pedidoPath(id),pedido);tx.set(actualPath,updated);
   const event=auditoria({opId,turno,pedidoId:id,tipo,actor,ts});
   if(responsable)event.responsable=responsable.trim();
   if(tipo==='cobro'){event.total=p.total;event.medios=pedido.pagos;}
   if(tipo==='quitar-cobro'){event.total=p.total;event.medios=p.pagos;event.motivo=motivo.trim();}
   if(tipo==='cobro'&&pedido.detalleCobro)event.detalleCobro=pedido.detalleCobro;
   if(tipo==='quitar-cobro'&&p.detalleCobro)event.detalleCobro=p.detalleCobro;
   if(tipo==='rectificar-pago')Object.assign(event,{total:p.total,antes:{medios:p.pagos},despues:{medios:pedido.pagos},
    monto:montoRectificado,medio,motivo:motivo.trim(),transferenciaRevisada});
   if(tipo==='editar'){
    event.antes={total:p.total,modalidad:p.modalidad};event.despues={total:pedido.total,modalidad:pedido.modalidad};
   }
   tx.set(eventoPath(opId),event);
   return pedido;
  });
 }
 function ajustar({opId,tipo,monto:valor,concepto}){
  const ts=validar(opId);
  if(!['gasto','retiro','entrada'].includes(tipo)||!monto(valor,1)||!key(concepto,120))fail('Revisa el movimiento de caja.');
  return db.atomic(async tx=>{
   const [prev,t]=await Promise.all([tx.get(eventoPath(opId)),tx.get(actualPath)]);
   comprobarEvento(prev,{tipo});if(prev)return prev;
   const turno=verificarTurno(t),delta=tipo==='entrada'?valor:-valor;
   if(turno.base+turno.totales.Efectivo+turno.ajustes+delta<0)fail('El movimiento supera el efectivo de esta caja.');
   const event={...auditoria({opId,turno,tipo,actor,ts}),monto:valor,concepto:concepto.trim(),delta};
   tx.set(actualPath,{...version(turno,opId),ajustes:turno.ajustes+delta});tx.set(eventoPath(opId),event);
   return event;
  });
 }
 function cerrar({opId,contado,esperada,responsableAcumulado}){
  duena(actor);const ts=validar(opId);
  if(!monto(contado,0,100000000))fail('Escribe el efectivo que contaste.');
  const acumular=responsableAcumulado!==undefined;
  if(acumular&&(typeof responsableAcumulado!=='string'||responsableAcumulado.trim().length<2||responsableAcumulado.trim().length>80))
   fail('Falta el responsable del cierre de Romo.');
  if(esperada!==undefined&&(!idOk(esperada?.turnoId)||!tOk(esperada.version)))fail('Vuelve a consultar la caja antes de cerrar.');
  return db.atomic(async tx=>{
   const [prev,t]=await Promise.all([tx.get(eventoPath(opId)),tx.get(actualPath)]);
   comprobarEvento(prev,{tipo:'cierre'});
   if(prev){
    const receipt=await tx.get(cierrePath(prev.turnoId));
    if(!receipt)fail('No se confirmó el cierre.');
    if(((esperada||acumular)&&(prev.actor!==actor.uid||receipt.contado!==contado))||
       (esperada&&(receipt.id!==esperada.turnoId||receipt.version!==esperada.version+1)))
     fail('Esta referencia corresponde a otro cierre. Actualiza la caja.');
    if(!acumular)return receipt;
    const [cuenta,abono]=await Promise.all([tx.get(ACUM_CUENTA),tx.get(ACUM_MOV+'/c-'+receipt.id)]);
    return {cierre:receipt,acumulacion:abono?'acreditado':receipt.diferencia!==0?'diferencia':cuenta?'no-acreditado':'sin-inicio'};
   }
   if(esperada&&(t?.id!==esperada.turnoId||t?.version!==esperada.version||t?.estado!=='abierto'))
    throw Object.assign(Error('La caja cambió desde que la revisaste. Actualiza el resumen antes de cerrar.'),{code:'romo-cierre-desactualizado'});
   const turno=verificarTurno(t);
   const [recibo,cuenta]=await Promise.all([tx.get(cierrePath(turno.id)),acumular?tx.get(ACUM_CUENTA):null]);
   if(recibo)fail('Este turno ya tiene un cierre. Revisa el historial antes de repetir.');
   const esperado=turno.base+turno.totales.Efectivo+turno.ajustes;
   const cerrado={...version(turno,opId),estado:'cerrado',cerradoMs:ts,cerradoPor:actor.uid,contado,esperado,diferencia:contado-esperado};
   const acumulacion=acumular?incorporarCierreNuevoRomo(tx,{cuenta,cierre:cerrado,actor,responsable:responsableAcumulado,ts}):null;
   tx.set(cierrePath(turno.id),cerrado);tx.set(actualPath,cerrado);
   tx.set(eventoPath(opId),auditoria({opId,turno,tipo:'cierre',actor,ts}));
   return acumular?{cierre:cerrado,acumulacion}:cerrado;
  });
 }
 return Object.freeze({abrir,registrar,cobrar:x=>mutar('cobro',x),entregar:x=>mutar('entrega',x),timbre:x=>mutar('timbre',x),
  cancelar:x=>mutar('cancelar',x),editar:x=>mutar('editar',x),quitarCobro:x=>mutar('quitar-cobro',x),
  rectificarPago:x=>mutar('rectificar-pago',x),ajustar,cerrar});
}
