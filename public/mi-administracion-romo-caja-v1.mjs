import {validarCierreRomo} from './uki-duenos-romo-cierres-conciliados-qa.mjs?v=20261203-firebase';

const money=n=>Number.isSafeInteger(n)&&n>=0&&n<=1000000000;
const formas={
  gasto:'Gastos',app:'Apps','delivery-manual':'Delivery manual','reparto-dia':'Pago repartidor',
  'reparto-anterior':'Pago repartidor','propina-manual':'Propinas',retiro:'Retiros','chica-inicial':'Caja chica','chica-gasto':'Caja chica'
};
const dias=x=>typeof x==='string'&&/^\d{4}-\d\d-\d\d$/.test(x);
function validarTurno(t){
 if(t===null)return;
 if(!t||!['abierto','cerrado'].includes(t.estado)||!dias(t.fecha)||
    !['venta','base','registrados','porCobrar','porEntregar'].every(k=>money(t[k]))||!Number.isSafeInteger(t.efectivoEsperado)||
    !t.medios||!Object.values(t.medios).every(money)||Object.values(t.medios).reduce((a,b)=>a+b,0)!==t.venta||
    !Array.isArray(t.movimientos)||t.movimientos.length>30||
    t.movimientos.some(m=>!m||!Object.hasOwn(formas,m.tipo)||!money(m.monto)||!Number.isSafeInteger(m.fechaMs)||
     typeof m.concepto!=='string'||typeof m.medio!=='string'||typeof m.responsable!=='string'))
  throw Error('No se pudo verificar la caja del turno.');
}
export function integrarLecturaRomo(info,desde,hasta){
 if(info?.ok!==true||info.storeId!=='romo:serena'||info.soloLectura!==true||info.incluidoEnContabilidad!==false||info.vista!=='actual-v1')
  throw Error('La consulta privada de Romo no está disponible.');
 function fuente(lista,firebase){
  if(!Array.isArray(lista)||lista.length>=100)return null;
  const refs=new Set();
  for(const c of lista){
   validarCierreRomo(c);
   if((c.fuente==='firebase')!==firebase||c.fecha_operativa<desde||c.fecha_operativa>hasta||refs.has(c.source_key))
    throw Error('Hay un cierre fuera del período o repetido.');
   refs.add(c.source_key);
  }
  return lista;
 }
 const activas=fuente(info.firebase?.cierres,true),archivo=fuente(info.archivo,false);
 const diasConfirmados=new Set((activas??[]).map(c=>c.fecha_operativa));
 const archivoSeparado=(archivo??[]).filter(c=>!activas||diasConfirmados.has(c.fecha_operativa));
 let cierres=activas?[...activas,...(archivo??[]).filter(c=>!diasConfirmados.has(c.fecha_operativa))]:[];
 const rangoCompleto=cierres.length<100;
 if(!rangoCompleto)cierres=[];
 cierres.sort((a,b)=>b.turno_ref.localeCompare(a.turno_ref));
 const turnoDisponible=info.firebase?.turnoDisponible===true;
 const turno=turnoDisponible?info.firebase.turno:null;
 if(turnoDisponible)validarTurno(turno);
 return {cierres,archivoSeparado,turno,turnoDisponible,periodoDisponible:activas!==null&&rangoCompleto,
  archivoDisponible:archivo!==null,limite:rangoCompleto===false};
}
function item(doc,label,detail){
 const el=doc.createElement('div'),title=doc.createElement('strong'),p=doc.createElement('p');
 el.className='owner-business-item';p.className='hint';
 title.textContent=label;p.textContent=detail;el.append(title,p);
 return el;
}
export function pintarCajaRomoDueños(host,t,fmt){
 host.replaceChildren();
 if(!t)return;
 const doc=host.ownerDocument;
 host.append(item(doc,'Venta registrada · '+fmt(t.venta),'Jornada '+t.fecha+' · '+(t.estado==='abierto'?'Abierta':'Cerrada')+
  ' · '+t.registrados+' pedidos · '+t.porCobrar+' por cobrar · '+t.porEntregar+' por entregar'));
 host.append(item(doc,'Efectivo esperado · '+fmt(t.efectivoEsperado),
  'Base '+fmt(t.base)+' · '+Object.entries(t.medios).filter(([,m])=>m!==0).map(([k,m])=>k+' '+fmt(m)).join(' · ')));
 const m=t.desgloseMovimientos??{},x=t.movimientosExtra??{},c=t.complementosCobro??{};
 const desglose=[
  ['Gastos',fmt(m.gastos??0),'En efectivo '+fmt(m.gastosEfectivo??0)],
  ['Apps',fmt(Object.values(x.apps??{}).reduce((a,b)=>a+b,0)),Object.entries(x.apps??{}).map(([k,m])=>k+' '+fmt(m)).join(' · ')],
  ['Delivery manual',fmt(x.deliveryManual??0),'No es una venta ni un pago al repartidor.'],
  ['Pago repartidor',fmt((m.repartidorDia??0)+(m.repartidorAnterior??0)),'Del día '+fmt(m.repartidorDia??0)+' · Saldos '+fmt(m.repartidorAnterior??0)],
  ['Propinas',fmt(c.propinas??0),'En efectivo '+fmt(c.propinasEfectivo??0)+' · Se contabilizan aparte.'],
  ['Retiros',fmt(m.retiros??0),'Retiros de este turno, no del efectivo acumulado.'],
  ['Caja chica',x.chicaInicial==null?'Sin base':fmt(x.chicaInicial-x.chicaGastos),'Gastos del fondo '+fmt(x.chicaGastos??0)]
 ];
 for(const [nombre,total,nota] of desglose){
  const details=doc.createElement('details'),summary=doc.createElement('summary'),p=doc.createElement('p');
  details.className='owner-hint-collapsible';summary.textContent=nombre+' · '+total;p.className='hint';p.textContent=nota;
  details.append(summary,p);
  const datos=t.movimientos.filter(m=>formas[m.tipo]===nombre);
  for(const m of datos){
   const fecha=new Intl.DateTimeFormat('es-CL',{timeZone:'America/Santiago',dateStyle:'short',timeStyle:'short'}).format(m.fechaMs);
   details.append(item(doc,fmt(m.monto)+' · '+m.medio+(m.reversado?' · Corregido':''),
    [m.concepto,m.referencia,m.responsable,fecha,m.razonReversa].filter(Boolean).join(' · ')));
  }
  if(!datos.length)details.append(item(doc,'Sin registros recientes en esta sección','Los totales provienen de la caja del turno.'));
  host.append(details);
 }
}
