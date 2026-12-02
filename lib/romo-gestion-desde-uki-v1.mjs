import {crearOperacionRomo,MEDIOS,saldoMedioRomo,totalesMediosRomoValidos} from '../public/romo-firebase/operacion.mjs';
import {ROMO_FIREBASE_PROJECT} from './romo-firestore-rest.mjs';
import {avanzarFlujoRomo,estadoGuardadoRomo,vistaOperativaRomo} from './romo-bandeja-uki-estado.mjs';

const storeId='romo:serena',branch='serena';
const caja='romo_operacion_v1/serena/',solicitudes='romo_bandeja_uki_v1/serena/solicitudes/';
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const fail=(status,message)=>Object.assign(Error(message),{status});
const valor=async(tx,doc)=>{const snap=await tx.get(doc);return snap.exists?snap.data():null;};
const medios={Efectivo:'efectivo',Transferencia:'transferencia','Débito':'debito','Crédito':'credito',
 Edenred:'edenred',Junaeb:'junaeb',Otro:'otro'};
export async function consultarResumenCierreRomo({db}={}){
 if(db?.projectId!==ROMO_FIREBASE_PROJECT)throw fail(503,'Caja de Romo no autorizada.');
 const doc=await db.doc(caja+'turnos/actual').get(),t=doc.exists?doc.data():null;
 const int=(n,min=0)=>Number.isSafeInteger(n)&&n>=min&&n<=100000000;
 if(t?.marca!=='romo'||t.local!==branch||!['abierto','cerrado'].includes(t.estado)||
    !/^\d{4}-\d{2}-\d{2}$/.test(t.fecha||'')||!int(t.base)||!int(t.ajustes,-100000000)||
    !int(t.emitidos)||!int(t.porCobrar)||!int(t.porEntregar)||!totalesMediosRomoValidos(t.totales))
  return null;
 const totales=Object.fromEntries(MEDIOS.map(m=>[m,saldoMedioRomo(t.totales,m)]));
 return {fecha:t.fecha,estado:t.estado,base:t.base,totales,ajustes:t.ajustes,registrados:t.emitidos,
  porCobrar:t.porCobrar,porEntregar:t.porEntregar,efectivoEsperado:t.base+totales.Efectivo+t.ajustes};
}
const guardado=(p,pedido,revision)=>estadoGuardadoRomo({
 revision,generacion:p.seguimiento_uki.generacion,total:pedido.total,modalidad:pedido.modalidad.toLowerCase(),
 pagos:MEDIOS.flatMap(m=>pedido.pagos?.[m]>0?[{medio:medios[m],monto:pedido.pagos[m]}]:[]),
 montoOtroLocal:0,propinaTransferencia:0,pagado:pedido.cobrado===true,
 transferenciaVerificada:pedido.transferenciaRevisada===true,
 estado:pedido.cancelado?'Cancelado':pedido.entregado?'Entregado':'Pendiente'});
function validar(p,pedido,id){
 if(p?.store_id!==storeId||p.branch!==branch||p.id!==id||p.estado!=='aceptada'||
    p.pedido_id_caja_romo!==id||p.pedido_interno!==String(pedido?.folio)||
    pedido?.id!==id||pedido.local!==branch||pedido.marca!=='romo'||pedido.cartaSolicitudId!==id||
    pedido.turnoId!==p.turno_caja_romo||p.seguimiento_uki?.total!==pedido.total)
  throw fail(409,'No se confirmó el vínculo con el pedido original de Romo.');
}
function informe(p,pedido){
 return {ok:true,storeId,branch,id:p.id,folio:pedido.folio,codigo:p.codigo_pedido,cliente:pedido.cliente,
  telefono:pedido.telefono,mensaje:p.mensaje,total:pedido.total,modalidad:pedido.modalidad,
  cobrado:pedido.cobrado===true,entregado:pedido.entregado===true,cancelado:pedido.cancelado===true,
  timbre:pedido.timbre===true,seguimiento:vistaOperativaRomo(p),
  medioDeclarado:['edenred','junaeb'].includes(p.pago_declarado)?p.pago_declarado:null};
}

