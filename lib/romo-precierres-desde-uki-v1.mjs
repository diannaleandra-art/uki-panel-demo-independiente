import {ROMO_FIREBASE_PROJECT} from './romo-firestore-rest.mjs';
import {MEDIOS,APPS_ROMO,extrasMovimientosRomo,totalesVentaRomo,totalesMediosRomoValidos,totalesComplementosRomo,totalesMovimientosRomo,CAMPOS_MOVIMIENTOS,fechaChile,limpioMedios,deliveryParaRepartidorRomo} from '../public/romo-firebase/operacion.mjs';

const padre='romo_operacion_v1/serena',branch='serena',storeId='romo:serena';
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const error=(status,m)=>Object.assign(Error(m),{status});
const monto=(n)=>Number.isSafeInteger(n)&&n>=0&&n<=100000000;
const version=n=>Number.isSafeInteger(n)&&n>=1;
const texto=(t,min,max)=>typeof t==='string'&&t.trim().length>=min&&t.length<=max&&!/[\u0000-\u0009\u000b-\u001f\u007f]/.test(t);
const camposComplementos=['propinas','propinasEfectivo','otroLocal'];
const idActor=/^[a-f0-9]{64}$/;
function foto(t){
 if(t?.marca!=='romo'||t.local!==branch||!uuid.test(t.id||'')||!version(t.version)||
  !['abierto','cerrado'].includes(t.estado)||!/^\d{4}-\d\d-\d\d$/.test(t.fecha||'')||
  !monto(t.base)||!monto(t.emitidos)||!monto(t.porCobrar)||!Number.isSafeInteger(t.ajustes)||
  !totalesMediosRomoValidos(t.totales))throw error(409,'No se pudo comprobar la caja de Romo.');
 const medios=totalesVentaRomo(t),efectivoEsperado=t.base+medios.Efectivo+t.ajustes;
 if(!monto(efectivoEsperado))throw error(409,'El efectivo de Romo no coincide.');
 return {medios,efectivoEsperado,registrados:t.emitidos,porCobrar:t.porCobrar,...totalesComplementosRomo(t),...totalesMovimientosRomo(t)};
}
function neto(base,fin){
 const medios=Object.fromEntries([...MEDIOS,...APPS_ROMO].map(m=>[m,(fin.medios[m]||0)-(base.medios[m]||0)]));
 const cambio=k=>Number.isSafeInteger(base[k])&&Number.isSafeInteger(fin[k])?fin[k]-base[k]:null;
 return {medios,venta:Object.values(medios).reduce((a,b)=>a+b,0),registrados:fin.registrados-base.registrados,
  pagados:cambio('pagados'),delivery:cambio('delivery'),
  variacionEfectivo:fin.efectivoEsperado-base.efectivoEsperado,
  ...Object.fromEntries(camposComplementos.map(k=>[k,fin[k]-base[k]])),
  desgloseMovimientos:Object.fromEntries(CAMPOS_MOVIMIENTOS.map(k=>[k,cambio(k)]))};
}
async function actividad(tx,t){
 const campos=['marca','local','cobroTurno','cobrado','cancelado','envio','modalidad','tarifaCartaConRecargo'];
 const pedidos=await tx.query(padre,{from:[{collectionId:'pedidos'}],select:{fields:campos.map(fieldPath=>({fieldPath}))},
  where:{fieldFilter:{field:{fieldPath:'cobroTurno'},op:'EQUAL',value:{stringValue:t.id}}},limit:1001});
 if(pedidos.length>1000)return {pagados:null,delivery:null};
 const activos=pedidos.filter(p=>p.marca==='romo'&&p.local===branch&&p.cobroTurno===t.id&&p.cobrado===true&&p.cancelado!==true);
 return {pagados:activos.length,delivery:activos.every(p=>monto(p.envio))?activos.reduce((s,p)=>s+deliveryParaRepartidorRomo(p),extrasMovimientosRomo(t).deliveryManual):null};
}
const publico=x=>x?{id:x.id,nombre:x.nombre,inicioMs:x.inicioMs,fecha:x.fecha}:null;
const propios=(x,t)=>x?.marca==='romo'&&x.local===branch&&x.turnoId===t.id;
const verRecibo=x=>({...publico(x),finMs:x.finMs,efectivoContado:x.efectivoContado,efectivoEsperado:x.efectivoEsperado,
 diferencia:x.diferencia,totales:x.totales,observaciones:x.observaciones});
