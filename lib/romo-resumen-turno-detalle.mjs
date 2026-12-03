import {ROMO_FIREBASE_PROJECT} from './romo-firestore-rest.mjs';
import {totalesVentaRomo,totalesMediosRomoValidos,totalesComplementosRomo,totalesMovimientosRomo,extrasMovimientosRomo} from '../public/romo-firebase/operacion.mjs';

const root='romo_operacion_v1/serena',branch='serena',storeId='romo:serena';
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const n=(v,min=0)=>Number.isSafeInteger(v)&&v>=min&&v<=100000000;
const texto=(v,len)=>typeof v==='string'?v.trim().slice(0,len):'';
const suma=(rows,k)=>rows.reduce((a,p)=>a+(p[k]||0),0);
const eq=(fieldPath,stringValue)=>({fieldFilter:{field:{fieldPath},op:'EQUAL',value:{stringValue}}});
const failure=m=>Object.assign(Error(m),{status:409});
const tipoMov=new Set(['gasto','app','delivery-manual','reparto-dia','reparto-anterior','propina-manual','retiro','chica-inicial','chica-gasto']);

export async function consultarResumenDetalleRomo({db}={}){
 if(db?.projectId!==ROMO_FIREBASE_PROJECT)throw Object.assign(Error('Caja de Romo no autorizada.'),{status:503});
 return db.runTransaction(async tx=>{
  const snap=await tx.get(db.doc(root+'/turnos/actual')),t=snap.exists?snap.data():null;
  const contexto={ok:true,branch,storeId};
  if(!t)return {...contexto,resumen:null};
  if(t.marca!=='romo'||t.local!==branch||!uuid.test(t.id||'')||!['abierto','cerrado'].includes(t.estado)||
     !/^\d{4}-\d{2}-\d{2}$/.test(t.fecha||'')||!n(t.base)||!n(t.ajustes,-100000000)||!n(t.porCobrar)||!n(t.porEntregar)||
     !totalesMediosRomoValidos(t.totales))
   throw failure('No se pudo comprobar el turno de Romo.');
  const campos=['id','marca','local','turnoId','cobroTurno','cobrado','entregado','cancelado','modalidad','envio','detalleCobro',
   'folio','cartaCodigo','cliente'];
  const consulta=(campo)=>tx.query(root,{from:[{collectionId:'pedidos'}],where:eq(campo,t.id),limit:501,
   select:{fields:campos.map(fieldPath=>({fieldPath}))}});
  const [ordenes,cobradas,registros]=await Promise.all([consulta('turnoId'),consulta('cobroTurno'),
   tx.query(root+'/turnos/'+t.id,{from:[{collectionId:'movimientos'}],limit:501,
    orderBy:[{field:{fieldPath:'fechaMs'},direction:'DESCENDING'}]})]);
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
   .map(p=>({folio:p.folio,carta:texto(p.cartaCodigo,60),cliente:texto(p.cliente,100),monto:p.envio,
    entregado:p.entregado===true,cobrado:p.cobrado===true,montoOtroLocal:p.cobrado===true?(p.detalleCobro?.externo?.envio??0):0,
    otroLocal:p.cobrado===true?texto(p.detalleCobro?.externo?.local,80):''}));
  if(suma(manuales,'monto')!==extra.deliveryManual||suma(movimientos.filter(m=>m.tipo==='gasto'&&!m.reversado),'monto')!==g.gastos)
   throw failure('El detalle de movimientos no coincide con el saldo del turno de Romo.');
  const pagados=cobradas.filter(p=>p.cobrado===true&&!p.cancelado);
  const cobrados=pagados.filter(p=>p.modalidad==='Delivery');
  const cobradoFuera=cobrados.reduce((a,p)=>a+(p.detalleCobro?.externo?.envio??0),0),cobradoEnRomo=suma(cobrados,'envio')-cobradoFuera;
  const medios=totalesVentaRomo(t),venta=Object.values(medios).reduce((a,b)=>a+b,0);
  if(cobradoEnRomo>venta)throw failure('Los envíos cobrados no coinciden con las ventas del turno.');
  const pedidosMonto=suma(pedidos,'monto'),manualesMonto=extra.deliveryManual,pagoRepartidor=g.repartidorDia+g.repartidorAnterior;
  return {...contexto,resumen:{id:t.id,fecha:t.fecha,estado:t.estado,medios,venta,ventaSinDelivery:venta-cobradoEnRomo,
   registrados:ordenes.filter(p=>!p.cancelado).length,pagados:pagados.length,porCobrar:t.porCobrar,porEntregar:t.porEntregar,
   efectivoEsperado:t.base+medios.Efectivo+t.ajustes,final:venta-g.gastos-pagoRepartidor,
   gastos:g,complementos:c,extra,movimientos,delivery:{pedidos,manuales,pedidosMonto,manualesMonto,
    total:pedidosMonto+manualesMonto,cobradoEnRomo,cobradoFuera,pagoRepartidor}}};
 },{readOnly:true});
}
