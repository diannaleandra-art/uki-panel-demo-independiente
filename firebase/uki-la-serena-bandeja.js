(function(){
 'use strict';
 if(window.UkiContextoSerena?.enabled!==true)return;
 const origin='https://romos-sushi-panel.vercel.app';
 const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
 const tok=/^[a-zA-Z0-9-]{1,70}$/;
 let reading=false;
 const post=(type,request,value)=>window.parent.postMessage({type,request,...value},origin);
 async function leer(){
  if(S.suc!=='Uki La Serena'||window.ukiCancelacionNubeLista?.()!==true)return {state:'conectar'};
  if(reading||ukiCartaRemotas.busy)return {state:'actualizando'};
  reading=true;
  try{
   await ukiCartaRemotasActualizar(true);
   if(S.suc!=='Uki La Serena'||window.ukiCancelacionNubeLista?.()!==true)return {state:'conectar'};
   if(ukiCartaRemotas.branch!=='serena'||!ukiCartaRemotas.used||
      String(ukiCartaRemotas.status).startsWith('Recepción de carta no disponible'))return {state:'error'};
   const rows=ukiCartaRemotasSucursal().filter(r=>r&&r.branch==='serena'&&r.estado==='pendiente'&&
     !ukiCartaSolicitudYaRegistrada(r)&&uuid.test(String(r.id))).slice(0,100)
    .map(r=>({id:String(r.id),folio:String(r.codigo_pedido||'').slice(0,42),
     ts:Date.parse(String(r.creado_en||''))||0,reservado:r.en_reserva===true}));
   return {state:'ok',rows};
  }catch{return {state:'error'};}
  finally{reading=false;}
 }
 window.addEventListener('message',async e=>{
  if(e.origin!==origin||e.source!==window.parent||!e.data||!tok.test(e.data.request||''))return;
  const {type,request,id}=e.data;
  if(type==='ls-v1:leer'){post('ls-v1:estado',request,await leer());return;}
  if(type!=='ls-v1:revisar'||!uuid.test(id||''))return;
  let ok=false;
  try{
   if(S.suc==='Uki La Serena'&&window.ukiCancelacionNubeLista?.()===true){
    const same=S.vista==='nuevo'&&D.cartaSolicitudRemotaId===id&&!D.editando;
    const other=S.vista==='nuevo'&&(D.editando||D.cartaSolicitudRemotaId&&D.cartaSolicitudRemotaId!==id||
     window.ukiEstadoGuardadoPedido?.ocupado());
    if(other)aviso('Hay otro pedido abierto en Uki. Termínalo o guárdalo en espera antes de abrir esta solicitud.');
    else{
     if(!same)ukiCartaRemotaAbrir(id);
     ok=S.vista==='nuevo'&&D.cartaSolicitudRemotaId===id&&!D.editando;
    }
   }
  }catch{}
  post('ls-v1:revisado',request,{ok});
 });
})();
