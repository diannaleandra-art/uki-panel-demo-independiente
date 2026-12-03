import {ROMO_FIREBASE_PROJECT} from './romo-firestore-rest.mjs';
import {proyectarPlanReparto} from './romo-resumen-turno-detalle.mjs';
import {MEDIOS,saldoMedioRomo,totalesMediosRomoValidos,totalesComplementosRomo,totalesMovimientosRomo,extrasMovimientosRomo} from '../public/romo-firebase/operacion.mjs';
const storeId='romo:serena',branch='serena',padre='romo_operacion_v1/serena';
const dia=v=>{
 if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(v))return NaN;
 const t=Date.parse(v+'T00:00:00Z');
 return Number.isFinite(t)&&new Date(t).toISOString().slice(0,10)===v?t:NaN;
};
const money=(v,min=0,max=1000000000)=>Number.isSafeInteger(v)&&v>=min&&v<=max;
const error=(status,m)=>Object.assign(Error(m),{status});
export async function consultarReporteRomo({db,desde,hasta,incluirIdentidad=false}={}){
 if(db?.projectId!==ROMO_FIREBASE_PROJECT)throw error(503,'Caja de Romo no autorizada.');
 const d=dia(desde),h=dia(hasta);
 if(!Number.isFinite(d)||!Number.isFinite(h)||h<d||h-d>(incluirIdentidad?31:30)*86400000)
  throw error(400,'Selecciona un período válido.');
 const rango=(op,stringValue)=>({fieldFilter:{field:{fieldPath:'fecha'},op,value:{stringValue}}});
 return db.runTransaction(async tx=>{
  const docs=await tx.query(padre,{from:[{collectionId:'cierres'}],
   where:{compositeFilter:{op:'AND',filters:[rango('GREATER_THAN_OR_EQUAL',desde),rango('LESS_THAN_OR_EQUAL',hasta)]}},
   orderBy:[{field:{fieldPath:'fecha'},direction:'ASCENDING'}],limit:501});
  if(docs.length>500)throw error(409,'Hay demasiados cierres para este rango. Selecciona un período menor.');
  const vistos=new Set();
  const cierres=docs.map(c=>{
   if(!c||typeof c.id!=='string'||vistos.has(c.id)||c.marca!=='romo'||c.local!==branch||c.estado!=='cerrado'||
      !Number.isFinite(dia(c.fecha))||c.fecha<desde||c.fecha>hasta||
      !money(c.emitidos)||!money(c.porCobrar)||!money(c.contado)||!money(c.esperado,-1000000000)||!money(c.base)||
      !money(c.ajustes,-1000000000)||!Number.isSafeInteger(c.cerradoMs)||c.cerradoMs<1||c.cerradoMs>8640000000000000||!totalesMediosRomoValidos(c.totales)||
      c.contado-c.esperado!==c.diferencia||c.base+saldoMedioRomo(c.totales,'Efectivo')+c.ajustes!==c.esperado)
    throw error(409,'Un cierre no coincide. No se muestran totales parciales.');
   vistos.add(c.id);
   let complementosCobro,desgloseMovimientos,extra;
   try{complementosCobro=totalesComplementosRomo(c);desgloseMovimientos=totalesMovimientosRomo(c);extra=extrasMovimientosRomo(c);}
   catch{throw error(409,'No se pudieron comprobar los importes separados de este cierre.');}
   if(incluirIdentidad&&(!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(c.id)||
      !Number.isSafeInteger(c.abiertoMs)||c.abiertoMs<1000000000000||c.abiertoMs>c.cerradoMs||
      !Number.isSafeInteger(c.version)||c.version<1))
    throw error(409,'No se pudo confirmar la identidad del cierre.');
   return {fecha:c.fecha,registrados:c.emitidos,porCobrar:c.porCobrar,contado:c.contado,esperado:c.esperado,
    diferencia:c.diferencia,medios:Object.fromEntries(MEDIOS.map(m=>[m,saldoMedioRomo(c.totales,m)])),complementosCobro,desgloseMovimientos,
    ...(c.movimientosExtra?{movimientosExtra:extra}:{}),...(c.repartoPlan?{reparto:proyectarPlanReparto(c,null)}:{}),
    cerradoMs:c.cerradoMs,...(/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(c.id)?{id:c.id}:{}),
    ...(incluirIdentidad?{abiertoMs:c.abiertoMs,version:c.version}:{})};
  });
  return {ok:true,storeId,branch,desde,hasta,cierres};
 },{readOnly:true});
}
