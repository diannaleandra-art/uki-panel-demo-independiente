import {createHash,randomUUID} from 'node:crypto';
import {validarSolicitudRomo,confirmarCotizacionSolicitudRomoQA} from './romo-solicitudes-carta-qa.mjs';
import {ROMO_FIREBASE_PROJECT} from './romo-firestore-rest.mjs';
import {RUTA_CATALOGO_ROMO_EN_UKI} from './romo-bandeja-uki-precios.mjs';
import {estadoGuardadoRomo,vistaClienteRomo,vistaOperativaRomo,avanzarFlujoRomo} from './romo-bandeja-uki-estado.mjs';

export const SUCURSAL_ROMO_UKI='serena';
export const MARCA_ROMO_UKI='romo:serena';
const STORE=MARCA_ROMO_UKI,BRANCH=SUCURSAL_ROMO_UKI;
const raiz='romo_bandeja_uki_v1/serena';
const caja='romo_operacion_v1/serena';
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const sha=text=>createHash('sha256').update(text).digest('hex');
const iso=n=>new Date(n).toISOString();
const error=(status,msg)=>Object.assign(Error(msg),{status});
const read=async(tx,ref)=>{const snap=await tx.get(ref);return snap.exists?snap.data():null;};
const idValido=id=>typeof id==='string'&&uuid.test(id);
const fases=new Set(['pendiente','aceptada','rechazada']);
const dataOk=p=>p&&idValido(p.id)&&p.store_id===STORE&&p.branch===BRANCH&&fases.has(p.estado);
const vista=p=>({id:p.id,branch:BRANCH,marca:'romo',storeId:STORE,codigo_pedido:p.codigo_pedido,cliente:p.cliente,
 ...(p.origen_manual===true?{origenManual:true}:{}),
 telefono:p.telefono,mensaje:p.estado==='aceptada'?'':p.mensaje,total_indicado:p.total_indicado,estado:p.estado,creado_en:p.creado_en,
 en_reserva:p.estado==='pendiente'&&!!p.reserva_hash,reserva_hasta:p.reserva_hasta,
 motivo_rechazo:p.motivo_rechazo,pedido_interno:p.pedido_interno,seguimiento:vistaOperativaRomo(p),
 modalidad:p.seguimiento_uki?.modalidad??p.cotizacion_caja_v1?.modalidad??null,
 ...(p.estado==='aceptada'&&p.pedido_id_caja_romo===p.id&&p.seguimiento_uki?.estado==='Pendiente'?{
  activoCajaRomo:true}: {}),
 ...(p.estado==='aceptada'&&p.pedido_id_caja_romo===p.id&&Number.isSafeInteger(p.seguimiento_uki?.total)&&
   p.seguimiento_uki.total>0&&p.seguimiento_uki.total<=3000000?{
  cliente:p.cliente_operativo||p.cliente,total_indicado:p.seguimiento_uki.total,
  pedidoCajaRomo:true,estadoCajaRomo:p.seguimiento_uki.estado,pagadoRomo:p.seguimiento_uki.pagado===true,
  registrado_en:p.registrado_en??p.creado_en,...(idValido(p.turno_caja_romo)?{turnoId:p.turno_caja_romo}:{}),
  ...(/^\d{4}-\d\d-\d\d$/.test(p.fecha_caja_romo||'')?{fechaTurno:p.fecha_caja_romo}:{})}: {})});

// Convertir la fecha de Chile en dos instantes UTC distintos, incluso en cambios de hora.
const fechaChile=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Santiago',year:'numeric',month:'2-digit',day:'2-digit'});
function diaLocal(ms){const p=fechaChile.formatToParts(ms);return ['year','month','day'].map(k=>p.find(x=>x.type===k).value).join('-');}
export function rangoDiaRomo(fecha){
 if(typeof fecha!=='string'||!/^\d{4}-\d\d-\d\d$/.test(fecha))throw error(400,'Fecha inválida.');
 const start=Date.parse(fecha+'T00:00:00.000Z');
 if(!Number.isFinite(start)||iso(start).slice(0,10)!==fecha)throw error(400,'Fecha inválida.');
 function corte(d){let lo=d-43200000,hi=d+43200000;const day=iso(d).slice(0,10);
  while(hi-lo>1){const m=Math.floor((lo+hi)/2);if(diaLocal(m)<day)lo=m;else hi=m;}return iso(hi);}
 return [corte(start),corte(start+86400000)];
}
const f=(fieldPath,op,stringValue)=>({fieldFilter:{field:{fieldPath},op,value:{stringValue}}});
const listado=(collectionId,where,limit)=>({from:[{collectionId}],where,limit});

