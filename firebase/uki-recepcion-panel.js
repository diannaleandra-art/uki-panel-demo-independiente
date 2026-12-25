/* Vista independiente de recepción: misma sesión, reserva, caja y comanda.
 * No escribe pedidos directamente, no usa credenciales distintas. */
var UKI_RECEPCION_MODO=new URLSearchParams(location.search).get('recepcion')==='1';
if(UKI_RECEPCION_MODO){
 document.documentElement.classList.add('uki-recepcion');
 document.querySelector('link[rel=manifest]')?.setAttribute('href','./uki-recepcion.webmanifest');
 document.querySelector('link[rel=apple-touch-icon]')?.setAttribute('href','./uki-recepcion-192.png');
 document.title='Recepción Uki';
}
let ukiRecepcionOcupada=false,ukiRecepcionAviso='',ukiRecepcionSucursal='';
function ukiRecepcionCotizacionValida(r,d){
 if(!r||!d||!d.codigoCarta||String(d.codigoCarta)!==String(r.codigo_pedido)||!d.cliente||
   !d.lineasCocina?.length||!Number.isSafeInteger(d.productos)||d.productos<=0)return false;
 if(!['Efectivo','Transferencia','Débito','Crédito','Edenred','Junaeb','Otros','Otro','Tarjeta'].includes(d.pago))return false;
 if(!['Retiro','Delivery','Consumo en local'].includes(d.modalidad))return false;
 const envio=Number(d.delivery||0),total=d.productos+envio;
 return Number.isSafeInteger(envio)&&envio>=0&&Number(r.total_indicado)===total&&
  (d.total===null||d.total===total)&&(d.modalidad==='Delivery'||envio===0);
}
function ukiRecepcionPuedeAceptarCarta(r,d){
 return ukiRecepcionCotizacionValida(r,d)&&!r.en_reserva&&!r.regalo_piloto?.solicitaBienvenida&&!r.regalo_piloto?.pagoDiferido&&
  !ukiEsAvisoPagoMP(r.mensaje)&&!ukiMpSolicitudEnRecepcion(r,S.pedidos||[])&&
  !ukiCartaSolicitudYaRegistrada(r)&&
  (r.marca_carta!=='romo'||(S.suc==='Uki La Serena'&&ukiRomoCajaUnicaActiva))&&
  MEDIOS.includes(d.pago);
}
function ukiRecepcionDetalle(lineas){
 return '<ul class="uki-r-lineas">'+(lineas||[]).map(l=>'<li>'+esc(l)+'</li>').join('')+'</ul>';
}
function ukiRecepcionVista(){
 if(ukiRecepcionSucursal!==S.suc){ukiRecepcionSucursal=S.suc;ukiRecepcionAviso='';ukiRecepcionOcupada=false;}
 const pedidos=(S.pedidos||[]).filter(p=>p.suc===S.suc&&p.estado==='Pendiente'&&!p.esPremio);
 const mp=pedidos.filter(p=>ukiMpEsperaAceptacion(p)&&ukiMpReciboLocalValido(p));
 const list=ukiCartaRemotasSucursal().filter(r=>r.estado==='pendiente'&&!ukiCartaSolicitudYaRegistrada(r)&&!ukiMpSolicitudEnRecepcion(r,pedidos));
 const listo=window.ukiCancelacionNubeLista?.()===true&&!ukiRecepcionOcupada&&S.vista==='pedidos';
 const dis=' data-uki-recepcion-accion'+(listo?'':' disabled');
 const fichaMP=p=>{
  const d=ukiMpPrecomandaLocal(p);const id=Number(p.id);
  return '<article class="uki-r-ficha"><div class="uki-r-fila"><strong>'+esc(ukiMarcaPedidoRomo(p)?'ROMO':'UKI')+' · '+esc(p.cliente)+'</strong><b>'+fmt(p.total)+'</b></div><p class="uki-r-pagado">✓ Pago confirmado</p><p>'+esc(ukiReferenciaConCarta(p))+'</p>'+ukiRecepcionDetalle(d?.lineas||[])+
  (d?'<label><input type="checkbox" id="ukiMpPrecomandaLista'+id+'"> Ya entregué la comanda a cocina</label>':'')+
  (p.mpAceptacionPendienteV1===true?'<button class="big" '+dis+' onclick="ukiRecepcionAceptarMP('+id+')">Aceptar e imprimir</button>':'<p>Confirmando aceptación. No repetir.</p>')+'</article>';
 };
 const fichaCarta=r=>{
  const d=extraerMensajeCartaUki(String(r.mensaje||''));
  const apta=ukiRecepcionPuedeAceptarCarta(r,d),id=String(r.id);
  const accion=apta&&/^[a-f0-9-]{36}$/i.test(id)?'<button class="big" '+dis+' onclick="ukiRecepcionAceptarCarta(\''+id+'\')">Aceptar e imprimir</button>':'<p class="muted">Revisar en el panel · detalle, reserva o pago por confirmar.</p>';
  return '<article class="uki-r-ficha"><div class="uki-r-fila"><strong>'+esc(r.marca_carta==='romo'?'ROMO':'UKI')+' · '+esc(r.cliente||d.cliente)+'</strong><b>'+fmt(Number(r.total_indicado)||0)+'</b></div><p class="uki-r-pendiente">'+(d.pago==='Mercado Pago'?'Pago por verificar':'Por cobrar · '+esc(d.pago||'Por confirmar'))+'</p><p>Pedido #'+esc(r.codigo_pedido)+' · '+esc(d.modalidad)+'</p>'+ukiRecepcionDetalle(d.lineasCocina)+accion+'</article>';
 };
 const activos=pedidos.filter(p=>!ukiMpEsperaAceptacion(p)&&!ukiMpIngresoEnVerificacion(p)&&(!ukiEsPedidoMPNativo(p)||ukiMpReciboLocalValido(p)));
 const reimp=activos.slice().reverse().slice(0,30).map(p=>'<article class="uki-r-ficha"><div class="uki-r-fila"><b>'+esc(ukiMarcaPedidoRomo(p)?'ROMO':'UKI')+' · '+esc(p.cliente||'Pedido')+'</b><b>'+esc(ukiReferenciaConCarta(p))+'</b></div><p>'+ (p.pagado?'Pagado':'Por cobrar')+'</p><button type="button" class="sm" '+dis+' onclick="ukiRecepcionReimprimir('+Number(p.id)+')">Reimprimir comanda</button></article>').join('');
 return '<section class="uki-r"><header class="uki-r-fila"><h1>Recepción</h1><a href="./uki-sushi-local.html" target="_blank" rel="noopener">Panel completo ↗</a></header><p class="muted">'+esc(S.suc)+(S.suc==='Uki La Serena'?' · Uki y Romo':'')+'</p>'+
  '<p role="status" id="ukiRecepcionEstado" class="uki-r-estado">'+(ukiRecepcionOcupada?'Confirmando pedido…':listo?'● Conectado · esperando pedidos':'Esperando conexión segura. No repetir pedidos.')+'</p>'+
  (ukiRecepcionAviso?'<p role="status">'+esc(ukiRecepcionAviso)+'</p>':'')+
  '<section id="ukiMpBandejaVerificada" hidden aria-live="polite"></section>'+
  (S.vista==='nuevo'&&!ukiRecepcionOcupada?'<a href="./uki-sushi-local.html" target="_blank" rel="noopener">Revisar pedido en panel completo</a><button type="button" class="sm" onclick="ir(\'pedidos\')">Regresar a la bandeja</button>':'')+
  '<h2>Por aceptar ('+(mp.length+list.length)+')</h2>'+ (mp.map(fichaMP).join('')+list.map(fichaCarta).join('')||'<p class="uki-r-vacio">No hay pedidos nuevos.</p>')+
  '<details><summary>Pedidos registrados · reimprimir</summary>'+ (reimp||'<p>No hay comandas pendientes.</p>')+'</details></section>';
}
async function ukiRecepcionAceptarMP(id){
 if(ukiRecepcionOcupada||!UKI_RECEPCION_MODO||S.vista!=='pedidos'||window.ukiCancelacionNubeLista?.()!==true)return;
 const p=(S.pedidos||[]).find(p=>p.id===id&&p.suc===S.suc);
 if(!p||p.mpAceptacionPendienteV1!==true||!ukiMpReciboLocalValido(p))return;
 const suc=S.suc;ukiRecepcionOcupada=true;ukiRecepcionAviso='';render();
 try{
  const ok=await ukiMpAceptarPagado(id);
  const actual=(S.pedidos||[]).find(x=>x.id===id&&x.suc===suc);
  if(ok===true&&S.suc===suc&&actual&&window.ukiMpAceptacionConfirmada?.(actual)===true&&!ukiMpEsperaAceptacion(actual)){
   ukiRecepcionAviso='Pedido aceptado · ya pagado. Si no se imprimió, utiliza Reimprimir.';
   if(actual.mpPrecomandaConfirmadaV1!==actual.mpReference)ukiImprimirComandaCocina(id);
  }else ukiRecepcionAviso='Aceptación por comprobar. No vuelvas a cobrar ni registrar.';
 }catch{ukiRecepcionAviso='No se pudo confirmar. Revisa el mismo pedido en el panel.';}
 finally{ukiRecepcionOcupada=false;if(S.suc===suc)render();}
}
async function ukiRecepcionAceptarCarta(id){
 if(ukiRecepcionOcupada||!UKI_RECEPCION_MODO||S.vista!=='pedidos'||window.ukiCancelacionNubeLista?.()!==true)return;
 const r=ukiCartaRemotasSucursal().find(x=>x.id===id&&x.estado==='pendiente');
 if(!r||!ukiRecepcionPuedeAceptarCarta(r,extraerMensajeCartaUki(String(r.mensaje||''))))return;
 const suc=S.suc;ukiRecepcionOcupada=true;ukiRecepcionAviso='';render();
 try{
  ukiCartaRemotaAbrir(id);
  if(S.suc!==suc||S.vista!=='nuevo'||D.cartaSolicitudRemotaId!==id||D.pagado!==false||D.editando)return;
  // El mismo flujo del panel reclama la solicitud y confirma caja antes de imprimir.
  await ndGuardar(true);
  if(S.vista==='pedidos')ukiRecepcionAviso='Verificando registro y comanda. No registres otra vez.';
  else ukiRecepcionAviso='Este pedido requiere revisión en el panel. No se confirmó el guardado.';
 }catch{ukiRecepcionAviso='No se pudo confirmar el pedido. Revisa el registro en el panel.';}
 finally{ukiRecepcionOcupada=false;if(S.suc===suc)render();}
}
function ukiRecepcionReimprimir(id){
 if(!UKI_RECEPCION_MODO||ukiRecepcionOcupada||window.ukiCancelacionNubeLista?.()!==true)return;
 const p=(S.pedidos||[]).find(x=>x.id===id&&x.suc===S.suc&&x.estado==='Pendiente'&&!x.esPremio);
 if(!p||ukiMpEsperaAceptacion(p)||ukiMpIngresoEnVerificacion(p)||ukiEsPedidoMPNativo(p)&&!ukiMpReciboLocalValido(p))return;
 ukiImprimirComandaCocina(id);
}

function ukiRecepcionActualizarEstado(){
 if(!UKI_RECEPCION_MODO||!S.suc)return;
 const listo=window.ukiCancelacionNubeLista?.()===true&&!ukiRecepcionOcupada&&S.vista==='pedidos';
 for(const el of document.querySelectorAll('[data-uki-recepcion-accion]'))el.disabled=!listo;
 const estado=document.getElementById('ukiRecepcionEstado');
 if(estado)estado.textContent=ukiRecepcionOcupada?'Confirmando pedido…':listo?'● Conectado · esperando pedidos':'Esperando conexión segura. No repetir pedidos.';
}