export function crearGestionRomoDesdeUki({db,clock=Date.now}={}){
 if(db?.projectId!==ROMO_FIREBASE_PROJECT)throw fail(503,'No se confirmó la caja de Romo.');
 const refs=(id,actor)=>{
  if(!uuid.test(id||'')||!/^[a-f0-9]{64}$/.test(actor||''))throw fail(400,'Sesión o pedido no válidos.');
  return [db.doc(solicitudes+id),db.doc(caja+'pedidos/'+id)];
 };
 return Object.freeze({
  consultar({id,actor}){
   const [original,venta]=refs(id,actor);
   return db.runTransaction(async tx=>{
    const [p,pedido]=await Promise.all([valor(tx,original),valor(tx,venta)]);
    validar(p,pedido,id);return informe(p,pedido);
   },{readOnly:true});
  },
  seguir({id,actor,accion,valor:opcion,revision,version}){
   const [original,venta]=refs(id,actor);
   const enlace=db.doc('romo_bandeja_uki_v1/serena/seguimiento-enlaces/'+id),ahora=clock();
   return db.runTransaction(async tx=>{
    const [p,pedido,link]=await Promise.all([valor(tx,original),valor(tx,venta),valor(tx,enlace)]);
    validar(p,pedido,id);
    if(link?.storeId!==storeId||link.branch!==branch||link.orderId!==id||link.status!=='active'||
       link.revokedAt!=null||!Number.isSafeInteger(link.expiresAtSeconds)||link.expiresAtSeconds<=Math.floor(ahora/1000))
     throw fail(409,'El enlace de seguimiento ya no está vigente.');
    const flujo=avanzarFlujoRomo(p,{accion,valor:opcion,modalidad:p.seguimiento_uki.modalidad,
     revision,esperado:version,ahora});
    const actualizado={...p,flujo_uki:flujo};
    if(p.flujo_uki!==flujo)tx.set(original,actualizado);
    return informe(actualizado,pedido);
   });
  },
  async cambiar({id,actor,accion,opId,partes,transferenciaRevisada,motivo}){
   const [original,venta]=refs(id,actor);
   if(!['timbre','cobrar','entregar','cancelar'].includes(accion)||!uuid.test(opId||''))
    throw fail(400,'Acción de Romo inválida.');
   if(accion==='cobrar'&&(!Array.isArray(partes)||partes.length<1||partes.length>MEDIOS.length||
     partes.some(x=>!x||Object.keys(x).sort().join('|')!=='medio|monto'||!MEDIOS.includes(x.medio)||
      !Number.isSafeInteger(x.monto)||x.monto<1||x.monto>3000000)||typeof transferenciaRevisada!=='boolean'))
    throw fail(400,'Revisa los medios de pago de Romo.');
   let resultado;
   const ops=crearOperacionRomo({now:clock,actor:{uid:actor,rol:'equipo'},db:{atomic:fn=>db.runTransaction(async tx=>{
    const [p,anterior]=await Promise.all([valor(tx,original),valor(tx,venta)]);
    validar(p,anterior,id);
    if(accion==='entregar'&&!anterior.cobrado)throw fail(409,'Confirma el pago antes de marcar entregado.');
    const writes=new Map();
    let pedido;
    try{pedido=await fn({get:path=>valor(tx,db.doc(caja+path)),set:(path,data)=>writes.set(path,data)});}
    catch(e){if(e?.code)throw e;throw fail(409,e.message);}
    const turno=writes.get('turnos/actual');
    let actual=p;
    if(turno&&accion!=='timbre'){
     actual={...p,seguimiento_uki:guardado(p,pedido,turno.version),actualizado_en:new Date(clock()).toISOString()};
     tx.set(original,actual);
    }
    for(const [path,data] of writes)tx.set(db.doc(caja+path),data);
    resultado=informe(actual,pedido);
    return pedido;
   })}});
   await ops[accion]({id,opId,partes,transferenciaRevisada,motivo});
   return resultado;
  }
 });
}