/** Solicitudes de Romo. Sus movimientos de caja se manejan por separado. */
export function crearBandejaRomoParaUki({db,enlaces,clock=Date.now}={}){
 if(db?.projectId!==ROMO_FIREBASE_PROJECT)throw Error('Proyecto de solicitudes Romo no autorizado');
 const ref=(tipo,id)=>db.doc(`${raiz}/${tipo}/${id}`);
 const revision=db.doc(RUTA_CATALOGO_ROMO_EN_UKI);
 function catalogo(p){
  if(p?.store_id!==STORE||!Number.isSafeInteger(p.revision)||p.revision<1||
    !/^[a-f0-9]{64}$/.test(p.base_sha256)||!p.contenido||p.habilitado!==true)
    throw error(503,'La carta vigente de Romo no está confirmada en Firebase');
  return p;
 }
 function anterior(p,firma){
  if(!dataOk(p)||p.firma!==firma)throw error(409,'La referencia corresponde a una solicitud distinta');
  return {ok:true,storeId:STORE,estado:p.estado,repetido:true,countsAsSale:false,whatsappConfirmado:false};
 }
 function resultado(p){return {ok:true,branch:BRANCH,storeId:STORE,id:p.id,estado:p.estado,reserva_hasta:p.reserva_hasta};}
 const leerCatalogo=async()=>{const snap=await revision.get();return catalogo(snap.exists?snap.data():null);};
 return Object.freeze({
  leerCatalogo,
  async registrar({body,ipHash,cotizar}){
   const d=validarSolicitudRomo(body);
   if(!/^[a-f0-9]{64}$/.test(ipHash)||typeof cotizar!=='function')throw error(400,'Solicitud no verificable');
   const llave=ref('claves',sha(d.key)),huella=sha(JSON.stringify([d.codigo,d.cliente,d.telefono,d.mensaje,d.total,d.cotizacionHash]));
   const tiempo=clock();
   const resolver=async(tx,old)=>{
    if(!idValido(old?.solicitud))throw error(503,'No se pudo conciliar la referencia original');
    const p=await read(tx,ref('solicitudes',old.solicitud));
    const res=anterior(p,huella);
    if(!enlaces)return res;
    const token=await enlaces.recuperar(tx,{id:p.id,key:d.key,createdAt:p.creado_en},tiempo);
    return {...res,...(token?{seguimientoToken:token,seguimientoEstado:'esperando_aceptacion'}:{})};
   };
   const repeticion=await llave.get();
   if(repeticion.exists)return db.runTransaction(tx=>resolver(tx,repeticion.data()),{readOnly:true});
   const revisionLeida=await leerCatalogo();
   const verificado=await cotizar({body,revision:revisionLeida});
   confirmarCotizacionSolicitudRomoQA(d,verificado);
   const id=randomUUID(),destino=ref('solicitudes',id),limite=ref('limites',ipHash);
   const enlace=enlaces?.preparar({id,key:d.key,createdAt:iso(tiempo)});
   return db.runTransaction(async tx=>{
    const viejo=await read(tx,llave);
    if(viejo)return resolver(tx,viejo);
    const [edicion,lim,p]=await Promise.all([read(tx,revision),read(tx,limite),read(tx,destino)]);
    const vigente=catalogo(edicion);
    if(p||vigente.revision!==verificado.revision||vigente.base_sha256!==verificado.baseSha256)
     throw error(409,'La carta cambió. Vuelve a revisar el pedido.');
    const usados=(Array.isArray(lim?.horas)?lim.horas:[]).filter(t=>Number.isSafeInteger(t)&&t>tiempo-600000);
    if(usados.length>=15)throw error(429,'Demasiadas solicitudes. Utiliza WhatsApp.');
    tx.set(destino,{id,store_id:STORE,branch:BRANCH,firma:huella,codigo_pedido:d.codigo,cliente:d.cliente,
     telefono:d.telefono,mensaje:d.mensaje,total_indicado:d.total,estado:'pendiente',creado_en:iso(tiempo),
     actualizado_en:iso(tiempo),reserva_hash:'',reserva_hasta:null,motivo_rechazo:'',pedido_interno:'',
     pago_declarado:d.cotizacion.payment,
     cotizacion_caja_v1:{modalidad:d.cotizacion.mode,subtotal:verificado.subtotalProductos,envio:verificado.deliveryFee,
      ...(d.cotizacion.mode==='delivery'&&verificado.deliverySurcharge===300&&verificado.deliveryFee>=1300?
       {tarifaCartaConRecargo:verificado.deliveryFee}:{})}});
    tx.set(llave,{solicitud:id});tx.set(limite,{horas:[...usados,tiempo]});
    if(enlace)tx.set(enlace.ref,enlace.doc);
    return {ok:true,storeId:STORE,estado:'pendiente',repetido:false,countsAsSale:false,whatsappConfirmado:false,avisoInterno:id,
     ...(enlace?{seguimientoToken:enlace.token,seguimientoEstado:'esperando_aceptacion'}:{})};
   });
  },
  async listar(){
   return db.runTransaction(async tx=>{
    const collection={from:[{collectionId:'solicitudes'}]};
    const [pendientes,recientes,manuales,turno]=await Promise.all([
     tx.query(raiz,{...collection,limit:101,where:{fieldFilter:{field:{fieldPath:'estado'},op:'EQUAL',value:{stringValue:'pendiente'}}}}),
     tx.query(raiz,{...collection,limit:100,orderBy:[{field:{fieldPath:'creado_en'},direction:'DESCENDING'}]}),
     tx.query(raiz,{from:[{collectionId:'pedidos_manuales'}],limit:100,orderBy:[{field:{fieldPath:'creado_en'},direction:'DESCENDING'}]}).catch(()=>null),
     read(tx,db.doc(caja+'/turnos/actual'))
    ]);
    if(pendientes.length>100||[...pendientes,...recientes].some(p=>!dataOk(p)))
     throw error(503,'No se pudo comprobar la bandeja completa de Romo');
    const manualDisponible=Array.isArray(manuales)&&manuales.every(p=>dataOk(p)&&p.origen_manual===true&&p.estado==='aceptada');
    let vigentes=[],turnoCompleto=false;
    if(turno?.marca==='romo'&&turno.local===BRANCH&&idValido(turno.id)&&/^\d{4}-\d\d-\d\d$/.test(turno.fecha||'')){
     try{
      const grupo=await Promise.all(['solicitudes','pedidos_manuales'].map(c=>tx.query(raiz,listado(c,f('turno_caja_romo','EQUAL',turno.id),501))));
      vigentes=grupo.flat().filter(p=>dataOk(p)&&p.estado==='aceptada'&&p.turno_caja_romo===turno.id);
      turnoCompleto=grupo.every(q=>q.length<=500)&&vigentes.length===grupo.flat().length;
     }catch{/* Conservar recepción y mostrar que la lista del turno no está confirmada. */}
    }
    const cortar=clock()-14*86400000;
    const porFolio=[...recientes,...(manualDisponible?manuales:[])].filter(p=>p.estado!=='pendiente'&&Date.parse(p.creado_en)>=cortar);
    const byId=new Map([...pendientes,...porFolio,...vigentes].map(p=>[p.id,p]));
    return {ok:true,branch:BRANCH,storeId:STORE,manualDisponible,turnoCompleto,
     orders:[...byId.values()].sort((a,b)=>b.creado_en.localeCompare(a.creado_en)).map(vista)};
   },{readOnly:true});
  },
  async pedidosPorDia(fecha){
   const [desde,hasta]=rangoDiaRomo(fecha);
   return db.runTransaction(async tx=>{
    const rango=campo=>({compositeFilter:{op:'AND',filters:[f(campo,'GREATER_THAN_OR_EQUAL',desde),f(campo,'LESS_THAN',hasta)]}});
    const sets=await Promise.all([
     tx.query(raiz,listado('solicitudes',rango('creado_en'),501)),
     tx.query(raiz,listado('solicitudes',rango('registrado_en'),501)),
     tx.query(raiz,listado('pedidos_manuales',rango('registrado_en'),501)),
     tx.query(raiz,listado('solicitudes',f('fecha_caja_romo','EQUAL',fecha),501)),
     tx.query(raiz,listado('pedidos_manuales',f('fecha_caja_romo','EQUAL',fecha),501))
    ]);
    if(sets.some(s=>s.length>500)||sets.flat().some(p=>!dataOk(p)))throw error(409,'No se pudo confirmar el día completo de Romo.');
    const rows=new Map();
    for(const p of sets.flat()){
     const cuando=p.estado==='aceptada'?p.registrado_en||p.creado_en:p.creado_en;
     const tieneTurno=p.estado==='aceptada'&&/^\d{4}-\d\d-\d\d$/.test(p.fecha_caja_romo||'');
     if(tieneTurno?p.fecha_caja_romo===fecha:cuando>=desde&&cuando<hasta)rows.set(p.id,p);
    }
    if(rows.size>800)throw error(409,'No se pudo confirmar el día completo de Romo.');
    return {ok:true,branch:BRANCH,storeId:STORE,fecha,orders:[...rows.values()].map(vista)};
   },{readOnly:true});
  },
  async cambiar({id,estado,claimToken,pedidoId,motivo,nombreResponsable,confirmoSinPedido,actor}){
   if(!idValido(id)||!/^[a-f0-9]{64}$/.test(actor||''))throw error(400,'Solicitud no identificada');
   const ahora=clock(),hash=idValido(claimToken)?sha(claimToken):'';
   const razon=typeof motivo==='string'?motivo.trim():'';
   const nombre=typeof nombreResponsable==='string'?nombreResponsable.trim():'';
   return db.runTransaction(async tx=>{
    const req=ref('solicitudes',id),p=await read(tx,req);
    if(!p)throw error(404,'Solicitud de Romo no encontrada');
    if(!dataOk(p)||p.id!==id)throw error(409,'Solicitud de Romo no disponible');
    const interno=typeof pedidoId==='string'&&/^\d{1,12}$/.test(pedidoId)?pedidoId:'';
    if(p.estado==='aceptada'&&estado==='aceptada'&&hash&&p.aceptada_hash===hash&&p.pedido_interno===interno)return resultado(p);
    if(p.estado==='rechazada'&&estado==='rechazada'&&p.motivo_rechazo===razon)return resultado(p);
    if(p.estado!=='pendiente')throw error(409,'La solicitud ya fue procesada');
    const actual={...p,actualizado_en:iso(ahora),actor};
    const vigente=p.reserva_hash&&Date.parse(p.reserva_hasta)>ahora;
    if(estado==='reservar'){
     if(!hash||(p.reserva_hash&&(p.reserva_hash!==hash||!vigente)))throw error(409,'Solicitud reservada o vencida');
     if(p.reserva_hash)return {...resultado(p),estado:'reservada'};
     actual.reserva_hash=hash;actual.reserva_hasta=iso(ahora+50*60000);
    }else if(estado==='aceptada'||estado==='liberar'){
     if(!hash||p.reserva_hash!==hash||(estado==='aceptada'&&(!interno||!vigente)))throw error(409,'No coincide la reserva vigente del pedido');
     actual.reserva_hash='';actual.reserva_hasta=null;
     // El panel nativo notifica aceptación tras confirmar su guardado. Conservamos
     // el mismo token para conciliar la respuesta perdida, sin registrar otra venta.
     if(estado==='aceptada'){actual.estado=estado;actual.pedido_interno=interno;actual.aceptada_hash=hash;}
    }else if(estado==='rechazada'){
     if(p.reserva_hash||!razon||razon.length>200)throw error(409,'Indica el motivo y comprueba que no esté reservado');
     actual.estado=estado;actual.motivo_rechazo=razon;
    }else if(estado==='recuperar'){
     if(!p.reserva_hash||vigente||confirmoSinPedido!==true||p.pedido_interno||nombre.length<3||nombre.length>80||razon.length<5||razon.length>200)
      throw error(409,'No se confirmó una reserva vencida sin pedido');
     actual.reserva_hash='';actual.reserva_hasta=null;
     actual.ultima_recuperacion={nombre,motivo:razon,actor,fecha:iso(ahora)};
    }else throw error(400,'Acción no disponible');
    tx.set(req,actual);
    return {...resultado(actual),...(estado==='reservar'?{estado:'reservada'}:{}),...(estado==='recuperar'?{reservaLiberada:true}:{})};
   });
  },
  async verificarCobro({id,pedidoId,requiereTransferencia}){
   if(!idValido(id)||typeof pedidoId!=='string'||!/^\d{1,12}$/.test(pedidoId)||typeof requiereTransferencia!=='boolean')
    throw error(400,'Faltan datos del pedido por cobrar');
   const snap=await ref('solicitudes',id).get(),p=snap.exists?snap.data():null;
   if(!dataOk(p)||p.id!==id||p.estado!=='aceptada'||p.pedido_interno!==pedidoId)
    throw error(409,'Primero confirma el pedido guardado en la bandeja de Romo');
   return {ok:true,branch:BRANCH,storeId:STORE,orderId:id,permitido:!requiereTransferencia,
    requiereConfirmacionManual:requiereTransferencia};
  },
  async publicarEstado(body){
   const {id,pedidoInterno}=body;
   if(!idValido(id)||typeof pedidoInterno!=='string'||! /^[1-9][0-9]{0,11}$/.test(pedidoInterno))
    throw error(400,'El pedido interno no es válido');
   const actual=estadoGuardadoRomo(body);
   return db.runTransaction(async tx=>{
    const doc=ref('solicitudes',id),p=await read(tx,doc);
    if(!dataOk(p)||p.id!==id||p.estado!=='aceptada'||p.pedido_interno!==pedidoInterno)
     throw error(409,'La aceptación guardada aún no coincide con el pedido de Romo');
    const previo=p.seguimiento_uki;
    const ok={ok:true,branch:BRANCH,storeId:STORE};
    if(previo?.revision>actual.revision)return {...ok,obsolete:true};
    if(previo?.revision===actual.revision){
     if(Object.keys(actual).some(k=>previo[k]!==actual[k]))
      throw error(409,'La revisión ya publicó otro estado para este pedido');
     return ok;
    }
    if(previo&&(previo.montoTransferencia!==actual.montoTransferencia||previo.pagado&&!actual.pagado||
       actual.estado==='Cancelado'))delete p.aviso_uki;
    if(previo&&(previo.modalidad!==actual.modalidad||actual.estado==='Cancelado'))delete p.flujo_uki;
    tx.set(doc,{...p,seguimiento_uki:actual});
    return ok;
   });
  },
  async cambiarFlujo({id,pedidoInterno,accion,valor,modalidad,revision,esperado}){
   if(!idValido(id)||typeof pedidoInterno!=='string'||! /^[1-9][0-9]{0,11}$/.test(pedidoInterno)||
      !Number.isSafeInteger(revision)||revision<1||!Number.isSafeInteger(esperado)||esperado<0)
    throw error(400,'Actualiza el pedido antes de avisar');
   const ahora=clock();
   return db.runTransaction(async tx=>{
    const destino=ref('solicitudes',id);
    const [p,link]=await Promise.all([read(tx,destino),read(tx,ref('seguimiento-enlaces',id))]);
    if(!dataOk(p)||p.id!==id||p.estado!=='aceptada'||p.pedido_interno!==pedidoInterno||
       link?.storeId!==STORE||link.branch!==BRANCH||link.orderId!==id||link.status!=='active'||link.revokedAt!=null||
       !Number.isSafeInteger(link.expiresAtSeconds)||link.expiresAtSeconds<=Math.floor(ahora/1000))
     throw error(409,'El pedido no está vinculado o su seguimiento ya no está vigente');
    const flujo=avanzarFlujoRomo(p,{accion,valor,modalidad,esperado,revision,ahora});
    if(p.flujo_uki!==flujo)tx.set(destino,{...p,flujo_uki:flujo});
    return {ok:true,branch:BRANCH,storeId:STORE,...vistaOperativaRomo({...p,flujo_uki:flujo})};
   });
  },
  async consultarCliente({token,action,bank}){
   if(!enlaces)throw error(503,'Seguimiento de Romo no configurado');
   const ahora=clock();
   return db.runTransaction(async tx=>{
    const enlace=await enlaces.verificar(tx,token,ahora);
    if(enlace.origen!=='firebase')throw error(403,'Enlace inválido o vencido');
    const doc=ref('solicitudes',enlace.id),p=await read(tx,doc);
    if(!dataOk(p)||p.id!==enlace.id)throw error(404,'Pedido no disponible');
    const vista=vistaClienteRomo(p,bank);
    if(!action)return vista;
    if(action.action==='calificar_pedido'){
     if(Object.keys(action).sort().join('|')!=='action|estrellas'||
        !Number.isInteger(action.estrellas)||action.estrellas<1||action.estrellas>5)
      throw error(400,'Selecciona entre 1 y 5 estrellas');
     if(vista.estadoPedido!=='entregada')throw error(409,'La valoración se habilita después de la entrega');
     if(vista.calificacion!==null)return vista;
     p.calificacion_uki=action.estrellas;
    }else if(action.action==='avisar_transferencia'){
     if(Object.keys(action).length!==1)throw error(400,'Aviso inválido');
     if(vista.estadoPago==='avisada'||vista.estadoPago==='confirmada')return vista;
     if(!vista.puedeAvisarTransferencia)throw error(409,'La transferencia todavía no está disponible para aviso');
     p.aviso_uki={monto:vista.montoTransferencia,fecha:iso(ahora)};
    }else throw error(403,'Las consultas se atienden por WhatsApp');
    tx.set(doc,p);
    return vistaClienteRomo(p,bank);
   },{readOnly:!action});
  }
 });
}
