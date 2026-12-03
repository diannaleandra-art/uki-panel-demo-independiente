import {createHash} from 'node:crypto';
import {aplicarDatosOperativosRomo,prepararAltaRomoPorCobrar,totalesMediosRomoValidos} from '../public/romo-firebase/operacion.mjs';
import {ROMO_FIREBASE_PROJECT} from './romo-firestore-rest.mjs';

import {claveTelefonoTimbreRomo} from './romo-timbres-pedido-v1.mjs';
import {validarSeleccionManualRomo} from './romo-catalogo-manual-desde-uki-v1.mjs';

const STORE='romo:serena',BRANCH='serena';
const SOLICITUD='romo_bandeja_uki_v1/serena/solicitudes/';
const MANUAL='romo_bandeja_uki_v1/serena/pedidos_manuales/';
// Same existing operational ledger as public/romo-firebase/panel.mjs.
const CAJA='romo_operacion_v1/serena/';
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const modos={retiro:'Retiro',delivery:'Delivery',consumo:'Consumo en local'};
const tiempos=[30,45,60];
const fail=(status,message)=>Object.assign(Error(message),{status});
const cantidad=(n,min=0,max=3000000)=>Number.isSafeInteger(n)&&n>=min&&n<=max;
const leer=async(tx,doc)=>{const ref=await tx.get(doc);return ref.exists?ref.data():null;};
const iso=ms=>new Date(ms).toISOString();

function turnoValido(t){
 return t?.marca==='romo'&&t.local===BRANCH&&t.estado==='abierto'&&UUID.test(t.id||'')&&
  Number.isSafeInteger(t.version)&&t.version>=1&&t.version<1000000000&&
  ['numero','emitidos','porCobrar','porEntregar'].every(k=>cantidad(t[k],0,100000000))&&
  totalesMediosRomoValidos(t.totales);
}
function validarSolicitud(p,id){
 if(!p)throw fail(404,'No se encontró la solicitud de Romo.');
 if(p.id!==id||p.branch!==BRANCH||p.store_id!==STORE)throw fail(409,'La solicitud no pertenece a Romo La Serena.');
 if(p.estado!=='pendiente'||p.reserva_hash)throw fail(409,'La solicitud cambió o está en revisión en otro equipo.');
 const c=p.cotizacion_caja_v1;
 if(!c||!Object.hasOwn(modos,c.modalidad)||!cantidad(c.subtotal,1)||!cantidad(c.envio,0,4000)||
    (c.modalidad==='delivery'?c.envio===0:c.envio!==0)||p.total_indicado!==c.subtotal+c.envio||!cantidad(p.total_indicado,1)||
    typeof p.codigo_pedido!=='string'||!p.codigo_pedido.trim()||p.codigo_pedido.length>60||
    typeof p.cliente!=='string'||!p.cliente.trim()||p.cliente.length>80||
    typeof p.telefono!=='string'||p.telefono.length>30||
    typeof p.mensaje!=='string'||p.mensaje.length>12000)
  throw fail(409,'No se pudo comprobar el detalle o total original de la carta de Romo.');
 const inicio='*COCINA*\n',fin='\n\n*ENTREGA*\n';
 const a=p.mensaje.indexOf(inicio),b=p.mensaje.indexOf(fin,a+inicio.length);
 if(a<0||b<=a+inicio.length)throw fail(409,'No se encontró la comanda original de Romo.');
 const detalle=p.mensaje.slice(a+inicio.length,b).trim();
 if(!detalle)throw fail(409,'No se encontró la comanda original de Romo.');
 // Preserve the full verified kitchen slip in its own field. The existing
 // caja client and Firestore rules still expect the short detail (<=1500).
 return {cliente:p.cliente,telefono:p.telefono,detalle:detalle.slice(0,1500),cartaComanda:detalle,modalidad:modos[c.modalidad],
  subtotal:c.subtotal,envio:c.envio,total:p.total_indicado,oferta:'',proteina:'',
  ...(c.modalidad==='delivery'&&c.tarifaCartaConRecargo===c.envio&&c.envio>=1300?
   {tarifaCartaConRecargo:c.envio}:{}),
  cartaSolicitudId:id,cartaCodigo:p.codigo_pedido,cartaMensaje:p.mensaje};
}
const recibo=(p,pedido,repetido)=>({ok:true,storeId:STORE,branch:BRANCH,id:p.id,
 folio:pedido.folio,estado:'aceptada',porCobrar:pedido.cobrado===false,repetido});

