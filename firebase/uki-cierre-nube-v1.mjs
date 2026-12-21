import {attachClosure} from './uki-navidad-caja-persistente-v1.mjs';
export const idCierre=(suc,dia,corte)=>['cierre-v1',suc,dia,corte].join('|');
export const buscaCierre=(estado,id)=>(estado?.cierres||[]).find(c=>c.operacionCierreId===id);
export const errorRevision=()=>Object.assign(Error('La caja cambió antes de confirmar el cierre.'),{code:'CIERRE_REVISION'});
export const errorBandeja=()=>Object.assign(Error('Hay solicitudes distintas a las revisadas. Revisa la caja y la bandeja antes de cerrar.'),{code:'CIERRE_BANDEJA'});
export function validarBandejaCierre(solicitudes,reconocidas){
 const porId=new Map((reconocidas||[]).map(r=>[r.solicitudId,r]));
 for(const s of solicitudes){
  const anterior=porId.get(s.id),actual=s.pedidoRespaldado;
  if(!anterior||!actual||anterior.pedidoId!==actual.pedidoId||anterior.estado!==actual.estado)throw errorBandeja();
 }
}
export async function confirmarCierre({intento,leer,guardar,revisar,vigente}){
 const activo=()=>{if(!vigente())throw Object.assign(Error('La sesión cambió.'),{code:'CIERRE_SESION'});};
 activo();
 const actual=await leer();
 activo();
 const previo=buscaCierre(actual.estado,intento.id);
 if(previo)return {remoto:actual,cierre:previo,otroEquipo:previo.fechaMs!==intento.fechaMs};
 if(actual.revision!==intento.revision)throw errorRevision();
 await revisar(actual.estado);
 activo();
 // Cierre y anexo de Navidad: una sola escritura CAS, sin cambiar el flujo ordinario.
 const propuesta=intento.navidadV1?attachClosure({
  original:actual.estado,proposal:intento.propuesta,turn:intento.navidadV1.turn,
  closeId:intento.id,countedCash:intento.navidadV1.countedCash
 }):intento.propuesta;
 await guardar(intento.revision,propuesta);
 activo();
 const remoto=await leer();
 activo();
 const cierre=buscaCierre(remoto.estado,intento.id);
 if(!cierre)throw Object.assign(Error('La nube aún no devuelve el cierre.'),{code:'CIERRE_EN_ESPERA'});
 return {remoto,cierre,otroEquipo:cierre.fechaMs!==intento.fechaMs};
}
export const esConflictoCierre=error=>['CIERRE_REVISION','CIERRE_BANDEJA'].includes(error?.code);
export const demoraCierre=intento=>Math.min(60000,1400*(2**Math.min(intento,6)));
