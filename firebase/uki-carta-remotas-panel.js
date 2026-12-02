/* Uki Sushi · Carta normal → panel. SOLO solicitudes pendientes, nunca caja.
 * WhatsApp externo NO comunica si el cliente finalmente pulsó "Enviar".
 * No modificar ventas/cierres hasta "Guardar pedido" y nube sincronizada.
 */
const UKI_CARTA_REMOTAS_API='https://uki-sushi-pedidos.vercel.app/api/carta-solicitudes-live';
let ukiCartaRemotaActiva=null;
let ukiCartaRemotas={rows:[],branch:'',busy:false,used:false,status:'Pulsa Actualizar para consultar pedidos de carta normal.'};
let ukiRomoResumenSerena=[];
let ukiRomoActivosSerena=[];
let ukiRomoPuedeAceptarSerena=false,ukiRomoRevisionSerena=null;
let ukiRomoSesionSerena=0;
let ukiCartaRecuperacionPuedeQA=false;
// El contador informa del bloqueo contra duplicados que ya existe.
// NO comienza al abrir una solicitud ni libera reservas automáticamente.
let ukiCartaReservaDesfaseServidorQA=0;
let ukiCartaReservaAudioQA=null;
const ukiCartaReservaAlertasEmitidasQA=new Set();
function ukiCartaReservaAhoraQA(){return Date.now()+ukiCartaReservaDesfaseServidorQA}
function ukiCartaReservaVencidaQA(r){
 const hasta=Date.parse(r?.reserva_hasta||'');
 return r?.estado==='pendiente'&&r?.en_reserva===true&&Number.isFinite(hasta)&&hasta<ukiCartaReservaAhoraQA();
}
function ukiCartaReservaFormatoQA(seg){
 const n=Math.max(0,Math.ceil(seg));
 return String(Math.floor(n/60)).padStart(2,'0')+':'+String(n%60).padStart(2,'0');
}
function ukiCartaReservaMensajeQA(seg){
 if(seg<=0)return 'Reserva vencida: verifica el pedido, la caja y el historial antes de recuperar.';
 if(seg<=60)return '¡Urgente! Falta 1 minuto para vencer.';
 if(seg<=300)return '¡Atención! Faltan 5 minutos para vencer.';
 if(seg<=600)return 'Quedan menos de 10 minutos.';
 if(seg<=900)return 'Quedan menos de 15 minutos.';
 if(seg<=1800)return 'Recordatorio: quedan menos de 30 minutos.';
 return 'Esta reserva impide que otro equipo registre la misma solicitud.';
}
function ukiCartaReservaRelojHTMLQA(r){
 const fin=Date.parse(r?.reserva_hasta||'');
 if(!Number.isFinite(fin)||!r?.id)return '';
 const seg=(fin-ukiCartaReservaAhoraQA())/1000;
 const color=seg<=0?'#a22929':seg<=300?'#ba3024':seg<=900?'#a75c08':'#226644';
 const boton=ukiCartaReservaAudioQA?.state==='running'?'Avisos sonoros activos':'Activar aviso sonoro';
 return '<div class="uki-reserva-contador" data-uki-reserva-id="'+esc(String(r.id))+
   '" data-uki-reserva-fin="'+esc(String(r.reserva_hasta))+
   '" style="margin:9px 0;padding:10px;border:1px solid #e5d6c7;border-radius:10px;background:#fffaf4">'+
   '<p style="margin:0 0 5px"><b>⏱ Reserva de seguridad: <span data-uki-reloj-tiempo style="color:'+
   color+'">'+ukiCartaReservaFormatoQA(seg)+'</span></b></p>'+
   '<p class="muted" data-uki-reloj-aviso style="margin:3px 0 7px">'+esc(ukiCartaReservaMensajeQA(seg))+'</p>'+
   '<button type="button" class="sm" onclick="ukiCartaReservaActivarAudioQA()" '+
   (ukiCartaReservaAudioQA?.state==='running'?'disabled':'')+' style="margin:1px">'+boton+'</button>'+
   '</div>';
}
async function ukiCartaReservaActivarAudioQA(){
 try{
  const Audio=window.AudioContext||window.webkitAudioContext;
  if(!Audio){aviso('Este dispositivo no admite sonido desde el navegador. El contador visual sigue activo.');return;}
  if(!ukiCartaReservaAudioQA)ukiCartaReservaAudioQA=new Audio();
  await ukiCartaReservaAudioQA.resume();
  if(ukiCartaReservaAudioQA.state!=='running')throw Error('Sonido restringido');
  document.querySelectorAll('.uki-reserva-contador button').forEach(b=>{b.disabled=true;b.textContent='Avisos sonoros activos'});
 }catch{aviso('El navegador no permitió activar el sonido. Los avisos visuales siguen activos.')}
}
function ukiCartaReservaTonoQA(){
 const ctx=ukiCartaReservaAudioQA;
 if(!ctx||ctx.state!=='running')return;
 try{
  const os=ctx.createOscillator(),vol=ctx.createGain();
  os.frequency.value=880;os.type='sine';vol.gain.setValueAtTime(0.0001,ctx.currentTime);
  vol.gain.exponentialRampToValueAtTime(0.12,ctx.currentTime+0.02);
  vol.gain.exponentialRampToValueAtTime(0.0001,ctx.currentTime+0.35);
  os.connect(vol);vol.connect(ctx.destination);os.start();os.stop(ctx.currentTime+0.36);
 }catch{/* La pantalla no depende de permisos de audio. */}
}
function ukiCartaReservaActualizarRelojesQA(){
 if(typeof S==='undefined'||S.vista!=='pedidos')return;
 const cards=document.querySelectorAll('.uki-reserva-contador[data-uki-reserva-fin]');
 cards.forEach(card=>{
  const fin=Date.parse(card.dataset.ukiReservaFin||'');
  if(!Number.isFinite(fin))return;
  const seg=(fin-ukiCartaReservaAhoraQA())/1000;
  const tiempo=card.querySelector('[data-uki-reloj-tiempo]');
  const avisoReloj=card.querySelector('[data-uki-reloj-aviso]');
  if(tiempo){
   tiempo.textContent=ukiCartaReservaFormatoQA(seg);
   tiempo.style.color=seg<=0?'#a22929':seg<=300?'#ba3024':seg<=900?'#a75c08':'#226644';
  }
  if(avisoReloj)avisoReloj.textContent=ukiCartaReservaMensajeQA(seg);
  const fase=seg<=0?'vencida':seg<=60?'1m':seg<=300?'5m':seg<=600?'10m':seg<=900?'15m':seg<=1800?'30m':'normal';
  if(fase==='5m'||fase==='1m'||fase==='vencida'){
   const llave=String(card.dataset.ukiReservaId)+'|'+String(fin)+'|'+fase;
   if(!ukiCartaReservaAlertasEmitidasQA.has(llave)){
    ukiCartaReservaAlertasEmitidasQA.add(llave);
    if(document.visibilityState==='visible')ukiCartaReservaTonoQA();
   }
  }
 });
}
setInterval(ukiCartaReservaActualizarRelojesQA,1000);
// Consulta el permiso usando la MISMA sesión autenticada del personal de Pedidos.
// QR firmado o Google autorizado de la sucursal; no requiere otra contraseña.
async function ukiCartaRecuperacionPermisoQA(branch){
 ukiCartaRecuperacionPuedeQA=false;
 let token=null;
 try{token=await ukiCartaApiSesion()}catch{return false}
 if(!token)return false;
 try{
  const response=await fetch(UKI_CARTA_REMOTAS_API+'?branch='+encodeURIComponent(branch)+'&modo=recuperacion',{
   method:'GET',headers:{Authorization:'Bearer '+token},cache:'no-store',
   signal:AbortSignal.timeout(15000)
  });
  const data=await response.json().catch(()=>({}));
  if(branch!==ukiMesaBranch())return false;
  ukiCartaRecuperacionPuedeQA=Boolean(response.ok&&data.ok===true&&
   data.branch===branch&&data.puedeRecuperar===true);
  ukiCartaRefrescoSilencioso()?.complete(branch,null,true);
  return ukiCartaRecuperacionPuedeQA;
 }catch{return false}
}

