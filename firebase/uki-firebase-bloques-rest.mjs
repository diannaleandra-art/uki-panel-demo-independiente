// Misma base, mismos permisos Firebase Auth y mismos documentos inmutables.
// Las escrituras REST no quedan encoladas en el SDK tras cancelar la solicitud.
// Una petición abortada podría haberse aplicado: nunca publica el manifiesto.
export function crearSubidaBloquesRest({auth,projectId,fetchImpl=globalThis.fetch,timeoutMs=25000}){
 if(!/^[a-z0-9-]+$/.test(projectId)||typeof fetchImpl!=='function')throw Error('Configuración de respaldo inválida');
 const database='projects/'+projectId+'/databases/(default)';
 const error=(code,msg)=>Object.assign(new Error(msg),{name:'ErrorSnapshotUki',code});
 return async ({uid,branch,generacion,registros})=>{
  if(!['regimiento','la-serena'].includes(branch)||! /^[a-f0-9]{32}$/.test(generacion)||!Array.isArray(registros)||!registros.length||registros.length>8)throw error('FORMATO','Lote cifrado inválido.');
  const user=auth.currentUser;
  if(user?.uid!==uid)throw error('LOGIN','La sesión Google cambió.');
  const writes=registros.map(r=>{
   if(r.branch!==branch||r.generacion!==generacion||!Number.isSafeInteger(r.indice)||r.indice<0||r.formato!=='uki-cloud-chunk-v1'||typeof r.paquete!=='string'||r.paquete.length>350000)throw error('FORMATO','Bloque cifrado inválido.');
   const name=database+'/documents/uki_operacion_v1/'+branch+'/bloques/'+generacion+'_'+String(r.indice).padStart(4,'0');
   return {update:{name,fields:{branch:{stringValue:branch},generacion:{stringValue:generacion},indice:{integerValue:String(r.indice)},formato:{stringValue:r.formato},paquete:{stringValue:r.paquete}}}};
  });
  const abort=new AbortController();
  let timer;
  const limite=new Promise((_,reject)=>{timer=setTimeout(()=>{abort.abort();reject(error('PENDIENTE','Firebase no respondió a la subida cifrada. La revisión anterior se conserva.'));},timeoutMs);});
  try{
   const peticion=(async()=>{
    const token=await user.getIdToken();
    if(abort.signal.aborted||auth.currentUser?.uid!==uid)throw error('LOGIN','La sesión cambió antes de enviar.');
    const response=await fetchImpl('https://firestore.googleapis.com/v1/'+database+'/documents:commit',{
     method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({writes}),signal:abort.signal
    });
    const body=await response.json().catch(()=>null);
    if(response.status===429||body?.error?.status==='RESOURCE_EXHAUSTED')throw error('resource-exhausted','Firebase indica un límite de servicio. No se seguirá reintentando automáticamente.');
    if(response.status===401||body?.error?.status==='UNAUTHENTICATED')throw error('unauthenticated','Firebase requiere comprobar la sesión Google.');
    if(response.status===403||body?.error?.status==='PERMISSION_DENIED')throw error('permission-denied','Firebase rechazó el respaldo por permisos.');
    if(!response.ok)throw error(response.status>=500?'unavailable':'RESPALDO_RECHAZADO','Firebase rechazó la subida cifrada (HTTP '+response.status+').');
    if(!body?.commitTime||body?.writeResults?.length!==writes.length)throw error('PENDIENTE','Firebase no confirmó todos los bloques del respaldo.');
   })();
   await Promise.race([peticion,limite]);
  }catch(e){
   if(e?.name==='ErrorSnapshotUki')throw e;
   throw error('PENDIENTE','No se confirmó la subida cifrada por conexión. La revisión anterior se conserva.');
  }finally{clearTimeout(timer);abort.abort();}
 };
}
