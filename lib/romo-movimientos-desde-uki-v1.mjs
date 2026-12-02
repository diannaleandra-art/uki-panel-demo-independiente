import {ROMO_FIREBASE_PROJECT} from './romo-firestore-rest.mjs';
import {totalesMovimientosRomo,totalesMediosRomoValidos} from '../public/romo-firebase/operacion.mjs';

const raiz='romo_operacion_v1/serena',branch='serena',storeId='romo:serena',marca='romo';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const actorOk=a=>/^[0-9a-f]{64}$/.test(a||'');
const medios=['Efectivo','Transferencia','Débito','Crédito','Otro'];
const clases={gasto:'gastos',retiro:'retiros','reparto-dia':'repartidorDia','reparto-anterior':'repartidorAnterior'};
const fail=(status,message)=>Object.assign(Error(message),{status});
const valido=(n,min=0,max=100000000)=>Number.isSafeInteger(n)&&n>=min&&n<=max;
const clave=(s,max)=>typeof s==='string'&&s.trim().length>=2&&s.length<=max&&!/[\x00-\x1f\x7f]/.test(s);
const esTurno=(t,id)=>t?.marca===marca&&t.local===branch&&uuid.test(t.id||'')&&(id===undefined||id===t.id);
function efectivo(t){
 if(!totalesMediosRomoValidos(t.totales)||!valido(t.base)||!valido(t.ajustes,-100000000))
  throw fail(409,'No se pudo confirmar el efectivo de la caja de Romo.');
 const saldo=t.base+t.totales.Efectivo+t.ajustes;
 if(!valido(saldo))throw fail(409,'El efectivo de Romo no coincide.');
 return saldo;
}
function desglose(t){
 try{return totalesMovimientosRomo(t);}catch(e){throw fail(409,e.message);}
}
const sinActor=({id,tipo,monto,medio,concepto,responsable,fechaMs,reversado,razonReversa,anuladoPor})=>
 ({id,tipo,monto,medio,concepto,responsable,fechaMs,reversado:reversado===true,...(reversado?{razonReversa,anuladoPor}:{})});