function ukiCartaRemotasSucursal(){
 const branch=ukiMesaBranch();
 return ukiCartaRemotas.branch===branch?ukiCartaRemotas.rows.filter(x=>x.branch===branch):[];
}
function ukiRomoResumenDeLaSerena(data,branch,estado='pendiente'){
 if(branch!=='serena'||data?.ok!==true||!Array.isArray(data.orders))return [];
 const ids=new Set();
 return data.orders.slice(0,201).filter(p=>{
  if(!p||p.marca!=='romo'||p.estado!==estado||
     !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(p.id||'')||
     typeof p.codigo_pedido!=='string'||p.codigo_pedido.length>60||
     !Number.isFinite(Date.parse(p.creado_en||''))||ids.has(p.id)||
     (estado==='aceptada'&&(!Number.isSafeInteger(p.folio)||p.folio<1)))return false;
  ids.add(p.id);return true;
 }).map(({id,codigo_pedido,creado_en,folio})=>({id,codigo_pedido,creado_en,marca:'romo',
  ...(estado==='aceptada'?{folio}:{})}));
}
function ukiCartaOrdenPrioridad(uki,romo){
 if(!romo.length)return uki.map(p=>({p,marca:'uki'}));
 return [...uki.map(p=>({p,marca:'uki'})),...romo.map(p=>({p,marca:'romo'}))]
  .sort((a,b)=>(Date.parse(b.p.creado_en||'')||0)-(Date.parse(a.p.creado_en||'')||0));
}
function ukiCartaRomoResumenFicha(r){
 const puede=ukiRomoPuedeAceptarSerena&&ukiMesaBranch()==='serena';
 return '<article class="card order-card uki-carta-solicitud-urgente">'+
  '<p><b>Romo’s Sushi · Carta por confirmar</b></p>'+
  '<p><b>Carta #'+esc(r.codigo_pedido||'sin código')+'</b></p>'+
  (puede?'<button type="button" class="big ok" onclick="ukiRomoRevisarEnSerena(\''+esc(r.id)+'\')">✅ Aceptar y revisar</button>':
   '<p class="muted">Vista de prueba · aún no disponible para atender.</p>')+'</article>';
}
async function ukiRomoPedirCajaSerena(action,id,extra={}){
 const sesion=ukiRomoSesionSerena;
 if(ukiMesaBranch()!=='serena'||!ukiRomoPuedeAceptarSerena)
  throw Error('La atención de Romo no está disponible en este local.');
 const token=await ukiCartaApiSesion();
 if(sesion!==ukiRomoSesionSerena||ukiMesaBranch()!=='serena')throw Error('Cambió el local.');
 const r=await fetch(UKI_CARTA_REMOTAS_API,{
  method:'PATCH',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},
  body:JSON.stringify({action,branch:'serena',id,...extra}),cache:'no-store',signal:AbortSignal.timeout(15000)
 });
 const data=await r.json().catch(()=>null);
 if(sesion!==ukiRomoSesionSerena||ukiMesaBranch()!=='serena')throw Error('Cambió el local.');
 if(!r.ok||data?.ok!==true||data.id!==id||data.storeId!=='romo:serena')
  throw Error(typeof data?.error==='string'?data.error:'No se pudo confirmar la operación en Romo.');
 return data;
}
function ukiRomoCerrarSesionSerena(){
 ukiRomoSesionSerena++;
 ukiRomoResumenSerena=[];
 ukiRomoActivosSerena=[];
 ukiRomoPuedeAceptarSerena=false;
 ukiRomoRevisionSerena?.close?.();
 ukiRomoRevisionSerena=null;
}
function ukiRomoActivosEnPedidos(){
 if(ukiMesaBranch()!=='serena'||!ukiRomoPuedeAceptarSerena||!ukiRomoActivosSerena.length)return '';
 return '<section class="card" aria-label="Pedidos registrados de Romo"><h3>Pedidos registrados · Romo’s Sushi</h3>'+
  ukiRomoActivosSerena.map(r=>'<article class="card order-card"><b>Romo’s Sushi · Pedido #'+esc(r.folio)+'</b>'+
   '<p><button type="button" class="sm" onclick="ukiRomoAbrirGestionSerena(\''+esc(r.id)+
   '\')">Ver pedido y cobro</button></p></article>').join('')+'</section>';
}
async function ukiRomoAbrirGestionSerena(id){
 if(ukiRomoRevisionSerena||!ukiRomoActivosSerena.some(r=>r.id===id))return;
 const marker={};ukiRomoRevisionSerena=marker;
 try{
  const data=await ukiRomoPedirCajaSerena('romo-gestion',id);
  if(ukiRomoRevisionSerena===marker&&S.vista==='pedidos')ukiRomoGestionDialogo(data);
 }catch(e){if(ukiRomoRevisionSerena===marker)aviso(e.message);}
 finally{if(ukiRomoRevisionSerena===marker)ukiRomoRevisionSerena=null;}
}
function ukiRomoGestionDialogo(datos){
 let data=datos,busy=false,reintento=null;
 const el=(tag,texto)=>{const n=document.createElement(tag);if(texto)n.textContent=texto;return n;};
 const d=el('dialog');d.className='card';d.setAttribute('aria-label','Atender pedido de Romo');
 d.style.maxWidth='min(92vw, 560px)';d.style.maxHeight='85vh';d.style.overflow='auto';
 const error=el('p');error.setAttribute('role','status');
 d.addEventListener('cancel',e=>{if(busy)e.preventDefault();});
 d.addEventListener('close',()=>{d.remove();if(ukiRomoRevisionSerena===d)ukiRomoRevisionSerena=null;});
 function render(){
  const c=document.createDocumentFragment();
  const moneda=n=>new Intl.NumberFormat('es-CL',{style:'currency',currency:'CLP'}).format(n);
  const btn=(s,f)=>{const n=el('button',s);n.type='button';n.className='sm';n.onclick=f;return n;};
  c.append(el('h2','Romo’s Sushi · Pedido #'+data.folio),
    el('p',data.cliente+' · '+data.modalidad+' · '+moneda(data.total)),
    el('p',data.cancelado?'Cancelado':data.entregado?'Entregado':data.cobrado?'Pagado · por entregar':'Por cobrar'));
  const detalles=el('details'),mensaje=el('pre',data.mensaje);
  mensaje.style.whiteSpace='pre-wrap';mensaje.style.overflowWrap='anywhere';
  detalles.append(el('summary','Ver productos y mensaje original'),mensaje);c.append(detalles);
  const seguir=(accion,valor)=>accionUi('romo-seguir',{accion,valor,
    revision:data.seguimiento.revision,version:data.seguimiento.version});
  async function accionUi(action,extra){
   if(busy)return;
   busy=true;error.textContent='';
   const fingerprint=JSON.stringify([action,extra]);
   if(action==='romo-cambiar'){
    if(reintento?.fingerprint!==fingerprint)reintento={fingerprint,opId:crypto.randomUUID()};
    extra={...extra,opId:reintento.opId};
   }
   for(const n of d.querySelectorAll('button,input,select'))n.disabled=true;
   try{
    const updated=await ukiRomoPedirCajaSerena(action,data.id,extra);
    if(ukiRomoRevisionSerena!==d)return;
    data=updated;reintento=null;
    if(data.entregado)ukiRomoActivosSerena=ukiRomoActivosSerena.filter(r=>r.id!==data.id);
    render();void ukiCartaRemotasActualizar(true,{soloLectura:true});
   }catch(e){
    error.textContent=e?.message||'No se confirmó el cambio.';
    for(const n of d.querySelectorAll('button,input,select'))n.disabled=false;
   }finally{busy=false;}
  }
  if(!data.cancelado&&!data.entregado){
   const prep=data.seguimiento.preparacion,camino=data.seguimiento.enCamino;
   if(prep?.lista)c.append(el('p','Listo para retirar'));
   else if(camino)c.append(el('p','En camino'));
   else{
    if(prep?.estimadoEn)c.append(el('p',(prep.demora?'Demora · ':'Tiempo estimado · ')+
     new Date(prep.estimadoEn).toLocaleTimeString('es-CL',{hour:'2-digit',minute:'2-digit',timeZone:'America/Santiago'})));
    const tiempos=el('div');
    for(const n of [30,45,60])tiempos.append(btn(n+' minutos',()=>seguir('actualizar_preparacion',n)));
    if(prep?.estimadoEn)tiempos.append(btn('Avisar demora',()=>seguir('actualizar_preparacion','demora')));
    if(data.modalidad==='Retiro')tiempos.append(btn('Listo para retirar',()=>seguir('actualizar_preparacion','lista')));
    if(data.modalidad==='Delivery')tiempos.append(btn('En camino',()=>seguir('marcar_en_camino','camino')));
    c.append(tiempos);
   }
   const telefono=String(data.telefono||'').replace(/\D/g,'');
   if(!data.timbre&&telefono.length>=8){
    const wa=el('a','Abrir WhatsApp para enviar el timbre');
    wa.href='https://wa.me/'+telefono+'?text='+encodeURIComponent('Hola, '+data.cliente+'. Confirmamos tu pedido de Romo’s Sushi #'+data.folio+'.');
    wa.target='_blank';wa.rel='noopener noreferrer';
    c.append(el('p','Envía el timbre por WhatsApp antes de cobrar.'),wa,
     btn('Confirmar timbre enviado',()=>accionUi('romo-cambiar',{accion:'timbre'})));
   }
   if(!data.cobrado&&(data.timbre||telefono.length<8)){
    const grupo=el('fieldset');grupo.append(el('legend','Cobrar en caja de Romo'));
    const medios=['Efectivo','Transferencia','Débito','Crédito','Edenred','Junaeb','Otro'];
    if(['edenred','junaeb'].includes(data.medioDeclarado)){
     const m=data.medioDeclarado==='junaeb'?'Junaeb':'Edenred';
     grupo.append(el('p','El cliente indicó '+m+'. Regístralo solo después de confirmar el cobro.'));
    }
    const entradas=medios.map(m=>{
     const label=el('label',m+' '),input=el('input');
     input.type='number';input.min='0';input.max=String(data.total);input.step='1';input.inputMode='numeric';
     label.append(input);grupo.append(label);return [m,input];
    });
    const verificacion=el('label','Ya revisé la transferencia en la cuenta de Romo '),check=el('input');
    check.type='checkbox';verificacion.append(check);grupo.append(verificacion,btn('Confirmar cobro',()=>{
     const cantidades=entradas.map(([medio,n])=>({medio,monto:Number(n.value||0)}));
     if(cantidades.some(p=>!Number.isSafeInteger(p.monto)||p.monto<0)||
        cantidades.reduce((v,p)=>v+p.monto,0)!==data.total||
        (cantidades.some(p=>p.medio==='Transferencia'&&p.monto>0)&&!check.checked)){
      error.textContent='Los montos deben sumar el total. Si hubo transferencia, confirma que la revisaste.';return;
     }
     return accionUi('romo-cambiar',{accion:'cobrar',partes:cantidades.filter(p=>p.monto>0),transferenciaRevisada:check.checked});
    }));c.append(grupo);
   }
   if(data.cobrado)c.append(btn('Marcar entregado',()=>accionUi('romo-cambiar',{accion:'entregar'})));
  }
  c.append(btn('Volver a Pedidos',()=>d.close()),error);
  d.replaceChildren(c);
 }
 render();document.body.append(d);ukiRomoRevisionSerena=d;d.showModal();
}
function ukiRomoDialogoSerena(data){
 const crear=(tag,texto)=>{const el=document.createElement(tag);if(texto)el.textContent=texto;return el;};
 const d=crear('dialog');d.id='ukiRomoRevisionSerena';d.className='card';
 d.setAttribute('aria-labelledby','ukiRomoRevisionTitulo');
 d.style.maxWidth='min(92vw, 560px)';d.style.maxHeight='82vh';d.style.overflow='auto';
 const titulo=crear('h2','Revisar pedido · Romo’s Sushi');titulo.id='ukiRomoRevisionTitulo';
 const detalle=crear('details'),mensaje=crear('pre',data.mensaje);
 mensaje.style.whiteSpace='pre-wrap';mensaje.style.overflowWrap='anywhere';
 detalle.append(crear('summary','Ver productos y mensaje original'),mensaje);
 const tiempo=crear('label','Tiempo de preparación'),select=crear('select');
 for(const value of [30,45,60]){const o=crear('option',value+' minutos');o.value=String(value);select.append(o);}
 select.value='45';tiempo.append(select);
 const error=crear('p');error.setAttribute('role','status');
 const label='Guardar por cobrar en Romo';
 const guardar=crear('button',label),volver=crear('button','Volver a Pedidos');
 guardar.type=volver.type='button';guardar.className='big ok';volver.className='sm';
 let busy=false;
 volver.onclick=()=>d.close();
 d.addEventListener('cancel',e=>{if(busy)e.preventDefault();});
 d.addEventListener('close',()=>{d.remove();if(ukiRomoRevisionSerena===d)ukiRomoRevisionSerena=null;});
 guardar.onclick=async()=>{
  if(busy)return;
  busy=true;guardar.disabled=volver.disabled=select.disabled=true;guardar.textContent='Guardando en Romo…';error.textContent='';
  try{
   const pedido=await ukiRomoPedirCajaSerena('romo-aceptar',data.id,{turnoId:data.turnoId,minutos:Number(select.value)});
   d.close();
   if(ukiMesaBranch()!=='serena')return;
   ukiRomoResumenSerena=ukiRomoResumenSerena.filter(x=>x.id!==data.id);
   aviso('Pedido de Romo #'+pedido.folio+(pedido.porCobrar?' guardado por cobrar.':' guardado.'));
   void ukiCartaRemotasActualizar(true,{soloLectura:true});
  }catch(e){
   error.textContent=e?.message||'No se pudo confirmar el guardado.';
  }
  finally{busy=false;guardar.disabled=volver.disabled=select.disabled=false;guardar.textContent=label;}
 };
 d.append(titulo,crear('p','Carta #'+data.codigo+' · '+data.cliente),
  crear('p',data.modalidad+' · '+new Intl.NumberFormat('es-CL',{style:'currency',currency:'CLP'}).format(data.total)),
  detalle,tiempo,crear('p','Este pedido queda en la caja de Romo. No se marca pagado.'),guardar,volver,error);
 document.body.append(d);ukiRomoRevisionSerena=d;d.showModal();
}
async function ukiRomoRevisarEnSerena(id){
 if(ukiRomoRevisionSerena||!ukiRomoResumenSerena.some(x=>x.id===id))return;
 const intento={};ukiRomoRevisionSerena=intento;
 try{
  const data=await ukiRomoPedirCajaSerena('romo-revisar',id);
  if(ukiRomoRevisionSerena===intento&&ukiMesaBranch()==='serena'&&S.vista==='pedidos')ukiRomoDialogoSerena(data);
 }catch(e){
  if(ukiMesaBranch()==='serena'&&S.vista==='pedidos')aviso(e?.message||'No se pudo revisar la solicitud.');
 }finally{if(ukiRomoRevisionSerena===intento)ukiRomoRevisionSerena=null;}
}
async function ukiCartaApiSesion(){
 const token=await window.ukiMesasQAToken?.();
 if(!token)throw Error('Este equipo necesita autorización para recibir pedidos. Utiliza la autorización QR existente.');
 return token;
}
async function ukiCartaApiCambio(id,estado,motivo='',extra={}){
 const branch=ukiMesaBranch(),token=await ukiCartaApiSesion();
 const r=await fetch(UKI_CARTA_REMOTAS_API,{
  method:'PATCH',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},
  body:JSON.stringify({branch,id,estado,motivo,...extra}),signal:AbortSignal.timeout(15000)
 });
 const data=await r.json().catch(()=>({}));
 if(!r.ok||!data.ok)throw Error(String(data.error||'El servidor no confirmó la operación'));
 if(['aceptada','rechazada'].includes(estado)){
  try{window.ukiSeguimientoSolicitudResuelta?.(id,branch==='arica'?'uki:arica':branch==='serena'?'uki:serena':null);}catch{}
 }
 return data;
}
async function ukiCartaReservarRegistro(id,claimToken){
 if(!claimToken||!id)throw Error('Falta identificación de la solicitud original.');
 return ukiCartaApiCambio(id,'reservar','',{claimToken});
}
function ukiCartaPedidoAceptadoEnCaja(r){
 if(!r?.id)return false;
 return S.pedidos.some(p=>p.suc===S.suc&&p.estado!=='Cancelado'&&String(p.cartaSolicitudRemotaId||'')===String(r.id));
}
// Distinto de "pedido activo": una solicitud sigue vinculada a su pedido
// original aunque este se haya CANCELADO después de aceptarse. La aceptación
// remota es un hecho histórico; NO debe generar una alerta ni otra venta.
function ukiCartaSolicitudYaRegistrada(r){
 if(!r?.id)return false;
 if(window.ukiSolicitudPruebaRetirada?.(r.id,r.codigo_pedido))return true;
 const pedidos=(S.pedidos||[]).filter(p=>p.suc===S.suc);
 const remoto=String(r.id);
 if(pedidos.some(p=>String(p.cartaSolicitudRemotaId||'')===remoto))return true;
 // Compatibilidad MUY conservadora con cancelaciones antiguas sin ID remoto:
 // exigir folio, WhatsApp completo, mensaje original idéntico y un único candidato.
 // Nunca relacionar por los últimos cuatro dígitos ni solo por el nombre.
 const folio=String(r.codigo_pedido||'').trim().toLowerCase();
 const tel=ukiTelefonoNormalizado(r.telefono);
 const texto=String(r.mensaje||'').replace(/\s+/g,' ').trim();
 if(!folio||tel.length<8||texto.length<25)return false;
 const candidatos=pedidos.filter(p=>
  p.estado==='Cancelado'&&!String(p.cartaSolicitudRemotaId||'').trim()&&
  String(p.codigoCarta||'').trim().toLowerCase()===folio&&
  ukiTelefonoNormalizado(p.telefono)===tel&&
  String(p.textoOriginal||'').replace(/\s+/g,' ').trim()===texto
 );
 return candidatos.length===1;
}
// Auditoría SOLO de las aceptadas que siguen realmente sin registro visible.
// Un pedido cancelado se conserva en historial y NO cuenta en ventas/timbres.
function ukiCartaAceptadasSinVinculo(){
 return ukiCartaRemotasSucursal().filter(r=>r.estado==='aceptada'&&!ukiCartaSolicitudYaRegistrada(r));
}
let ukiCartaConfirmando=false;
async function ukiCartaConfirmarRespaldados(){
 if(ukiCartaConfirmando||ukiCartaRemotas.busy||!S.suc||!window.ukiCancelacionNubeLista?.())return;
 const rows=ukiCartaRemotasSucursal().filter(r=>r.estado==='pendiente'&&ukiCartaPedidoAceptadoEnCaja(r));
 if(!rows.length)return;
 ukiCartaConfirmando=true;
 try{
  for(const r of rows){
   if(!window.ukiCancelacionNubeLista?.()||r.branch!==ukiMesaBranch())break;
   try{
    const p=S.pedidos.find(p=>p.suc===S.suc&&p.estado!=='Cancelado'&&String(p.cartaSolicitudRemotaId||'')===String(r.id));
    const extra=p?.cartaReservaToken?{claimToken:p.cartaReservaToken,pedidoId:String(p.id)}:{};
    await ukiCartaApiCambio(r.id,'aceptada','',extra);r.estado='aceptada';
    if(p&&window.UKI_SEGUIMIENTO_AUTO_PAGO_QA_ENABLED===true)
     void window.ukiQAConfirmPaymentMethodAfterSave?.({storeId:r.branch==='arica'?'uki:arica':'uki:serena',solicitudId:r.id,pedido:p});
   }
   catch(e){ukiCartaRemotas.status='Pedido registrado en Uki; el estado de la bandeja sigue pendiente: '+String(e?.message||e);break}
  }
 }finally{ukiCartaConfirmando=false;ukiCartaRefrescoSilencioso()?.complete(ukiMesaBranch(),null,true);}
}
let ukiCartaRefrescoPantalla=null;
function ukiCartaRefrescoSilencioso(){
 if(!ukiCartaRefrescoPantalla)ukiCartaRefrescoPantalla=window.ukiCrearRefrescoCarta?.({
  branch:()=>S.suc?ukiMesaBranch():'',
  view:()=>S.vista,
  protectedWork:()=>S.busy||!!S.msg||cancelacionGuardando||ukiRectificacionGuardando||!!D.editando||
   !!ukiSolicitudWhatsAppActiva||!!ukiCartaRemotaActiva,
  showsPending:()=>['todos','por-confirmar'].includes(filtroCategoriaPedidos)&&!filtroCodigoCarta&&!filtroDiaPedidos&&!pedidosArchivoDia,
  render
 });
 return ukiCartaRefrescoPantalla;
}
async function ukiCartaRemotasActualizar(automatico=false,{soloLectura=false}={}){
 if(!S.suc||ukiCartaRemotas.busy||document.body.classList.contains('uki-operativo-bloqueado'))return;
 const branch=ukiMesaBranch();if(!branch)return;
 const sesionRomo=ukiRomoSesionSerena;
 const presentacion=ukiCartaRefrescoSilencioso();
 let leidas=null;
 const antes=JSON.stringify([ukiCartaRemotas.branch,ukiCartaRemotas.rows,ukiCartaRemotas.status,ukiRomoResumenSerena,ukiRomoActivosSerena,ukiRomoPuedeAceptarSerena]);
 ukiCartaRemotas.busy=true;ukiCartaRemotas.used=true;
 try{
  const token=await ukiCartaApiSesion();
  const r=await fetch(UKI_CARTA_REMOTAS_API+'?branch='+encodeURIComponent(branch),{
   headers:{Authorization:'Bearer '+token},cache:'no-store',signal:AbortSignal.timeout(15000)
  });
  const data=await r.json().catch(()=>({}));
  if(!r.ok||!data.ok)throw Error(String(data.error||'No se pudo consultar'));
  const romo=branch==='serena'&&sesionRomo===ukiRomoSesionSerena?data.romo:null;
  const horaServidor=Date.parse(String(data.ahoraServidor||''));
  if(Number.isFinite(horaServidor))ukiCartaReservaDesfaseServidorQA=horaServidor-Date.now();
  if(branch===ukiMesaBranch()&&sesionRomo===ukiRomoSesionSerena){
   ukiCartaRemotas.rows=Array.isArray(data.orders)?data.orders.filter(x=>x.branch===branch):[];
    ukiRomoResumenSerena=ukiRomoResumenDeLaSerena(romo,branch);
   ukiRomoActivosSerena=ukiRomoResumenDeLaSerena(romo,branch,'aceptada');
    ukiRomoPuedeAceptarSerena=branch==='serena'&&romo?.ok===true&&romo?.puedeAceptar===true;
   ukiCartaRemotas.branch=branch;
   ukiCartaRemotas.status=ukiCartaRemotas.rows.filter(x=>x.estado==='pendiente').length+
    ' solicitud(es) pendientes. Comprueba que el WhatsApp del cliente también haya llegado.';
   // El permiso solo se consulta si hay reservas vencidas y utiliza la
   // misma sesión que ya permite recibir pedidos en esta sucursal.
   ukiCartaRecuperacionPuedeQA=false;
   leidas=ukiCartaRemotas.rows.filter(r=>!ukiCartaSolicitudYaRegistrada(r));
   if(!presentacion?.blocked()&&ukiCartaRemotas.rows.some(ukiCartaReservaVencidaQA))
    void ukiCartaRecuperacionPermisoQA(branch);
   const sinVinculo=ukiCartaAceptadasSinVinculo().length;
   if(sinVinculo)ukiCartaRemotas.status+=' · '+sinVinculo+' aceptada(s) por revisar tras sincronizar la caja.';
  }
 }catch(e){if(S.suc&&branch===ukiMesaBranch()&&sesionRomo===ukiRomoSesionSerena){
  ukiRomoResumenSerena=[];
  ukiRomoActivosSerena=[];
  ukiRomoPuedeAceptarSerena=false;
  ukiCartaRemotas.status='Recepción de carta no disponible: '+String(e?.message||e);
 }}
 finally{
  ukiCartaRemotas.busy=false;
   presentacion?.complete(branch,leidas,antes!==JSON.stringify([ukiCartaRemotas.branch,ukiCartaRemotas.rows,ukiCartaRemotas.status,ukiRomoResumenSerena,ukiRomoActivosSerena,ukiRomoPuedeAceptarSerena]),!automatico);
 }
 // Conserva la conciliación existente solo en bandeja libre. La consulta de fondo no hace PATCH.
 if(!soloLectura&&S.vista==='pedidos'&&!presentacion?.blocked())void ukiCartaConfirmarRespaldados();
}
// Comprobación estricta del cierre: no usar una copia antigua de la bandeja.
// Si no hay red o autorización, NO declarar que faltan cero solicitudes.
async function ukiCartaRemotasVerificarCierre(){
 const branch=ukiMesaBranch();
 if(!S.suc||!branch)throw Error('Selecciona la sucursal antes de revisar el cierre.');
 const token=await ukiCartaApiSesion();
 const r=await fetch(UKI_CARTA_REMOTAS_API+'?branch='+encodeURIComponent(branch),{
  headers:{Authorization:'Bearer '+token},cache:'no-store',signal:AbortSignal.timeout(15000)
 });
 const data=await r.json().catch(()=>({}));
 if(!r.ok||!data.ok||!Array.isArray(data.orders))
  throw Error(String(data.error||'No se pudo verificar la bandeja de solicitudes de la carta.'));
 if(branch!==ukiMesaBranch())throw Error('La sucursal cambió durante la comprobación.');
 const items=data.orders.filter(x=>x.branch===branch);
 ukiCartaRemotas.rows=items;ukiCartaRemotas.branch=branch;ukiCartaRemotas.used=true;
 const pendientes=items.filter(x=>x.estado==='pendiente');
 ukiCartaRemotas.status=pendientes.length+' solicitud(es) pendientes, verificado antes del cierre.';
 return pendientes.map(x=>({
  id:String(x.id||''),codigo:String(x.codigo_pedido||''),
  cliente:String(x.cliente||'')
 }));
}
function ukiCartaRemotaFicha(r){
 const d=ukiWhatsAppDatosDesdeTexto(r.mensaje||'');
 d.codigoCarta=String(r.codigo_pedido||d.codigoCarta||'');
 d.cliente=String(r.cliente||d.cliente||'');
 d.telefono=String(r.telefono||d.telefono||'');
 const pendiente=r.estado==='pendiente';
 const reservado=pendiente&&r.en_reserva===true;
 const recibido=Date.parse(r.creado_en||'');
 const detalle=ukiWhatsAppFicha({id:r.id,suc:S.suc,estado:pendiente?'pendiente':'rechazada',
  codigoCarta:d.codigoCarta,cliente:d.cliente,telefono:d.telefono,
  codigoCliente:ukiCodigoWhatsApp(d.telefono),datos:d,
  creadoEn:Number.isFinite(recibido)?recibido:Date.now(),
  fechaISO:Number.isFinite(recibido)?new Date(recibido).toLocaleString('es-CL'):'Fecha por confirmar',
  motivo:r.motivo_rechazo||''},false);
 return '<div class="card order-card uki-carta-compacta"><p class="muted"><b>📲 Carta normal · '+
   (pendiente?'Por confirmar':'Rechazado')+'</b></p>'+
   '<p class="muted uki-whatsapp-check">Verifica el mensaje en WhatsApp antes de aceptarlo.</p>'+
   detalle+(reservado?ukiCartaReservaRelojHTMLQA(r)+'<p class="muted"><b>'+(
    ukiCartaReservaVencidaQA(r)?'Reserva vencida.':'En revisión en otro equipo.'
   )+'</b> '+(
    ukiCartaReservaVencidaQA(r)?'No se libera sola: comprueba que nadie haya registrado el pedido.':
    'Actualiza la bandeja antes de continuar. No ingreses este pedido de nuevo.'
   )+'</p>'+(
    ukiCartaReservaVencidaQA(r)&&ukiCartaRecuperacionPuedeQA?
    '<button class="sm uki-accion-recuperar" type="button" onclick="ukiCartaRecuperarReservaQA('+esc(JSON.stringify(r.id))+')">🔓 Recuperar solicitud</button>':''
   ):pendiente?'<div class="uki-solicitud-acciones">'+
   '<label class="uki-motivo-rechazo">Motivo del rechazo<select id="ukiCartaMotivo'+esc(r.id)+'" onchange="ukiMotivoRechazoCambio(this)"><option value="">Selecciona un motivo</option>'+
   ['Cliente canceló','Cliente no respondió','Producto no disponible','Otro motivo'].map(x=>'<option value="'+esc(x)+'">'+esc(x)+'</option>').join('')+'</select></label>'+
   '<button class="sm uki-accion-rechazar" type="button" disabled onclick="ukiCartaRemotaRechazar('+esc(JSON.stringify(r.id))+')">✕ Rechazar solicitud</button>'+
   '<div class="uki-separador-acciones" aria-hidden="true">o, si vas a preparar el pedido</div>'+
   '<button class="sm ok uki-accion-aceptar" type="button" onclick="ukiCartaRemotaAbrir('+esc(JSON.stringify(r.id))+')">✅ Aceptar y revisar</button></div>':'')+'</div>';
}
function ukiCartaRemotaAbrir(id){
 const r=ukiCartaRemotasSucursal().find(x=>x.id===id&&x.estado==='pendiente');
 if(!r)return aviso('La solicitud ya no está pendiente. Actualiza la bandeja.');
 if(window.ukiSolicitudPruebaRetirada?.(r.id,r.codigo_pedido))return aviso('Esta solicitud era un pedido de prueba y ya fue retirada.');
 if(r.en_reserva===true)return aviso('Esta solicitud se está revisando en otro equipo. Actualiza y verifica antes de continuar.');
 if(ukiCartaPedidoAceptadoEnCaja(r)){aviso('Este pedido ya figura en caja. Se confirmará tras sincronizar Firebase.');void ukiCartaConfirmarRespaldados();return}
 const folio=String(r.codigo_pedido||'').trim().toLowerCase();
 if(folio){
  const yaGuardado=(S.pedidos||[]).find(p=>ukiRegistroMismoOrigen(p,{
   cartaSolicitudRemotaId:id,codigoCarta:folio,telefono:r.telefono,texto:r.mensaje
  }));
  if(yaGuardado){
   aviso('Carta #'+folio+' ya fue registrada como pedido interno #'+yaGuardado.id+'. No aceptes ni cobres otra vez. Revisa el pedido existente.');
   return;
  }
 }
 const pegada=ukiSolicitudPegadaYaRecibida({
  codigoCarta:folio,telefono:r.telefono,texto:r.mensaje
 });
 if(pegada){aviso(pegada);return;}
 if(S.busy||document.body.classList.contains('uki-operativo-bloqueado')||!window.ukiCancelacionNubeLista?.()){
  aviso('Sincroniza la nube antes de aceptar. La solicitud continúa pendiente.');return;
 }
 if(ukiBorradorTieneContenido()&&!D.editando&&!ukiGuardarBorradorSinVista())return;
 D=ukiWhatsAppDatosDesdeTexto(String(r.mensaje||''));
 D.codigoCarta=String(r.codigo_pedido||D.codigoCarta||'');
 D.cliente=String(r.cliente||D.cliente||'');D.telefono=String(r.telefono||D.telefono||'');
 D.codigoCliente=ukiCodigoWhatsApp(D.telefono)||D.codigoCliente||'';
 D.cartaSolicitudRemotaId=id; // vínculo exacto, evita confundir pedidos con el mismo código de 3 dígitos
 D.pagado=false;D.editando=null;
 ukiCartaRemotaActiva=id;ukiSolicitudWhatsAppActiva=null;ukiBorradorActivo=null;modoNuevo='whatsapp';
 S.vista='nuevo';S.msg='Verifica el WhatsApp, ajusta pedido y pagos en el formulario habitual; se aceptará al guardar.';
 render();window.scrollTo({top:0,behavior:'instant'});
}
/**
 * Recuperación manual del dueño ante una reserva vencida y sin venta.
 * Un POST perdido pudo haber guardado un pedido cifrado en otro equipo.
 * Por ello NO se hace liberación automática y se exige doble comprobación.
 */
