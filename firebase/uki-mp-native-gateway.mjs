// Existing native claim API + new server-verified receipt reader.
// No public payment declaration can call this gateway; all actions are
// authenticated staff requests to an explicitly configured endpoint.
export function createReceiptGateway({endpoint,token,change,inspect,fetcher=fetch}){
 if(typeof token!=='function'||typeof change!=='function'||typeof inspect!=='function')throw Error('Controles de caja no disponibles');
 const url=new URL(endpoint);if(url.protocol!=='https:'||url.username||url.password)throw Error('Endpoint inválido');
 async function request(action,body){
  const auth=await token();if(!auth)throw Error('Sesión de caja no disponible');
  const r=await fetcher(url.href,{method:'POST',redirect:'error',cache:'no-store',credentials:'omit',headers:{Authorization:'Bearer '+auth,'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify({action,...body}),signal:AbortSignal.timeout(15000)});
  const j=await r.json().catch(()=>null);if(!r.ok||j?.ok!==true)throw Error(j?.error||'Recibo pendiente de confirmación');return j;
 }
 return {
  heartbeat:async (branch,revision,generacion)=>request('heartbeat',{branch,revision,generacion}),
  list:async (branch,omit=[]) => (await request('list',{branch,omit})).ids,
  notices:async (branch,omit=[]) => (await request('list',{branch,omit})).notices,
  readVerified:async args=>(await request('read',args)).job,
  reserve:async({branch,id,claimToken})=>{
   const fase=await change(id,'prevalidar','',{claimToken},branch);
   if(fase?.id!==id||!['en_revision','reservada'].includes(fase.estado))throw Error('Solicitud no disponible');
   if(fase.estado==='reservada')return fase;
   return change(id,'reservar','',{claimToken,desdeRevision:true,intento:claimToken},branch);
  },
  link:({branch,id,claimToken,pedidoId})=>change(id,'aceptada','',{claimToken,pedidoId},branch),
  proof:args=>request('proof',args),
  ack:async args=>{
   const remote=await inspect(args.store);
   if(remote?.revision!==args.revision||! /^[a-f0-9]{32}$/.test(remote.generacion||''))throw Error('La revisión del pedido cambió; vuelve a comprobar.');
   return request('ack',{...args,generacion:remote.generacion});
  }
 }
}
