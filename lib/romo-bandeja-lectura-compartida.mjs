// This cache stays inside the authenticated Romo server, never in the browser or CDN.
// It may only serve a complete read, after checking both Firestore version markers.
export function crearLecturaCompartidaRomo({leerRevision,leerCompleta,clock=Date.now,ttlMs=180000}){
 let copia,inFlight;
 return async()=>{
  if(inFlight)return inFlight;
  inFlight=(async()=>{
   const revision=await leerRevision();
   if(revision&&copia?.revision===revision&&clock()<copia.vence)return copia.datos;
   const datos=await leerCompleta();
   // The initial revision was read before the queries. If data changed meanwhile,
   // the next request will observe the new revision and repeat the full read.
   copia=revision&&datos.turnoCompleto===true&&datos.manualDisponible===true&&
    datos.cierre?.deliverys!=null?{revision,datos,vence:clock()+ttlMs}:null;
   return datos;
  })().finally(()=>{inFlight=null;});
  return inFlight;
 };
}
