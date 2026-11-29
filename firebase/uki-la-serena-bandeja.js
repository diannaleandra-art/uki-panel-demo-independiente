(function(){
 'use strict';
 if(window.UkiContextoSerena?.enabled!==true)return;
 const origin='https://romos-sushi-panel.vercel.app';
 const sucursal='Uki La Serena',datos=window.LaSerenaPedidosDatos;
 if(!datos)return;
 const tok=/^[a-zA-Z0-9-]{1,70}$/;
 let leyendoCarta=null;
 const lista=()=>S.suc===sucursal&&window.ukiCancelacionNubeLista?.()===true;
 const post=(type,request,value)=>window.parent.postMessage({type,request,...value},origin);
 async function leer(dia,tarjeta=false){
  if(!lista())return {state:'conectar'};
  try{
   if(!leyendoCarta&&!ukiCartaRemotas.busy){
    leyendoCarta=Promise.resolve(ukiCartaRemotasActualizar(true,{soloLectura:true}))
      .finally(()=>{leyendoCarta=null;});
   }
   if(leyendoCarta)await leyendoCarta;
   if(!lista())return {state:'conectar'};
   const cartasOk=ukiCartaRemotas.branch==='serena'&&ukiCartaRemotas.used&&
     !String(ukiCartaRemotas.status).startsWith('Recepción de carta no disponible');
   const pausados=ukiBorradoresSucursal();
   const cartasPausadas=new Set(pausados.map(p=>p.datos?.cartaSolicitudRemotaId));
   const whatsappPausados=new Set(pausados.map(p=>p.solicitudWhatsAppId));
   const cartas=cartasOk?ukiCartaRemotasSucursal().map(r=>cartasPausadas.has(r.id)?{...r,en_reserva:true}:r):[];
   const rows=datos.crearFilas({pedidos:S.pedidos,cartas,
    solicitudes:ukiWhatsAppSolicitudesSucursal(),sucursal,dia,ms:fechaRegistroMs,tarjeta,
    esDuplicadoCarta:ukiCartaSolicitudYaRegistrada}).map(r=>whatsappPausados.has(r.id)?{...r,reservado:true}:r);
   return {state:'ok',rows,cartasOk};
  }catch{return {state:'error'};}
 }
 function formularioOcupado(){
  return S.busy||window.ukiEstadoGuardadoPedido?.ocupado?.()||
   S.vista==='nuevo'&&(D.editando||ukiBorradorTieneContenido()||D.cartaSolicitudRemotaId||
    ukiSolicitudWhatsAppActiva||ukiBorradorActivo);
 }
 function ver(id){
  const p=(S.pedidos||[]).find(x=>x.suc===sucursal&&String(x.id)===id);
  if(!p)return false;
  filtroCodigoCarta='';filtroDiaPedidos='';filtroCategoriaPedidos='todos';
  pedidosArchivoDia=esDelPeriodo(p)?'':fechaTurnoRegistro(p);
  ir('pedidos');
  const card=document.querySelector('[data-uki-pedido-id="'+id+'"]');
  if(!card)return false;
  card.open=true;
  card.scrollIntoView?.({block:'start'});
  return true;
 }
 function abrir(id,tipo){
  if(!lista())return false;
  if(formularioOcupado()){
   if(tipo==='carta'&&S.vista==='nuevo'&&D.cartaSolicitudRemotaId===id&&!D.editando)return true;
   if(tipo==='whatsapp'&&S.vista==='nuevo'&&ukiSolicitudWhatsAppActiva===id&&!D.editando)return true;
   aviso('Hay un pedido abierto en Uki. Termínalo o guárdalo en espera antes de cambiar.');
   return false;
  }
  if(tipo==='pedido')return ver(id);
  if(tipo==='carta'){
   ukiCartaRemotaAbrir(id);
   return S.vista==='nuevo'&&D.cartaSolicitudRemotaId===id&&!D.editando;
  }
  if(tipo==='whatsapp'){
   ukiWhatsAppAceptarYRevisar(id);
   return S.vista==='nuevo'&&ukiSolicitudWhatsAppActiva===id&&!D.editando;
  }
  return false;
 }
 function nuevo(){
  if(!lista())return false;
  if(formularioOcupado()){
   aviso('Hay un pedido abierto en Uki. Termínalo o guárdalo en espera antes de empezar otro.');
   return false;
  }
  nuevoDraft();modoNuevo='manual';ir('nuevo');return S.vista==='nuevo';
 }
 window.addEventListener('message',async e=>{
  if(e.origin!==origin||e.source!==window.parent||!e.data||!tok.test(e.data.request||''))return;
  const {type,request,id,tipo,dia}=e.data;
  // Las sesiones que ya estaban abiertas en Romo conservan la bandeja anterior.
  if(type==='ls-v1:leer'){
   const r=await leer('');
   if(r.state!=='ok')post('ls-v1:estado',request,{state:r.state});
   else if(!r.cartasOk)post('ls-v1:estado',request,{state:'error'});
   else post('ls-v1:estado',request,{state:'ok',rows:r.rows
    .filter(x=>x.tipo==='carta'&&x.estado==='confirmar').slice(0,100)
    .map(({id,folio,ts,reservado})=>({id,folio,ts,reservado}))});
   return;
  }
  if(type==='ls-v2:leer'){
   post('ls-v2:estado',request,await leer(datos.diaValido(dia)?dia:''));
   return;
  }
  if(type==='ls-v3:leer'&&datos.diaValido(dia)){
   post('ls-v3:estado',request,await leer(dia,true));
   return;
  }
  let ok=false;
  try{
   if(type==='ls-v1:revisar'&&datos.idValido('carta',id)){
    post('ls-v1:revisado',request,{ok:abrir(id,'carta')});return;
   }
   if(type==='ls-v2:revisar'&&datos.idValido(tipo,id))ok=abrir(id,tipo);
   else if(type==='ls-v2:nuevo')ok=nuevo();
   else return;
  }catch{}
  post('ls-v2:revisado',request,{ok});
 });
 // Solo se usa por la acción nativa de entrega, no responde a postMessage.
 // El usuario confirma con un clic dentro de Uki sin depender de diálogos JavaScript de otro origen.
 let confirmacion=null;
 window.ukiConfirmarEntregaDesdeRomo=()=>{
  if(!lista()||confirmacion)return Promise.resolve(false);
  const dialog=document.createElement('dialog');
  if(typeof dialog.showModal!=='function')return Promise.resolve(false);
  dialog.style.cssText='max-width:400px;width:calc(100% - 42px);border:1px solid #7e644d;border-radius:12px;padding:18px';
  dialog.setAttribute('aria-label','Confirmar entrega de Uki La Serena');
  const h=document.createElement('h2'),p=document.createElement('p');
  h.textContent='Entregar pedido de Uki La Serena';
  p.textContent='Confirma que el cliente recibió el pedido. Su pago y su caja no cambian.';
  const no=document.createElement('button'),si=document.createElement('button');
  no.type=si.type='button';no.textContent='Volver';si.textContent='Confirmar entrega';si.className='ok';
  dialog.append(h,p,no,si);document.body.append(dialog);
  return new Promise(resolve=>{
   confirmacion=dialog;
   let confirmado=false;
   dialog.addEventListener('close',()=>{confirmacion=null;dialog.remove();resolve(confirmado);},{once:true});
   no.onclick=()=>dialog.close();
   si.onclick=()=>{confirmado=true;dialog.close();};
   try{dialog.showModal();no.focus();}
   catch{confirmacion=null;dialog.remove();resolve(false);}
  });
 };
})();