async function ukiCartaRecuperarReservaQA(id){
 const branch=ukiMesaBranch();
 if(!ukiCartaRecuperacionPuedeQA||!['arica','serena'].includes(branch))
  return aviso('Esta sesión o sucursal no puede recuperar reservas vencidas.');
 if(!window.ukiCancelacionNubeLista?.()||S.busy)
  return aviso('Sincroniza la caja y el historial antes de recuperar.');
 await ukiCartaRemotasActualizar();
 const r=ukiCartaRemotasSucursal().find(x=>x.id===id&&x.branch===branch);
 if(!r||!ukiCartaReservaVencidaQA(r))
  return aviso('Esta reserva ya cambió o no está vencida. Actualiza Pedidos.');
 if(ukiCartaSolicitudYaRegistrada(r)||ukiCartaPedidoAceptadoEnCaja(r))
  return aviso('Este pedido ya aparece registrado o en historial. No se liberó la reserva.');
 const nombreResponsable=String(window.prompt('¿Quién recupera Carta #'+r.codigo_pedido+
  '?\\nEscribe tu nombre para el registro de responsabilidad.','')||'').trim();
 if(nombreResponsable.length<3||nombreResponsable.length>80)
  return aviso('La reserva no se modificó: indica tu nombre (3 a 80 caracteres).');
 const motivo=String(window.prompt('¿Por qué necesitas recuperar Carta #'+r.codigo_pedido+
  '?\nEs obligatorio dejar el motivo (mínimo 5 caracteres).','Reserva vencida sin pedido registrado')||'').trim();
 if(motivo.length<5||motivo.length>200)
  return aviso('La reserva no se modificó: escribe un motivo de 5 a 200 caracteres.');
 if(!window.confirm('RECUPERAR SOLICITUD #'+r.codigo_pedido+
   '\n\nConfirma que revisaste pedidos registrados, historial y caja de ESTA sucursal, y que otro trabajador NO está terminando el pedido.'+
   '\n\nEsto solo libera la reserva. No registra venta, pago ni timbre.'))return;
 try{
  const token=await ukiCartaApiSesion();
  if(!token)throw Error('Inicia sesión en Pedidos con tu acceso habitual.');
  const response=await fetch(UKI_CARTA_REMOTAS_API,{
   method:'PATCH',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},
   body:JSON.stringify({branch,id,estado:'recuperar',nombreResponsable,motivo,confirmoSinPedido:true}),
   signal:AbortSignal.timeout(15000)
  });
  const data=await response.json().catch(()=>({}));
  if(!response.ok||data.ok!==true||data.id!==id||data.branch!==branch||
     data.estado!=='pendiente'||data.reservaLiberada!==true)
   throw Error(data.error||'La reserva cambió o no fue liberada');
  aviso('Reserva de Carta #'+r.codigo_pedido+' liberada por '+nombreResponsable+', con motivo registrado.');
  await ukiCartaRemotasActualizar();
 }catch(error){aviso('No se pudo recuperar la solicitud: '+String(error.message||error))}
}

