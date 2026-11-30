/* Enviar únicamente el resumen de una revisión ya confirmada. No afecta el guardado del local. */
(()=>{
 'use strict';
 const api='https://uki-sushi-inventario.vercel.app/api/inventario-ventas-live';
 const stores=new Map([['Uki Regimiento Arica','uki:arica'],['Uki La Serena','uki:serena'],['Romo’s Sushi La Serena','romo:serena']]);
 const sent=new Map(),pending=new Map(),busy=new Set();
 async function drain(store){
  if(busy.has(store))return;
  busy.add(store);
  try{
   while(pending.has(store)){
    const job=pending.get(store);
    try{
     const token=await window.ukiInventarioToken?.();
     if(!token)throw Error('Sin sesión de Google');
     if(pending.get(store)!==job)continue;
     const res=await fetch(api,{method:'POST',cache:'no-store',credentials:'omit',signal:AbortSignal.timeout(10000),
      headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(job.payload)});
     if(res.ok&&(await res.json()).ok===true){
      sent.set(store,job.payload.revision);
     }else{
      if(![400,403,404].includes(res.status))throw Error('Resumen no confirmado');
     }
     if(pending.get(store)===job)pending.delete(store);
    }catch{
     if(pending.get(store)!==job)continue;
     if(job.retried)pending.delete(store);
     else{job.retried=true;setTimeout(()=>{if(pending.get(store)===job)void drain(store);},5500);}
     return;
    }
   }
  }finally{busy.delete(store);}
 }
 window.ukiEnviarResumenTurnoLive=async(state,suc,revision)=>{
  try{
   const store=stores.get(suc);
   if(!store||state?.suc!==suc||!Number.isSafeInteger(revision)||revision<=0||
    revision<=(sent.get(store)||0)||revision<=(pending.get(store)?.payload.revision||0))return;
   const summary=window.ukiProyectarTurnoConfirmado?.(state);
   if(!summary)return;
   const {fecha_operativa,en_curso,por_cobrar,cobrado}=summary;
   pending.set(store,{payload:{kind:'resumen_turno_v1',store,revision,fecha_operativa,en_curso,por_cobrar,cobrado},retried:false});
   await drain(store);
  }catch{/* El panel de trabajadores sigue aun si el tablero de dueños no responde. */}
 };
})();