export function crearAceptacionRomoDesdeUki({db,clock=Date.now,catalogoManual}={}){
 if(db?.projectId!==ROMO_FIREBASE_PROJECT)throw Error('La caja no pertenece al proyecto de Romo.');
 const turnoDoc=db.doc(CAJA+'turnos/actual');
 const referencias=(id,actor)=>{
  if(!UUID.test(id||'')||typeof actor!=='string'||!/^[a-f0-9]{64}$/.test(actor))
   throw fail(400,'No se confirmó la solicitud o la sesión de Uki La Serena.');
  return [db.doc(SOLICITUD+id),db.doc(CAJA+'pedidos/'+id),db.doc(CAJA+'eventos/'+id)];
 };
 return Object.freeze({
  async registrarManual({id,actor,turnoId,minutos,borrador,seleccionCatalogo}){
   const [solicitud,pedidoDoc,eventDoc]=referencias(id,actor),manualDoc=db.doc(MANUAL+id);
   if(!UUID.test(turnoId||'')||!Number.isSafeInteger(minutos)||minutos<30||minutos>1440)
    throw fail(400,'Confirma el turno de Romo y el tiempo de preparación.');
   let info;
   try{info=aplicarDatosOperativosRomo({oferta:'',proteina:''},borrador);}
   catch(e){throw fail(400,e.message);}
   const seleccion=seleccionCatalogo===undefined?null:validarSeleccionManualRomo(seleccionCatalogo);
   if(seleccion&&!catalogoManual)throw fail(503,'No se pudo confirmar la carta de Romo.');
   // Do not repeat a confirmed order if the catalog has become unavailable.
   const base=seleccion?await catalogoManual.preparar().catch(()=>null):null;
   const now=clock();
   const huella=createHash('sha256').update(JSON.stringify([actor,turnoId,minutos,info.cliente,info.telefono,
    info.modalidad,info.subtotal,info.envio,info.detalle,...(seleccion?[seleccion]:[])])).digest('hex');
   return db.runTransaction(async tx=>{
    const [m,pedido,evento,turno,carta]=await Promise.all([leer(tx,manualDoc),leer(tx,pedidoDoc),leer(tx,eventDoc),leer(tx,turnoDoc),leer(tx,solicitud)]);
    if(m?.huella_manual===huella&&m.id===id&&m.store_id===STORE&&m.branch===BRANCH&&
       pedido?.id===id&&pedido.marca==='romo'&&pedido.local===BRANCH&&pedido.turnoId===turnoId&&pedido.origen==='manual-uki'&&
       evento?.tipo==='pedido'&&evento.pedidoId===id&&evento.turnoId===turnoId&&!carta)return recibo(m,pedido,true);
    if(m||pedido||evento||carta)throw fail(409,'Esta referencia ya corresponde a otro guardado. Revisa la bandeja.');
    if(!turnoValido(turno)||turno.id!==turnoId)throw fail(409,'El turno de Romo cerró o cambió. Actualiza antes de guardar.');
    if(seleccion&&!base)throw fail(503,'No se pudo comprobar el catálogo. Vuelve a intentarlo antes de guardar.');
    const venta=seleccion?await catalogoManual.confirmar(tx,base,seleccion,info.modalidad):null;
    if(venta&&venta.subtotal!==info.subtotal)throw fail(409,'El precio del pedido no coincide con la carta vigente de Romo.');
    const extra=venta?{detalle:venta.detalle,cartaComanda:venta.detalle,productosCatalogo:venta.productos,revisionCarta:seleccion.revision}:{};
    const alta=prepararAltaRomoPorCobrar({turno,info:{...info,...extra,minutos,origen:'manual-uki'},actor:{uid:actor,rol:'equipo'},opId:id,ts:now});
    const modalidad=info.modalidad.toLowerCase();
    const registro={id,branch:BRANCH,store_id:STORE,origen_manual:true,huella_manual:huella,estado:'aceptada',codigo_pedido:'',
     cliente:info.cliente,cliente_operativo:info.cliente,telefono:info.telefono,mensaje:'',total_indicado:info.total,
     creado_en:iso(now),actualizado_en:iso(now),registrado_en:iso(now),actor,
     pedido_interno:String(alta.pedido.folio),pedido_id_caja_romo:id,turno_caja_romo:turnoId,...(turno.fecha?{fecha_caja_romo:turno.fecha}:{}),
     seguimiento_uki:{revision:alta.turno.version,generacion:id.replaceAll('-',''),total:info.total,modalidad,
      metodo:null,montoTransferencia:null,estado:'Pendiente',pagado:false,transferenciaVerificada:false},
     flujo_uki:{version:1,modalidad,enCamino:false,preparacion:{estimadoEn:iso(now+minutos*60000),
      minutosSeleccionados:minutos,demora:false,lista:false,actualizadoEn:iso(now)}}};
    tx.set(pedidoDoc,{...alta.pedido,telefonoTimbres:claveTelefonoTimbreRomo(info.telefono)});
    tx.set(turnoDoc,alta.turno);tx.set(eventDoc,alta.evento);tx.set(manualDoc,registro);
    return recibo(registro,alta.pedido,false);
   });
  },
  async revisar({id,actor}){
   const [solicitud,pedidoDoc]=referencias(id,actor);
   return db.runTransaction(async tx=>{
    const [p,turno,pedido]=await Promise.all([leer(tx,solicitud),leer(tx,turnoDoc),leer(tx,pedidoDoc)]);
    const info=validarSolicitud(p,id);
    if(pedido)throw fail(409,'Revisa el pedido original antes de intentarlo otra vez.');
    if(!turnoValido(turno))throw fail(409,'La caja de Romo no tiene un turno abierto y confirmado.');
    return {ok:true,storeId:STORE,branch:BRANCH,id,turnoId:turno.id,codigo:p.codigo_pedido,
     cliente:info.cliente,total:info.total,subtotal:info.subtotal,envio:info.envio,
     modalidad:info.modalidad,mensaje:p.mensaje,telefono:info.telefono,comanda:info.cartaComanda};
   },{readOnly:true});
  },
  async aceptar({id,actor,turnoId,minutos,borrador}){
   const [solicitud,pedidoDoc,eventDoc]=referencias(id,actor);
   if(!UUID.test(turnoId||'')||!tiempos.includes(minutos))throw fail(400,'Selecciona el tiempo de preparación.');
   const now=clock();
   return db.runTransaction(async tx=>{
    const [p,turno,pedido,evento]=await Promise.all([
     leer(tx,solicitud),leer(tx,turnoDoc),leer(tx,pedidoDoc),leer(tx,eventDoc)]);
    if(p?.id===id&&p.store_id===STORE&&p.branch===BRANCH&&p.estado==='aceptada'&&
       p.pedido_id_caja_romo===id&&pedido?.id===id&&pedido.marca==='romo'&&pedido.local===BRANCH&&
       pedido.turnoId===turnoId&&p.turno_caja_romo===turnoId&&pedido.cartaSolicitudId===id&&
       evento?.pedidoId===id&&evento.tipo==='pedido'&&evento.marca==='romo'&&evento.turnoId===turnoId)
     return recibo(p,pedido,true);
    const base=validarSolicitud(p,id);
    let info=base;
    if(borrador!==undefined){
     try{info=aplicarDatosOperativosRomo(base,borrador);}
     catch(e){throw fail(400,e.message);}
    }
    if(pedido||evento)throw fail(409,'No se confirmó el vínculo con la caja de Romo. No dupliques el pedido.');
    if(!turnoValido(turno)||turno.id!==turnoId)
     throw fail(409,'El turno de Romo cambió o cerró. Vuelve a revisar la solicitud.');
    const alta=prepararAltaRomoPorCobrar({turno,info:{...info,minutos},
     actor:{uid:actor,rol:'equipo'},opId:id,ts:now});
    const modalidad=info.modalidad.toLowerCase(),version=alta.turno.version;
    const aceptada={...p,estado:'aceptada',actualizado_en:iso(now),registrado_en:iso(now),actor,
     cliente_operativo:info.cliente,
     reserva_hash:'',reserva_hasta:null,pedido_interno:String(alta.pedido.folio),
     pedido_id_caja_romo:id,turno_caja_romo:turnoId,...(turno.fecha?{fecha_caja_romo:turno.fecha}:{}),
     seguimiento_uki:{revision:version,generacion:createHash('sha256').update(id).digest('hex').slice(0,32),
      total:info.total,modalidad,metodo:null,montoTransferencia:null,estado:'Pendiente',
      pagado:false,transferenciaVerificada:false},
     flujo_uki:{version:1,modalidad,enCamino:false,preparacion:{
      estimadoEn:iso(now+minutos*60000),minutosSeleccionados:minutos,demora:false,lista:false,actualizadoEn:iso(now)}}};
    // All four documents commit together. No Uki cash, no payment, no timbre.
    tx.set(pedidoDoc,{...alta.pedido,telefonoTimbres:claveTelefonoTimbreRomo(alta.pedido.telefono)});tx.set(turnoDoc,alta.turno);
    tx.set(eventDoc,alta.evento);tx.set(solicitud,aceptada);
    return recibo(aceptada,alta.pedido,false);
   });
  }
 });
}
