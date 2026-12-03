import {ROMO_FIREBASE_PROJECT} from './romo-firestore-rest.mjs';
import {totalesMovimientosRomo,totalesMediosRomoValidos,extrasMovimientosRomo,APPS_ROMO,totalesComplementosRomo} from '../public/romo-firebase/operacion.mjs';

const raiz='romo_operacion_v1/serena',branch='serena',storeId='romo:serena',marca='romo';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const actorOk=a=>/^[0-9a-f]{64}$/.test(a||'');
const medios=['Efectivo','Transferencia','Débito','Crédito','Otro'];
const clases={gasto:'gastos',retiro:'retiros','reparto-dia':'repartidorDia','reparto-anterior':'repartidorAnterior'};
const absolutos=new Set(['app','chica-inicial']);
const adicionales=new Set(['app','delivery-manual','propina-manual','chica-inicial','chica-gasto']);
const tipoOk=t=>Object.hasOwn(clases,t)||adicionales.has(t);
const medioOk=(t,m)=>t==='app'?APPS_ROMO.includes(m):
 ['retiro','chica-inicial','chica-gasto'].includes(t)?m==='Efectivo':medios.includes(m);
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
const sinActor=({id,tipo,monto,medio,concepto,responsable,fechaMs,reversado,razonReversa,anuladoPor,referencia})=>
 ({id,tipo,monto,medio,concepto,responsable,fechaMs,reversado:reversado===true,...(referencia?{referencia}:{}),...(reversado?{razonReversa,anuladoPor}:{})});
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
  const importe=d.medio==='Efectivo'?d.monto:0;
  if(!valido(t.version+1,1))throw fail(409,'La caja de Romo cambió.');
  if(adicionales.has(d.tipo)){
   const turno={...t,version:t.version+1,ultimoEvento:opId};
   try{
    if(d.tipo==='propina-manual'){
     const c=totalesComplementosRomo(t);
     turno.complementosCobro=totalesComplementosRomo({complementosCobro:{...c,propinas:c.propinas+signo*d.monto,
      propinasEfectivo:c.propinasEfectivo+signo*importe}});
    }else{
     const x=extrasMovimientosRomo(t),extra={...x,apps:{...x.apps}};
     if(d.tipo==='app')extra.apps[d.medio]=d.monto;
     if(d.tipo==='delivery-manual')extra.deliveryManual+=signo*d.monto;
     if(d.tipo==='chica-inicial')extra.chicaInicial=d.monto;
     if(d.tipo==='chica-gasto')extra.chicaGastos+=signo*d.monto;
     turno.movimientosExtra=extrasMovimientosRomo({movimientosExtra:extra});
    }
   }catch{throw fail(409,d.tipo.startsWith('chica-')?'Revisa el saldo de caja chica. La base no puede ser menor que sus gastos.':'El movimiento no cuadra con los importes del turno.');}
   return {delta:0,turno};
  }
  const delta=-signo*importe;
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
  async consultar({incluirResumen=false}={}){
   return db.runTransaction(async tx=>{
    const t=await leer(tx,actual);
    if(!t)return response({caja:null,movimientos:[],limitado:false});
    if(!esTurno(t)||!['abierto','cerrado'].includes(t.estado))throw fail(409,'No se pudo comprobar la caja de Romo.');
    const rows=await tx.query(turnoPath(t.id),{from:[{collectionId:'movimientos'}],
     orderBy:[{field:{fieldPath:'fechaMs'},direction:'DESCENDING'}],limit:31});
    if(rows.some(x=>x.marca!==marca||x.local!==branch||x.turnoId!==t.id||!uuid.test(x.id||'')))
     throw fail(409,'Una referencia de movimientos no coincide con la caja de Romo.');
    return response({caja:{id:t.id,estado:t.estado,fecha:t.fecha,efectivoEsperado:efectivo(t),desgloseMovimientos:desglose(t),
     movimientosExtra:extrasMovimientosRomo(t),complementosCobro:totalesComplementosRomo(t),
     ...(incluirResumen?{base:t.base,totales:t.totales,registrados:t.emitidos,porCobrar:t.porCobrar,porEntregar:t.porEntregar}: {})},
     movimientos:rows.slice(0,30).map(sinActor),limitado:rows.length>30});
   },{readOnly:true});
  },
  async registrar({turnoId,opId,tipo,monto,medio,concepto,responsable,referencia,confirmado,actor}){
   if(!actorOk(actor))throw fail(403,'Sesión de Romo inválida.');
   if(![turnoId,opId].every(v=>uuid.test(v||''))||!tipoOk(tipo)||!valido(monto,absolutos.has(tipo)?0:1,tipo==='propina-manual'?1000000:3000000)||!medioOk(tipo,medio)||
      !clave(concepto,120)||responsable!==''&&!clave(responsable,80)||confirmado!==true||
      (tipo==='propina-manual'?!clave(referencia,75):referencia!==undefined))
    throw fail(400,'Confirma el movimiento e indica importe, medio y concepto.');
   const d={tipo,monto,medio,concepto:concepto.trim(),responsable:responsable.trim(),...(referencia?{referencia:referencia.trim()}:{})};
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
    let pedido=null;
    if(tipo==='propina-manual'){
     const ref=d.referencia.replace(/^(?:carta|pedido\s+interno|interno|turno)\s*#?\s*/i,'').replace(/^#/,'').trim();
     const carta=/^carta\b/i.test(d.referencia),interno=/^(?:pedido\s+interno|interno|turno)\b/i.test(d.referencia);
     const folio=/^\d{1,12}$/.test(ref)?Number(ref):null;
     const rows=await tx.query(raiz,{from:[{collectionId:'pedidos'}],limit:1001,where:{fieldFilter:{
      field:{fieldPath:'turnoId'},op:'EQUAL',value:{stringValue:turnoId}}}});
     const matches=rows.filter(p=>p.marca===marca&&p.local===branch&&p.turnoId===turnoId&&
      ((!carta&&p.folio===folio)||(!interno&&p.cartaCodigo===ref)));
     if(rows.length>1000||matches.length!==1)throw fail(409,'Identifica un pedido único del turno de Romo con «Carta» o «Interno».');
     pedido=matches[0];
     if(!uuid.test(pedido.id||'')||pedido.cobrado!==true||pedido.cancelado||pedido.detalleCobro?.propina||pedido.propinaManualMovimiento)
      throw fail(409,'El pedido no está pagado o ya tiene una propina. Revisa su ficha.');
    }
    const fechaMs=now(),a=afectar(t,d,1,opId);
    const nombreTurno=trabajador?.marca===marca&&trabajador.local===branch&&trabajador.turnoId===turnoId&&
     clave(trabajador.activo?.nombre,60)?'Turno de '+trabajador.activo.nombre:'';
    const registro={id:opId,...d,responsable:d.responsable||nombreTurno||'Sesión autorizada',marca,local:branch,turnoId,actor,fechaMs,reversado:false,
     ...(pedido?{pedidoId:pedido.id}:{})};
    if(pedido)tx.set(db.doc(raiz+'/pedidos/'+pedido.id),{...pedido,propinaManualMovimiento:opId});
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
      !tipoOk(m.tipo)||absolutos.has(m.tipo)||!valido(m.monto,1,3000000)||!medioOk(m.tipo,m.medio))
     throw fail(409,'No se puede corregir este movimiento. Revisa su estado.');
    const fechaMs=now(),a=afectar(t,m,-1,opId);
    if(m.tipo==='propina-manual'){
     if(!uuid.test(m.pedidoId||''))throw fail(409,'No se pudo confirmar el pedido de la propina.');
     const pRef=db.doc(raiz+'/pedidos/'+m.pedidoId),p=await leer(tx,pRef);
     if(p?.propinaManualMovimiento!==id||p.marca!==marca||p.local!==branch||p.turnoId!==turnoId)
      throw fail(409,'La propina no coincide con el pedido de Romo.');
     const {propinaManualMovimiento,...resto}=p;tx.set(pRef,resto);
    }
    tx.set(ref,{...m,reversado:true,razonReversa:motivo,anuladoPor:nombre,fechaReversaMs:fechaMs});
    tx.set(rEvento,{opId,turnoId,pedidoId:null,movimientoId:id,tipo:'reversa-movimiento',marca,local:branch,actor,fechaMs,
     razon:motivo,responsable:nombre,delta:a.delta,monto:m.monto,medio:m.medio});
    tx.set(actual,a.turno);
    return response({id});
   });
  }
 });
}
