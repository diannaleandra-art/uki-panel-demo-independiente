import {crearMovimientosRomo} from './romo-movimientos-desde-uki-v1.mjs';
import {consultarReporteRomo} from './romo-reportes-desde-uki-v1.mjs';

const basicos=['Efectivo','Transferencia','Débito','Crédito','Edenred','Junaeb','Otro'];
const apps=['Uber Eats','PedidosYa','Rappi','Otros'];
const suma=valores=>valores.reduce((a,b)=>a+b,0);

export function proyectarCierreFirebase(c){
 const turno_ref=c.fecha+'@'+c.abiertoMs;
 const medios=Object.fromEntries([...basicos.map(k=>[k,c.medios[k]||0]),
  ...apps.map(k=>[k,c.movimientosExtra?.apps[k]||0])]);
 const m=c.desgloseMovimientos;
 return {source_key:'romo:serena|'+turno_ref+'|'+c.id,turno_ref,fecha_operativa:c.fecha,
  fuente:'firebase',turno_id:c.id,revision_firebase:c.version,cerrado_ms:c.cerradoMs,
  estado_contable:'pendiente_incorporacion',venta_total:suma(Object.values(medios)),pedidos:c.registrados,
  gastos_cierre:m.gastos,delivery_por_pagar:m.repartidorDia+m.repartidorAnterior,propinas:c.complementosCobro.propinas,
  retiros:m.retiros,efectivo_esperado:c.esperado,efectivo_contado:c.contado,diferencia_efectivo:c.diferencia,medios,
  ...(c.movimientosExtra?{movimientos_extra:c.movimientosExtra}:{}),...(c.reparto?{reparto:c.reparto}:{})};
}

export async function consultarCajaRomoDueños({db,desde,hasta}){
 const [actual,periodo]=await Promise.allSettled([crearMovimientosRomo({db}).consultar({incluirResumen:true}),
  consultarReporteRomo({db,desde,hasta,incluirIdentidad:true})]);
 const turn=actual.status==='fulfilled'?actual.value:null;
 let cierres=null;
 if(periodo.status==='fulfilled'&&periodo.value.cierres.length<100){
  cierres=periodo.value.cierres.map(proyectarCierreFirebase);
 }
 const caja=turn?.caja;
 const medios=caja?Object.fromEntries([...basicos.map(k=>[k,caja.totales[k]??0]),
  ...apps.map(k=>[k,caja.movimientosExtra.apps[k]??0])]):null;
 return {cierres,turnoDisponible:!!turn,turno:caja?{...caja,medios,venta:suma(Object.values(medios)),
  movimientos:turn.movimientos,limitado:turn.limitado}:null};
}