async function ukiCartaRemotaRechazar(id){
 const r=ukiCartaRemotasSucursal().find(x=>x.id===id&&x.estado==='pendiente');
 if(!r)return aviso('La solicitud ya fue procesada.');
 if(r.en_reserva===true)return aviso('Esta solicitud está reservada. No se puede rechazar desde este equipo.');
 const motivo=String($('ukiCartaMotivo'+id)?.value||'').trim();
 if(!['Cliente canceló','Cliente no respondió','Producto no disponible','Otro motivo'].includes(motivo))
  return aviso('Selecciona el motivo de rechazo.');
 if(!window.confirm('¿Rechazar la solicitud de '+r.cliente+'? No sumará venta, caja ni timbres.'))return;
 try{
  await ukiCartaApiCambio(id,'rechazada',motivo);
  r.estado='rechazada';r.motivo_rechazo=motivo;
  if(ukiCartaRemotaActiva===id)ukiCartaRemotaActiva=null;
  aviso('Solicitud rechazada y archivada, sin registrar venta.');
 }catch(e){aviso('No se pudo rechazar: '+String(e?.message||e))}
}
// La lectura se puede hacer durante un cobro; el refresco visual espera.
setInterval(()=>{if(S.suc&&!ukiCartaRemotas.busy&&document.visibilityState!=='hidden')
 void ukiCartaRemotasActualizar(true);},30000);
