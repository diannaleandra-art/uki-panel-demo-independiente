import {ROMO_FIREBASE_PROJECT} from './romo-firestore-rest.mjs';
import {randomUUID} from 'node:crypto';
import {totalesVentaRomo,totalesMediosRomoValidos,totalesComplementosRomo,totalesMovimientosRomo,extrasMovimientosRomo,deliveryParaRepartidorRomo} from '../public/romo-firebase/operacion.mjs';

const root='romo_operacion_v1/serena',branch='serena',storeId='romo:serena';
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const n=(v,min=0)=>Number.isSafeInteger(v)&&v>=min&&v<=100000000;
const texto=(v,len)=>typeof v==='string'?v.trim().slice(0,len):'';
const suma=(rows,k)=>rows.reduce((a,p)=>a+(p[k]||0),0);
const eq=(fieldPath,stringValue)=>({fieldFilter:{field:{fieldPath},op:'EQUAL',value:{stringValue}}});
const failure=m=>Object.assign(Error(m),{status:409});
const tipoMov=new Set(['gasto','app','delivery-manual','reparto-dia','reparto-anterior','propina-manual','retiro','chica-inicial','chica-gasto']);
const partida=root+'/configuracion/reparto';
const abrirBandeja='romo_bandeja_uki_v1/serena';
const leer=async(tx,ref)=>{const s=await tx.get(ref);return s.exists?s.data():null;};
const validarTexto=(v,m,multiline=false)=>typeof v==='string'&&v.length<=m&&!(multiline?/[^\P{Cc}\r\n\t]/u:/\p{Cc}/u).test(v);
const verificarTurno=t=>t?.marca==='romo'&&t.local===branch&&uuid.test(t.id||'')&&['abierto','cerrado'].includes(t.estado);
const filtroSolicitudes={from:[{collectionId:'solicitudes'}],where:eq('estado','pendiente'),limit:101,
 select:{fields:['id','store_id','branch','estado','codigo_pedido','cliente'].map(fieldPath=>({fieldPath}))}};
function verificarSolicitudes(rows){
 if(rows.length>100||rows.some(p=>!uuid.test(p.id||'')||p.store_id!==storeId||p.branch!==branch||p.estado!=='pendiente'))
  throw failure('No se pudo comprobar la bandeja pendiente de Romo.');
 return rows;
}
export function proyectarPlanReparto(t,cfg){
 const p=t.repartoPlan,c=cfg?.marca==='romo'&&cfg?.local===branch?cfg:null,herencia=t.estado==='abierto'?c:null;
 return {habitual:texto(p?.habitual??herencia?.habitual,80),repartidor:texto(p?.repartidor??herencia?.habitual,80),
  base:n(p?.base??herencia?.base)?(p?.base??herencia?.base):null,
  responsable:texto(p?.responsable,80),observaciones:texto(p?.observaciones,300)};
}
export async function guardarPlanCierreRomo({db,turnoId,revision,habitual,repartidor,base,responsable,observaciones,preparar,actor}={}){
 if(db?.projectId!==ROMO_FIREBASE_PROJECT)throw Object.assign(Error('Caja de Romo no autorizada.'),{status:503});
 if(!uuid.test(turnoId||'')||!n(revision,1)||!validarTexto(habitual,80)||!validarTexto(repartidor,80)||
    (base!==null&&!n(base))||!validarTexto(responsable,80)||!validarTexto(observaciones,300,true)||
    typeof preparar!=='boolean'||!/^[a-f0-9]{64}$/.test(actor||''))
  throw Object.assign(Error('Completa los datos de reparto y revisión de Romo.'),{status:400});
 const plan={habitual:habitual.trim(),repartidor:repartidor.trim(),base,responsable:responsable.trim(),observaciones:observaciones.trim()};
 if(preparar&&plan.responsable.length<2)throw Object.assign(Error('Escribe el nombre del responsable.'),{status:400});
 return db.runTransaction(async tx=>{
  const actual=db.doc(root+'/turnos/actual'),config=db.doc(partida);
  const t=await leer(tx,actual);
  if(!verificarTurno(t)||t.id!==turnoId||t.estado!=='abierto'||t.version!==revision)
   throw failure('El turno de Romo cambió. Actualiza el resumen antes de guardar o cerrar.');
  if(preparar&&verificarSolicitudes(await tx.query(abrirBandeja,filtroSolicitudes)).length)
   throw failure('Resuelve primero las solicitudes pendientes en Pedidos de Romo.');
  const opId=randomUUID(),nueva=t.version+1;
  tx.set(actual,{...t,repartoPlan:plan,version:nueva,ultimoEvento:opId});
  tx.set(config,{marca:'romo',local:branch,habitual:plan.habitual,base:plan.base});
  tx.set(db.doc(root+'/eventos/'+opId),{opId,turnoId,marca:'romo',local:branch,tipo:'plan-reparto',actor,fechaMs:Date.now()});
  return {ok:true,branch,storeId,turnoId,revision:nueva,reparto:plan};
 });
}

