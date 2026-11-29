/* Acciones de Romo en su sesión original. Nunca llama a caja ni inventario de Uki. */
(function(){
 'use strict';
 if(location.origin!=='https://romos-sushi-panel.vercel.app')return;
 const datos=window.LaSerenaPedidosDatos;
 if(!datos)return;
 const visible=()=>S.suc===ROMO_SUCURSAL_QA&&S.vista==='pedidos';
 const autorizado=()=>visible()&&window.ukiRomoSesionRemotaQA?.disponible?.()===true;
 const editable=()=>autorizado()&&window.ukiRomoGuardadoHabilitadoQA?.()===true&&
  !ukiRomoOperacionesEnCursoQA()&&!window.ukiEstadoGuardadoPedido?.ocupado?.();
 function ver(id){
  const p=(S.pedidos||[]).find(x=>x.suc===ROMO_SUCURSAL_QA&&String(x.id)===id);
  if(!p)return false;
  ukiRomoVistaPedidosQA='todos';ukiRomoFechaPedidosQA=ukiRomoFechaPedidoQA(p);
  ukiRomoTurnoPedidosQA='';ukiRomoFiltroPedidosQA='todos';ukiRomoBusquedaPedidosQA='';
  render();
  const card=document.querySelector('[data-ls-romo-pedido="'+id+'"]');
  if(!card)return false;
  card.open=true;card.scrollIntoView?.({block:'start'});
  return true;
 }
 window.RomoBandejaLaSerena=Object.freeze({
  visible,
  consulta(){
   if(!visible())return null;
   const dia=ukiRomoFechaPedidosQA||(ukiRomoVistaPedidosQA==='operacion'?fechaOperativaActual():'');
   return {dia,filtro:ukiRomoFiltroPedidosQA,buscar:ukiRomoBusquedaPedidosQA,
    hoy:ukiRomoVistaPedidosQA==='operacion'&&!ukiRomoFechaPedidosQA};
  },
  async leer(dia){
   if(!autorizado())return {state:'conectar'};
   const sesion=window.ukiRomoSesionRemotaQA;
   if(!ukiRomoSolicitudesActualizandoQA)await ukiRomoActualizarSolicitudesCartaQA(true);
   if(!autorizado()||window.ukiRomoSesionRemotaQA!==sesion)return {state:'conectar'};
   const cartasOk=ukiRomoSolicitudesLecturaOkQA===true;
   const sucursal=ROMO_SUCURSAL_QA;
   const pausados=ukiRomoBorradoresListaQA();
   const cartaEnEspera=new Set(pausados.map(p=>p.datos?.cartaSolicitudRemotaId));
   const waEnEspera=new Set(pausados.map(p=>p.solicitudWhatsAppId));
   const cartas=cartasOk?(ukiRomoSolicitudesCartaQA||[]).map(r=>cartaEnEspera.has(r.id)?{...r,en_reserva:true}:r):[];
   const rows=datos.crearFilas({pedidos:S.pedidos,cartas,
    solicitudes:ukiWhatsAppSolicitudesSucursal(),sucursal,dia,ms:fechaRegistroMs,tarjeta:true,
    folioCarta:ukiRomoFolioCartaVisibleQA,
    esDuplicadoCarta:r=>ukiCartaSolicitudYaRegistrada(r)}).map(r=>waEnEspera.has(r.id)?{...r,reservado:true}:r);
   return {state:'ok',rows,cartasOk};
  },
  async abrir(id,tipo){
   if(!autorizado()||!datos.idValido(tipo,id)||ukiRomoOperacionesEnCursoQA())return false;
   if(tipo==='pedido')return ver(id);
   if(!editable())return false;
   if(tipo==='carta'){
    await ukiRomoPrepararSolicitudCartaQA(id);
    return S.suc===ROMO_SUCURSAL_QA&&S.vista==='nuevo'&&D.cartaSolicitudRemotaId===id;
   }
   if(tipo==='whatsapp'){
    ukiWhatsAppAceptarYRevisar(id);
    return S.suc===ROMO_SUCURSAL_QA&&S.vista==='nuevo'&&ukiSolicitudWhatsAppActiva===id;
   }
   return false;
  },
  nuevo(){if(!editable())return false;ir('nuevo');return S.vista==='nuevo';}
 });
})();