const response=d=>({ok:true,branch,storeId,...d});
export function crearMovimientosRomo({db,now=Date.now}={}){
 if(db?.projectId!==ROMO_FIREBASE_PROJECT)throw fail(503,'Caja de Romo no autorizada.');
 const actual=db.doc(raiz+'/turnos/actual');
 const evento=id=>db.doc(raiz+'/eventos/'+id);
 const turnoPath=id=>raiz+'/turnos/'+id;
 const movimiento=(id,op)=>db.doc(turnoPath(id)+'/movimientos/'+op);
 const leer=async(tx,ref)=>{const snap=await tx.get(ref);return snap.exists?snap.data():null;};
 const canon=x=>JSON.stringify(x);
 function exigirAbierto(t,id){
  if(!esTurno(t,id)||t.estado!=='abierto'||!valido(t.version,1))
   throw fail(409,'La caja de Romo cambió o cerró. Actualiza antes de registrar.');
 }
 function afectar(t,d,signo,opId){
  const importe=d.medio==='Efectivo'?d.monto:0,delta=-signo*importe;
  const k=clases[d.tipo];
  if(!k||!valido(t.version+1,1)||!valido(t.ajustes+delta,-100000000)||!valido(efectivo(t)+delta))
   throw fail(409,'El movimiento no cuadra con el efectivo de la caja de Romo.');
  const agregado={...desglose(t)};
  agregado[k]+=signo*d.monto;
  if(k!=='retiros')agregado[k+'Efectivo']+=signo*importe;
  try{totalesMovimientosRomo({desgloseMovimientos:agregado});}
  catch(e){throw fail(409,e.message);}
  return {delta,turno:{...t,version:t.version+1,ultimoEvento:opId,ajustes:t.ajustes+delta,desgloseMovimientos:agregado}};
 }
 return Object.freeze({
  async consultar(){
   return db.runTransaction(async tx=>{
    const t=await leer(tx,actual);
    if(!t)return response({caja:null,movimientos:[],limitado:false});
    if(!esTurno(t)||!['abierto','cerrado'].includes(t.estado))throw fail(409,'No se pudo comprobar la caja de Romo.');
    const rows=await tx.query(turnoPath(t.id),{from:[{collectionId:'movimientos'}],
     orderBy:[{field:{fieldPath:'fechaMs'},direction:'DESCENDING'}],limit:31});
    if(rows.some(x=>x.marca!==marca||x.local!==branch||x.turnoId!==t.id||!uuid.test(x.id||'')))
     throw fail(409,'Una referencia de movimientos no coincide con la caja de Romo.');
    return response({caja:{id:t.id,estado:t.estado,fecha:t.fecha,efectivoEsperado:efectivo(t),desgloseMovimientos:desglose(t)},
     movimientos:rows.slice(0,30).map(sinActor),limitado:rows.length>30});
   },{readOnly:true});
  },
  async registrar({turnoId,opId,tipo,monto,medio,concepto,responsable,confirmado,actor}){
   if(!actorOk(actor))throw fail(403,'Sesión de Romo inválida.');
   if(![turnoId,opId].every(v=>uuid.test(v||''))||!Object.hasOwn(clases,tipo)||!valido(monto,1,3000000)||!medios.includes(medio)||
      tipo==='retiro'&&medio!=='Efectivo'||!clave(concepto,120)||responsable!==''&&!clave(responsable,80)||confirmado!==true)
    throw fail(400,'Confirma el movimiento e indica importe, medio y concepto.');
   const d={tipo,monto,medio,concepto:concepto.trim(),responsable:responsable.trim()};
   return db.runTransaction(async tx=>{
    const ref=movimiento(turnoId,opId),rEvento=evento(opId);
    const [t,m,prev,trabajador]=await Promise.all([leer(tx,actual),leer(tx,ref),leer(tx,rEvento),
     leer(tx,db.doc(raiz+'/turnos_trabajador/'+turnoId))]);
    if(m||prev){
     if(m?.id===opId&&prev?.tipo==='movimiento-panel'&&prev.turnoId===turnoId&&prev.actor===actor&&prev.firma===canon(d))
      return response({id:opId,repetido:true});
     throw fail(409,'La referencia pertenece a otro movimiento.');
    }
    exigirAbierto(t,turnoId);
    const fechaMs=now(),a=afectar(t,d,1,opId);
    const nombreTurno=trabajador?.marca===marca&&trabajador.local===branch&&trabajador.turnoId===turnoId&&
     clave(trabajador.activo?.nombre,60)?'Turno de '+trabajador.activo.nombre:'';
    const registro={id:opId,...d,responsable:d.responsable||nombreTurno||'Sesión autorizada',marca,local:branch,turnoId,actor,fechaMs,reversado:false};
    tx.set(ref,registro);
    tx.set(rEvento,{opId,turnoId,pedidoId:null,tipo:'movimiento-panel',clase:tipo,marca,local:branch,actor,fechaMs,
     firma:canon(d),delta:a.delta,monto:d.monto,medio:d.medio,concepto:d.concepto,responsable:registro.responsable});
    tx.set(actual,a.turno);
    return response({id:opId});
   });
  },
  async reversar({turnoId,opId,id,razon,responsable,actor,rectificador}){
   if(!actorOk(actor)||rectificador!==true)throw fail(403,'La corrección requiere la cuenta de administración.');
   if(![turnoId,opId,id].every(v=>uuid.test(v||''))||!clave(razon,120)||!clave(responsable,80))
    throw fail(400,'Indica quién corrige el registro y por qué.');
   const motivo=razon.trim(),nombre=responsable.trim();
   return db.runTransaction(async tx=>{
    const ref=movimiento(turnoId,id),rEvento=evento(opId);
    const [t,m,prev]=await Promise.all([leer(tx,actual),leer(tx,ref),leer(tx,rEvento)]);
    if(prev){
     if(prev.actor===actor&&prev.tipo==='reversa-movimiento'&&prev.turnoId===turnoId&&prev.movimientoId===id&&
      prev.razon===motivo&&prev.responsable===nombre)return response({id,repetido:true});
     throw fail(409,'La referencia pertenece a otra corrección.');
    }
    exigirAbierto(t,turnoId);
    if(!m||m.id!==id||m.turnoId!==turnoId||m.marca!==marca||m.local!==branch||m.reversado||
       !Object.hasOwn(clases,m.tipo)||!valido(m.monto,1,3000000)||!medios.includes(m.medio))
     throw fail(409,'No se puede corregir este movimiento. Revisa su estado.');
    const fechaMs=now(),a=afectar(t,m,-1,opId);
    tx.set(ref,{...m,reversado:true,razonReversa:motivo,anuladoPor:nombre,fechaReversaMs:fechaMs});
    tx.set(rEvento,{opId,turnoId,pedidoId:null,movimientoId:id,tipo:'reversa-movimiento',marca,local:branch,actor,fechaMs,
     razon:motivo,responsable:nombre,delta:a.delta,monto:m.monto,medio:m.medio});
    tx.set(actual,a.turno);
    return response({id});
   });
  }
 });
}