export async function consultarResumenDetalleRomo({db}={}){
 if(db?.projectId!==ROMO_FIREBASE_PROJECT)throw Object.assign(Error('Caja de Romo no autorizada.'),{status:503});
 return db.runTransaction(async tx=>{
  const snap=await tx.get(db.doc(root+'/turnos/actual')),t=snap.exists?snap.data():null;
  const contexto={ok:true,branch,storeId};
  if(!t)return {...contexto,resumen:null};
  if(!verificarTurno(t)||
     !/^\d{4}-\d{2}-\d{2}$/.test(t.fecha||'')||!n(t.base)||!n(t.ajustes,-100000000)||!n(t.porCobrar)||!n(t.porEntregar)||
     !totalesMediosRomoValidos(t.totales))
   throw failure('No se pudo comprobar el turno de Romo.');
  const campos=['id','marca','local','turnoId','cobroTurno','cobrado','entregado','cancelado','modalidad','envio','tarifaCartaConRecargo','detalleCobro',
   'folio','cartaCodigo','cliente','pagos','timbre','timbreMs','telefono'];
  const consulta=(campo)=>tx.query(root,{from:[{collectionId:'pedidos'}],where:eq(campo,t.id),limit:501,
   select:{fields:campos.map(fieldPath=>({fieldPath}))}});
  const [ordenes,cobradas,registros,pending,cfg]=await Promise.all([consulta('turnoId'),consulta('cobroTurno'),
   tx.query(root+'/turnos/'+t.id,{from:[{collectionId:'movimientos'}],limit:501,
    orderBy:[{field:{fieldPath:'fechaMs'},direction:'DESCENDING'}]}),
   ...(t.estado==='abierto'?[tx.query(abrirBandeja,filtroSolicitudes).then(verificarSolicitudes).catch(()=>null),
    leer(tx,db.doc(partida))]:[Promise.resolve([]),Promise.resolve(null)])]);
  const pedidosValidos=(arr,k)=>arr.every(p=>p.marca==='romo'&&p.local===branch&&p[k]===t.id&&uuid.test(p.id||'')&&
   typeof p.cancelado==='boolean'&&(p.modalidad!=='Delivery'||n(p.envio)&&n(p.detalleCobro?.externo?.envio??0)&&
    (p.detalleCobro?.externo?.envio??0)<=p.envio&&n(p.folio,1)));
  if([ordenes,cobradas,registros].some(rows=>rows.length>500)||!pedidosValidos(ordenes,'turnoId')||
     !pedidosValidos(cobradas,'cobroTurno')||registros.some(m=>m.marca!=='romo'||m.local!==branch||m.turnoId!==t.id||
       !uuid.test(m.id||'')||!tipoMov.has(m.tipo)||!n(m.monto)||!Number.isSafeInteger(m.fechaMs)))
   throw failure('No se pudo comprobar el detalle completo de Romo. No se muestran totales parciales.');
  const extra=extrasMovimientosRomo(t),g=totalesMovimientosRomo(t),c=totalesComplementosRomo(t);
  const movimientos=registros.map(m=>({id:m.id,tipo:m.tipo,monto:m.monto,medio:texto(m.medio,40),
   concepto:texto(m.concepto,120),responsable:texto(m.responsable,80),referencia:texto(m.referencia,75),
   fechaMs:m.fechaMs,reversado:m.reversado===true}));
  const manuales=movimientos.filter(m=>m.tipo==='delivery-manual'&&!m.reversado);
  const pedidos=ordenes.filter(p=>p.modalidad==='Delivery'&&!p.cancelado).sort((a,b)=>a.folio-b.folio)
   .map(p=>({folio:p.folio,carta:texto(p.cartaCodigo,60),cliente:texto(p.cliente,100),monto:deliveryParaRepartidorRomo(p),
    entregado:p.entregado===true,cobrado:p.cobrado===true,montoOtroLocal:p.cobrado===true?(p.detalleCobro?.externo?.envio??0):0,
    otroLocal:p.cobrado===true?texto(p.detalleCobro?.externo?.local,80):''}));
  if(suma(manuales,'monto')!==extra.deliveryManual||suma(movimientos.filter(m=>m.tipo==='gasto'&&!m.reversado),'monto')!==g.gastos)
   throw failure('El detalle de movimientos no coincide con el saldo del turno de Romo.');
  const pagados=cobradas.filter(p=>p.cobrado===true&&!p.cancelado);
  const referencia=p=>({folio:p.folio,carta:texto(p.cartaCodigo,60),cliente:texto(p.cliente,100)});
  const externos=pagados.filter(p=>p.detalleCobro?.externo).map(p=>({...referencia(p),local:texto(p.detalleCobro.externo.local,80),
   productos:p.detalleCobro.externo.productos??0,envio:p.detalleCobro.externo.envio??0}));
  const pagosDetalle=pagados.filter(p=>totalesMediosRomoValidos(p.pagos)).map(p=>({...referencia(p),medios:p.pagos}));
  const timbres=pagados.filter(p=>!(p.detalleCobro?.externo?.productos>0)&&String(p.telefono||'').replace(/\D/g,'').length>=8)
   .map(p=>({...referencia(p),enviado:p.timbre===true,fechaMs:Number.isSafeInteger(p.timbreMs)?p.timbreMs:null}));
  const cobrados=pagados.filter(p=>p.modalidad==='Delivery');
  const cobradoFuera=cobrados.reduce((a,p)=>a+(p.detalleCobro?.externo?.envio??0),0),cobradoEnRomo=suma(cobrados,'envio')-cobradoFuera;
  const medios=totalesVentaRomo(t),venta=Object.values(medios).reduce((a,b)=>a+b,0);
  if(cobradoEnRomo>venta)throw failure('Los envíos cobrados no coinciden con las ventas del turno.');
  const pedidosMonto=suma(pedidos,'monto'),manualesMonto=extra.deliveryManual,pagoRepartidor=g.repartidorDia+g.repartidorAnterior;
  return {...contexto,resumen:{id:t.id,version:t.version,fecha:t.fecha,estado:t.estado,medios,venta,ventaSinDelivery:venta-cobradoEnRomo,
   reparto:proyectarPlanReparto(t,cfg),auditoria:{externos,pagosDetalle,timbres},
   pedidosPendientes:ordenes.filter(p=>!p.cancelado&&p.cobrado!==true).map(referencia),
   solicitudes:pending?.map(p=>({carta:texto(p.codigo_pedido,60),cliente:texto(p.cliente,100)}))??null,
   ...(t.estado==='cerrado'&&Number.isSafeInteger(t.contado)&&Number.isSafeInteger(t.diferencia)?
    {confirmado:{contado:t.contado,diferencia:t.diferencia,cerradoMs:t.cerradoMs}}:{}),
   registrados:ordenes.filter(p=>!p.cancelado).length,pagados:pagados.length,porCobrar:t.porCobrar,porEntregar:t.porEntregar,
   efectivoEsperado:t.base+medios.Efectivo+t.ajustes,final:venta-g.gastos-pagoRepartidor,
   gastos:g,complementos:c,extra,movimientos,delivery:{pedidos,manuales,pedidosMonto,manualesMonto,
    total:pedidosMonto+manualesMonto,cobradoEnRomo,cobradoFuera,pagoRepartidor}}};
 },{readOnly:true});
}