export function crearPrecierresRomo({db,now=Date.now}={}){
 if(db?.projectId!==ROMO_FIREBASE_PROJECT)throw error(503,'Caja de Romo no autorizada.');
 const ref=(col,id)=>db.doc(padre+'/'+col+'/'+id), actual=ref('turnos','actual');
 async function read(tx,r){const d=await tx.get(r);return d.exists?d.data():null;}
 return Object.freeze({
  async compartir({opId,nombre,inicioMs,actor}){
   if(!idActor.test(actor||''))throw error(403,'Sesión de La Serena no autorizada.');
   const ahora=now();
   if(!uuid.test(opId||'')||!texto(nombre,2,60)||nombre.includes('\n')||
      !Number.isSafeInteger(inicioMs)||inicioMs<ahora-36*3600000||inicioMs>ahora+5*60000)
    throw error(400,'No se pudo confirmar el inicio del turno compartido de La Serena.');
   const limpio=nombre.trim().replace(/\s+/g,' ');
   return db.runTransaction(async tx=>{
    const marca=ref('turnos_compartidos',opId);
    const [t,prev]=await Promise.all([read(tx,actual),read(tx,marca)]);
    if(t)foto(t);
    if(prev){
     if(prev.marca!=='romo'||prev.local!==branch||prev.nombre!==limpio||prev.inicioMs!==inicioMs)
      throw error(409,'El turno compartido cambió. Actualiza el panel.');
     return {ok:true,branch,storeId,id:opId,cajaId:prev.turnoId,abierta:t?.id===prev.turnoId&&t.estado==='abierto'};
    }
    if(t?.estado==='cerrado'&&(!Number.isSafeInteger(t.cerradoMs)||t.cerradoMs>=inicioMs))
     throw error(409,'Romo ya cerró durante este turno. El cierre sigue en Historial.');
    const nueva=t?.estado!=='abierto',cajaId=nueva?opId:t.id;
    const anchor=ref('turnos_trabajador',cajaId);
    const [a,evento]=await Promise.all([read(tx,anchor),nueva?read(tx,ref('eventos',cajaId)):null]);
    if(a&&!propios(a,{id:cajaId})||nueva&&(a||evento))throw error(409,'No se pudo comprobar la referencia de la caja de Romo.');
    const anterior=a?.activo;
    if(anterior?.compartidoId&&(anterior.inicioCompartidoMs??anterior.inicioMs)>=inicioMs)
     throw error(409,'Ya está activo un turno más reciente en Romo. Actualiza el panel.');
    const caja=nueva?{modelo:1,marca:'romo',local:branch,id:cajaId,fecha:fechaChile(ahora),abiertoMs:ahora,
     abiertoPor:actor,estado:'abierto',base:0,numero:0,emitidos:0,porCobrar:0,porEntregar:0,
     totales:limpioMedios(),ajustes:0,version:1,ultimoEvento:cajaId}:t;
    const mismo=anterior&&!anterior.compartidoId&&anterior.nombre?.trim().toLocaleLowerCase('es-CL')===limpio.toLocaleLowerCase('es-CL');
    const reservado=anterior&&!mismo?ref('turnos_relevados',anterior.id):null;
    if(reservado&&await read(tx,reservado))throw error(409,'No se pudo comprobar el turno anterior de Romo.');
    const base=mismo?anterior.base:{...foto(caja),...(nueva?{pagados:0,delivery:0}:await actividad(tx,caja))};
    const activo=mismo?{...anterior,compartidoId:opId,inicioCompartidoMs:inicioMs}:
     {id:opId,nombre:limpio,inicioMs,fecha:caja.fecha,actor,base,compartidoId:opId};
    if(nueva){
     tx.set(actual,caja);
     tx.set(ref('eventos',cajaId),{opId:cajaId,turnoId:cajaId,pedidoId:null,tipo:'abrir',actor,fechaMs:ahora,marca:'romo',local:branch,origen:'turno-compartido-uki'});
    }
    // Conservar el inicio anterior sin generar un precierre ni registrar un conteo ficticio.
    if(reservado)tx.set(reservado,{...a,relevadoMs:ahora,porTurno:opId});
    tx.set(anchor,{marca:'romo',local:branch,turnoId:cajaId,activo});
    tx.set(marca,{marca:'romo',local:branch,turnoId:cajaId,nombre:limpio,inicioMs,actor});
    return {ok:true,branch,storeId,id:opId,cajaId,abierta:true};
   });
  },
  async consultar(){
   return db.runTransaction(async tx=>{
    const t=await read(tx,actual);
    const historial=await tx.query(padre,{from:[{collectionId:'precierres'}],orderBy:[{field:{fieldPath:'finMs'},direction:'DESCENDING'}],limit:31});
    const registros=historial.filter(p=>p?.marca==='romo'&&p.local===branch).slice(0,30).map(verRecibo);
    if(!t)return {ok:true,branch,storeId,caja:null,activo:null,registros};
    const fin=foto(t), guardado=t.estado==='abierto'?await read(tx,ref('turnos_trabajador',t.id)):null;
    if(guardado&&!propios(guardado,t))throw error(409,'No se pudo comprobar el turno de trabajador de Romo.');
    return {ok:true,branch,storeId,caja:{id:t.id,version:t.version,estado:t.estado,fecha:t.fecha,
     efectivoEsperado:fin.efectivoEsperado},activo:publico(guardado?.activo),registros};
   },{readOnly:true});
  },
  async iniciar({turnoId,opId,nombre,actor}){
   if(!idActor.test(actor||''))throw error(403,'Sesión de Romo inválida.');
   if(!uuid.test(turnoId||'')||!uuid.test(opId||'')||!texto(nombre,2,60)||nombre.includes('\n'))throw error(400,'Indica el nombre del trabajador.');
   const limpio=nombre.trim().replace(/\s+/g,' ');
   return db.runTransaction(async tx=>{
    const anchor=ref('turnos_trabajador',turnoId),marca=ref('precierres_inicio',opId);
    const [t,a,prev]=await Promise.all([read(tx,actual),read(tx,anchor),read(tx,marca)]);
    if(prev){
     if(prev.actor!==actor||prev.turnoId!==turnoId||prev.nombre!==limpio)throw error(409,'La referencia pertenece a otro inicio de turno.');
     return {ok:true,branch,storeId,id:opId,repetido:true};
    }
    if(t?.id!==turnoId||t.estado!=='abierto')throw error(409,'La caja de Romo cambió o ya cerró. Actualiza antes de iniciar.');
    if(a&&!propios(a,t))throw error(409,'No se pudo comprobar el turno de trabajador de Romo.');
    if(a?.activo)throw error(409,'Primero guarda el precierre del trabajador que está activo.');
    const base={...foto(t),...await actividad(tx,t)};
    const inicioMs=now();
    if(!version(inicioMs))throw error(409,'No se pudo comprobar el horario del turno.');
    const activo={id:opId,nombre:limpio,inicioMs,fecha:t.fecha,actor,base};
    tx.set(anchor,{marca:'romo',local:branch,turnoId,activo});
    tx.set(marca,{marca:'romo',local:branch,turnoId,nombre:limpio,actor,inicioMs});
    return {ok:true,branch,storeId,id:opId};
   });
  },
  async guardar({turnoId,opId,activoId,revision,contado,observaciones,actor}){
   if(!idActor.test(actor||''))throw error(403,'Sesión de Romo inválida.');
   if(![turnoId,opId,activoId].every(v=>uuid.test(v||''))||!version(revision)||!monto(contado)||
    !texto(observaciones,0,300))throw error(400,'Revisa el conteo de efectivo y las observaciones.');
   const nota=observaciones.trim();
   return db.runTransaction(async tx=>{
    const anchor=ref('turnos_trabajador',turnoId),final=ref('precierres',activoId);
    const [t,a,prev]=await Promise.all([read(tx,actual),read(tx,anchor),read(tx,final)]);
    if(prev){
     if(prev.opId!==opId||prev.turnoId!==turnoId||prev.actorFinal!==actor||prev.revision!==revision||
      prev.efectivoContado!==contado||prev.observaciones!==nota)throw error(409,'Este turno del trabajador ya tiene precierre. Consulta el historial.');
     return {ok:true,branch,storeId,id:activoId,repetido:true};
    }
    if(t?.id!==turnoId||t.estado!=='abierto'||t.version!==revision)
     throw error(409,'La caja cambió después del conteo. Actualiza y vuelve a contar antes de guardar.');
    if(!propios(a,t)||a.activo?.id!==activoId)throw error(409,'El turno del trabajador cambió. Actualiza.');
    const fin={...foto(t),...await actividad(tx,t)},f=a.activo,finMs=now();
    if(!Number.isSafeInteger(finMs)||finMs<f.inicioMs)throw error(409,'No se pudo confirmar el horario del precierre.');
    const recibo={marca:'romo',local:branch,turnoId,opId,revision,...publico(f),actorInicio:f.actor,actorFinal:actor,finMs,
     efectivoContado:contado,efectivoEsperado:fin.efectivoEsperado,diferencia:contado-fin.efectivoEsperado,
     totales:neto(f.base,fin),observaciones:nota};
    tx.set(final,recibo);tx.set(anchor,{...a,activo:null});
    return {ok:true,branch,storeId,id:activoId};
   });
  }
 });
}
