/* Uki Sushi · Carta normal → panel. SOLO solicitudes pendientes, nunca caja.
 * WhatsApp externo NO comunica si el cliente finalmente pulsó "Enviar".
 * No modificar ventas/cierres hasta "Guardar pedido" y nube sincronizada.
 */
const UKI_CARTA_REMOTAS_API='https://uki-sushi-pedidos.vercel.app/api/carta-solicitudes-live';
const UKI_ROMO_EVENTOS_API='https://romos-sushi-panel.vercel.app/api/romo-bandeja-eventos';
let ukiCartaRemotaActiva=null;
let ukiRegalosCuentaDisponibleV1=false,ukiRegalosCuentaRomoDisponibleV1=false;
let ukiCartaRemotas={rows:[],branch:'',busy:false,used:false,status:'Pulsa Actualizar para consultar pedidos de carta normal.'};
let ukiCartaCursorBandeja=null; // Solo memoria de esta página y sesión, nunca disco.
let ukiRomoResumenSerena=[];
let ukiRomoActivosSerena=[];
let ukiRomoRechazadosSerena=[],ukiRomoCierreSerena=null,ukiRomoPuedeManualSerena=false;
let ukiRomoPuedeAceptarSerena=false,ukiRomoRevisionSerena=null;
let ukiRomoSesionSerena=0,ukiRomoFormularioSerena=null;
let ukiRomoManualPausado=null,ukiRomoCambioMarca=0;
const UKI_ROMO_MEDIOS=['Efectivo','Transferencia','Débito','Crédito','Edenred','Junaeb','Otro'];
let ukiCartaRecuperacionPuedeQA=false;
// La revisión puede vencer. Una reserva de guardado incierto nunca vence automáticamente.
let ukiCartaReservaDesfaseServidorQA=0;
let ukiCartaReservaAudioQA=null;
const ukiCartaReservaAlertasEmitidasQA=new Set();
const ukiCartaRevisionesConsultadas=new Set();
let ukiCartaRevisionActiva=null,ukiCartaAbriendoRevision=false,ukiCartaActividadTimer=null;
function ukiCartaRevisionActual(id){
 const r=ukiCartaRevisionActiva;
 return r&&r.id===String(id||'')&&r.id===ukiCartaRemotaActiva&&r.suc===S.suc&&
   S.vista==='nuevo'&&D.cartaSolicitudRemotaId===r.id?r:null;
}
function ukiCartaAnotarActividad(e){
 const r=ukiCartaRevisionActual(ukiCartaRemotaActiva);
 if(!r||!e.isTrusted||!e.target?.closest?.('#app')||D.cartaReservaToken||ukiCartaReservaEnCurso)return;
 // Una escritura breve agrupa la actividad real del formulario, sin tráfico en reposo.
 if(ukiCartaActividadTimer?.ref===r)return;
 clearTimeout(ukiCartaActividadTimer?.timer);
 const timer=setTimeout(async()=>{
  try{
   if(ukiCartaRevisionActual(r.id)!==r||D.cartaReservaToken||ukiCartaReservaEnCurso)return;
   const data=await ukiCartaApiCambio(r.id,'renovar','',{claimToken:r.token},r.branch);
   if(data.id===r.id&&data.estado==='en_revision')r.hasta=data.reserva_hasta;
  }catch{/* Guardar verifica el titular en el servidor antes de tocar caja. */}
  finally{if(ukiCartaActividadTimer?.ref===r)ukiCartaActividadTimer=null;}
 },500);
 ukiCartaActividadTimer={ref:r,timer};
}
for(const n of ['input','change','click'])document.addEventListener(n,ukiCartaAnotarActividad,true);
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
 if(r.reserva_revision===true)return '<div class="uki-reserva-contador" data-uki-revision-corta="1" data-uki-reserva-id="'+
  esc(String(r.id))+'" data-uki-reserva-fin="'+esc(String(r.reserva_hasta))+
  '" style="margin:9px 0;padding:10px;border:1px solid #e5d6c7;border-radius:10px;background:#fffaf4">'+
  '<p style="margin:0"><b>Se libera si no hay actividad · <span data-uki-reloj-tiempo>'+ukiCartaReservaFormatoQA(seg)+
  '</span></b></p><p class="muted" data-uki-reloj-aviso style="margin:4px 0 0">'+
  (seg<=0?'Comprobando disponibilidad…':'Otro equipo está revisando esta solicitud.')+'</p></div>';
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
  if(card.dataset.ukiRevisionCorta==='1'){
   if(avisoReloj)avisoReloj.textContent=seg<=0?'Comprobando disponibilidad…':'Otro equipo está revisando esta solicitud.';
   const llave=String(card.dataset.ukiReservaId)+'|'+String(fin);
   if(seg<=0&&document.visibilityState==='visible'&&!ukiCartaRemotas.busy&&!ukiCartaRevisionesConsultadas.has(llave)){
    ukiCartaRevisionesConsultadas.add(llave);
    void ukiCartaRemotasActualizar(true,{soloLectura:true});
   }
   return;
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
 return data.orders.slice(0,1400).filter(p=>{
  if(!p||p.marca!=='romo'||p.estado!==estado||
     !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(p.id||'')||
     typeof p.codigo_pedido!=='string'||p.codigo_pedido.length>60||
     !Number.isFinite(Date.parse(p.creado_en||''))||ids.has(p.id)||
     (estado==='aceptada'&&(!Number.isSafeInteger(p.folio)||p.folio<1)))return false;
  ids.add(p.id);return true;
 }).map(p=>({id:p.id,codigo_pedido:p.codigo_pedido,creado_en:p.creado_en,marca:'romo',estado,
  origenManual:p.origenManual===true,
  cliente:p.cliente||'',telefono:p.telefono||'',mensaje:p.mensaje||'',modalidad:p.modalidad||'',
  total_indicado:p.total_indicado,motivo_rechazo:p.motivo_rechazo||'',en_reserva:p.en_reserva===true,
  ...(estado==='aceptada'?{folio:p.folio,fechaISO:p.registrado_en||p.creado_en,pagado:p.pagado===true,
   estadoCaja:p.estadoCaja||'Pendiente',turnoId:p.turnoId||null,fechaTurno:p.fechaTurno||null}:{})}));
}
let ukiRomoDiaPedidos=null,ukiRomoTurnoCompleto=false;
async function ukiRomoConsultarArchivoAnterior(){
 if(ukiMesaBranch()!=='serena')return;
 const target=document.getElementById('ukiRomoArchivoAnteriorEstado'),sesion=ukiRomoSesionSerena;
 if(!target||target.dataset.cargando==='1')return;
 target.dataset.cargando='1';target.textContent='Consultando los registros anteriores…';
 try{
  const token=await ukiCartaApiSesion();
  const r=await fetch(UKI_CARTA_REMOTAS_API+'?branch=serena&modo=archivo-romo-anterior',{
   cache:'no-store',headers:{Authorization:'Bearer '+token},signal:AbortSignal.timeout(15000)
  });
  const d=await r.json();
  if(!target.isConnected||sesion!==ukiRomoSesionSerena)return;
  if(!r.ok||d?.ok!==true||!Array.isArray(d.orders))throw Error(d?.error||'No se pudo consultar el archivo anterior.');
  const filas=d.orders.slice(0,250).map(x=>'<p>'+esc(x.codigo||'Sin código')+' · '+esc(x.fecha?fechaTxt(x.fecha):'Sin fecha')+' · '+
   (x.estado==='aceptada'?(x.cobrado?'Registrado · cobrado':'Registrado · por cobrar'):x.estado==='pendiente'?'Pendiente anterior':'Rechazado')+'</p>');
  target.innerHTML=(!d.turnoCompleto?'<p>Consulta parcial. No vuelvas a registrar pedidos que ya cobraste.</p>':'')+
   (filas.join('')||'<p>No se encontraron registros en esta consulta. Eso no confirma que no existan otros pedidos.</p>');
 }catch(e){
  if(target.isConnected&&sesion===ukiRomoSesionSerena)target.textContent=e.message||'No se pudo consultar el archivo anterior.';
 }finally{delete target.dataset.cargando;}
}
function ukiRomoArchivoAnteriorUI(){
 if(ukiMesaBranch()!=='serena')return '';
 return '<details class="card"><summary>Consultar pedidos de la caja anterior de Romo</summary>'+
  '<p class="muted">Solo consulta. Estos pedidos no se agregan al cierre de Uki ni se cobran nuevamente.</p>'+
  '<button class="sm" type="button" onclick="void ukiRomoConsultarArchivoAnterior()">Ver registros anteriores</button>'+
  '<div id="ukiRomoArchivoAnteriorEstado" role="status"></div></details>';
}
function ukiRomoFechaPedido(r){return r.fechaTurno||fechaLocalRegistro(r.fechaISO||r.creado_en);}
function ukiRomoPedidoEnTurno(r,c){
 return Boolean(c?.turnoId&&c.estado==='abierto'&&r.turnoId===c.turnoId);
}
async function ukiRomoConsultarDiaPedidos(fecha,{forzar=false}={}){
 if(ukiRomoCajaUnicaActiva||ukiMesaBranch()!=='serena'||typeof fecha!=='string'||!/^\d{4}-\d\d-\d\d$/.test(fecha))return;
 if(ukiRomoDiaPedidos?.fecha===fecha&&(ukiRomoDiaPedidos.busy||(!forzar&&ukiRomoDiaPedidos.ok)))return;
 const e=ukiRomoDiaPedidos={fecha,busy:true,ok:false,aceptadas:[],solicitudes:[]},sesion=ukiRomoSesionSerena;
 const vigente=()=>ukiMesaBranch()==='serena'&&ukiRomoSesionSerena===sesion&&e===ukiRomoDiaPedidos;
 if(S.vista==='pedidos')render();
 try{
  const token=await ukiCartaApiSesion();if(!vigente())return;
  const r=await fetch(UKI_CARTA_REMOTAS_API,{method:'PATCH',cache:'no-store',signal:AbortSignal.timeout(15000),
   headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({action:'romo-pedidos-dia',branch:'serena',fecha})});
  const d=await r.json().catch(()=>null);if(!vigente())return;
  if(!r.ok||d?.ok!==true||d.branch!=='serena'||d.storeId!=='romo:serena'||d.fecha!==fecha||!Array.isArray(d.orders))
   throw Error(d?.error||'No se pudo comprobar ese día de Romo.');
  e.aceptadas=ukiRomoResumenDeLaSerena(d,'serena','aceptada');
  e.solicitudes=[...ukiRomoResumenDeLaSerena(d,'serena','pendiente'),...ukiRomoResumenDeLaSerena(d,'serena','rechazada')];
  e.ok=true;
 }catch(err){e.error=err.message;}
 finally{e.busy=false;if(vigente()&&S.vista==='pedidos')render();}
}
function ukiRomoAvisoDiaPedidos(fecha){
 const e=ukiRomoDiaPedidos;
 if(ukiMesaBranch()!=='serena'||!fecha)return '';
 if(e?.fecha===fecha&&(e.busy||e.ok))return e.busy?'<p class="muted" role="status">Consultando pedidos de Romo…</p>':'';
 return '<p class="muted" role="status">'+esc(e?.fecha===fecha&&e.error?e.error:'Falta consultar el archivo de Romo para este día.')+'</p>'+
  '<button type="button" class="sm" onclick="void ukiRomoConsultarDiaPedidos(\''+esc(fecha)+'\',{forzar:true})">Consultar pedidos de Romo</button>';
}
function ukiRomoInicioResumen(){
 if(ukiRomoCajaUnicaActiva||ukiMesaBranch()!=='serena')return '';
 const actual=ukiRomoCierreSerena,c=actual?.estado==='abierto'?actual:null;
 return '<section class="card uki-romo-cierre"><h2 class="uki-romo-cierre-encabezado">Resumen · Romo</h2>'+
  (c?'<p class="muted">Turno abierto · '+esc(c.fecha)+'</p>'+
   '<div class="kpis" aria-label="Resumen de ventas de Romo">'+[
    ['Venta del turno',fmt(Object.values(c.totales).reduce((a,b)=>a+b,0)+ukiRomoTotalApps(c.movimientosExtra))],['Pedidos',c.registrados],
    ['Deliverys repartidor',Number.isSafeInteger(c.deliverys)?fmt(c.deliverys):'Por consultar'],['Efectivo en caja',fmt(c.efectivoEsperado)]
   ].map(([k,v])=>'<div class="kpi"><span>'+esc(k)+'</span><strong>'+esc(v)+'</strong></div>').join('')+'</div>':
   '<p class="muted">'+(actual?.estado==='cerrado'||ukiRomoPrecierre?.data&&ukiRomoPrecierre.data.caja?.estado!=='abierto'?
    'No hay un turno abierto de Romo. Los cierres anteriores están en Historial.':'En cuanto se confirme un turno abierto, aquí aparecerá su resumen.')+'</p>')+
  '<div class="actions"><button type="button" class="sm" onclick="ukiAbrirPedidosRomo()">Ver pedidos de Romo</button> '+
  (c?'<button type="button" class="sm" onclick="ukiAbrirResumenTurnoRomo()">Ver resumen de caja</button> ':ukiRomoBotonHistorial())+
  '<button type="button" class="sm" onclick="void ukiRomoRefrescarCierre()">Actualizar resumen</button></div></section>';
}
function ukiRomoFechaTurnoActual(){
 return ukiRomoCierreSerena?.estado==='abierto'?ukiRomoCierreSerena.fecha:ukiRomoHoyChile();
}
function ukiCartaOrdenPrioridad(uki,romo){
 if(!romo.length)return uki.map(p=>({p,marca:'uki'}));
 return [...uki.map(p=>({p,marca:'uki'})),...romo.map(p=>({p,marca:'romo'}))]
  .sort((a,b)=>(Date.parse(b.p.creado_en||'')||0)-(Date.parse(a.p.creado_en||'')||0));
}
function ukiRomoMezclarRegistrados(uki,romo){
 const rows=uki.map(p=>({p,marca:'uki'}));
 if(!romo.length)return rows;
 const fecha=({p})=>Number(p.registradoEn)||Date.parse(p.fechaISO||'')||0;
 return [...rows,...romo.map(p=>({p,marca:'romo'}))].sort((a,b)=>fecha(b)-fecha(a));
}
function ukiRomoCategoriaRegistrado(p,id){
 return id==='todos'||(id==='cancelados'&&p.estadoCaja==='Cancelado')||
  (p.estadoCaja!=='Cancelado'&&((id==='pendientes'&&p.estadoCaja==='Pendiente')||
    (id==='sin-pago'&&!p.pagado)||(id==='pagados'&&p.pagado)||(id==='entregados'&&p.estadoCaja==='Entregado')));
}
const UKI_ROMO_ETIQUETA_PEDIDO='<span class="uki-romo-origen">ROMO</span>';
let ukiRomoResumenTurnoDetalle=null,ukiRomoBorradorCierre=null,ukiRomoGuardandoPlan=false;
function ukiRomoEstaEnResumen(){
 return ukiMesaBranch()==='serena'&&S.vista==='caja'&&['resumen','cierre'].includes(cajaTab)&&movimientoMarca==='romo';
}
function ukiAbrirResumenTurnoRomo(){
 if(ukiMesaBranch()!=='serena')return;
 movimientoMarca='romo';cajaTab='resumen';ir('caja');
}
function ukiAbrirMovimientosRomo(tab){
 if(ukiMesaBranch()!=='serena'||!Object.hasOwn(UKI_ROMO_MOV_TAB,tab))return;
 movimientoMarca='romo';movimientoTab=tab;cambiarCajaTab('movimientos');
}
async function ukiRomoCargarResumenTurno({forzar=false}={}){
 if(ukiRomoCajaUnicaActiva)return;
 if(!ukiRomoEstaEnResumen()||ukiRomoResumenTurnoDetalle?.busy&&!forzar)return;
 const e=ukiRomoResumenTurnoDetalle={busy:true,ok:false,info:null,error:''},sesion=ukiRomoSesionSerena;
 const vigente=()=>sesion===ukiRomoSesionSerena&&e===ukiRomoResumenTurnoDetalle&&ukiMesaBranch()==='serena';
 render();
 try{
  const x=await ukiRomoLeerResumenTurno(vigente);
  if(vigente()){e.ok=true;e.info=x;}
 }catch(err){if(vigente())e.error=err.message;}
 finally{e.busy=false;if(vigente()&&ukiRomoEstaEnResumen())render();}
}
async function ukiRomoLeerResumenTurno(vigente){
  const token=await ukiCartaApiSesion();if(!vigente())return;
  const r=await fetch(UKI_CARTA_REMOTAS_API,{method:'PATCH',cache:'no-store',signal:AbortSignal.timeout(15000),
   headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
   body:JSON.stringify({action:'romo-resumen-turno',branch:'serena'})});
  const d=await r.json().catch(()=>null);
  if(!r.ok||d?.ok!==true||d.storeId!=='romo:serena'||d.branch!=='serena'||!Object.hasOwn(d,'resumen'))
   throw Error(d?.error||'No se pudo consultar el resumen de Romo.');
  const x=d.resumen;
  if(x!==null&&(!x||!['abierto','cerrado'].includes(x.estado)||!/^\d{4}-\d\d-\d\d$/.test(x.fecha||'')||
    ![x.venta,x.ventaSinDelivery,x.efectivoEsperado,x.final,x.gastos?.gastos,x.delivery?.total].every(Number.isSafeInteger)||
    ![x.delivery.pedidos,x.delivery.manuales,x.movimientos].every(a=>Array.isArray(a)&&a.length<=500)||
    !ukiRomoDesgloseValido(x.gastos)||!ukiRomoExtrasValidos(x.extra)||!ukiRomoValidaComplementos(x.complementos)))
   throw Error('No se pudo comprobar el detalle de Romo.');
  return x;
}
function ukiRomoResumenTurnoVista({cierre=false}={}){
 const e=ukiRomoResumenTurnoDetalle,x=e?.info;
 const rep='<button type="button" class="sm" '+(e?.busy?'disabled':'')+' onclick="void ukiRomoCargarResumenTurno()">'+
  (e?.busy?'Consultando Romo…':'Actualizar resumen')+'</button>';
 const cab='<section class="card uki-romo-cierre"><h2 class="uki-romo-cierre-encabezado">'+(cierre?'Cierre · Romo’s Sushi La Serena':'Resumen de caja · Romo')+'</h2>';
 if(x?.estado==='cerrado')return cab+'<p class="muted">No hay un turno de Romo abierto para '+(cierre?'cerrar.':'mostrar.')+
  ' Los cierres guardados están en Historial.</p>'+ukiRomoIrInicioTurnoBoton()+' '+
  '<button type="button" class="sm" onclick="ukiRomoAbrirHistorial(\''+esc(x.fecha)+'\')">Ver último cierre en Historial</button> '+rep+'</section>';
 if(!x)return cab+'<p class="muted" role="status">'+esc(e?.error||
  (e?.busy?'Consultando el turno…':e?.ok?'No hay un turno abierto de Romo.':'Consulta el resumen de Romo.'))+'</p>'+
  (e?.ok?ukiRomoIrInicioTurnoBoton()+' '+ukiRomoBotonHistorial():'')+rep+'</section>';
 const d=x.delivery,g=x.gastos,c=x.complementos,extra=x.extra;
 const kpis='<div class="kpis">'+[['Venta del turno',x.venta],['Sin delivery',x.ventaSinDelivery],['Gastos',g.gastos],['Efectivo esperado',x.efectivoEsperado]]
  .map(([k,v])=>'<div class="kpi"><span>'+esc(k)+'</span><strong>'+fmt(v)+'</strong></div>').join('')+'</div>';
 const tarjeta=(titulo,body)=>'<section class="card"><h2>'+esc(titulo)+'</h2>'+body+'</section>';
 const detalle=(id,titulo,body)=>'<details class="card" id="'+id+'"><summary><b>'+esc(titulo)+'</b></summary>'+body+'</details>';
 const atajo=(tab,nombre)=>'<button type="button" class="sm" onclick="ukiAbrirMovimientosRomo(\''+tab+'\')">'+esc(nombre)+'</button>';
 const movFila=m=>row([m.concepto||UKI_ROMO_MOV_NOMBRE[m.tipo],m.medio,m.responsable,m.reversado?'Corregido, no suma':''].filter(Boolean).join(' · '),fmt(m.monto));
 const lista=(ts)=>x.movimientos.filter(m=>ts.includes(m.tipo)).map(movFila).join('')||'<p class="muted">Sin movimientos registrados.</p>';
 const filas=d.pedidos.map(p=>row('Interno #'+p.folio+(p.carta?' · Carta #'+p.carta:'')+' · '+(p.cliente||'Sin nombre')+
  ' · '+(p.entregado?'Entregado':'Por entregar')+' · '+(p.cobrado?'Cobrado':'Por cobrar')+
  (p.montoOtroLocal?' · Cobrado en '+(p.otroLocal||'otro local')+' '+fmt(p.montoOtroLocal):''),fmt(p.monto))).join('');
 const manuales=d.manuales.map(movFila).join('');
 const medios=detalle('ukiRomoDetalleMedios','Pedidos cobrados por medio de pago · '+fmt(x.venta),
  Object.entries(x.medios).map(([k,v])=>{
   const pagos=(x.auditoria?.pagosDetalle||[]).filter(p=>p.medios[k]>0);
   return row(k,fmt(v))+(pagos.length?'<details class="inner-details"><summary>Ver pedidos · '+pagos.length+'</summary>'+
    pagos.map(p=>row(ukiRomoRefCierre(p),fmt(p.medios[k]))).join('')+'</details>':'');
  }).join(''));
 return (cierre?cab+'<p class="muted">Turno '+esc(x.fecha)+' · Abierto</p>'+
  row('Pedidos del día',x.registrados)+row('Pedidos pagados',x.pagados)+Object.entries(x.medios).map(([m,n])=>row(m,fmt(n))).join('')+
  row('Venta total con delivery',fmt(x.venta),'sub')+row('Venta sin delivery',fmt(x.ventaSinDelivery))+rep+'</section>':
  cab+'<p class="muted">Turno '+esc(x.fecha)+' · Abierto</p>'+kpis+rep+'</section>'+
  tarjeta('Resumen del turno',row('Pedidos registrados',x.registrados)+row('Pedidos cobrados',x.pagados)+row('Por cobrar',x.porCobrar)+
   row('Por entregar',x.porEntregar)+row('Deliverys registrados para el repartidor',fmt(d.total))+
   row('Delivery cobrado en Romo',fmt(d.cobradoEnRomo))+row('Delivery cobrado en otro local',fmt(d.cobradoFuera))+
   row('Pago al repartidor del turno',fmt(g.repartidorDia))+row('Abono a saldos anteriores',fmt(g.repartidorAnterior))))+
  (cierre?ukiRomoAuditoriaCierre(x,detalle,medios)+ukiRomoTarjetaRepartidorCierre(x,atajo):'')+
  detalle('ukiRomoDetalleDelivery','🛵 Ver los '+(d.pedidos.length+d.manuales.length)+' deliverys uno por uno',
   '<h3>Deliverys de pedidos · '+d.pedidos.length+'</h3>'+(filas||'<p class="muted">Sin deliverys de pedidos.</p>')+
   row('Subtotal pedidos',fmt(d.pedidosMonto))+'<h3>Deliverys ingresados manualmente · '+d.manuales.length+'</h3>'+
   (manuales||'<p class="muted">Sin deliverys manuales.</p>')+row('Subtotal manuales (no es venta)',fmt(d.manualesMonto))+
   row('Total para el repartidor',fmt(d.total),'final')+
   '<p class="muted">Incluye los deliverys no cancelados, aunque aún no estén entregados. El delivery manual no aumenta las ventas ni es un pago al repartidor.</p>'+
   atajo('delivery','Ir a Delivery manual')+' '+atajo('repartidor','Ir a Pago repartidor'))+
  detalle('ukiRomoDetalleGastos','🧾 Ver detalle de gastos · '+x.movimientos.filter(m=>m.tipo==='gasto'&&!m.reversado).length+' · '+fmt(g.gastos),
   row('Gastos en efectivo',fmt(g.gastosEfectivo))+lista(['gasto'])+
   '<p class="muted">Caja chica se lleva aparte.</p>'+atajo('gastos','Ir a Gastos de Romo'))+
  detalle('ukiRomoDetalleMovimientos','Ver gastos y demás movimientos',
   row('Apps · ventas manuales',fmt(ukiRomoTotalApps(extra)))+lista(['app'])+
   row('Pago total al repartidor',fmt(d.pagoRepartidor))+lista(['reparto-dia','reparto-anterior'])+
   row('Propinas (aparte)',fmt(c.propinas))+lista(['propina-manual'])+
   row('Retiros',fmt(g.retiros))+lista(['retiro'])+
   row('Gastos de caja chica',fmt(extra.chicaGastos))+
   row('Saldo de caja chica',extra.chicaInicial===null?'Sin base':fmt(extra.chicaInicial-extra.chicaGastos))+
   lista(['chica-inicial','chica-gasto'])+atajo('gastos','Abrir Movimientos de Romo'))+
  (cierre?'':medios)+
  tarjeta(cierre?'Resultado final':'Resultado final · Romo',row('Venta total con delivery',fmt(x.venta))+row('− Pago de repartos del día',fmt(g.repartidorDia),'neg')+
   (g.repartidorAnterior?row('− Abono saldos anteriores',fmt(g.repartidorAnterior),'neg'):'')+row('Venta - pagos al repartidor',fmt(x.venta-d.pagoRepartidor))+
   row('− Gastos',fmt(g.gastos),'neg')+row('Venta total - gastos',fmt(x.venta-g.gastos),'sub')+
   row('Total final (venta - pago delivery - gastos)',fmt(x.final),'final')+
   row('Efectivo que queda en caja, sin propinas',fmt(x.efectivoEsperado))+row('Propinas (aparte)',fmt(c.propinas))+
   (c.propinasEfectivo?row('De ellas, en efectivo',fmt(c.propinasEfectivo)):''))+
  (cierre?ukiRomoCuadreCierre(x):'');
}
function ukiRomoRefCierre(p){
 return (p.folio?'Interno #'+p.folio+' · ':'')+(p.carta?'Carta #'+p.carta+' · ':'')+(p.cliente||'Sin nombre');
}
function ukiRomoAuditoriaCierre(x,detalle,medios){
 const a=x.auditoria||{},ext=a.externos||[],timbres=a.timbres||[];
 return detalle('ukiRomoCierreExterno','🏬 Cobros en otros locales · No suma a caja',
   ext.length?ext.map(p=>row(ukiRomoRefCierre(p)+' · '+p.local+' · Productos '+fmt(p.productos)+' · Delivery '+fmt(p.envio),fmt(p.productos+p.envio))).join(''):
    '<p class="muted">Sin cobros de pedidos de Romo en otros locales.</p>')+medios+
  detalle('ukiRomoCierreTimbres','🎫 Auditoría de timbres del turno · '+timbres.length+' generados',
   row('Marcados como enviados',timbres.filter(p=>p.enviado).length)+
   row('Sin confirmación',timbres.filter(p=>!p.enviado).length)+
   timbres.map(p=>row(ukiRomoRefCierre(p),p.enviado?'Enviado':'Pendiente')).join(''));
}
function ukiRomoPlanDraft(x){
 if(!ukiRomoBorradorCierre||ukiRomoBorradorCierre.id!==x.id){
  const p=x.reparto||{};
  ukiRomoBorradorCierre={id:x.id,habitual:p.habitual||'',repartidor:p.repartidor||'',base:p.base==null?'':String(p.base),
   responsable:p.responsable||'',observaciones:p.observaciones||'',contado:'',aviso:'',error:''};
 }
 return ukiRomoBorradorCierre;
}
function ukiRomoPlanCampo(campo,v){
 const b=ukiRomoBorradorCierre,x=ukiRomoResumenTurnoDetalle?.info;
 if(!b||b.id!==x?.id||!['habitual','repartidor','base','responsable','observaciones','contado'].includes(campo))return;
 b[campo]=v;
 if(campo==='base'||campo==='contado'){
  const el=document.getElementById(campo==='base'?'ukiRomoRepartoTotal':'ukiRomoCuadreTexto');
  if(el){
   const n=String(v).trim()===''?null:Number(v);
   el.textContent=campo==='base'?(n===null?'Sin base configurada':fmt(x.delivery.total+n)):ukiRomoTextoCuadre(x,v);
  }
 }
}
function ukiRomoCampoPlan(b,campo,label,opts=''){
 const id='ukiRomoPlan-'+campo+'-'+b.id;
 if(ukiRomoGuardandoPlan)opts+=' disabled';
 return '<label for="'+id+'">'+esc(label)+'</label><input id="'+id+'" '+opts+' value="'+esc(b[campo])+'" oninput="ukiRomoPlanCampo(\''+campo+'\',this.value)">';
}
function ukiRomoTarjetaRepartidorCierre(x,atajo){
 const d=x.delivery,b=ukiRomoPlanDraft(x),abierto=x.estado==='abierto',plan=x.reparto||{};
 const total=b.base===''?'Sin base configurada':fmt(d.total+Number(b.base));
 return '<section class="card uki-romo-cierre"><h2 class="uki-romo-cierre-encabezado">🛵 Pago al repartidor de Romo</h2>'+
  '<p class="muted">Incluye los repartos registrados aunque el cliente pague en otro local. La base y el total calculado no registran un pago.</p>'+
  (abierto?ukiRomoCampoPlan(b,'habitual','Repartidor habitual (se guarda para próximos turnos)','maxlength="80"')+
   ukiRomoCampoPlan(b,'repartidor','Repartidor de este turno','maxlength="80"')+
   ukiRomoCampoPlan(b,'base','Base diaria ($)','type="number" min="0" max="100000000" step="1" inputmode="numeric"')+
   '<button type="button" class="sm" onclick="void ukiRomoGuardarCierrePlan(false)" '+(ukiRomoGuardandoPlan?'disabled':'')+'>Guardar datos del repartidor</button>':
   row('Repartidor habitual',plan.habitual||'No indicado')+row('Repartidor de este turno',plan.repartidor||'No indicado')+
   row('Base diaria',plan.base==null?'No configurada':fmt(plan.base)))+
  row('Deliverys de pedidos ('+d.pedidos.length+')',fmt(d.pedidosMonto))+row('Deliverys manuales ('+d.manuales.length+')',fmt(d.manualesMonto))+
  row('Total de '+(d.pedidos.length+d.manuales.length)+' deliverys',fmt(d.total),'sub')+
  '<div class="row final"><span>Total calculado para repartidor</span><b id="ukiRomoRepartoTotal">'+esc(total)+'</b></div>'+
  (b.error?'<p role="alert">'+esc(b.error)+'</p>':b.aviso?'<p role="status">'+esc(b.aviso)+'</p>':'')+
  (abierto?atajo('repartidor','Registrar pago al repartidor'):'')+'</section>';
}
function ukiRomoTextoCuadre(x,contado){
 const n=String(contado).trim()===''?null:Number(contado);
 return n===null?'⚠️ Falta conteo físico obligatorio':!Number.isSafeInteger(n)||n<0||n>100000000?'Ingresa un monto válido, sin decimales':
  n===x.efectivoEsperado?'✅ Caja exacta':n>x.efectivoEsperado?'Sobrante: '+fmt(n-x.efectivoEsperado):'Faltante: '+fmt(x.efectivoEsperado-n);
}
function ukiRomoCuadreCierre(x){
 const b=ukiRomoPlanDraft(x),pend=x.pedidosPendientes||[],sol=x.solicitudes;
 const solicitudes=Array.isArray(sol)?(sol.length?'<h2>⛔ No se puede cerrar: '+sol.length+' solicitud(es) sin confirmar</h2>'+
  sol.map(p=>row(ukiRomoRefCierre(p),'Por confirmar')).join('')+
  '<button type="button" class="big" onclick="ukiAbrirPedidosMarcaCierre(\'romo\')">Ir a Pedidos y resolver solicitudes</button>':'<p class="muted">✅ Sin solicitudes pendientes en la bandeja cargada. Antes de cerrar se comprobará también la bandeja en línea.</p>'):
  '<p class="muted">No se pudo confirmar la bandeja de Romo. Actualiza antes de continuar.</p>';
 return (pend.length?'<section class="card" style="border:2px solid #bd4d1b"><h2>⚠️ Pedidos pendientes de pago · '+pend.length+'</h2>'+
  '<p class="muted">Revisa estos pedidos antes de cerrar. Si decides cerrar, seguirán registrados como pendientes.</p>'+
  pend.map(p=>row(ukiRomoRefCierre(p),'Por cobrar')).join('')+'</section>':'<section class="card"><p>✅ No hay pedidos pendientes de pago en este turno.</p></section>')+
  '<section class="card">'+solicitudes+'</section><section class="card"><h2>💵 Cuadre de efectivo</h2>'+row('Efectivo esperado sin propinas',fmt(x.efectivoEsperado))+
  (x.complementos.propinasEfectivo?'<p class="muted">Separa '+fmt(x.complementos.propinasEfectivo)+' en propinas en efectivo antes de contar.</p>':'')+
  ukiRomoCampoPlan(b,'contado','Dinero contado físicamente · OBLIGATORIO, sin propinas ($)','type="number" min="0" max="100000000" step="1" inputmode="numeric" placeholder="Ej: 83000 o 0" required')+
  '<p id="ukiRomoCuadreTexto" role="status">'+esc(ukiRomoTextoCuadre(x,b.contado))+'</p><p class="muted">El conteo es obligatorio, incluso si es $0.</p></section>'+
  '<section class="card"><p class="muted"><b>🕒 ¿Solo finaliza el turno de un trabajador?</b> Usa «Precierre trabajador». No realiza un cierre de caja. <button type="button" class="sm" onclick="ukiRomoIrPrecierre()">Ir a precierre</button></p></section>'+
  '<section class="card" id="ukiRomoCierreDefinitivo" style="border:2px solid #a44b2a"><h2>🔒 CIERRE DEFINITIVO · '+esc(x.fecha)+'</h2>'+
  '<p class="muted"><b>ESTA OPCIÓN SÍ CIERRA LA CAJA Y GUARDA EL CORTE DEL DÍA.</b> No es el precierre de un trabajador.</p>'+
  '<div id="ukiRomoCierreEdicion">'+ukiRomoCampoPlan(b,'responsable','Responsable','maxlength="80" placeholder="Nombre"')+
  '<label>Observaciones<textarea rows="2" maxlength="300" '+(ukiRomoGuardandoPlan?'disabled ':'')+'oninput="ukiRomoPlanCampo(\'observaciones\',this.value)">'+esc(b.observaciones)+'</textarea></label>'+
  '<button type="button" class="big" style="background:#8c302b;color:#fff" onclick="void ukiRomoGuardarCierrePlan(true)" '+(ukiRomoGuardandoPlan||!Array.isArray(sol)||sol.length?'disabled':'')+'>Revisar cierre definitivo</button></div>'+
  '<div id="ukiRomoCierreConfirmacion" hidden></div>'+
  '<p class="muted">Al confirmar aparecerá «Compartir por WhatsApp». Para reenviar un cierre anterior, usa <button type="button" class="sm" onclick="cambiarCajaTab(\'historial\')">Historial</button>.</p>'+
  (b.error?'<p role="alert">'+esc(b.error)+'</p>':'')+'</section>';
}
function ukiRomoExportarCierre(tipo,c,x){
 const p=c.reparto||{},g=c.desgloseMovimientos,fecha=c.fecha,medios=ukiRomoMediosArchivados(c),venta=ukiRomoVentaArchivada(c);
 const dels=x?[...x.delivery.pedidos.map(o=>({referencia:ukiRomoRefCierre(o),monto:o.monto})),
  ...x.delivery.manuales.map(m=>({referencia:'Manual · '+m.concepto,monto:m.monto}))]:null;
 const gastos=x?.movimientos.filter(m=>m.tipo==='gasto'&&!m.reversado);
 const pago=g?g.repartidorDia+g.repartidorAnterior:null;
 const final=g?venta-g.gastos-pago:null;
 const hora=horarioSeguroRomo(c.cerradoMs),nombre='romo-cierre-'+fecha+(c.cerradoMs?'-'+c.cerradoMs:'');
 const datos=[['Fecha operativa',fecha],['Cerrado',hora||'No indicado'],['Responsable',p.responsable||'No indicado'],
  ['Pedidos registrados',c.registrados],['Venta con delivery',venta],...(x?[['Venta sin delivery',x.ventaSinDelivery]]:[]),...Object.entries(medios),
  ['Repartidor',p.repartidor||'No indicado'],['Base diaria',p.base??'Sin configurar'],...(x?[['Total deliverys',x.delivery.total]]:[]),
  ...(g?[['Pago repartidor del día',g.repartidorDia],['Abono saldos anteriores',g.repartidorAnterior],['Gastos',g.gastos],['Total final',final]]:[]),
  ['Efectivo esperado',c.esperado],['Efectivo contado',c.contado],['Diferencia',c.diferencia],
  ...(c.complementosCobro?[['Propinas (aparte)',c.complementosCobro.propinas]]:[]),['Observaciones',p.observaciones||'']];
 if(tipo==='pdf'){
  const fechaISO=hora?new Date(c.cerradoMs).toISOString():'';
  const doc={suc:'Romo La Serena',fechaOperativa:fecha,fechaISO,fecha:hora,resp:p.responsable,obs:p.observaciones,
   venta,ventaSinDelivery:x?.ventaSinDelivery,pedidos:c.registrados,medios,repartidorNombre:p.repartidor,
   envios:x?.delivery.total,base:p.base,dels,pagadoDelivery:pago,pagoDeliveryDia:g?.repartidorDia,
   pagoDeliveryAnterior:g?.repartidorAnterior,pagoDeliveryMedio:'movimientos registrados',gastos:g?.gastos,final,efectivo:c.esperado,
   efectivoContado:c.contado,diferenciaEfectivo:c.diferencia,propinas:c.complementosCobro?.propinas,detalle:gastos?{version:1,gastos,pedidos:[]}:null};
  return descargarTextoArchivo(nombre+'.pdf',ukiCrearPdfCierreLocal(doc,{romo:true}),'application/pdf');
 }
 if(tipo==='excel'){
  const lineas=[['Cierre Romo La Serena','Importe o dato'],...datos,...(dels||[]).map(o=>['Delivery · '+o.referencia,o.monto]),
   ...(gastos||[]).map(m=>['Gasto · '+m.concepto+' · '+m.medio,m.monto])];
  const seguro=v=>typeof v==='number'?String(v):csvSeguro(/^[\s]*[=+\-@]/.test(v)?"'"+v:v);
  return descargarTextoArchivo(nombre+'.csv','\uFEFF'+lineas.map(r=>r.map(seguro).join(';')).join('\r\n'),'text/csv;charset=utf-8');
 }
}
function ukiRomoCierreRecienteUI(){
 const dia=ukiRomoCierreReciente;
 if(!dia||ukiMesaBranch()!=='serena'||movimientoMarca!=='romo'||cajaTab!=='resumen')return '';
 return '<section class="card" role="status" style="border:2px solid #238636"><h2>✅ Cierre guardado · Romo</h2>'+
  '<p>'+esc(dia)+'</p><button type="button" class="sm ok" onclick="ukiRomoAbrirHistorial(\''+esc(dia)+'\')">Ver cierre en Historial</button> '+
  '<button type="button" class="sm" onclick="ukiRomoCierreReciente=null;render()">Volver a Caja</button></section>';
}
function ukiRomoBotonesCompartir(fn,sufijo=''){
 return '<button type="button" class="sm ok" style="background:#25D366;color:#fff" onclick="'+fn+'(\'whatsapp\''+sufijo+')">📲 Compartir por WhatsApp</button>'+
  '<button type="button" class="sm" onclick="'+fn+'(\'copiar\''+sufijo+')">Copiar resumen</button>';
}
function ukiRomoCompartirMensaje(mensaje,tipo){
 const manual=()=>window.prompt('Copia el resumen y envíalo por WhatsApp:',mensaje);
 if(tipo==='copiar'){
  if(!navigator.clipboard?.writeText)return manual();
  return navigator.clipboard.writeText(mensaje).then(()=>aviso('Resumen de Romo copiado.')).catch(manual);
 }
 const url='https://api.whatsapp.com/send?text='+encodeURIComponent(mensaje);
 try{
  const ventana=window.open(url,'_blank');
  if(!ventana)return manual();
  ventana.opener=null;
 }catch{return manual();}
}
function ukiRomoMensajeCierre(x,{historico=false,detalle=null}={}){
 const p=x.reparto||{},g=historico?x.desgloseMovimientos:x.gastos,c=historico?x.complementosCobro:x.complementos;
 const medios=historico?ukiRomoMediosArchivados(x):x.medios;
 const venta=historico?Object.values(medios).reduce((a,b)=>a+b,0):x.venta;
 const esperado=historico?x.esperado:x.efectivoEsperado,conteo=historico?x:x.confirmado;
 const desglose=historico?detalle:x;
 const gastos=desglose?.movimientos.filter(m=>m.tipo==='gasto'&&!m.reversado)||[];
 const hora=horarioSeguroRomo(conteo.cerradoMs);
 return [
  '🍣 *ROMO’S SUSHI LA SERENA · CIERRE GUARDADO*','Turno: '+x.fecha,...(hora?['Fecha y hora de cierre: '+hora]:[]),
  'Responsable: '+(p.responsable||'No indicado'),'',
  '*VENTAS Y MEDIOS DE PAGO*',(historico?'Pedidos registrados: '+x.registrados:'Pedidos cobrados: '+x.pagados),
  'Venta total con delivery: '+fmt(venta),...(desglose?['Venta sin delivery: '+fmt(desglose.ventaSinDelivery)]:[]),
  ...Object.entries(medios).map(([k,v])=>k+': '+fmt(v)),'','*REPARTIDOR*','Repartidor: '+(p.repartidor||'No indicado'),
  'Base diaria: '+(p.base==null?'Sin configurar':fmt(p.base)),
  ...(desglose?['Deliverys registrados: '+(desglose.delivery.pedidos.length+desglose.delivery.manuales.length),
   'Importe deliverys: '+fmt(desglose.delivery.total),...(p.base==null?[]:['Total calculado para el repartidor: '+fmt(p.base+desglose.delivery.total)])]:[]),
  ...(g?['Repartos del día pagados: '+fmt(g.repartidorDia),'Abonos de saldos anteriores: '+fmt(g.repartidorAnterior)]:[]),
  '','*CUADRE DE CAJA*','Gastos: '+(g?fmt(g.gastos):'Sin dato verificado'),
  ...gastos.slice(0,6).map(m=>'  • '+m.concepto+' · '+m.medio+' · '+fmt(m.monto)),
  ...(gastos.length>6?['  • '+(gastos.length-6)+' gasto(s) más en el detalle de Caja.']:[]),
  ...(g?['Total final: '+fmt(historico?venta-g.gastos-g.repartidorDia-g.repartidorAnterior:x.final),'Retiros: '+fmt(g.retiros)]:[]),
  'Efectivo esperado: '+fmt(esperado),'Efectivo contado: '+fmt(conteo.contado),'Diferencia: '+fmt(conteo.diferencia),
  ...(c?['Propinas (aparte): '+fmt(c.propinas)]:[]),...(p.observaciones?['Observaciones: '+p.observaciones]:[])
 ].join('\n');
}
function horarioSeguroRomo(ms){
 return Number.isSafeInteger(ms)&&ms>0&&ms<=8640000000000000?ukiRomoFechaPrecierre(ms):'';
}
async function ukiRomoGuardarCierrePlan(preparar){
 const x=ukiRomoResumenTurnoDetalle?.info,b=ukiRomoBorradorCierre;
 if(!ukiRomoEstaEnResumen()||cajaTab!=='cierre'||ukiRomoGuardandoPlan||!x||x.estado!=='abierto'||b?.id!==x.id)return;
 const entero=s=>String(s).trim()===''?null:Number(s);
 const contado=entero(b.contado),base=entero(b.base),esMonto=n=>Number.isSafeInteger(n)&&n>=0&&n<=100000000;
 if(base!==null&&!esMonto(base)||preparar&&(!esMonto(contado)||b.responsable.trim().length<2)){
  b.error=preparar?'Escribe el efectivo contado y el responsable. La base debe ser un monto válido.':'Escribe una base diaria válida.';render();return;
 }
 if(preparar&&(!Array.isArray(x.solicitudes)||x.solicitudes.length))return;
 if(preparar&&contado!==x.efectivoEsperado&&b.observaciones.trim().length<3){
  b.error='Indica el motivo de la diferencia en Observaciones antes de confirmar.';render();
  document.getElementById('ukiRomoCierreDefinitivo')?.scrollIntoView({block:'center'});return;
 }
 const sesion=ukiRomoSesionSerena;
 ukiRomoGuardandoPlan=true;b.error='';b.aviso='';render();
 try{
  const token=await ukiCartaApiSesion();
  if(sesion!==ukiRomoSesionSerena||!ukiRomoEstaEnResumen()||cajaTab!=='cierre')return;
  const r=await fetch(UKI_CARTA_REMOTAS_API,{method:'PATCH',cache:'no-store',signal:AbortSignal.timeout(15000),
   headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
   body:JSON.stringify({action:'romo-preparar-cierre',branch:'serena',turnoId:x.id,revision:x.version,habitual:b.habitual,
    repartidor:b.repartidor,base,responsable:b.responsable,observaciones:b.observaciones,preparar})});
  const d=await r.json().catch(()=>null);
  if(!r.ok||d?.ok!==true||d.storeId!=='romo:serena'||d.turnoId!==x.id||d.revision!==x.version+1)
   throw Error(d?.error||'No se pudo confirmar el guardado. Actualiza antes de continuar.');
  if(sesion!==ukiRomoSesionSerena||!ukiRomoEstaEnResumen()||cajaTab!=='cierre')return;
  x.version=d.revision;x.reparto=d.reparto;b.aviso=preparar?'':'Datos de Romo guardados.';
  if(preparar){
   ukiRomoGuardandoPlan=false;render();
   ukiRomoMontarConfirmacion(x,{turnoId:x.id,version:x.version,contado});
  }
 }catch(err){b.error=err.message;}
 finally{if(sesion===ukiRomoSesionSerena){ukiRomoGuardandoPlan=false;if(ukiRomoEstaEnResumen())render();}}
}
const UKI_ROMO_CIERRE_ORIGEN='https://romos-sushi-panel.vercel.app';
let ukiRomoVinculoAgendador=null;
function ukiRomoBotonHistorial(){
 return '<button type="button" class="sm" onclick="ukiRomoAbrirHistorial()">Ver historial de Romo</button> ';
}
function ukiRomoIrInicioTurno(){
 ir('inicio');
 document.getElementById('ukiTurnoAgendador')?.scrollIntoView({block:'center',behavior:'smooth'});
}
function ukiRomoIrInicioTurnoBoton(){
 return '<button type="button" class="sm" onclick="ukiRomoIrInicioTurno()">Ir al turno en Inicio</button> ';
}
function ukiRomoTurnoAgendadorEstado(ag){
 const e=ukiRomoVinculoAgendador;
 if(!e||e.inicioMs!==ag.inicioMs||e.nombre!==ag.nombre)return '';
 if(e.error)return '<p class="muted" role="status">'+esc(e.error)+'</p>'+
  (e.cerrado?'':'<button type="button" class="sm" onclick="void ukiRomoRefrescarCierre()">Reintentar Romo</button>');
 if(e.busy)return '<p class="muted" role="status">Confirmando el turno de Romo…</p>';
 return e.cajaId?'<p class="muted" role="status">Uki y Romo listos para recibir pedidos.</p>':'';
}
async function ukiRomoIdTurnoAgendador(ag){
 if(ag.compartidoId)return ag.compartidoId;
 // Una sesión de Uki iniciada antes de esta versión conserva su hora y nombre.
 const bytes=new Uint8Array(await crypto.subtle.digest('SHA-256',
  new TextEncoder().encode(JSON.stringify(['uki:serena:turno',ag.inicioMs,ag.nombre]))));
 bytes[6]=(bytes[6]&15)|64;bytes[8]=(bytes[8]&63)|128;
 const h=Array.from(bytes.slice(0,16),n=>n.toString(16).padStart(2,'0')).join('');
 return [h.slice(0,8),h.slice(8,12),h.slice(12,16),h.slice(16,20),h.slice(20)].join('-');
}
function ukiRomoVincularTurnoAgendador({reintentar=false}={}){
 const ag=ukiMesaBranch()==='serena'?ukiTurnoTrabajadorVigente():null;
 if(!ag||!Number.isSafeInteger(ag.inicioMs))return Promise.resolve(null);
 const prev=ukiRomoVinculoAgendador,sesion=ukiRomoSesionSerena;
 if(prev?.inicioMs===ag.inicioMs&&prev.nombre===ag.nombre&&(prev.busy||prev.cajaId||prev.cerrado||!reintentar))return prev.promesa;
 const e={inicioMs:ag.inicioMs,nombre:ag.nombre,busy:true,error:'',cerrado:false,cajaId:null};
 ukiRomoVinculoAgendador=e;
 const vigente=()=>ukiRomoVinculoAgendador===e&&sesion===ukiRomoSesionSerena&&ukiMesaBranch()==='serena'&&
  ukiTurnoTrabajadorVigente()?.inicioMs===ag.inicioMs;
 e.promesa=(async()=>{
  try{
   const opId=await ukiRomoIdTurnoAgendador(ag),token=await ukiCartaApiSesion();
   if(!vigente())return null;
   const r=await fetch(UKI_CARTA_REMOTAS_API,{method:'PATCH',cache:'no-store',signal:AbortSignal.timeout(15000),
    headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
    body:JSON.stringify({action:'romo-precierre',tarea:'compartir',branch:'serena',opId,nombre:ag.nombre,inicioMs:ag.inicioMs})});
   const d=await r.json().catch(()=>null);if(!vigente())return null;
   if(!r.ok||d?.ok!==true||d.storeId!=='romo:serena'||d.branch!=='serena'||d.id!==opId||
     !/^[a-f0-9-]{36}$/i.test(d.cajaId||'')||typeof d.abierta!=='boolean'){
    e.cerrado=r.status===409&&typeof d?.error==='string'&&d.error.startsWith('Romo ya cerró');
    throw Error(e.cerrado?d.error:'Turno de Uki iniciado. No se pudo confirmar Romo todavía.');
   }
   if(!d.abierta){e.cerrado=true;throw Error('Romo ya cerró durante este turno. El cierre sigue en Historial.');}
   e.cajaId=d.cajaId;return d.cajaId;
  }catch(err){if(vigente())e.error=e.cerrado?err.message:'Turno de Uki iniciado. No se pudo confirmar Romo todavía.';return null;}
  finally{e.busy=false;if(vigente()&&S.vista==='inicio'&&!document.activeElement?.matches?.('input,select,textarea'))render();}
 })();
 return e.promesa;
}
let ukiRomoCierreDialogo=null;
function ukiRomoCajaAcumuladaTarjeta(){
 if(ukiMesaBranch()!=='serena')return '';
 return '<section class="card uki-romo-cierre"><h2 class="uki-romo-cierre-encabezado">Efectivo acumulado · Romo’s Sushi La Serena</h2>'+
  '<p class="muted">Saldo, ingresos, gastos, retiros y cierres de Romo. No modifica el efectivo de Uki.</p>'+
  '<button type="button" class="sm" onclick="ukiRomoAbrirCajaDialogo(\'acumulada\')">Ver efectivo acumulado de Romo</button></section>';
}
let ukiRomoConfirmacionActiva=null;
function ukiRomoConservarConfirmacion(){
 const c=ukiRomoConfirmacionActiva;
 if(!c)return false;
 if(ukiRomoEstaEnResumen()&&cajaTab==='cierre'&&c.sesion===ukiRomoSesionSerena&&c.root.isConnected)return true;
 c.limpiar();return false;
}
function ukiRomoMontarConfirmacion(x,preparacion){
 const root=document.getElementById('ukiRomoCierreConfirmacion'),edicion=document.getElementById('ukiRomoCierreEdicion');
 if(!root||!edicion||ukiRomoConfirmacionActiva||!ukiRomoEstaEnResumen()||cajaTab!=='cierre')return;
 const sesion=ukiRomoSesionSerena,canal=crypto.randomUUID(),frame=document.createElement('iframe');
 const url=UKI_ROMO_CIERRE_ORIGEN+'/romo-firebase/cierre-compartido.html?vista=confirmar&v=20261203-cierre-mismo-recorrido';
 const resumen=document.createElement('p'),volver=document.createElement('button'),alterno=document.createElement('button');
 let externa=null;
 const p=x.reparto||{};
 const campos=[...document.querySelectorAll('input[id^="ukiRomoPlan-"]'),...edicion.querySelectorAll('textarea')];
 campos.forEach(el=>el.disabled=true);
 resumen.textContent='Responsable: '+p.responsable+' · Total final: '+fmt(x.final)+' · Efectivo contado: '+fmt(preparacion.contado)+
  ' · '+ukiRomoTextoCuadre(x,preparacion.contado)+(x.pedidosPendientes?.length?' · '+x.pedidosPendientes.length+' pedido(s) sin pago.':'');
 volver.type=alterno.type='button';volver.className=alterno.className='sm';
 volver.textContent='Volver a revisar';alterno.textContent='Continuar en otra pestaña';
 alterno.hidden=true;
 frame.title='Confirmación del cierre definitivo de Romo';
 frame.style.cssText='display:block;border:0;width:100%;height:260px';
 frame.referrerPolicy='no-referrer';
 const enviar=(w,data)=>w?.postMessage({storeId:'romo:serena',canal,...data},UKI_ROMO_CIERRE_ORIGEN);
 const activa=()=>ukiRomoConfirmacionActiva?.root===root&&ukiRomoEstaEnResumen()&&cajaTab==='cierre'&&sesion===ukiRomoSesionSerena;
 function limpiar(){
  window.removeEventListener('message',recibir);
  if(ukiRomoConfirmacionActiva?.root===root)ukiRomoConfirmacionActiva=null;
  root.replaceChildren();root.hidden=true;edicion.hidden=false;campos.forEach(el=>el.disabled=false);
  if(externa&&!externa.closed)externa.close();
 }
 volver.onclick=()=>{limpiar();void ukiRomoCargarResumenTurno({forzar:true});};
 alterno.onclick=()=>{
  externa=window.open(url,'_blank');
  if(!externa){alterno.textContent='Permite ventanas emergentes para continuar';return;}
  frame.hidden=true;frame.src='about:blank';
  alterno.hidden=true;
 };
 async function recibir(e){
  if(!activa()||e.origin!==UKI_ROMO_CIERRE_ORIGEN||!e.source||
    e.source!==(externa||frame.contentWindow)||e.data?.storeId!=='romo:serena')return;
  const d=e.data;
  if(d.type==='romo-confirmacion-lista'){
   enviar(e.source,{type:'romo-cierre-preparado',...preparacion});return;
  }
  if(d.canal!==canal)return;
  if(d.type==='romo-acceso-en-otra-pestana'){if(!externa)alterno.hidden=false;return;}
  if(d.type==='romo-confirmacion-alto'&&!externa&&Number.isFinite(d.alto)){
   frame.style.height=Math.max(110,Math.min(700,Math.ceil(d.alto)))+'px';return;
  }
  if(d.type==='romo-verificar-cierre'&&typeof d.intento==='string'&&d.intento.length===36){
   let error='';
   try{
    const token=await ukiCartaApiSesion();if(!activa())return;
    const r=await fetch(UKI_CARTA_REMOTAS_API,{method:'PATCH',cache:'no-store',signal:AbortSignal.timeout(15000),
     headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
     body:JSON.stringify({action:'romo-resumen-turno',branch:'serena'})});
    const j=await r.json();
    if(!r.ok||j?.ok!==true||j.storeId!=='romo:serena'||j.resumen?.id!==preparacion.turnoId||
       j.resumen?.version!==preparacion.version||j.resumen?.estado!=='abierto'||!Array.isArray(j.resumen.solicitudes))
     error='La caja de Romo cambió o no se pudo comprobar. Vuelve a revisar el cierre.';
    else if(j.resumen.solicitudes.length)error='Hay solicitudes pendientes de Romo. Acéptalas o recházalas en Pedidos antes de cerrar.';
   }catch{error='No se pudo verificar la bandeja en línea. La caja sigue abierta.';}
   if(activa()&&e.source===(externa||frame.contentWindow))enviar(e.source,{type:'romo-cierre-verificado',intento:d.intento,error});
  }
  if(d.type==='romo-caja-cerrada'&&d.turnoId===preparacion.turnoId){
   limpiar();ukiRomoReporte=ukiRomoHistorialCierres=null;
   ukiRomoCierreReciente=x.fecha;ukiRomoVinculoAgendador=null;ukiRomoResumenTurnoDetalle=null;ukiRomoBorradorCierre=null;
   S.msg='✅ Turno '+x.fecha+' de Romo cerrado y guardado';
   cambiarCajaTab('resumen');void ukiRomoRefrescarCierre();
  }
 }
 ukiRomoConfirmacionActiva={root,sesion,limpiar};
 window.addEventListener('message',recibir);
 frame.src=url;
 edicion.hidden=true;root.hidden=false;root.append(resumen,frame,volver,alterno);
 root.style.scrollMarginTop='140px';root.scrollIntoView({block:'start',behavior:'smooth'});
}
function ukiRomoAbrirCajaDialogo(vista){
 if(ukiMesaBranch()!=='serena'||S.vista!=='caja'||cajaTab!==vista||vista!=='acumulada'||ukiRomoCierreDialogo)return;
 const titulo='Efectivo acumulado de Romo',url=UKI_ROMO_CIERRE_ORIGEN+'/romo-firebase/cierre-compartido.html?vista=acumulado';
 const d=document.createElement('dialog');
 d.className='uki-romo-cierre-dialogo';d.setAttribute('aria-label',titulo);
 const barra=document.createElement('div'),volver=document.createElement('button'),otra=document.createElement('a'),frame=document.createElement('iframe');
 barra.className='uki-romo-cierre-barra';
 volver.type='button';volver.className='sm';volver.textContent='Volver a Caja';
 volver.addEventListener('click',()=>d.close());
 otra.href=url;otra.target='_blank';otra.rel='noopener noreferrer';otra.textContent='Abrir en otra pestaña';
 frame.src=url;frame.title=titulo;
 frame.referrerPolicy='no-referrer';
 barra.append(volver,otra);d.append(barra,frame);
 function limpiar(){
  if(ukiRomoCierreDialogo===d)ukiRomoCierreDialogo=null;
  d.remove();
 }
 d.addEventListener('close',limpiar,{once:true});
 document.body.append(d);ukiRomoCierreDialogo=d;
 try{d.showModal();}
 catch{limpiar();window.open(url,'_blank','noopener,noreferrer');}
}
async function ukiRomoRefrescarCierre(){
 if(ukiRomoCajaUnicaActiva)return;
 if(ukiMesaBranch()!=='serena')return;
 if(S.vista==='inicio')await ukiRomoVincularTurnoAgendador({reintentar:true});
 await ukiCartaRemotasActualizar(true,{soloLectura:true});
 const campo=document.activeElement;
 if(ukiMesaBranch()==='serena'&&(S.vista==='inicio'||S.vista==='caja'&&cajaTab==='cierre')&&!campo?.matches?.('input,select,textarea'))
  render();
}
let ukiRomoMarcaReporte='uki',ukiRomoReporte=null,ukiRomoHistorialCierres=null,ukiRomoCierreReciente=null;
const UKI_ROMO_MOV_TAB={gastos:['gasto'],apps:['app'],delivery:['delivery-manual'],repartidor:['reparto-dia','reparto-anterior'],
 propinas:['propina-manual'],retiros:['retiro'],chica:['chica-inicial','chica-gasto']};
const UKI_ROMO_MOV_NOMBRE={gasto:'Gasto',retiro:'Retiro','reparto-dia':'Pago al repartidor del día','reparto-anterior':'Abono de un turno anterior',
 app:'Total de ventas de la app','delivery-manual':'Delivery manual','propina-manual':'Propina manual','chica-inicial':'Base de caja chica','chica-gasto':'Gasto de caja chica'};
const UKI_ROMO_MOV_MEDIOS=['Efectivo','Transferencia','Débito','Crédito','Otro'];
const UKI_ROMO_APPS=['Uber Eats','PedidosYa','Rappi','Otros'];
const UKI_ROMO_MOV_ABSOLUTOS=['app','chica-inicial'];
function ukiRomoExtrasValidos(x){
 const m=n=>Number.isSafeInteger(n)&&n>=0&&n<=100000000;
 return x===undefined||!!x&&UKI_ROMO_APPS.every(k=>m(x.apps?.[k]))&&m(x.deliveryManual)&&m(x.chicaGastos)&&
  (x.chicaInicial===null?x.chicaGastos===0:m(x.chicaInicial)&&x.chicaInicial>=x.chicaGastos);
}
function ukiRomoTotalApps(x){return UKI_ROMO_APPS.reduce((a,k)=>a+(x?.apps?.[k]||0),0);}
function ukiRomoFilasExtras(x){
 if(!x)return [];
 return [...UKI_ROMO_APPS.map(k=>[k+' · venta manual',fmt(x.apps[k])]),['Delivery manual (no es venta)',fmt(x.deliveryManual)],
  ['Gastos de caja chica (aparte)',fmt(x.chicaGastos)],['Saldo de caja chica',x.chicaInicial===null?'Sin base':fmt(x.chicaInicial-x.chicaGastos)]];
}
const UKI_ROMO_MOV_FILAS=[['Gastos registrados','gastos'],['Retiros de caja','retiros'],
 ['Pago al repartidor del día','repartidorDia'],['Abonos anteriores al repartidor','repartidorAnterior']];
const UKI_ROMO_MOV_CSV=[...UKI_ROMO_MOV_FILAS,['Gastos en efectivo','gastosEfectivo'],['Pago al repartidor en efectivo','repartidorDiaEfectivo'],
 ['Abonos anteriores en efectivo','repartidorAnteriorEfectivo']];
function ukiRomoFilasMovimientos(d){
 return d?UKI_ROMO_MOV_FILAS.map(([n,k])=>[n,Number.isSafeInteger(d[k])?fmt(d[k]):'Sin dato verificado']):[];
}
function ukiRomoDesgloseValido(d){
 return d===undefined||!!d&&UKI_ROMO_MOV_CSV.every(([,k])=>Number.isSafeInteger(d[k])&&d[k]>=0)&&
  d.gastosEfectivo<=d.gastos&&d.repartidorDiaEfectivo<=d.repartidorDia&&d.repartidorAnteriorEfectivo<=d.repartidorAnterior;
}
let ukiRomoMovimientos=null;
function ukiRomoContextoMovimiento(){
 return S.suc==='Uki La Serena'&&ukiMesaBranch()==='serena'&&S.vista==='caja'&&cajaTab==='movimientos'&&
  movimientoMarca==='romo'&&Object.hasOwn(UKI_ROMO_MOV_TAB,movimientoTab);
}
function ukiRomoCargarMovimientos(){
 if(ukiRomoContextoMovimiento())void ukiRomoGestionMovimiento('consultar');
}
function ukiRomoNuevoMovimiento(tab){
 return {medio:tab==='apps'?UKI_ROMO_APPS[0]:'Efectivo',tipo:tab==='chica'?'chica-inicial':'reparto-dia',
  monto:'',concepto:'',responsable:'',referencia:''};
}
async function ukiRomoGestionMovimiento(tarea,id=''){
 if(!ukiRomoContextoMovimiento()||!['consultar','registrar','reversar'].includes(tarea))return;
 const p=ukiRomoMovimientos??={data:null,busy:false,draft:{},reversa:null,pendiente:null,error:'',aviso:''};
 if(p.busy)return;
 const tab=movimientoTab,sesion=ukiRomoSesionSerena,vigente=()=>ukiRomoMovimientos===p&&sesion===ukiRomoSesionSerena&&ukiRomoContextoMovimiento();
 const error=s=>{p.error=s;render();};
 let datos={};
 if(tarea!=='consultar'){
  const t=p.data?.caja;
  if(t?.estado!=='abierto')return error('Consulta primero la caja abierta de Romo.');
  datos.turnoId=t.id;
  if(tarea==='registrar'){
   const d=p.draft[tab]??ukiRomoNuevoMovimiento(tab),monto=Number(d.monto);
   const clase=UKI_ROMO_MOV_TAB[tab];
   const tipo=clase.length===1?clase[0]:d.tipo;
   const absoluto=UKI_ROMO_MOV_ABSOLUTOS.includes(tipo),propina=tipo==='propina-manual';
   const concepto=absoluto?UKI_ROMO_MOV_NOMBRE[tipo]:d.concepto.trim()||(tipo==='delivery-manual'?'Delivery manual':'');
   if(!clase.includes(tipo)||d.monto.trim()===''||!Number.isSafeInteger(monto)||monto<(absoluto?0:1)||monto>(propina?1000000:3000000)||concepto.length<2)
    return error(absoluto?'Indica un total válido, sin decimales.':'Indica un concepto y un importe mayor a cero.');
   if(propina&&d.referencia.trim().length<2)return error('Indica el número del pedido pagado de Romo.');
   datos={...datos,tipo,monto,medio:['retiro','chica-inicial','chica-gasto'].includes(tipo)?'Efectivo':d.medio,
    concepto,responsable:d.responsable.trim(),confirmado:true,...(propina?{referencia:d.referencia.trim()}:{})};
  }else{
   const r=p.reversa,m=p.data.movimientos.find(x=>x.id===id);
   if(!r||r.id!==id||!m||m.reversado||r.razon.trim().length<2||r.responsable.trim().length<2)
    return error('Indica quién corrige el movimiento y el motivo.');
   datos={...datos,id,razon:r.razon.trim(),responsable:r.responsable.trim()};
  }
  const firma=JSON.stringify([tarea,datos]);
  if(p.pendiente&&p.pendiente.firma!==firma)return error('Hay un movimiento sin confirmación. Consulta el registro o reintenta con los mismos datos.');
  if(!p.pendiente)p.pendiente={tarea,tab,firma,opId:crypto.randomUUID(),id};
  datos.opId=p.pendiente.opId;
 }
 async function pedir(tarea,datos){
  const token=tarea==='reversar'?await window.ukiInventarioToken?.():await ukiCartaApiSesion();
  if(!token){throw Object.assign(Error('Abre el panel con la cuenta Google de administración.'),{status:403});}
  if(sesion!==ukiRomoSesionSerena||S.suc!=='Uki La Serena')throw Error('La sesión cambió.');
  const r=await fetch(UKI_CARTA_REMOTAS_API,{method:'PATCH',cache:'no-store',signal:AbortSignal.timeout(15000),
   headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
   body:JSON.stringify({action:'romo-movimiento',tarea,branch:'serena',...datos})});
  const d=await r.json().catch(()=>null);
  if(!r.ok||d?.ok!==true||d.storeId!=='romo:serena'||d.branch!=='serena')
   throw Object.assign(Error(typeof d?.error==='string'?d.error:'No se pudo confirmar el movimiento.'),{status:r.status});
  return d;
 }
 p.busy=true;p.error='';p.aviso='';render();
 try{
  if(tarea!=='consultar'){
   const d=await pedir(tarea,datos);
   if(d.id!==(tarea==='registrar'?datos.opId:datos.id))throw Error('No se confirmó la referencia. Revisa el registro antes de repetir.');
   p.pendiente=null;p.reversa=null;p.draft[tab]=ukiRomoNuevoMovimiento(tab);
   p.aviso=tarea==='registrar'?'Movimiento guardado en la caja de Romo.':'Registro corregido en Romo. No se devolvió ni transfirió dinero.';
   p.data=null;
  }
  const d=await pedir('consultar',{});
  if(!Array.isArray(d.movimientos)||d.movimientos.length>30||!ukiRomoDesgloseValido(d.caja?.desgloseMovimientos)||
    !ukiRomoExtrasValidos(d.caja?.movimientosExtra)||!ukiRomoValidaComplementos(d.caja?.complementosCobro)||
    d.caja&&(!['abierto','cerrado'].includes(d.caja.estado)||!Number.isSafeInteger(d.caja.efectivoEsperado))||
    d.movimientos.some(m=>!m||!/^[a-f0-9-]{36}$/i.test(m.id||'')||!Object.hasOwn(UKI_ROMO_MOV_NOMBRE,m.tipo)||
     !Number.isSafeInteger(m.monto)||!Number.isSafeInteger(m.fechaMs)||!(m.tipo==='app'?UKI_ROMO_APPS:UKI_ROMO_MOV_MEDIOS).includes(m.medio)))
   throw Error('No se pudo comprobar el registro de movimientos de Romo.');
  p.data=d;
  const q=p.pendiente;
  if(q&&d.movimientos.some(m=>q.tarea==='registrar'?m.id===q.opId:m.id===q.id&&m.reversado)){
   p.pendiente=null;p.reversa=null;p.draft[q.tab]=ukiRomoNuevoMovimiento(q.tab);p.aviso='Movimiento confirmado en el registro de Romo.';
  }
 }catch(e){
  if(tarea!=='consultar'&&[400,403,409].includes(e?.status))p.pendiente=null;
  p.error=e?.message||'No se pudo confirmar el registro. No repitas el pago.';
 }finally{
  p.busy=false;if(vigente())render();
  if(p.aviso&&sesion===ukiRomoSesionSerena&&typeof ukiRomoRefrescarCierre==='function')void ukiRomoRefrescarCierre();
 }
}
function ukiRomoAbrirReversa(id){
 const p=ukiRomoMovimientos;
 if(!ukiRomoContextoMovimiento()||!p||p.busy||p.pendiente||p.data?.caja?.estado!=='abierto'||
    !p.data.movimientos.some(x=>x.id===id&&!x.reversado))return;
 p.reversa={id,razon:'',responsable:''};p.error='';render();
}
function ukiRomoMovimientosVista(){
 if(!ukiRomoContextoMovimiento())return '';
 const p=ukiRomoMovimientos,d=p?.data,clases=UKI_ROMO_MOV_TAB[movimientoTab];
 const tab=movimientoTab,titulo=MOV_TABS.find(([k])=>k===tab)?.[1]||'Movimientos';
 const x=d?.caja?.movimientosExtra,c=d?.caja?.complementosCobro,m=d?.caja?.desgloseMovimientos;
 const notas={gastos:'Solo los gastos en efectivo se descuentan del cajón de Romo.',apps:'Guarda el total del turno por app solo si esas ventas no están como pedidos. No entra al efectivo.',
  delivery:'Anota repartos que no estén como pedidos. No aumenta la venta ni el efectivo. El pago real va en Pago repartidor.',
  repartidor:'Registra solo pagos ya realizados. Separa los repartos del turno de los saldos anteriores.',
  propinas:'Las propinas van aparte de las ventas y del efectivo de caja. Solo registra una manual si el pedido pagado aún no tiene propina.',
  retiros:'Solo para dinero que ya salió del cajón de Romo.',chica:'Este fondo es independiente del efectivo de la caja principal.'};
 const resumen=tab==='apps'&&x?UKI_ROMO_APPS.map(k=>row(k,fmt(x.apps[k]))).join('')+row('Total ventas manuales por app',fmt(ukiRomoTotalApps(x))):
  tab==='chica'&&x?row('Base de caja chica',x.chicaInicial===null?'Sin definir':fmt(x.chicaInicial))+
   row('Gastos de caja chica',fmt(x.chicaGastos))+row('Saldo caja chica',x.chicaInicial===null?'Sin base':fmt(x.chicaInicial-x.chicaGastos)):
  tab==='delivery'&&x?row('Total manual para el repartidor',fmt(x.deliveryManual)):
  tab==='propinas'&&c?row('Total propinas (automáticas y manuales)',fmt(c.propinas))+row('De ellas, en efectivo',fmt(c.propinasEfectivo)):
  tab==='gastos'&&m?row('Total gastos',fmt(m.gastos)):tab==='retiros'&&m?row('Total retiros',fmt(m.retiros)):
  tab==='repartidor'&&m?row('Pagado por repartos del turno',fmt(m.repartidorDia))+row('Pagado de saldos anteriores',fmt(m.repartidorAnterior)):'';
 const abierto=d?.caja?.estado==='abierto';
 const lista=abierto?d.movimientos.filter(m=>clases.includes(m.tipo)):[];
 const buscar='<button type="button" class="sm" '+(p?.busy?'disabled ':'')+'onclick="ukiRomoGestionMovimiento(\'consultar\')">'+
  (p?.busy?'Consultando Romo…':d?'Actualizar movimientos de Romo':'Consultar movimientos de Romo')+'</button>';
 let form='';
 if(d?.caja?.estado==='abierto'){
  const r=p.draft[tab]??=ukiRomoNuevoMovimiento(tab),campo="ukiRomoMovimientos.draft['"+tab+"']";
  const base=tab==='chica'&&r.tipo==='chica-inicial',absoluto=base||tab==='apps';
  const medioCampo=['retiros','chica'].includes(tab)?'':
   '<label for="ukiRomoMovMedio">'+(tab==='apps'?'Aplicación':tab==='delivery'?'Medio previsto para el pago':'Medio')+'</label><select id="ukiRomoMovMedio" onchange="'+campo+'.medio=this.value">'+
   (tab==='apps'?UKI_ROMO_APPS:UKI_ROMO_MOV_MEDIOS).map(m=>'<option '+(m===r.medio?'selected ':'')+'value="'+esc(m)+'">'+esc(m)+'</option>').join('')+'</select>';
  const tipo=clases.length>1?'<label for="ukiRomoMovTipo">Qué quieres registrar</label><select id="ukiRomoMovTipo" onchange="'+campo+'.tipo=this.value;render()">'+
    clases.map(k=>'<option '+(r.tipo===k?'selected ':'')+'value="'+k+'">'+esc(UKI_ROMO_MOV_NOMBRE[k])+'</option>').join('')+'</select>':'';
  const referencia=tab==='propinas'?'<label for="ukiRomoMovRef">Número de pedido · obligatorio</label><input id="ukiRomoMovRef" maxlength="75" placeholder="Ej: Carta 457 o Interno 24" value="'+esc(r.referencia)+'" oninput="'+campo+'.referencia=this.value">':'';
  const concepto=absoluto?'':'<label for="ukiRomoMovConcepto">'+(tab==='repartidor'?'Repartidor y referencia (día o saldo)':tab==='delivery'?'Cliente o nota (opcional)':tab==='retiros'?'Motivo':'Concepto')+'</label><input id="ukiRomoMovConcepto" maxlength="120" value="'+esc(r.concepto)+'" oninput="'+campo+'.concepto=this.value">';
  const accion={gastos:'Agregar gasto',apps:'Guardar total de la app',delivery:'Agregar delivery manual',repartidor:'Registrar pago al repartidor',
   propinas:'Registrar propina manual',retiros:'Agregar retiro',chica:base?'Guardar base de caja chica':'Agregar gasto de caja chica'}[tab];
  form='<fieldset '+(p.busy?'disabled':'')+'>'+tipo+medioCampo+referencia+concepto+
   '<label for="ukiRomoMovMonto">'+(absoluto?'Total ($)':'Importe ($)')+'</label><input id="ukiRomoMovMonto" type="number" min="'+(absoluto?0:1)+'" max="'+(tab==='propinas'?1000000:3000000)+'" step="1" inputmode="numeric" value="'+esc(r.monto)+'" oninput="'+campo+'.monto=this.value">'+
   '<label for="ukiRomoMovResp">Responsable (opcional)</label><input id="ukiRomoMovResp" maxlength="80" value="'+esc(r.responsable)+'" oninput="'+campo+'.responsable=this.value">'+
   '<button type="button" class="big" onclick="ukiRomoGestionMovimiento(\'registrar\')">'+accion+'</button></fieldset>';
 }else if(d)form='<p class="muted">La caja de Romo no está abierta para registrar movimientos.</p>'+ukiRomoIrInicioTurnoBoton();
 const filas=lista.map(m=>{
  const r=p.reversa?.id===m.id?p.reversa:null;
  return '<div class="mini-help"><b>'+esc(UKI_ROMO_MOV_NOMBRE[m.tipo])+' · '+fmt(m.monto)+' · '+esc(m.medio)+'</b>'+
   '<p>'+esc(m.concepto)+(m.referencia?' · '+esc(m.referencia):'')+' · '+esc(m.responsable)+' · '+esc(ukiRomoFechaPrecierre(m.fechaMs))+'</p>'+
   (m.reversado?'<p>Registro corregido por '+esc(m.anuladoPor||'Administración')+' · '+esc(m.razonReversa||'')+'</p>':
    d.caja?.estado==='abierto'&&!p.busy&&!p.pendiente&&!UKI_ROMO_MOV_ABSOLUTOS.includes(m.tipo)?
     '<button type="button" class="sm" onclick="ukiRomoAbrirReversa(\''+m.id+'\')">Corregir registro</button>':'')+
   (r?'<fieldset '+(p.busy?'disabled':'')+'><p>Solo administración. Corrige el registro sin devolver dinero.</p>'+
    '<label>Motivo <input maxlength="120" value="'+esc(r.razon)+'" oninput="ukiRomoMovimientos.reversa.razon=this.value"></label>'+
    '<label>Responsable <input maxlength="80" value="'+esc(r.responsable)+'" oninput="ukiRomoMovimientos.reversa.responsable=this.value"></label>'+
    '<button type="button" class="sm" onclick="ukiRomoGestionMovimiento(\'reversar\',\''+m.id+'\')">Guardar corrección</button></fieldset>':'')+'</div>';
 }).join('');
 return '<section class="card uki-romo-cierre uki-movimientos-romo"><h2 class="uki-romo-cierre-encabezado">'+esc(titulo)+' · Romo</h2>'+
  '<p class="muted">'+esc(notas[tab])+'</p>'+buscar+(abierto?resumen:'')+
  (abierto?'<p><b>Efectivo esperado de Romo · '+fmt(d.caja.efectivoEsperado)+'</b></p>':'')+
  (p?.error?'<p role="alert">'+esc(p.error)+'</p>':'')+(p?.aviso?'<p role="status">'+esc(p.aviso)+'</p>':'')+form+
  (abierto&&d.limitado?'<p class="muted">Se muestran los últimos 30 movimientos de la caja. Los totales incluyen todos.</p>':'')+
  (filas||(abierto?'<p class="muted">No hay registros recientes en esta sección.</p>':''))+'</section>';
}
let ukiRomoPrecierre=null;
function ukiRomoPrecierreContexto(){
 return S.suc==='Uki La Serena'&&ukiMesaBranch()==='serena'&&
  (S.vista==='inicio'||S.vista==='caja'&&['precierre','historial'].includes(cajaTab));
}
function ukiRomoIrPrecierre(){
 if(S.suc==='Uki La Serena'&&ukiMesaBranch()==='serena'){
  movimientoMarca='romo';ir('precierre');
 }
}
async function ukiRomoGestionPrecierre(tarea,{silencioso=false}={}){
 if(!ukiRomoPrecierreContexto()||!['consultar','iniciar','guardar'].includes(tarea))return;
 const p=ukiRomoPrecierre??={busy:false,data:null,nombre:'',contado:'',obs:'',aviso:'',error:'',reintento:null};
 if(p.busy)return;
 const sesion=ukiRomoSesionSerena, vigente=()=>ukiRomoPrecierre===p&&sesion===ukiRomoSesionSerena&&ukiRomoPrecierreContexto();
 let datos={};
 const advertir=msg=>{p.error=msg;render();};
 if(tarea!=='consultar'){
  const caja=p.data?.caja,activo=p.data?.activo;
  if(caja?.estado!=='abierto')return advertir('Primero abre la caja de Romo y consulta el turno.');
  datos={turnoId:caja.id};
  if(tarea==='iniciar'){
   const nombre=p.nombre.trim();
   if(activo||nombre.length<2||nombre.length>60)return advertir('Indica el nombre del trabajador. Si hay un turno activo, guárdalo primero.');
   datos.nombre=nombre;
  }else{
   const contado=Number(p.contado);
   if(!activo||!p.contado.trim()||!Number.isSafeInteger(contado)||contado<0||contado>100000000)
    return advertir('Ingresa el efectivo que contaste. Si no hay efectivo, escribe 0.');
   datos={...datos,activoId:activo.id,revision:caja.version,contado,observaciones:p.obs.trim()};
  }
  const huella=JSON.stringify([tarea,datos]);
  if(p.reintento?.huella!==huella)p.reintento={huella,id:crypto.randomUUID()};
  datos.opId=p.reintento.id;
 }
 const pedir=async(tarea,datos)=>{
  const token=await ukiCartaApiSesion();
  if(sesion!==ukiRomoSesionSerena||S.suc!=='Uki La Serena')throw Error('La sesión cambió.');
  const r=await fetch(UKI_CARTA_REMOTAS_API,{method:'PATCH',cache:'no-store',signal:AbortSignal.timeout(15000),
   headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
   body:JSON.stringify({action:'romo-precierre',tarea,branch:'serena',...datos})});
  const d=await r.json().catch(()=>null);
  if(!r.ok||d?.ok!==true||d.storeId!=='romo:serena'||d.branch!=='serena')
   throw Error(typeof d?.error==='string'?d.error:'No se pudo confirmar el turno de Romo.');
  return d;
 };
 p.busy=true;p.error='';p.aviso='';if(!silencioso)render();
 try{
  if(tarea!=='consultar'){
   const d=await pedir(tarea,datos);
   if(d.id!==(tarea==='iniciar'?datos.opId:datos.activoId))throw Error('No se confirmó la referencia de la operación.');
   p.reintento=null;p.nombre='';p.contado='';p.obs='';p.data=null;
   p.aviso=tarea==='iniciar'?'Turno de trabajador iniciado en Romo.':'Precierre guardado en Romo. La caja sigue abierta.';
  }
  const d=await pedir('consultar',{});
  if(!Array.isArray(d.registros)||d.registros.length>30||
     d.caja&&(!['abierto','cerrado'].includes(d.caja.estado)||!Number.isSafeInteger(d.caja.version)||
      !Number.isSafeInteger(d.caja.efectivoEsperado))||
     d.activo&&(!d.caja||typeof d.activo.nombre!=='string'||!Number.isSafeInteger(d.activo.inicioMs)))
   throw Error('No se pudo comprobar el precierre de Romo.');
  p.data=d;
 }catch(e){p.error=e?.message||'No se pudo confirmar. Consulta el estado antes de repetir.';}
 finally{p.busy=false;if(vigente()&&(!silencioso||!document.activeElement?.matches?.('input,select,textarea')))render();}
}
const ukiRomoFechaPrecierre=t=>new Date(t).toLocaleString('es-CL',{dateStyle:'short',timeStyle:'short',timeZone:'America/Santiago'});
function ukiRomoPrecierreFila(x){
 const t=x.totales,medios=t.medios;
 return '<details class="inner-details"><summary>'+esc(x.nombre)+' · '+esc(x.fecha)+'</summary><p>'+
  esc(ukiRomoFechaPrecierre(x.inicioMs))+' a '+esc(ukiRomoFechaPrecierre(x.finMs))+'</p>'+
  row('Variación de ventas',fmt(t.venta))+row('Pedidos ingresados',t.registrados)+
  row('Variación de pedidos pagados',t.pagados??'Sin dato verificado')+
  row('Delivery de pedidos pagados y manuales',t.delivery===null||t.delivery===undefined?'Sin dato verificado':fmt(t.delivery))+
  Object.entries(medios).map(([k,v])=>row(k,fmt(v))).join('')+
  [...ukiRomoFilasComplementos(t),...ukiRomoFilasMovimientos(t.desgloseMovimientos)].map(([n,v])=>row(n,v)).join('')+row('Efectivo esperado en la caja al entregar',fmt(x.efectivoEsperado))+
  row('Efectivo contado',fmt(x.efectivoContado))+row('Diferencia',fmt(x.diferencia))+
  (x.observaciones?'<p>'+esc(x.observaciones)+'</p>':'')+'</details>';
}
function ukiRomoExportarPrecierres(){
 if(!ukiRomoPrecierreContexto())return;
 const rs=ukiRomoPrecierre?.data?.registros||[];
 if(!rs.length)return;
 const filas=[['Día operativo','Trabajador','Inicio','Fin','Pedidos ingresados','Variación de pedidos pagados','Delivery de pedidos pagados y manuales',...UKI_ROMO_MEDIOS_REPORTE,...UKI_ROMO_APPS,
  'Variación ventas','Efectivo esperado','Efectivo contado','Diferencia','Propinas','Propinas efectivo','Otro local','Observaciones',
  ...UKI_ROMO_MOV_CSV.map(([n])=>n)],
  ...rs.map(r=>[r.fecha,r.nombre,ukiRomoFechaPrecierre(r.inicioMs),ukiRomoFechaPrecierre(r.finMs),r.totales.registrados,r.totales.pagados,r.totales.delivery,
   ...[...UKI_ROMO_MEDIOS_REPORTE,...UKI_ROMO_APPS].map(m=>r.totales.medios[m]??0),r.totales.venta,r.efectivoEsperado,r.efectivoContado,r.diferencia,
   r.totales.propinas,r.totales.propinasEfectivo,r.totales.otroLocal,r.observaciones,
   ...UKI_ROMO_MOV_CSV.map(([,k])=>r.totales.desgloseMovimientos?.[k]??'')])];
 const celda=s=>typeof s==='number'?String(s):csvSeguro(/^[\s]*[=+\-@]/.test(s||'')?"'"+s:s||'');
 descargarTextoArchivo('precierres-romo-la-serena.csv','\uFEFF'+filas.map(f=>f.map(celda).join(';')).join('\r\n'),'text/csv;charset=utf-8');
}
function ukiRomoPrecierreVista(lugar){
 if(!ukiRomoPrecierreContexto())return '';
 const p=ukiRomoPrecierre,d=p?.data,activo=d?.activo;
 const buscar='<button type="button" class="sm" '+(p?.busy?'disabled ':'')+'onclick="ukiRomoGestionPrecierre(\'consultar\')">'+
  (p?.busy?'Consultando Romo…':d?'Actualizar caja de Romo':'Consultar turno de Romo')+'</button>';
 const historial='<details class="inner-details"><summary>Últimos precierres de Romo · '+(d?.registros?.length||0)+'</summary>'+
  (d?.registros?.length?d.registros.map(ukiRomoPrecierreFila).join('')+
   '<button type="button" class="sm" onclick="ukiRomoExportarPrecierres()">Descargar CSV para Excel</button>':'<p>No hay precierres disponibles.</p>')+'</details>';
 let contenido='';
 if(!d&&lugar!=='historial'&&ukiRomoCierreSerena?.estado!=='abierto')contenido=ukiRomoIrInicioTurnoBoton();
 if(d&&lugar!=='historial'){
  if(d.caja?.estado!=='abierto')contenido='<p class="muted">No hay un turno de Romo abierto. El turno del agendador se inicia en Inicio para los dos locales.</p>'+ukiRomoIrInicioTurnoBoton();
  else if(activo)contenido='<p><b>'+esc(activo.nombre)+'</b> · Inicio '+esc(ukiRomoFechaPrecierre(activo.inicioMs))+'</p>'+
   (lugar==='inicio'?'<button type="button" class="sm" onclick="ukiRomoIrPrecierre()">Ir al precierre de Romo</button>':
    '<fieldset '+(p.busy?'disabled':'')+'><p>Cuenta el efectivo en caja sin propinas. Al guardar, el día sigue abierto.</p>'+
    '<label for="ukiRomoPrecierreEfectivo">Efectivo contado ($)</label><input id="ukiRomoPrecierreEfectivo" type="number" min="0" step="1" inputmode="numeric" placeholder="Escribe 0 si no hay efectivo" value="'+esc(p.contado)+'" oninput="ukiRomoPrecierre.contado=this.value">'+
    '<label for="ukiRomoPrecierreObs">Observaciones (opcional)</label><textarea id="ukiRomoPrecierreObs" maxlength="300" oninput="ukiRomoPrecierre.obs=this.value">'+esc(p.obs)+'</textarea>'+
    '<button type="button" class="big" onclick="ukiRomoGestionPrecierre(\'guardar\')">Guardar precierre · dejar caja abierta</button></fieldset>');
  else contenido='<p class="muted">El turno de trabajador se inicia una sola vez en Inicio, para Uki y Romo.</p>'+ukiRomoIrInicioTurnoBoton();
 }
 return '<section class="card uki-romo-cierre"><h2 class="uki-romo-cierre-encabezado">'+
  (lugar==='inicio'?'Turno de trabajador':'Precierre por trabajador')+' · Romo</h2>'+
  '<p class="muted">El precierre registra la entrega de turno del trabajador. No cierra la caja de Romo.</p>'+
  (p?.error?'<p role="alert">'+esc(p.error)+'</p>':'')+(p?.aviso?'<p role="status">'+esc(p.aviso)+'</p>':'')+
  contenido+buscar+(d&&lugar!=='inicio'?historial:'')+'</section>';
}
const UKI_ROMO_MEDIOS_REPORTE=['Efectivo','Transferencia','Débito','Crédito','Edenred','Junaeb','Otro'];
const UKI_ROMO_FILAS_COMPLEMENTOS=[['Propinas (aparte)','propinas'],['Propinas en efectivo (aparte)','propinasEfectivo'],['Pagado en otro local (no entra a caja)','otroLocal']];
function ukiRomoFilasComplementos(d={}){
 return UKI_ROMO_FILAS_COMPLEMENTOS.map(([n,k])=>[n,fmt(d[k]||0)]);
}
function ukiRomoValidaComplementos(d){
 return d===undefined||!!d&&UKI_ROMO_FILAS_COMPLEMENTOS.every(([,k])=>Number.isSafeInteger(d[k])&&d[k]>=0)&&d.propinasEfectivo<=d.propinas;
}
function ukiRomoElegirMarcaReporte(marca){
 if(ukiMesaBranch()!=='serena'||!['uki','romo'].includes(marca))return;
 ukiRomoMarcaReporte=marca;render();
}
function ukiRomoSelectorReportes(){
 if(ukiMesaBranch()!=='serena')return '';
 return '<div class="chips" role="group" aria-label="Marca del reporte">'+['uki','romo'].map(m=>
  '<button type="button" class="chip'+(ukiRomoMarcaReporte===m?' on':'')+'" aria-pressed="'+String(ukiRomoMarcaReporte===m)+
  '" onclick="ukiRomoElegirMarcaReporte(\''+m+'\')">'+(m==='uki'?'Uki La Serena':'Romo’s Sushi')+'</button>').join('')+'</div>';
}
async function ukiRomoLeerReporte(desde,hasta){
 const sesion=ukiRomoSesionSerena;
 if(ukiMesaBranch()!=='serena'||ukiRomoMarcaReporte!=='romo'||!/^\d{4}-\d{2}-\d{2}$/.test(desde)||!/^\d{4}-\d{2}-\d{2}$/.test(hasta))return;
 const anterior=ukiRomoReporte;
 if(anterior?.desde===desde&&anterior.hasta===hasta&&anterior.busy)return;
 const estado={desde,hasta,busy:true,error:'',datos:null};ukiRomoReporte=estado;render();
 const vigente=()=>sesion===ukiRomoSesionSerena&&ukiMesaBranch()==='serena'&&ukiRomoReporte===estado;
 try{
  const datos=await ukiRomoConsultarCierres(desde,hasta,vigente);
  if(vigente())estado.datos=datos;
 }catch(e){if(vigente())estado.error=e.message;}
 finally{estado.busy=false;if(vigente()&&S.vista==='caja'&&cajaTab==='semana'&&ukiRomoMarcaReporte==='romo')render();}
}
async function ukiRomoConsultarCierres(desde,hasta,vigente){
  const token=await ukiCartaApiSesion();if(!vigente())return;
  const r=await fetch(UKI_CARTA_REMOTAS_API,{method:'PATCH',cache:'no-store',signal:AbortSignal.timeout(15000),
   headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({action:'romo-reporte',branch:'serena',desde,hasta})});
  const d=await r.json().catch(()=>null);if(!vigente())return;
  if(!r.ok||d?.ok!==true||d.storeId!=='romo:serena'||d.desde!==desde||d.hasta!==hasta||!Array.isArray(d.cierres)||d.cierres.length>500||
     d.cierres.some(c=>!c||c.fecha<desde||c.fecha>hasta||!/^\d{4}-\d{2}-\d{2}$/.test(c.fecha)||
      (c.id!==undefined&&!/^[a-f0-9-]{36}$/i.test(c.id))||
      (c.cerradoMs!==undefined&&(!Number.isSafeInteger(c.cerradoMs)||c.cerradoMs<=0||c.cerradoMs>8640000000000000))||
      !['registrados','porCobrar','contado','esperado','diferencia'].every(k=>Number.isSafeInteger(c[k]))||
      !UKI_ROMO_MEDIOS_REPORTE.every(k=>Number.isSafeInteger(c.medios?.[k])&&c.medios[k]>=0)||
      !ukiRomoValidaComplementos(c.complementosCobro)||!ukiRomoDesgloseValido(c.desgloseMovimientos)||
      !ukiRomoExtrasValidos(c.movimientosExtra)||c.contado-c.esperado!==c.diferencia))
   throw Error(typeof d?.error==='string'?d.error:'No se pudo confirmar el reporte de Romo.');
  return d.cierres;
}
function ukiRomoEnHistorialCierres(){
 return ukiMesaBranch()==='serena'&&S.vista==='caja'&&cajaTab==='historial'&&movimientoMarca==='romo';
}
function ukiRomoHoyChile(){
 const p=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Santiago',year:'numeric',month:'2-digit',day:'2-digit'})
  .formatToParts().filter(x=>x.type!=='literal');
 const t=Object.fromEntries(p.map(x=>[x.type,x.value]));
 return t.year+'-'+t.month+'-'+t.day;
}
function ukiRomoAbrirHistorial(dia=''){
 if(ukiMesaBranch()!=='serena'||!['inicio','caja'].includes(S.vista))return;
 movimientoMarca='romo';ukiRomoCierreReciente=null;
 if(S.vista==='inicio'){ir('historial');if(dia)void ukiRomoBuscarCierresHistorial(dia);return;}
 cambiarCajaTab('historial',{dia});
}
function ukiRomoMediosArchivados(c){
 return Object.fromEntries([...UKI_ROMO_MEDIOS_REPORTE.map(k=>[k,c.medios[k]]),
  ...UKI_ROMO_APPS.map(k=>[k,c.movimientosExtra?.apps[k]||0])]);
}
function ukiRomoVentaArchivada(c){return Object.values(ukiRomoMediosArchivados(c)).reduce((a,b)=>a+b,0);}
function ukiRomoDetalleArchivado(c,e=ukiRomoHistorialCierres){
 const x=e?.detalle||ukiRomoResumenTurnoDetalle?.info;
 return x?.estado==='cerrado'&&c.id&&x.id===c.id&&x.fecha===c.fecha&&x.confirmado?.cerradoMs===c.cerradoMs&&
  x.confirmado?.contado===c.contado&&x.confirmado?.diferencia===c.diferencia&&x.efectivoEsperado===c.esperado&&
  x.venta===ukiRomoVentaArchivada(c)?x:null;
}
function ukiRomoFilaHistorial(c,i,e){
 const x=ukiRomoDetalleArchivado(c,e),p=c.reparto||{},g=c.desgloseMovimientos,venta=ukiRomoVentaArchivada(c);
 const hora=horarioSeguroRomo(c.cerradoMs),cuadre=c.diferencia===0?'Caja exacta':(c.diferencia>0?'Sobrante ':'Faltante ')+fmt(Math.abs(c.diferencia));
 const movimientos=x?.movimientos.filter(m=>m.tipo==='gasto'&&!m.reversado);
 const medios=Object.entries(ukiRomoMediosArchivados(c)).filter(([,v])=>v).map(([k,v])=>row(k,fmt(v))).join('');
 const pago=g?g.repartidorDia+g.repartidorAnterior:null;
 return '<details class="card history-entry" '+(e.dia&&e.datos.length===1?'open':'')+'><summary>'+esc(hora||c.fecha)+' · '+
  esc(p.responsable||'Romo')+(e.datos.filter(a=>a.fecha===c.fecha).length>1&&!hora?' · Cierre '+(i+1):'')+'</summary>'+
  '<p class="muted">Turno: '+esc(c.fecha)+'</p>'+row('Hora exacta del cierre',hora||'No indicada')+
  '<h3>💳 Desglose pagos</h3>'+(medios||'<p class="muted">Sin importes registrados.</p>')+row('Pedidos',c.registrados)+
  row('Venta total con delivery',fmt(venta),'sub')+(x?row('Venta sin delivery',fmt(x.ventaSinDelivery)):'')+
  '<h3>🛵 Repartidor</h3>'+row('Repartidor del turno',p.repartidor||'Sin indicar')+row('Base diaria',p.base==null?'Sin configurar':fmt(p.base))+
  (x?row('Deliverys registrados',x.delivery.pedidos.length+x.delivery.manuales.length)+row('Total deliverys',fmt(x.delivery.total))+
    '<details class="inner-details"><summary>Ver deliverys uno por uno</summary>'+
    x.delivery.pedidos.map(v=>row(ukiRomoRefCierre(v),fmt(v.monto))).join('')+
    x.delivery.manuales.map(m=>row('Manual · '+m.concepto,fmt(m.monto))).join('')+'</details>':
    '<p class="muted">Este informe muestra los montos guardados. El detalle individual no está disponible aquí.</p>')+
  (g?row('Pago repartidor del día',fmt(g.repartidorDia))+row('Abono de saldos anteriores',fmt(g.repartidorAnterior)):'')+
  '<h3>💰 Efectivo</h3>'+row('Efectivo esperado',fmt(c.esperado))+row('Efectivo contado',fmt(c.contado))+row('Diferencia de caja',cuadre)+
  '<h3>📊 Resultado</h3>'+(g?row('Gastos',fmt(g.gastos),'neg')+row('Retiros',fmt(g.retiros))+
    (movimientos?.length?'<details class="inner-details"><summary>Ver detalle de gastos</summary>'+
     movimientos.map(m=>row(m.concepto+' · '+m.medio,fmt(m.monto))).join('')+'</details>':'')+
    row('Total final',fmt(venta-g.gastos-pago),'final'):'')+
  (c.complementosCobro?row('Propinas (aparte)',fmt(c.complementosCobro.propinas)):'')+
  (c.porCobrar?row('Pedidos pendientes al cerrar',c.porCobrar):'')+(p.observaciones?'<p class="muted">'+esc(p.observaciones)+'</p>':'')+
  '<div class="order-actions">'+ukiRomoBotonesCompartir('ukiRomoCompartirCierreHistorial',','+i)+
  '<button type="button" class="sm" onclick="ukiRomoCompartirCierreHistorial(\'pdf\','+i+')">📄 PDF · Guardar o compartir</button>'+
  '<button type="button" class="sm" onclick="ukiRomoCompartirCierreHistorial(\'excel\','+i+')">📊 Descargar Excel</button></div></details>';
}
function ukiRomoHistorialCierresVista(){
 if(!ukiRomoEnHistorialCierres())return '';
 const e=ukiRomoHistorialCierres,dia=e?.dia||'',cursor=dia||e?.datos?.[0]?.fecha||ukiRomoHoyChile();
 return '<section class="card"><h2>Buscar por día · Romo</h2>'+
  '<label for="ukiRomoDiaCierreHistorial">Calendario</label><input id="ukiRomoDiaCierreHistorial" type="date" style="min-width:0;max-width:100%" value="'+esc(dia)+'" '+
  'onchange="void ukiRomoBuscarCierresHistorial(this.value,{forzar:true})">'+
  '<div class="uki-fecha-flechas" role="group" aria-label="Cambiar fecha de cierres de Romo">'+
  '<button type="button" aria-label="Cierre del día anterior" onclick="ukiRomoMoverDiaCierres(-1)">⏪</button><span>📅 '+esc(cursor)+'</span>'+
  '<button type="button" aria-label="Cierre del día siguiente" onclick="ukiRomoMoverDiaCierres(1)">⏩</button></div>'+
  '<p class="muted">Los cierres guardados quedan aquí. Abre un cierre para compartirlo por WhatsApp o descargarlo.</p>'+
  (e?.busy?'<p role="status">Consultando cierres de Romo…</p>':e?.error?'<p role="alert">'+esc(e.error)+'</p>':
   e?.datos?.length?row(dia?'Cierres del día':'Cierres recientes',e.datos.length):'')+
  '<button type="button" class="sm" onclick="void ukiRomoBuscarCierresHistorial(\'\',{forzar:true})">Ver cierres recientes</button>'+
  (e?.error?'<button type="button" class="sm" onclick="void ukiRomoBuscarCierresHistorial(\''+esc(dia)+'\',{forzar:true})">Reintentar</button>':'')+
  '</section>'+(e?.datos?.length?e.datos.map((c,i)=>ukiRomoFilaHistorial(c,i,e)).join(''):
   e?.datos?'<section class="card muted">'+(dia?'No hay cierres confirmados de Romo para ese día.':'No hay cierres de Romo en los últimos 31 días. Puedes elegir otra fecha en el calendario.')+'</section>':'');
}
function ukiRomoMoverDiaCierres(dias){
 if(!ukiRomoEnHistorialCierres())return;
 const e=ukiRomoHistorialCierres,fecha=ukiDesplazarFechaISO(e?.dia||e?.datos?.[0]?.fecha||ukiRomoHoyChile(),dias);
 if(fecha)void ukiRomoBuscarCierresHistorial(fecha,{forzar:true});
}
async function ukiRomoBuscarCierresHistorial(dia='',{forzar=false}={}){
 if(!ukiRomoEnHistorialCierres())return;
 if(dia&&!/^\d{4}-\d{2}-\d{2}$/.test(dia)){aviso('Elige un día válido para buscar el cierre de Romo.');return;}
 const hoy=ukiRomoHoyChile(),desde=dia||ukiDesplazarFechaISO(hoy,-30),hasta=dia||hoy;
 const anterior=ukiRomoHistorialCierres;
 if(!forzar&&anterior?.dia===dia&&anterior.hasta===hasta&&(anterior.busy||Array.isArray(anterior.datos)))return;
 const e={dia,desde,hasta,busy:true,error:'',datos:null},sesion=ukiRomoSesionSerena;
 ukiRomoHistorialCierres=e;render();
 const vigente=()=>e===ukiRomoHistorialCierres&&sesion===ukiRomoSesionSerena&&ukiRomoEnHistorialCierres();
 try{
  const datos=await ukiRomoConsultarCierres(desde,hasta,vigente);
  if(vigente())e.datos=datos.slice().sort((a,b)=>b.fecha.localeCompare(a.fecha)||(b.cerradoMs||0)-(a.cerradoMs||0));
 }catch(err){if(vigente())e.error=err.message;}
 finally{e.busy=false;if(vigente())render();}
 // El detalle del último cierre solo complementa una fila archivada si los datos coinciden.
 if(!vigente()||!e.datos?.[0]?.id||e.datos.some(c=>ukiRomoDetalleArchivado(c,e)))return;
 try{
  const detalle=await ukiRomoLeerResumenTurno(vigente);
  if(vigente()&&detalle?.estado==='cerrado'&&e.datos.some(c=>c.id===detalle.id)){
   e.detalle=detalle;render();
  }
 }catch{/* El histórico confirmado sigue disponible aunque no se pueda ampliar. */}
}
function ukiRomoCompartirCierreHistorial(tipo,i){
 const c=ukiRomoHistorialCierres?.datos?.[i];
 if(!ukiRomoEnHistorialCierres()||!Number.isInteger(i)||!c||!['whatsapp','copiar','pdf','excel'].includes(tipo))return;
 const x=ukiRomoDetalleArchivado(c);
 if(tipo==='pdf'||tipo==='excel')return ukiRomoExportarCierre(tipo,c,x);
 return ukiRomoCompartirMensaje(ukiRomoMensajeCierre(c,{historico:true,detalle:x}),tipo);
}
function ukiRomoReporteVista(desde,hasta){
 const e=ukiRomoReporte?.desde===desde&&ukiRomoReporte.hasta===hasta?ukiRomoReporte:null;
 const boton='<button type="button" class="sm" '+(e?.busy?'disabled':'')+' onclick="ukiRomoLeerReporte(\''+desde+'\',\''+hasta+'\')">'+
  (e?.busy?'Consultando…':e?.datos?'Actualizar reporte':'Consultar reporte de Romo')+'</button>';
 let detalle=e?.error?'<p role="alert">'+esc(e.error)+'</p>':'';
 if(Array.isArray(e?.datos)){
  const suma=k=>e.datos.reduce((a,c)=>a+c[k],0),medios=UKI_ROMO_MEDIOS_REPORTE.map(m=>[m,e.datos.reduce((a,c)=>a+c.medios[m],0)]);
  const apps=UKI_ROMO_APPS.map(m=>[m+' · venta manual',e.datos.reduce((a,c)=>a+(c.movimientosExtra?.apps?.[m]||0),0)]);
  detalle=e.datos.length?row('Cierres confirmados',e.datos.length)+row('Pedidos registrados',suma('registrados'))+
   [...medios,...apps].map(([m,v])=>row(m,fmt(v))).join('')+row('Total cobrado',fmt([...medios,...apps].reduce((a,p)=>a+p[1],0)))+
   UKI_ROMO_FILAS_COMPLEMENTOS.map(([n,k])=>row(n,fmt(e.datos.reduce((a,c)=>a+(c.complementosCobro?.[k]||0),0)))).join('')+
   UKI_ROMO_MOV_FILAS.map(([n,k])=>row(n,fmt(e.datos.reduce((a,c)=>a+(c.desgloseMovimientos?.[k]||0),0)))).join('')+
   '<h3>Cuadre de efectivo por cierre</h3>'+e.datos.map(c=>'<details class="inner-details"><summary>'+esc(c.fecha)+'</summary>'+
    row('Efectivo esperado',fmt(c.esperado))+row('Efectivo contado',fmt(c.contado))+row('Diferencia',fmt(c.diferencia))+row('Por cobrar al cierre',c.porCobrar)+
    [...ukiRomoFilasComplementos(c.complementosCobro),...ukiRomoFilasMovimientos(c.desgloseMovimientos),...ukiRomoFilasExtras(c.movimientosExtra)].map(([n,v])=>row(n,v)).join('')+'</details>').join('')+
   '<button type="button" class="sm" onclick="ukiRomoDescargarReporte(\''+desde+'\',\''+hasta+'\')">Descargar CSV para Excel</button>':
   '<p>No hay cierres confirmados de Romo en este período.</p>';
 }
 return '<section class="card uki-romo-cierre"><h2 class="uki-romo-cierre-encabezado">Reportes · Romo’s Sushi La Serena</h2>'+
  '<p class="muted">Solo cierres confirmados de Romo. No incluye el turno abierto ni acredita dinero en el efectivo acumulado.</p>'+boton+detalle+'</section>';
}
function ukiRomoDescargarReporte(desde,hasta){
 const e=ukiRomoReporte;
 if(ukiMesaBranch()!=='serena'||ukiRomoMarcaReporte!=='romo'||!e?.datos?.length||e.desde!==desde||e.hasta!==hasta||e.busy)return;
 const lineas=[['Fecha','Pedidos registrados','Por cobrar',...UKI_ROMO_MEDIOS_REPORTE,...UKI_ROMO_APPS,'Delivery manual','Gastos caja chica','Efectivo esperado','Efectivo contado','Diferencia',
  ...UKI_ROMO_FILAS_COMPLEMENTOS.map(([n])=>n),...UKI_ROMO_MOV_CSV.map(([n])=>n)],
  ...e.datos.map(c=>[c.fecha,c.registrados,c.porCobrar,...UKI_ROMO_MEDIOS_REPORTE.map(k=>c.medios[k]),
   ...UKI_ROMO_APPS.map(k=>c.movimientosExtra?.apps?.[k]??0),c.movimientosExtra?.deliveryManual??0,c.movimientosExtra?.chicaGastos??0,c.esperado,c.contado,c.diferencia,
   ...UKI_ROMO_FILAS_COMPLEMENTOS.map(([,k])=>c.complementosCobro?.[k]||0),...UKI_ROMO_MOV_CSV.map(([,k])=>c.desgloseMovimientos?.[k]??'')])];
 const csv='\uFEFF'+lineas.map(l=>l.map(v=>typeof v==='number'?String(v):csvSeguro(v)).join(';')).join('\r\n');
 descargarTextoArchivo('romo-la-serena-'+desde+'-a-'+hasta+'.csv',csv,'text/csv;charset=utf-8');
}
function ukiCartaRomoResumenFicha(r){
 return ukiCartaRemotaFicha(r);
}
async function ukiRomoPedirCajaSerena(action,id,extra={}){
 const sesion=ukiRomoSesionSerena;
 if(ukiMesaBranch()!=='serena'||!ukiRomoPuedeAceptarSerena)
  throw Error('La atención de Romo no está disponible en este local.');
 const token=extra.accion==='rectificarPago'?await window.ukiInventarioToken?.():await ukiCartaApiSesion();
 if(!token)throw Error('Abre el panel con la cuenta Google de administración para rectificar.');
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
 ukiRomoDetenerEventos(true);
 ukiRomoCajaUnicaActiva=false;
 ukiRomoSesionSerena++;
 ukiCartaCursorBandeja=null;
 ukiRomoResumenTurnoDetalle=null;
 ukiRomoBorradorCierre=null;ukiRomoGuardandoPlan=false;
 ukiRomoDiaPedidos=null;ukiRomoTurnoCompleto=false;
 if(typeof filtroMarcaPedidos!=='undefined')filtroMarcaPedidos='todas';
 ukiRomoConfirmacionActiva?.limpiar();
 ukiRomoVinculoAgendador=null;
 ukiRomoCierreDialogo?.close();
 ukiRomoReporte=null;ukiRomoHistorialCierres=null;ukiRomoCierreReciente=null;ukiRomoMarcaReporte='uki';
 ukiRomoFormularioSerena=null;ukiRomoManualPausado=null;ukiRomoCambioMarca++;
 ukiRomoPrecierre=null;
 ukiRomoMovimientos=null;
 if(typeof movimientoMarca!=='undefined')movimientoMarca='uki';
 ukiRomoResumenSerena=[];
 ukiRomoActivosSerena=[];
 ukiRomoRechazadosSerena=[];ukiRomoCierreSerena=null;
 ukiRomoPuedeManualSerena=false;
 ukiRomoPuedeAceptarSerena=false;
 ukiRomoRevisionSerena?.close?.();
 ukiRomoRevisionSerena=null;
}
function ukiPedidoResumenCompartido({etiqueta='',referencia,cliente,fecha,modalidad,origen,km='',propina=0,codigo='',total,leyenda,seguimiento=''}){
 return '<summary><div class="order-head"><div>'+etiqueta+'<b>'+esc(referencia)+' · '+esc(cliente||'Sin nombre')+'</b>'+
  '<span class="muted">'+esc(fechaTxt(fecha))+' · '+esc(modalidad||'')+' · Origen: '+esc(origen)+
  (km?' · 🛵 '+esc(km):'')+(propina>0?' · 💝 Propina '+fmt(propina):'')+(codigo?' · Código cliente: '+esc(codigo):'')+'</span></div>'+
  '<div class="order-right"><strong>'+(total==null?'':fmt(total))+'</strong><small class="uki-estado-badge">'+esc(leyenda)+'</small></div></div>'+seguimiento+'</summary>';
}
function ukiPedidoProductosCompartidos(productos){
 return productos.map(pr=>'<div class="row"><span>'+esc(pr.cantidad)+'x '+esc(pr.nombre)+
  (pr.detalle?' · '+esc(pr.detalle):'')+'</span><b>'+(
   Number.isSafeInteger(pr.importe)?fmt(pr.importe):Number.isFinite(pr.precioUnit)?fmt(pr.cantidad*pr.precioUnit):'')+'</b></div>').join('');
}
function ukiPedidoOriginalCompartido(texto){
 return texto?'<details class="inner-details"><summary>Ver WhatsApp original</summary><p style="white-space:pre-wrap;overflow-wrap:anywhere">'+esc(texto)+'</p></details>':'';
}
function ukiRomoProductosDesdeComanda(texto){
 const crudo=String(texto||'').replace(/\r\n?/g,'\n');
 const cocina=crudo.match(/(?:^|\n)[ \t]*\*COCINA\*[ \t]*\n([\s\S]*?)(?=\n[ \t]*\*ENTREGA\*|$)/i)?.[1]??crudo;
 const carta=/^[ \t]*\*[-−–][ \t]*(\d{1,3})[ \t]*[×x][ \t]*([^*\n]{1,150})\*[ \t]*$/gmi;
 const manual=/^[ \t]*(\d{1,3})[ \t]*[×x][ \t]*([^*\n]{1,150})[ \t]*$/gmi;
 const verificadas=[...cocina.matchAll(carta)];
 const lineas=verificadas.length?verificadas:[...cocina.matchAll(manual)];
 if(lineas.length>80)return [];
 return lineas.flatMap((m,i)=>{
  const cant=Number(m[1]);if(cant<1||cant>100)return [];
  const detalle=cocina.slice(m.index+m[0].length,lineas[i+1]?.index??cocina.length).trim();
  const precio=detalle.match(/^\s*Importe l[ií]nea:\s*\$([0-9.,]+)\s*$/mi)?.[1];
  const importe=precio?Number(precio.replace(/\D/g,'')):null;
  return [{cantidad:cant,nombre:m[2].trim(),detalle:detalle.replace(/^\s*(?:Importe l[ií]nea|Precio unitario):[^\n]*$/gmi,'').trim(),
   importe:Number.isSafeInteger(importe)&&importe<=3000000?importe:null}];
 });
}
function ukiRomoCardRegistrada(r){
 const estado=r.estadoCaja,pago=r.pagado;
 const clase=estado==='Cancelado'?'cancelado':estado==='Entregado'&&pago?'entregado':pago?'pagado':'cobrar';
 const leyenda=estado==='Cancelado'?'Cancelado':estado==='Entregado'&&pago?'✓ Entregado':pago?'✓ Pagado · por entregar':'$ Por cobrar';
 return '<details data-uki-pedido-id="romo-'+esc(r.id)+'" class="card order-card uki-romo-pedido uki-pedido-'+clase+'"'+
  ' ontoggle="if(this.open)void ukiRomoAbrirGestionSerena(\''+esc(r.id)+'\',this)">'+
  ukiPedidoResumenCompartido({etiqueta:UKI_ROMO_ETIQUETA_PEDIDO,referencia:(r.codigo_pedido?'Carta #'+r.codigo_pedido+' · ':'')+
   'Turno #'+String(r.folio).padStart(2,'0'),cliente:r.cliente,fecha:r.fechaISO,modalidad:r.modalidad,origen:'Romo’s Sushi'+(r.origenManual?' · Manual':''),
   codigo:ukiCodigoWhatsApp(r.telefono),total:r.total_indicado,leyenda})+'<div class="order-body" data-romo-contenido></div></details>';
}
async function ukiRomoAbrirGestionSerena(id,ficha){
 const host=ficha?.querySelector('[data-romo-contenido]');
 if(!host||host.dataset.carga==='si'||![...ukiRomoActivosSerena,...(ukiRomoDiaPedidos?.aceptadas||[])].some(r=>r.id===id))return;
 host.dataset.carga='si';host.textContent='Cargando pedido…';
 try{
  const data=await ukiRomoPedirCajaSerena('romo-gestion',id);
  if(host.isConnected&&S.vista==='pedidos')ukiRomoGestionEnFicha(data,host,ficha);
 }catch(e){if(host.isConnected)host.textContent=e.message;host.dataset.carga='';}
}
function ukiRomoGestionEnFicha(datos,d,ficha){
 let data=datos,busy=false,reintento=null;
 const el=(tag,texto)=>{const n=document.createElement(tag);if(texto)n.textContent=texto;return n;};
 const error=el('p');error.setAttribute('role','status');
 function render(){
  const c=document.createDocumentFragment();
  const moneda=n=>new Intl.NumberFormat('es-CL',{style:'currency',currency:'CLP'}).format(n);
  const btn=(s,f)=>{const n=el('button',s);n.type='button';n.className='sm';n.onclick=f;return n;};
  const pagos=Object.entries(data.pagos||{}).filter(([,n])=>Number.isSafeInteger(n)&&n>0);
  const estado=el('p',(data.cancelado?'Cancelado':data.entregado&&!data.cobrado?'Pendiente de pago · Entrega anterior por revisar':data.entregado?'Entregado':'Pendiente')+
   (pagos.length?' · '+pagos.map(([m])=>m).join(' + '):data.medioDeclarado?' · '+data.medioDeclarado:'')+(data.telefono?' · '+data.telefono:''));
  estado.className='muted';c.append(estado);
  const original=extraerMensajeCartaUki(data.mensaje);
  const comanda=data.comanda||original.lineasCocina.join('\n');
  const adaptados=Array.isArray(data.productos)?data.productos.map(p=>({cantidad:p.cantidad,nombre:p.nombre,detalle:p.clienteDetalle,precioUnit:p.precioUnit})):ukiRomoProductosDesdeComanda(comanda);
  const detalleProductos=el('div');
  if(adaptados.length){
   const sum=adaptados.reduce((n,p)=>n+(p.importe??(Number.isFinite(p.precioUnit)?p.precioUnit*p.cantidad:0)),0);
   detalleProductos.innerHTML=ukiPedidoProductosCompartidos(sum===data.subtotal?adaptados:adaptados.map(({importe,precioUnit,...p})=>p));
  }else if(comanda){const txt=el('p',comanda);txt.style.whiteSpace='pre-wrap';detalleProductos.append(txt);}
  c.append(detalleProductos);
  if(data.cancelado&&data.motivoCancelacion)c.append(el('p','Motivo: '+data.motivoCancelacion));
  if(data.modalidad==='Delivery'&&Number.isSafeInteger(data.envio)){
   const row=el('div');row.className='row';row.append(el('span','Delivery'),el('b',moneda(data.envio)));c.append(row);
  }
  const detallePago=data.detalleCobro;
  if(detallePago?.propina)c.append(el('p','Propina aparte · '+moneda(detallePago.propina.monto)+' · '+detallePago.propina.medio));
  if(detallePago?.externo)c.append(el('p','Pagado en '+detallePago.externo.local+' · '+moneda(detallePago.externo.productos+detallePago.externo.envio)+
   ' · No entra a la caja de Romo.'));
  if(data.rectificacion)c.append(el('p','Transferencia rectificada · '+moneda(data.rectificacion.monto)+' a '+
    data.rectificacion.medio+' · '+data.rectificacion.responsable+' · '+data.rectificacion.motivo));
  if(pagos.length){const cobro=el('div');cobro.append(el('b','Cobro registrado'));
   for(const [medio,monto] of pagos){const fila=el('div');fila.className='row';fila.append(el('span',medio),el('b',moneda(monto)));cobro.append(fila);}c.append(cobro);}
  const codigo=ukiCodigoWhatsApp(data.telefono);if(codigo)c.append(el('p','Código cliente: '+codigo));
  if(!data.origenManual&&data.mensaje){const original=el('div');original.innerHTML=ukiPedidoOriginalCompartido(data.mensaje);c.append(original);}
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
    if(!d.isConnected)return;
    const anterior=data;
    data={...updated,timbresVista:updated.timbresVista??
     (action==='romo-seguir'&&updated.telefono===anterior.telefono?anterior.timbresVista:null)};
    reintento=null;
    for(const row of [...ukiRomoActivosSerena,...(ukiRomoDiaPedidos?.aceptadas||[])])if(row.id===data.id){
     row.estadoCaja=data.cancelado?'Cancelado':data.entregado?'Entregado':'Pendiente';row.pagado=data.cobrado;
    }
    if(ficha){
     const label=ficha.querySelector('.uki-estado-badge');
     if(label)label.textContent=data.cancelado?'Cancelado':data.entregado?'✓ Entregado':data.cobrado?'✓ Pagado · por entregar':'$ Por cobrar';
     for(const k of ['cobrar','pagado','entregado','cancelado'])ficha.classList.toggle('uki-pedido-'+k,
      k===(data.cancelado?'cancelado':data.entregado?'entregado':data.cobrado?'pagado':'cobrar'));
    }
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
    const tiempos=el('div');tiempos.className='order-actions';
    for(const n of [30,45,60])tiempos.append(btn(n+' minutos',()=>seguir('actualizar_preparacion',n)));
    if(prep?.estimadoEn)tiempos.append(btn('Avisar demora',()=>seguir('actualizar_preparacion','demora')));
    if(data.modalidad==='Retiro')tiempos.append(btn('Listo para retirar',()=>seguir('actualizar_preparacion','lista')));
    if(data.modalidad==='Delivery')tiempos.append(btn('En camino',()=>seguir('marcar_en_camino','camino')));
    c.append(tiempos);
   }
   const telefono=ukiNumeroTimbreWhatsApp(data.telefono);
   const timbre=el('div');timbre.style.cssText='padding:10px;border:1px solid var(--line);border-radius:10px;margin:10px 0';
   timbre.append(el('b',data.timbre?'✅ Timbre enviado':data.detalleCobro?.externo?.productos>0?'No corresponde timbre de Romo':'🎫 Recuerda enviar el timbre al cliente'));
   if(data.timbre)timbre.append(el('p','✅ Ya enviado · no volver a compartir por cambio de pago.'));
   else if(data.detalleCobro?.externo?.productos>0)timbre.append(el('p','La comida se pagó en otro local.'));
   else if(telefono){
    const destino=ukiRomoTimbreURL(data);
    const nota=el('p',destino?'Después de pulsar Enviar en WhatsApp, confirma manualmente. Abrir WhatsApp no prueba el envío.':
     'No se pudo verificar la tarjeta de Romo. Vuelve a cargarla antes de enviar.');
    nota.className='muted';timbre.append(nota);
    if(destino){
     let preparado=false;
     const confirmar=btn('✓ Confirmar que lo envié',()=>{
      if(preparado)return accionUi('romo-cambiar',{accion:'timbre'});
     });
     confirmar.disabled=true;
     const preparadoAhora=()=>{preparado=true;confirmar.disabled=false;};
     const enviar=btn('📲 Enviar timbre por WhatsApp',()=>{
      window.open(destino,'_blank','noopener,noreferrer');
      preparadoAhora();
     });
     enviar.classList.add('ok');
     const imagen=btn('Compartir imagen del timbre',()=>ukiRomoMostrarTarjeta(data,
      ()=>d.isConnected&&S.vista==='pedidos'&&!busy&&!data.timbre,preparadoAhora));
     timbre.append(enviar,imagen,confirmar);
    }else timbre.append(btn('Volver a cargar tarjeta',()=>{
     d.dataset.carga='';void ukiRomoAbrirGestionSerena(data.id,ficha);
    }));
   }else timbre.append(el('p','Sin WhatsApp registrado · no bloquea el pedido.'));
   c.append(timbre);
   if(!data.cobrado){
    const cancelar=el('details');cancelar.className='inner-details uki-cancelar-pedido';
    const quien=el('select');
    for(const [v,t] of [['','Selecciona una opción'],['cliente','Lo canceló el cliente'],['local','Lo canceló el local']]){
     const opcion=el('option',t);opcion.value=v;quien.append(opcion);
    }
    const responsable=el('label','¿Quién canceló? · Obligatorio');responsable.append(quien);
    const texto=el('textarea');texto.maxLength=210;texto.rows=2;texto.placeholder='Motivo de la cancelación';
    const motivo=el('label','¿Por qué se cancela? · Motivo obligatorio');motivo.append(texto);
    cancelar.append(el('summary','❌ Cancelar pedido'),responsable,motivo,btn('Confirmar cancelación del pedido',()=>{
     const motivo=texto.value.trim();
     if(!['cliente','local'].includes(quien.value)||motivo.length<3){error.textContent='Indica quién canceló y el motivo.';return;}
     return accionUi('romo-cambiar',{accion:'cancelar',motivo:(quien.value==='cliente'?'Cliente · ':'Local · ')+motivo});
    }));
    c.append(cancelar);
   }
  }
  const acciones=el('div');acciones.className='order-actions';
  if(!data.cancelado){
   const editar=btn('Editar',()=>ukiRomoAbrirFormulario('editar',data));editar.classList.add('ok');
   acciones.append(editar,btn(data.cobrado?'Quitar pagado':'Marcar pagado',()=>
    ukiRomoAbrirFormulario(data.cobrado?'quitarCobro':'cobrar',data)));
   if(data.cobrado&&data.pagos?.Transferencia>0)
    acciones.append(btn('Rectificar transferencia',()=>ukiRomoAbrirFormulario('rectificarPago',data)));
   if(data.cobrado&&!data.entregado)
    acciones.append(btn('✓ Marcar entregado',()=>accionUi('romo-cambiar',{accion:'entregar'})));
  }
  if(!data.cancelado)acciones.append(btn('📋 Copiar comanda cocina · '+data.modalidad.toUpperCase(),async()=>{
   const plano=comanda.replace(/^.*(?:Importe l[ií]nea|Precio unitario)\s*:.*$/gim,'').replace(/\s*\$\s*[0-9.,]+/g,'').trim();
   const txt=['MODALIDAD: '+data.modalidad.toUpperCase(),'Romo’s Sushi · La Serena',
    'COCINA · '+(data.origenManual?'':'Carta #'+data.codigo+' · ')+'Pedido #'+data.folio,plano].join('\n');
   try{await navigator.clipboard.writeText(txt);error.textContent='✅ Comanda de cocina copiada.';}
   catch{error.textContent='No se pudo copiar. Puedes seleccionar el mensaje original.';}
  }));
  c.append(acciones,error);
  d.replaceChildren(c);
 }
 render();
}
const UKI_ROMO_MARCA_TIMBRE={marca:'ROMO’S SUSHI',sucursal:'Romo’s Sushi La Serena',gracias:'¡Gracias por elegir Romo’s Sushi!'};
function ukiRomoTimbreURL(data){
 const numero=ukiNumeroTimbreWhatsApp(data.telefono);
 if(!numero||data.timbre||data.cancelado||data.detalleCobro?.externo?.productos>0||
  !Number.isInteger(data.timbresVista)||data.timbresVista<1||data.timbresVista>10)return '';
 return 'https://wa.me/'+numero+'?text='+encodeURIComponent(
  ukiTimbreTextoPedido(data.cliente,data.timbresVista,UKI_ROMO_MARCA_TIMBRE));
}
function ukiRomoMostrarTarjeta(data,vigente,preparada){
 if(!ukiRomoTimbreURL(data))return;
 if(typeof window.ukiTarjetaMostrar!=='function')return aviso('No se pudo cargar la tarjeta. Puedes enviar el timbre en texto.');
 return window.ukiTarjetaMostrar({nombre:data.cliente,timbres:data.timbresVista,sucursal:UKI_ROMO_MARCA_TIMBRE.sucursal,modoPedido:true},
  {telefonoChat:ukiNumeroTimbreWhatsApp(data.telefono),vigente:()=>ukiMesaBranch()==='serena'&&vigente(),preparada});
}
function ukiRomoSalirFormulario(){
 if(ukiRomoFormularioSerena?.busy)return false;
 if(ukiRomoFormularioSerena?.tipo==='manual'&&!ukiRomoFormularioSerena.altaRegistrada)
  ukiRomoManualPausado=ukiRomoFormularioSerena;
 ukiRomoFormularioSerena=null;
 ukiRomoCambioMarca++;
 return true;
}
function ukiElegirMarcaNuevoPedido(marca){
 if(S.vista!=='nuevo'||S.suc!=='Uki La Serena'||ukiMesaBranch()!=='serena'||window.ukiEstadoGuardadoPedido?.ocupado())return;
 if((ukiRomoFormularioSerena&&ukiRomoFormularioSerena.tipo!=='manual')||ukiRomoFormularioSerena?.busy||
    D.editando||D.cartaSolicitudRemotaId||ukiSolicitudWhatsAppActiva)return;
 if(!['uki','romo'].includes(marca))return;
 if(marca==='romo'){
  if(!ukiBorradorTieneContenido())modoNuevo='whatsapp';
  D.marcaCarta='romo';
 }else delete D.marcaCarta;
 if(ukiRomoFormularioSerena?.tipo==='manual'){
  ukiRomoSalirFormulario();
  render();
 }else{ukiRomoCambioMarca++;render();}
}
function ukiMarcaNuevoPedidoUI(marca,busy=false){
 return '<div class="mini-help"><b>Marca del pedido</b><div class="chips uki-nuevo-marcas" role="group" aria-label="Marca del pedido">'+
  [['uki','Uki'],['romo','Romo']].map(([m,n])=>'<button type="button" class="chip'+(marca===m?' on':'')+
   '" aria-pressed="'+(marca===m)+'" '+(busy?'disabled ':'')+'onclick="ukiElegirMarcaNuevoPedido(\''+m+'\')">'+n+'</button>').join('')+
  '</div></div>';
}
function ukiRomoManualActual(){
 return S.vista==='nuevo'&&S.suc==='Uki La Serena'&&ukiMesaBranch()==='serena'&&
  ukiRomoFormularioSerena?.tipo==='manual'&&!ukiRomoFormularioSerena.altaRegistrada?ukiRomoFormularioSerena:null;
}
function ukiRomoNuevoPago(medio='Efectivo'){
 return {medio,medioEnvio:medio,pagosProductos:[],pagosEnvio:[],mixtoProductos:false,mixtoEnvio:false,
  propinaModo:'ninguna',propinaPersonalizada:'',medioPropina:'Efectivo',productosOtroLocal:false,envioOtroLocal:false,
  montoProductosOtroLocal:'',montoEnvioOtroLocal:'',localExterno:'',
  firmaCompleto:null,firmaBanco:null};
}
function ukiRomoNuevoBorrador(turnoId){
 const borrador={cliente:'',telefono:'',modalidad:'Retiro',comanda:'',subtotal:0,envio:0};
 return {tipo:'manual',data:{id:crypto.randomUUID(),turnoId},borrador,original:{...borrador},
  catalogo:{items:[],cargado:0,ocupado:false,error:'',seleccion:-1},productosCarta:[],itemsManuales:[],usarCarta:false,
  modo:'manual',textoWhatsApp:'',whatsProcesado:'',minutos:45,pago:ukiRomoNuevoPago(),responsable:'',motivo:'',error:'',busy:false};
}
function ukiRomoBorradoresSerena(){
 return (S.borradores||[]).filter(b=>b.suc==='Uki La Serena'&&b.marca==='romo'&&b.datos?.tipo==='manual')
  .sort((a,b)=>b.actualizadoEn-a.actualizadoEn);
}
async function ukiRomoPausarPedido(){
 const f=ukiRomoManualActual();
 if(!f||f.busy)return;
 if(!f.borrador.cliente.trim()&&!f.borrador.telefono.trim()&&!f.textoWhatsApp.trim()&&!f.itemsManuales.length&&!f.productosCarta.length&&
    !f.retiro?.rrNota?.trim()&&!f.retiro?.cliente?.trim()&&f.borrador.modalidad==='Retiro'){
  aviso('Escribe un producto, cliente o tipo de entrega antes de guardar en espera.');return;
 }
 const list=ukiRomoBorradoresSerena(),anterior=list.find(b=>b.id===f.data.id),ahora=Date.now();
 if(!anterior&&list.length>=12){aviso('Máximo 12 pedidos de Romo en espera. Termina uno antes de continuar.');return;}
 const datos=JSON.parse(JSON.stringify(f));
 datos.pago.firmaCompleto=null;datos.pago.firmaBanco=null;
 datos.catalogo={items:[],ocupado:false,error:'',cargado:0,seleccion:-1,
  revision:datos.catalogo.revision,baseSha256:datos.catalogo.baseSha256};
 const b={id:f.data.id,marca:'romo',suc:S.suc,creadoEn:anterior?.creadoEn||ahora,actualizadoEn:ahora,datos};
 const prev=S.borradores||[];
 S.borradores=[...prev.filter(x=>x!==anterior),b];
 f.busy=true;
 let res=false;
 try{res=await guardarEnLocalStorage();}catch{}
 f.busy=false;if(ukiRomoManualActual()!==f)return;
 if(!res){if(S.borradores.includes(b))S.borradores=prev;f.error='No se pudo guardar el borrador de Romo en este dispositivo.';render();return;}
 ukiRomoFormularioSerena=ukiRomoNuevoBorrador(f.data.turnoId);
 S.msg='Pedido de Romo guardado en espera, sin registrar ni cobrar.';render();
 void ukiRomoCargarCatalogo(ukiRomoFormularioSerena);
}
function ukiRomoRetomarEnEspera(id){
 const b=ukiRomoBorradoresSerena().find(x=>x.id===id),f=ukiRomoManualActual();
 if(!b||!f||f.busy)return;
 if(f.data.id===id)return;
 if(f.borrador.cliente.trim()||f.borrador.telefono.trim()||f.textoWhatsApp.trim()||f.itemsManuales.length||f.productosCarta.length||f.retiro?.rrNota?.trim()||f.retiro?.cliente?.trim()){
  aviso('Guarda en espera el pedido en curso antes de continuar otro.');return;
 }
 const datos=JSON.parse(JSON.stringify(b.datos));
 datos.pago={...ukiRomoNuevoPago(),...datos.pago};
 if(!datos.intentoManual)datos.data.turnoId=ukiRomoCierreSerena?.turnoId||datos.data.turnoId;
 datos.busy=false;ukiRomoFormularioSerena=datos;render();
 void ukiRomoCargarCatalogo(datos);
}
async function ukiRomoEliminarEnEspera(id){
 const b=ukiRomoBorradoresSerena().find(x=>x.id===id),f=ukiRomoManualActual();
 if(!b||!f||f.busy||!window.confirm('¿Eliminar este pedido de Romo en espera? No cambia ventas ni cierres.'))return;
 S.borradores=S.borradores.filter(x=>x!==b);f.busy=true;
 const ok=await guardarEnLocalStorage().catch(()=>false);
 f.busy=false;
 if(!ok){S.borradores=[...(S.borradores||[]),b];aviso('No se confirmó la eliminación del borrador.');return;}
 if(ukiRomoManualActual()!==f)return;
 if(id===f.data.id)ukiRomoFormularioSerena=ukiRomoNuevoBorrador(f.data.turnoId);
 render();
 if(!ukiRomoFormularioSerena.catalogo.cargado)void ukiRomoCargarCatalogo(ukiRomoFormularioSerena);
}
function ukiRomoVistaEnEspera(){
 const f=ukiRomoManualActual(),list=ukiRomoBorradoresSerena();
 return '<div class="card uki-formulario-en-espera"><h2>⏸ Dejar abierto y atender otro</h2>'+
  '<button class="sm ok" type="button" onclick="ukiRomoPausarPedido()" '+(f?.busy?'disabled ':'')+'aria-label="Guardar en espera y abrir otro">Guardar en espera</button>'+
  (list.length?'<details style="margin-top:12px"><summary><b>En atención · '+list.length+' pedido(s) sin terminar</b></summary>'+
   list.map(b=>'<div style="border:1px solid var(--line);border-radius:10px;padding:10px;margin-top:8px"><b>'+esc(b.datos.retiro?.cliente||b.datos.borrador.cliente||'Pedido sin nombre')+'</b>'+
   '<p class="muted">Romo · '+esc(b.datos.borrador.modalidad)+' · En espera, sin venta</p>'+
   '<button class="sm ok" type="button" onclick="ukiRomoRetomarEnEspera('+esc(JSON.stringify(b.id))+')">Continuar</button> '+
   '<button class="sm" type="button" onclick="ukiRomoEliminarEnEspera('+esc(JSON.stringify(b.id))+')">Eliminar</button></div>').join('')+'</details>':'')+
  '</div>';
}
async function ukiRomoAbrirManualSerena(){
 const vigente=()=>S.vista==='nuevo'&&S.suc==='Uki La Serena'&&ukiMesaBranch()==='serena'&&!ukiRomoFormularioSerena&&
  !D.editando&&!D.cartaSolicitudRemotaId&&!ukiSolicitudWhatsAppActiva&&!window.ukiEstadoGuardadoPedido?.ocupado();
 if(!vigente())return;
 const cambio=++ukiRomoCambioMarca,sesion=ukiRomoSesionSerena;
 await ukiCartaRemotasActualizar(true,{soloLectura:true});
 if(cambio!==ukiRomoCambioMarca||sesion!==ukiRomoSesionSerena||!vigente())return;
 const c=ukiRomoCierreSerena;
 if(!ukiRomoPuedeAceptarSerena||!ukiRomoPuedeManualSerena){aviso('No se pudo confirmar la bandeja de pedidos manuales de Romo. Actualiza antes de ingresar.');return;}
 const turnoId=c?.estado==='abierto'?c.turnoId||null:null;
 ukiRomoFormularioSerena=ukiRomoManualPausado||ukiRomoNuevoBorrador(turnoId);
 if(!ukiRomoFormularioSerena.intentoManual)ukiRomoFormularioSerena.data.turnoId=turnoId;
 ukiRomoManualPausado=null;S.msg='';render();
 if(!ukiRomoFormularioSerena.catalogo.cargado)void ukiRomoCargarCatalogo(ukiRomoFormularioSerena);
}
function ukiRomoCambiarModoNuevo(modo){
 const f=ukiRomoManualActual();
 if(!f||f.busy||!['manual','whatsapp','retiro'].includes(modo)||f.modo===modo)return;
 if(modo==='retiro'&&typeof ukiRomoEntrarRetiroRapido==='function')return ukiRomoEntrarRetiroRapido(f);
 if(modo==='retiro')return;
 if(f.modo==='retiro'&&f.retiro?.rrNota?.trim()){aviso('Termina o pon en espera este retiro antes de cambiar de modo.');return;}
 f.modo=modo;f.error='';render();
}
function ukiRomoCambiarTextoPedido(texto){
 const f=ukiRomoManualActual();
 if(f?.modo!=='whatsapp'||f.busy)return;
 f.textoWhatsApp=String(texto).slice(0,12000);
}
async function ukiRomoProcesarWhatsApp(){
 const f=ukiRomoManualActual();
 if(f?.modo!=='whatsapp'||f.busy)return;
 const texto=f.textoWhatsApp.trim();
 if(!texto)return;
 if(f.whatsProcesado===f.textoWhatsApp)return;
 if(esMensajeCartaUki(texto)){f.error='Este mensaje es de Uki. Selecciona Uki para procesarlo.';render();return;}
 const codigo=texto.match(/\bRS-[0-9A-F]{12}\b/i)?.[0]?.toUpperCase();
 if(codigo||/^\s*\*?\s*ROMO(?:['’]S)?\s+SUSHI\b/im.test(texto)&&/(?:^|\n)\s*\*?COCINA\*?\s*(?:\n|$)/i.test(texto)){
  if(!codigo){f.error='Pega el mensaje completo con el código de carta de Romo.';render();return;}
  if(f.itemsManuales.length||f.productosCarta.length){f.error='Pon en espera el pedido en curso antes de abrir esta solicitud de carta.';render();return;}
  f.busy=true;f.error='';render();
  try{
   await ukiCartaRemotasActualizar(true,{soloLectura:true});
   if(ukiRomoManualActual()!==f||f.textoWhatsApp.trim()!==texto)return;
   const coincide=r=>String(r.codigo_pedido||'').toUpperCase()===codigo;
   if(ukiRomoActivosSerena.some(coincide)||ukiRomoRechazadosSerena.some(coincide)){
    f.error='El código de carta ya fue registrado o rechazado. Revisa Pedidos antes de repetirlo.';return;
   }
   const rows=ukiRomoResumenSerena.filter(coincide);
   if(rows.length!==1){f.error='No se encontró una solicitud pendiente con este código. Revisa Pedidos antes de volver a pegarlo.';return;}
   const data=await ukiRomoPedirCajaSerena('romo-revisar',rows[0].id);
   if(ukiRomoManualActual()!==f||f.textoWhatsApp.trim()!==texto||data.codigo.toUpperCase()!==codigo)return;
   f.busy=false;ukiRomoManualPausado=null;ukiRomoAbrirFormulario('aceptar',data,f);
  }catch(e){f.error=e?.message||'No se pudo abrir el pedido de carta de Romo.';}
  finally{f.busy=false;if(ukiRomoManualActual()===f)render();}
  return;
 }
 if(f.productosCarta.length){f.error='Quita los productos de carta o pon en espera este pedido antes de procesar otro mensaje.';render();return;}
 const draft={texto,items:[],cliente:'',telefono:'',modalidad:'Retiro',envio:0,medio:'Efectivo'};
 const ok=ukiProcesarTextoPedido(draft,UKI_ROMO_MEDIOS,()=>false,t=>{f.error=t;},()=>{});
 const items=draft.items.filter(i=>i.nombre&&Number.isSafeInteger(i.precio)&&i.precio>0);
 if(!ok||(!items.length&&!draft.cliente&&!draft.telefono)){f.error='No pude identificar los datos del mensaje. Revisa el texto o ingresa el pedido en Manual.';render();return;}
 if(items.length>20){f.error='El mensaje supera las 20 líneas de productos. Revisa el detalle antes de cargarlo.';render();return;}
 if(f.itemsManuales.length&&f.whatsProcesado!==f.textoWhatsApp&&!window.confirm('¿Reemplazar los productos del borrador de Romo por los de este mensaje?'))return;
 f.itemsManuales=items;f.usarCarta=false;
 f.pago=ukiRomoNuevoPago(draft.medio);
 Object.assign(f.borrador,{cliente:draft.cliente||f.borrador.cliente,telefono:draft.telefono||f.borrador.telefono,
  modalidad:draft.modalidad,envio:draft.modalidad==='Delivery'?draft.envio:0});
 f.whatsProcesado=f.textoWhatsApp;f.error='Revisa los importes antes de guardar el pedido de Romo.';render();
}
async function ukiRomoCargarCatalogo(f){
 const sesion=ukiRomoSesionSerena;
 const actual=()=>ukiRomoFormularioSerena===f&&sesion===ukiRomoSesionSerena&&S.vista==='nuevo'&&ukiMesaBranch()==='serena';
 if(!actual()||f.tipo!=='manual'||f.catalogo.ocupado||f.busy)return;
 const e=f.catalogo;e.ocupado=true;e.error='';ukiRomoDibujarCatalogo(f);
 try{
  const token=await ukiCartaApiSesion();if(!actual())return;
  const resp=await fetch(UKI_CARTA_REMOTAS_API,{method:'PATCH',cache:'no-store',signal:AbortSignal.timeout(15000),
   headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
   body:JSON.stringify({action:'romo-catalogo-manual',branch:'serena'})});
  const d=await resp.json().catch(()=>null);if(!actual())return;
  if(!resp.ok||d?.ok!==true||d.storeId!=='romo:serena'||d.branch!=='serena'||!Number.isSafeInteger(d.revision)||d.revision<1||
     !/^[a-f0-9]{64}$/.test(d.baseSha256||'')||!Array.isArray(d.items)||d.items.length>150)
   throw Error('No se pudo confirmar la carta vigente de Romo.');
  const items=d.items.map(raw=>{
   const p=ukiFichaCatalogoManual(raw);return p?{...p,modos:Array.isArray(raw.modos)?raw.modos:[]}:null;
  });
  if(!items.length||items.some(x=>!x))throw Error('La carta contiene referencias que no se pudieron confirmar.');
  if(f.productosCarta.length&&(e.revision!==d.revision||e.baseSha256!==d.baseSha256)){
   f.productosCarta=[];f.usarCarta=false;f.error='Cambió la carta de Romo. Vuelve a seleccionar los productos con sus precios vigentes.';
  }
  Object.assign(e,{items,revision:d.revision,baseSha256:d.baseSha256,cargado:Date.now(),seleccion:-1});
 }catch(e){if(actual()){f.catalogo.error=e.message;f.catalogo.cargado=0;}}
 finally{e.ocupado=false;if(actual()){
  if(f.modo==='retiro'&&typeof ukiDibujarNotaRetiro==='function')ukiDibujarNotaRetiro();
  else if(f.error)render();else ukiRomoDibujarCatalogo(f);
 }}
}
function ukiRomoDibujarCatalogo(f){
 const root=document.getElementById('ukiRomoCatalogoRoot');
 const actual=()=>ukiRomoFormularioSerena===f&&!f.busy&&S.vista==='nuevo'&&ukiMesaBranch()==='serena'&&
  document.getElementById('ukiRomoCatalogoRoot')===root;
 if(!root||!actual()||typeof ukiDibujarSelectorCatalogo!=='function')return;
 const modo=({'Retiro':'retiro','Delivery':'delivery','Consumo en local':'consumo-local'})[f.borrador.modalidad];
 const estado={...f.catalogo,items:f.catalogo.items.filter(p=>!p.modos.length||p.modos.includes(modo)),seleccion:-1};
 ukiDibujarSelectorCatalogo({root,estado,actual,notaMax:160,recargar:()=>void ukiRomoCargarCatalogo(f),agregar:(p,cantidad,nota)=>{
  if(!actual()||!f.catalogo.items.includes(p)||f.productosCarta.length>=20){aviso('Revisa la selección. Puedes guardar hasta 20 líneas de la carta.');return;}
  if(f.itemsManuales.length){f.error='Si prefieres usar precios de carta, quita primero los productos que ingresaste manualmente.';render();return;}
  f.usarCarta=true;
  f.productosCarta.push({sku:p.sku,nombre:p.nombre,precio:p.precio,cantidad,nota:nota.replace(/\s+/g,' ').trim(),modos:p.modos});
  f.error='';render();
 }});
}
function ukiRomoQuitarProductoCarta(i){
 const f=ukiRomoFormularioSerena;
 if(f?.tipo!=='manual'||!f.usarCarta||f.busy||!Number.isInteger(i)||i<0||i>=f.productosCarta.length)return;
 f.productosCarta.splice(i,1);if(!f.productosCarta.length)f.usarCarta=false;f.error='';render();
}
function ukiRomoSubtotalCarta(f){return f.productosCarta.reduce((n,p)=>n+p.cantidad*p.precio,0);}
function ukiRomoSubtotalManual(f){
 return f.usarCarta?ukiRomoSubtotalCarta(f):f.itemsManuales.reduce((n,i)=>n+i.cant*i.precio,0);
}
function ukiRomoAgregarProductoManual(){
 const f=ukiRomoManualActual();
 if(!f||f.busy)return;
 if(f.productosCarta.length){f.error='Si prefieres escribir los precios, quita primero los productos agregados desde la carta.';render();return;}
 const get=id=>document.getElementById(id)?.value??'';
 const nombre=get('pNom').trim().replace(/\s+/g,' '),det=get('pDet').trim().replace(/\s+/g,' ');
 const cant=Number(get('pCant')),precio=Number(get('pPre'));
 if(!nombre||nombre.length>80||det.length>160||!Number.isSafeInteger(cant)||cant<1||cant>100||
    !Number.isSafeInteger(precio)||precio<1||precio>3000000||f.itemsManuales.length>=20||
    ukiRomoSubtotalManual(f)+cant*precio>3000000){
  f.error='Revisa el nombre, la cantidad y el precio del producto.';render();return;
 }
 f.itemsManuales.push({nombre,det,cant,precio});f.error='';render();
}
function ukiRomoQuitarManual(i){
 const f=ukiRomoManualActual();
 if(!f||f.busy||f.usarCarta||!Number.isInteger(i)||i<0||i>=f.itemsManuales.length)return;
 f.itemsManuales.splice(i,1);f.error='';render();
}
function ukiRomoProductosManualesUI(f){
 if(f.catalogo.cargado)setTimeout(()=>ukiRomoDibujarCatalogo(f),0);
 return '<section id="ukiRomoCatalogoRoot" class="mini-help" style="margin-top:10px"><h3>Seleccionar producto de la carta</h3><p class="muted">'+esc(f.catalogo.error||'Consultando precios de Romo…')+'</p>'+
  '<button type="button" class="sm" '+(f.catalogo.ocupado?'disabled':'')+' onclick="ukiRomoCargarCatalogo(ukiRomoFormularioSerena)">Actualizar carta</button></section>';
}
function ukiRomoAbrirFormulario(tipo,data,desdeWhatsApp=null){
 if((S.vista!=='pedidos'&&!(tipo==='aceptar'&&desdeWhatsApp&&ukiRomoManualActual()===desdeWhatsApp))||
    ukiMesaBranch()!=='serena'||ukiRomoFormularioSerena?.busy)return;
 const original=extraerMensajeCartaUki(data.mensaje);
 const envio=data.modalidad==='Delivery'?(data.envio??original.delivery):0;
 const subtotal=data.subtotal??(Number.isSafeInteger(envio)?data.total-envio:null);
 const comanda=data.comanda??original.lineasCocina.join('\n');
 if(!Number.isSafeInteger(subtotal)||!Number.isSafeInteger(envio)||subtotal<=0||subtotal+envio!==data.total||!comanda){
  aviso('No se pudo comprobar el detalle y total del pedido de Romo. Actualiza Pedidos antes de continuar.');return;
 }
 const borrador={cliente:data.cliente,telefono:data.telefono??original.telefono,modalidad:data.modalidad,comanda,subtotal,envio};
 const referencia={edenred:'Edenred',junaeb:'Junaeb'}[data.medioDeclarado]||
  UKI_ROMO_MEDIOS.find(m=>original.pago.toLowerCase().startsWith(m.toLowerCase()))||'Efectivo';
 ukiRomoFormularioSerena={tipo,data,borrador:{...borrador},original:borrador,minutos:45,pago:ukiRomoNuevoPago(referencia),
  ...(tipo==='rectificarPago'?{rectificar:{monto:data.pagos.Transferencia,medio:'Efectivo',confirmado:false,banco:false}}:{}),
  responsable:'',motivo:'',error:'',busy:false};
 S.vista='nuevo';S.msg='';render();window.scrollTo({top:0,behavior:'instant'});
}
function ukiRomoPagoGrupo(tipo){
 return tipo==='productos'?['mixtoProductos','pagosProductos','medio']:['mixtoEnvio','pagosEnvio','medioEnvio'];
}
function ukiRomoToggleMixto(tipo,activo){
 const f=ukiRomoFormularioSerena;
 if(!f||f.busy)return;
 const [flag,key,single]=ukiRomoPagoGrupo(tipo);
 f.pago[flag]=activo;
 f.pago[key]=activo?[{medio:f.pago[single],monto:''},{medio:'Efectivo',monto:''}]:[];
 ukiRomoCambioMedio();
}
function ukiRomoAgregarPago(tipo){
 const f=ukiRomoFormularioSerena;
 if(!f||f.busy)return;
 const lines=f.pago[ukiRomoPagoGrupo(tipo)[1]];
 if(lines.length<6)lines.push({medio:'Efectivo',monto:''});
 ukiRomoCambioMedio();
}
function ukiRomoQuitarPago(tipo,i){
 const f=ukiRomoFormularioSerena;
 if(!f||f.busy)return;
 const lines=f.pago[ukiRomoPagoGrupo(tipo)[1]];
 if(lines.length>2)lines.splice(i,1);
 ukiRomoCambioMedio();
}
function ukiRomoCambioMedio(){
 const f=ukiRomoFormularioSerena;
 if(!f||f.busy)return;
 f.pago.firmaBanco=null;f.pago.firmaCompleto=null;f.error='';render();
}
function ukiRomoRepintarPago(){
 const f=ukiRomoFormularioSerena;
 if(!f||f.busy)return;
 f.pago.firmaBanco=null;f.pago.firmaCompleto=null;
 const host=document.getElementById('ukiRomoRevisionBanco');
 if(host)host.innerHTML=ukiRomoBancoUI(f);
 const check=document.getElementById('ukiRomoPagoCompleto');
 if(check)check.checked=false;
 const responsable=document.getElementById('ukiRomoFirmaResponsable');
 if(responsable)responsable.hidden=true;
 const guardar=document.getElementById('ukiRomoGuardarPedido');
 if(guardar&&f.tipo==='manual')guardar.textContent='✅ Guardar pedido · por cobrar';
}
function ukiRomoImportesPago(f){
 if(f.tipo==='manual'&&f.modo==='retiro')return {subtotal:f.retiro.items.reduce((s,i)=>s+i.cant*i.precio,0),envio:0};
 if(f.tipo==='manual')return {subtotal:ukiRomoSubtotalManual(f),envio:f.borrador.modalidad==='Delivery'?Number(f.borrador.envio)||0:0};
 return {subtotal:f.original.subtotal,envio:f.original.envio};
}
function ukiRomoPagos(f,tipo,importes=ukiRomoImportesPago(f)){
 const total=tipo==='productos'?importes.subtotal:importes.envio;
 if(!total)return [];
 if(f.tipo==='manual'&&f.modo==='retiro')return [{medio:f.retiro.medio,monto:total}];
 const [flag,key,single]=ukiRomoPagoGrupo(tipo),p=f.pago;
 return p[flag]?p[key].map(l=>({medio:l.medio,monto:Number(l.monto)})):[{medio:p[single],monto:total}];
}
const UKI_ROMO_MEDIOS_PROPINA=['Efectivo','Transferencia','Débito','Crédito','Otro'];
function ukiRomoComplementosPago(f,imp){
 if(f.tipo==='manual'&&f.modo==='retiro'||f.retiroCobro)return {propina:null,externo:null,productos:0,envio:0,error:''};
 const p=f.pago,monto=(v,max)=>v===''||v===undefined?max:Number(v);
 const productos=p.productosOtroLocal?monto(p.montoProductosOtroLocal,imp.subtotal):0;
 const envio=p.envioOtroLocal&&f.borrador.modalidad==='Delivery'?monto(p.montoEnvioOtroLocal,imp.envio):0;
 const local=String(p.localExterno||'').trim(),tip=ukiMontoPropina(p,imp.subtotal);
 const entero=(n,max)=>Number.isSafeInteger(n)&&n>=0&&n<=max;
 let error='';
 if(!entero(productos,imp.subtotal)||!entero(envio,imp.envio)||
    p.productosOtroLocal&&productos<1||p.envioOtroLocal&&f.borrador.modalidad==='Delivery'&&envio<1)
  error='Revisa cuánto de los productos y del delivery se pagó en otro local.';
 else if((productos||envio)&&(!local||local.length>80||/[\x00-\x1f\x7f]/.test(local)))
  error='Indica el nombre del local que recibió ese pago.';
 else if(!entero(tip,1000000)||tip&&!UKI_ROMO_MEDIOS_PROPINA.includes(p.medioPropina))
  error='Revisa el monto y el medio de la propina.';
 return {productos,envio,externo:productos||envio?{local,productos,envio}:null,
  propina:entero(tip,1000000)&&tip?{monto:tip,medio:p.medioPropina}:null,error};
}
function ukiRomoCambiarComplemento(k,v,repintar=false){
 const f=ukiRomoFormularioSerena;if(!f||f.busy||!f.pago||!Object.hasOwn(f.pago,k))return;
 f.pago[k]=v;
 if(repintar)ukiRomoRepintarPago();else ukiRomoCambioMedio();
}
function ukiRomoPropinaFormulario(f,imp){
 const p=f.pago,sugerida=Math.round(imp.subtotal*.1),tip=ukiMontoPropina(p,imp.subtotal);
 const cambio='ukiRomoCambiarComplemento';
 return '<div class="card"><h2>💝 Propina opcional</h2>'+
  '<p class="muted">Sugerida: 10% de los productos. No incluye delivery ni se suma a la venta.</p><div class="chips">'+
  [['ninguna','Sin propina'],['diez','10% · '+fmt(sugerida)],['otro','Otro monto']].map(([k,n])=>
   '<button type="button" class="chip'+(p.propinaModo===k?' on':'')+'" onclick="'+cambio+'(\'propinaModo\',\''+k+'\')">'+esc(n)+'</button>').join('')+
  '</div>'+(p.propinaModo==='otro'?'<label>Monto voluntario ($)</label><input type="number" min="0" max="1000000" step="1" inputmode="numeric" value="'+esc(p.propinaPersonalizada)+'" onchange="'+cambio+'(\'propinaPersonalizada\',this.value)">':'')+
  (tip>0?'<label>¿Cómo se pagó la propina?</label><select onchange="'+cambio+'(\'medioPropina\',this.value)">'+
    UKI_ROMO_MEDIOS_PROPINA.map(m=>'<option value="'+esc(m)+'" '+(p.medioPropina===m?'selected':'')+'>'+esc(m)+'</option>').join('')+'</select>'+
    '<p class="muted">Propina aparte · '+fmt(tip)+' · Total con propina · <span id="ukiRomoTotalConPropina">'+fmt(imp.subtotal+imp.envio+tip)+'</span></p>':'')+'</div>';
}
function ukiRomoPagoExternoUI(f,imp,d){
 const p=f.pago,cambio='ukiRomoCambiarComplemento',entrega=f.borrador.modalidad==='Delivery';
 const grupo=(m,activo,n,k,max)=>'<label class="check"><input type="checkbox" '+(p[activo]?'checked ':'')+
  'onchange="'+cambio+'(\''+activo+'\',this.checked)"><b>'+esc(n)+'</b></label>'+
  (p[activo]?'<label>Monto de '+esc(m)+' pagado allá</label><input type="number" min="1" max="'+max+
   '" step="1" inputmode="numeric" placeholder="Vacío = se pagó todo" value="'+esc(p[k])+
   '" onchange="'+cambio+'(\''+k+'\',this.value)">':'');
 return grupo('productos','productosOtroLocal','Parte o toda la comida fue pagada en otro local','montoProductosOtroLocal',imp.subtotal)+
  (entrega?grupo('delivery','envioOtroLocal','Parte o todo el delivery fue pagado en otro local','montoEnvioOtroLocal',imp.envio):'')+
  (p.productosOtroLocal||entrega&&p.envioOtroLocal?
   '<label>Local donde pagaron</label><input maxlength="80" placeholder="Nombre del local" value="'+esc(p.localExterno)+
   '" oninput="'+cambio+'(\'localExterno\',this.value,true)"><p class="muted">Pagado en otro local · '+fmt((d.productos||0)+(d.envio||0))+
   ' · Recibido en Romo, sin propina · '+fmt(Math.max(0,imp.subtotal+imp.envio-(d.productos||0)-(d.envio||0)))+
   (entrega?'. Se conserva el valor del envío para el reparto.':'')+'</p>':'');
}
function ukiRomoValidarImportesPago(f,importes=ukiRomoImportesPago(f)){
 const d=ukiRomoComplementosPago(f,importes);
 if(d.error)return {error:d.error};
 const neto={subtotal:importes.subtotal-d.productos,envio:importes.envio-d.envio};
 const porMedio=new Map(),grupos=[];
 for(const [grupo,total] of [['productos',neto.subtotal],['envio',neto.envio]]){
  const pagos=ukiRomoPagos(f,grupo,neto);
  if(pagos.some(x=>!UKI_ROMO_MEDIOS.includes(x.medio)||!Number.isSafeInteger(x.monto)||x.monto<1)||
      pagos.reduce((n,x)=>n+x.monto,0)!==total||!(importes.subtotal>0))
   return {error:'Los medios de '+(grupo==='envio'?'delivery':'productos')+' deben sumar '+fmt(total)+' y tener importes válidos.'};
  for(const x of pagos)porMedio.set(x.medio,(porMedio.get(x.medio)||0)+x.monto);
  grupos.push(pagos);
 }
 const detalle=d.propina||d.externo?{propina:d.propina,externo:d.externo}:null;
 return {partes:[...porMedio].map(([medio,monto])=>({medio,monto})),firma:JSON.stringify(detalle?[...grupos,detalle]:grupos),detalle,
  transferencia:(porMedio.get('Transferencia')||0)+(d.propina?.medio==='Transferencia'?d.propina.monto:0)};
}
function ukiRomoTogglePagoCompleto(checked){
 const f=ukiRomoFormularioSerena;if(!f||f.busy)return;
 const p=ukiRomoValidarImportesPago(f);
 f.pago.firmaCompleto=checked?p.firma||null:null;
 f.error=checked?p.error||'':'';
 if(f.pago.firmaCompleto&&!f.responsable.trim()&&typeof ukiTimbreResponsableActual==='function'){
  const nombre=ukiTimbreResponsableActual().trim();
  if(nombre!=='Sin turno identificado')f.responsable=nombre.slice(0,80);
 }
 render();
}
function ukiRomoMarcarBanco(checked){
 const f=ukiRomoFormularioSerena;if(!f||f.busy)return;
 const p=ukiRomoValidarImportesPago(f);
 f.pago.firmaBanco=checked&&p.transferencia?p.firma:null;
}
function ukiRomoBancoUI(f){
 const p=ukiRomoValidarImportesPago(f);
 if(!p.transferencia||f.tipo==='manual'&&f.pago.firmaCompleto!==p.firma)return '';
 return '<section class="card"><h2>Verificación de transferencia</h2><p class="muted">Comprueba en la cuenta de Romo que el abono real coincida con este pedido.</p>'+
  '<p><b>Monto por transferencia · '+fmt(p.transferencia)+'</b></p>'+
  '<label class="check"><input type="checkbox" '+(p.firma===f.pago.firmaBanco?'checked':'')+
  ' onchange="ukiRomoMarcarBanco(this.checked)"><b>Confirmo que verifiqué el abono en la cuenta de Romo</b></label></section>';
}
function ukiRomoResponsablePagoUI(f){
 return '<label for="ukiRomoResponsable">¿Quién confirma el pago?</label>'+
  '<input id="ukiRomoResponsable" maxlength="80" autocomplete="off" placeholder="Nombre de quien confirma" value="'+
  esc(f.responsable)+'" oninput="ukiRomoFormularioSerena.responsable=this.value">';
}
function ukiRomoCambiarPagoRetiro(medio){
 const f=ukiRomoFormularioSerena;
 if(!f||f.busy||!['Efectivo','Transferencia'].includes(medio))return;
 if(f.tipo==='manual'&&f.modo==='retiro')return ukiRetiroMedio(medio);
 if(!f.retiroCobro||f.pago.medio===medio)return;
 f.pago.medio=medio;ukiRomoCambioMedio();
}
function ukiRomoPagoFormularioUI(f,rapido=false){
 const imp=ukiRomoImportesPago(f),p=ukiRomoValidarImportesPago(f);
 const d=ukiRomoComplementosPago(f,imp),sub=Math.max(0,imp.subtotal-(d.productos||0)),env=Math.max(0,imp.envio-(d.envio||0));
 const completo=!!p.firma&&p.firma===f.pago.firmaCompleto;
 const controles=rapido?'<div class="chips" aria-label="Medio de pago">'+['Efectivo','Transferencia'].map(m=>
  '<button type="button" class="chip'+((f.tipo==='manual'?f.retiro.medio:f.pago.medio)===m?' on':'')+'" onclick="ukiRomoCambiarPagoRetiro(this.textContent)">'+esc(m)+'</button>').join('')+'</div>':
  ukiRomoPagoExternoUI(f,imp,d)+
  (sub>0||!f.pago.productosOtroLocal?'<label>Pago de los productos recibido en Romo · '+fmt(sub)+'</label>'+ukiPagoUI('productos',sub,true):'')+
  (f.borrador.modalidad==='Delivery'&&(env>0||!f.pago.envioOtroLocal)?'<label>Pago del delivery recibido en Romo · <span id="ukiRomoImporteEnvioPago">'+fmt(env)+'</span></label>'+
   ukiPagoUI('envio',env,true):'');
 return (rapido?'':ukiRomoPropinaFormulario(f,imp))+'<div class="card"><h2>'+(rapido?'Pago · <span id="rrPagoTotal">'+fmt(imp.subtotal)+'</span>':'3 · Pago del pedido')+'</h2>'+
  controles+'<label class="check"><input id="ukiRomoPagoCompleto" type="checkbox" '+(completo?'checked ':'')+
  'onchange="ukiRomoTogglePagoCompleto(this.checked)"> <b>'+(rapido?'Pago completo recibido':'Pago completo confirmado')+'</b></label>'+
  (f.tipo==='manual'?'<div id="ukiRomoFirmaResponsable" '+(completo?'':'hidden')+'>'+ukiRomoResponsablePagoUI(f)+'</div>':'')+
  (f.tipo==='manual'&&!completo?'<p class="muted">Si todavía no recibiste el pago, puedes guardar por cobrar.</p>':'')+'</div>'+
  '<div id="ukiRomoRevisionBanco">'+ukiRomoBancoUI(f)+'</div>';
}
function ukiRomoTimbreFormulario(f){
 const wa=ukiRomoTimbreURL(f.data);
 if(f.data.timbre)return '<div class="card uki-timbre-confirmado"><h2>✅ Timbre enviado · NO reenviar</h2><p>El timbre ya está registrado para este pedido.</p></div>';
 if(ukiRomoComplementosPago(f,ukiRomoImportesPago(f)).productos>0)
  return '<div class="card"><h2>4 · Timbre del pedido</h2><p class="muted">La comida se pagó en otro local. No genera un timbre nuevo de Romo.</p></div>';
 if(!ukiNumeroTimbreWhatsApp(f.data.telefono))return '<div class="card"><h2>4 · Timbre del pedido</h2><p class="muted">Sin WhatsApp registrado · no bloquea el pedido.</p></div>';
 if(!wa)return '<div class="card"><h2>4 · Timbre del pedido</h2><p class="muted">No se pudo verificar la tarjeta de Romo. Vuelve a cargarla antes de enviar.</p>'+
  '<button type="button" class="sm" onclick="ukiRomoRecargarTarjetaFormulario()">Volver a cargar tarjeta</button></div>';
 return '<div class="card uki-timbre-obligatorio"><h2>🎫 PASO OBLIGATORIO ANTES DE GUARDAR</h2>'+
  '<p>Envía el timbre al cliente desde aquí. Luego confirma que pulsaste Enviar.</p>'+
  '<button type="button" class="big" onclick="ukiRomoAbrirTimbreFormulario()">📲 Enviar timbre por WhatsApp</button>'+
  '<button type="button" class="sm" onclick="ukiRomoAbrirTimbreFormulario(true)">Compartir imagen del timbre</button>'+
  '<button type="button" class="sm ok" '+(f.timbreAbierto?'':'disabled')+
  ' onclick="ukiRomoConfirmarTimbreFormulario()">✓ Confirmar que lo envié</button></div>';
}
function ukiRomoAbrirTimbreFormulario(comoImagen=false){
 const f=ukiRomoFormularioSerena;
 if(!f||f.busy||f.data.timbre||ukiMesaBranch()!=='serena'||ukiRomoComplementosPago(f,ukiRomoImportesPago(f)).productos>0)return;
 const url=ukiRomoTimbreURL(f.data);
 if(!url)return;
 const lista=()=>{f.timbreAbierto=true;render();};
 if(comoImagen)return ukiRomoMostrarTarjeta(f.data,()=>ukiRomoFormularioSerena===f&&S.vista==='nuevo'&&!f.busy&&!f.data.timbre,lista);
 window.open(url,'_blank','noopener,noreferrer');lista();
}
async function ukiRomoRecargarTarjetaFormulario(){
 const f=ukiRomoFormularioSerena;
 if(!f||f.busy||f.cambioExterno)return;
 f.busy=true;f.error='';render();
 try{
  const actual=await ukiRomoPedirCajaSerena('romo-gestion',f.data.id);
  if(actual.cancelado||actual.cobrado||actual.telefono!==f.data.telefono||actual.seguimiento?.revision!==f.data.seguimiento?.revision){
   f.cambioExterno=true;f.error='El pedido cambió. Vuelve a Pedidos para abrirlo actualizado.';return;
  }
  f.data=actual;
  if(!actual.timbre&&!ukiRomoTimbreURL(actual))f.error='No se pudo verificar la tarjeta de Romo. No se abrió WhatsApp.';
 }catch(e){f.error=e.message;}
 finally{f.busy=false;if(ukiRomoFormularioSerena===f)render();}
}
async function ukiRomoConfirmarTimbreFormulario(){
 const f=ukiRomoFormularioSerena;
 if(!f||f.busy||!f.timbreAbierto||f.data.timbre||ukiRomoComplementosPago(f,ukiRomoImportesPago(f)).productos>0)return;
 f.busy=true;f.error='';render();
 try{
  f.opTimbre||=crypto.randomUUID();
  const p=await ukiRomoPedirCajaSerena('romo-cambiar',f.data.id,{accion:'timbre',opId:f.opTimbre});
  if(p.cobrado||p.cancelado||p.seguimiento?.revision!==f.data.seguimiento?.revision){
   f.error='El pedido cambió en otro equipo. Vuelve a Pedidos para abrir su estado actual.';
   f.cambioExterno=true;
  }
  f.data=p;
 }catch(e){f.error=e.message;}
 finally{f.busy=false;if(ukiRomoFormularioSerena===f)render();}
}
function ukiRomoCambiarEntrega(modo){
 const f=ukiRomoFormularioSerena;
 if(!f||f.busy||!['Retiro','Delivery','Consumo en local'].includes(modo))return;
 if(f.borrador.modalidad===modo)return;
 f.borrador.modalidad=modo;
 f.borrador.envio=modo==='Delivery'?(f.original.envio||0):0;
 f.pago.firmaBanco=null;f.pago.firmaCompleto=null;
 render();
}
function ukiRomoTotalesFormulario(){
 const f=ukiRomoFormularioSerena;
 if(!f||f.busy)return;
 const el=document.getElementById('ukiRomoTotalFormulario');
 const envio=Number(f.borrador.envio||0),sub=f.tipo==='manual'?ukiRomoSubtotalManual(f):Number(f.borrador.subtotal||0);
 if(el)el.textContent=fmt(sub+envio);
 const delivery=document.getElementById('ukiRomoEnvioVista');
 if(delivery)delivery.textContent=fmt(envio);
 const pagoEnvio=document.getElementById('ukiRomoImporteEnvioPago');
 const imp=ukiRomoImportesPago(f),d=ukiRomoComplementosPago(f,imp);
 if(pagoEnvio)pagoEnvio.textContent=fmt(Math.max(0,envio-(d.envio||0)));
 const conPropina=document.getElementById('ukiRomoTotalConPropina');
 if(conPropina)conPropina.textContent=fmt(sub+envio+(d.propina?.monto||0));
 ukiRomoRepintarPago();
}
function ukiRomoRemanenteTransferencia(f){
 const disponible=f.data.pagos?.Transferencia;
 return Math.max(0,disponible-Number(f.rectificar.monto))+
  (f.data.detalleCobro?.propina?.medio==='Transferencia'?f.data.detalleCobro.propina.monto:0);
}
function ukiRomoRectificacionCambiar(k,v,actualizarControles=false){
 const f=ukiRomoFormularioSerena;
 if(f?.tipo!=='rectificarPago'||f.busy||!['monto','medio'].includes(k))return;
 f.rectificar[k]=v;f.rectificar.confirmado=false;f.rectificar.banco=false;f.error='';
 const banco=document.getElementById('ukiRomoRectificaBanco');
 if(!actualizarControles||!banco){render();return;}
 const restante=ukiRomoRemanenteTransferencia(f);
 banco.hidden=!(restante>0);
 document.getElementById('ukiRomoRectificaRestante').textContent=fmt(restante);
 document.getElementById('ukiRomoRectificaAbono').checked=false;
 document.getElementById('ukiRomoRectificaConfirmado').checked=false;
 const error=document.getElementById('ukiRomoErrorFormulario');
 if(error)error.textContent='';
}
function ukiRomoRectificacionUI(f){
 const r=f.rectificar,max=f.data.pagos.Transferencia,resto=ukiRomoRemanenteTransferencia(f);
 return '<div class="card"><h2>Rectificar transferencia registrada</h2><p>No cambia el total del pedido, su estado ni los timbres. No devuelve dinero ni modifica un cierre emitido.</p>'+
  '<p><b>Transferencia registrada · '+fmt(max)+'</b></p>'+
  '<label for="ukiRomoRectificaMonto">Parte que no entró por transferencia ($)</label><input id="ukiRomoRectificaMonto" type="number" min="1" max="'+max+
  '" step="1" inputmode="numeric" value="'+esc(r.monto)+'" oninput="ukiRomoRectificacionCambiar(\'monto\',this.value,true)">'+
  '<label for="ukiRomoRectificaMedio">Medio que realmente se recibió</label><select id="ukiRomoRectificaMedio" onchange="ukiRomoRectificacionCambiar(\'medio\',this.value,true)">'+
   UKI_ROMO_MEDIOS.filter(m=>m!=='Transferencia').map(m=>'<option '+(m===r.medio?'selected ':'')+'value="'+esc(m)+'">'+esc(m)+'</option>').join('')+'</select>'+
  '<label for="ukiRomoRectificaMotivo">Motivo</label><textarea id="ukiRomoRectificaMotivo" maxlength="240" rows="2" oninput="ukiRomoFormularioSerena.motivo=this.value">'+esc(f.motivo)+'</textarea>'+
  '<label class="check"><input id="ukiRomoRectificaConfirmado" type="checkbox" '+(r.confirmado?'checked ':'')+'onchange="ukiRomoFormularioSerena.rectificar.confirmado=this.checked">'+
  ' Confirmo que el monto corregido no entró al banco y que este es el medio recibido.</label>'+
  '<div id="ukiRomoRectificaBanco" '+(resto>0?'':'hidden')+'><label class="check"><input id="ukiRomoRectificaAbono" type="checkbox" '+
  (r.banco?'checked ':'')+'onchange="ukiRomoFormularioSerena.rectificar.banco=this.checked">'+
  ' Verifiqué el abono que sigue por transferencia · <span id="ukiRomoRectificaRestante">'+fmt(resto)+'</span></label></div></div>';
}
function ukiRomoFormularioUI(){
 const f=ukiRomoFormularioSerena;
 if(!f||ukiMesaBranch()!=='serena'||S.vista!=='nuevo')return null;
 if(f.altaRegistrada)return ukiNuevoCabecera('Pedido #'+f.altaRegistrada.folio,'Ya registrado en Romo. No ingreses el pedido otra vez.')+
  (f.error?'<p class="card" role="alert">'+esc(f.error)+'</p>':'')+
  '<button class="big" type="button" '+(f.busy||f.cambioExterno?'disabled ':'')+
  'onclick="ukiRomoContinuarCobroAlta()">'+(f.busy?'Cargando pago…':'Continuar al pago')+'</button>'+
  '<button class="sm" type="button" '+(f.busy?'disabled ':'')+'onclick="ir(\'pedidos\')">Volver a Pedidos</button>';
 if(f.tipo==='manual')return null;
 const {tipo,data,borrador:d,original}=f,alta=tipo==='aceptar',cobrar=tipo==='cobrar',editar=tipo==='editar';
 const puedeEditar=alta||editar,puedeEditarMonto=alta||editar&&!data.cobrado;
 const titulo=alta?'Revisar solicitud':tipo==='rectificarPago'?'Rectificar transferencia · Pedido #'+data.folio:
  f.desdeAlta?'Confirmar pago · Pedido #'+data.folio:'Editar pedido #'+data.folio;
 const descripcion=f.desdeAlta?'El pedido ya está registrado en Romo. Termina de confirmar el pago aquí sin volver a ingresarlo.':
  alta?'Solicitud recibida. Verifica el detalle y la forma de entrega. Todavía no es un pedido registrado ni un pago confirmado.':
  'Guardar cambios no genera otro pedido ni otro cobro.';
 const guardado=alta?'✅ Guardar pedido · por cobrar':cobrar?'💾 Guardar cambios y confirmar pago #'+data.folio:
  tipo==='rectificarPago'?'Guardar rectificación':'💾 Guardar cambios #'+data.folio;
 const campo=(k,label,max)=>'<label>'+label+'</label><input maxlength="'+max+'" value="'+esc(d[k])+'" '+
  (puedeEditar?'oninput="ukiRomoFormularioSerena.borrador.'+k+'=this.value"':'readonly')+'>';
 const monto=(k,label)=>'<label>'+label+'</label><input type="number" min="'+(k==='subtotal'?1:0)+'" step="1" inputmode="numeric" value="'+esc(d[k])+'" '+
  (puedeEditarMonto?'oninput="ukiRomoFormularioSerena.borrador.'+k+'=Number(this.value);ukiRomoTotalesFormulario()"':'readonly')+'>';
 const entrega=puedeEditarMonto?'<label>Tipo de entrega</label><div class="chips">'+['Retiro','Delivery','Consumo en local'].map(m=>
  '<button type="button" class="chip'+(d.modalidad===m?' on':'')+'" onclick="ukiRomoCambiarEntrega(this.textContent)">'+m+'</button>').join('')+'</div>':
  '<p><b>Tipo de entrega</b> · '+esc(d.modalidad)+'</p>';
 return '<div class="section-head"><h2>'+esc(titulo)+'</h2><p>'+esc(descripcion)+'</p>'+
  '<p class="muted">Origen · Romo’s Sushi La Serena</p></div>'+
  '<fieldset style="border:0;padding:0;min-width:0;margin:0" '+(f.busy?'disabled':'')+'>'+
  (data.origenManual?'':'<details class="uki-modos-ingreso" style="margin:10px 0"><summary><b>Ver mensaje original</b></summary>'+
  '<div class="card"><textarea rows="5" readonly>'+esc(data.mensaje)+'</textarea></div></details>')+
  '<div class="card"><h2>1 · Cliente y entrega</h2>'+entrega+
  (data.origenManual?'<div class="mini-help"><b>📝 Pedido manual de Romo</b></div>':'<div class="mini-help"><b>📋 Carta #'+esc(data.codigo)+'</b><p class="muted">Código original de la carta. No se modifica.</p></div>')+
  campo('cliente','Nombre del cliente',80)+campo('telefono','WhatsApp',30)+
  (d.modalidad==='Delivery'?monto('envio','Delivery'):'')+'</div>'+
  '<div class="card" id="ukiResumenProductosPedido"><h2>2 · Productos y total</h2>'+
  '<label>Detalle de los productos</label><textarea rows="4" maxlength="'+Math.max(1500,original.comanda.length)+'" '+
   (puedeEditar?'oninput="ukiRomoFormularioSerena.borrador.comanda=this.value"':'readonly')+'>'+esc(d.comanda)+'</textarea>'+monto('subtotal','Pago de los productos')+
  '<div class="row"><b>Total a cobrar</b><strong id="ukiRomoTotalFormulario">'+fmt(Number(d.subtotal||0)+Number(d.envio||0))+'</strong></div></div>'+
  (alta?'<div class="card"><h2>Tiempo de preparación</h2><div class="chips">'+[30,45,60].map(n=>
   '<button type="button" class="chip'+(f.minutos===n?' on':'')+'" onclick="ukiRomoFormularioSerena.minutos='+n+';render()">'+n+' minutos</button>').join('')+
   '</div></div><div class="card"><h2>3 · Pago del pedido</h2><p class="muted">Aceptar registra el pedido por cobrar. Si el pago ya llegó, puedes continuar aquí mismo.</p></div>':
   cobrar?ukiRomoPagoFormularioUI(f,f.retiroCobro)+ukiRomoTimbreFormulario(f):
   tipo==='rectificarPago'?ukiRomoRectificacionUI(f):
   tipo==='quitarCobro'?'<div class="card"><h2>3 · Quitar pagado</h2><p>Esto corrige el registro de caja y deja el pedido por cobrar. No hace una devolución ni modifica el banco. Antes de guardar, confirma que corresponde corregir el cobro.</p>'+
   '<label>Motivo obligatorio</label><textarea maxlength="240" oninput="ukiRomoFormularioSerena.motivo=this.value">'+esc(f.motivo)+'</textarea></div>':
   '<div class="card"><h2>3 · Pago del pedido</h2><p>El pedido conserva su estado de pago. Para corregirlo, vuelve a Pedidos y elige Marcar pagado o Quitar pagado.</p></div>')+
  (cobrar?'<div class="card">'+ukiRomoResponsablePagoUI(f)+'</div>':
   !alta?'<div class="card"><label for="ukiRomoResponsable">¿Quién hizo este cambio? · Obligatorio</label>'+
   '<input id="ukiRomoResponsable" maxlength="80" autocomplete="off" aria-required="true" placeholder="Nombre de quien edita" value="'+
   esc(f.responsable)+'" oninput="ukiRomoFormularioSerena.responsable=this.value"></div>':'')+
  (f.error?'<p class="card" role="alert" id="ukiRomoErrorFormulario">'+esc(f.error)+'</p>':'')+
  '<button class="big" id="ukiRomoGuardarPedido" type="button" '+(f.cambioExterno?'disabled':'')+' onclick="ukiRomoGuardarFormulario()">'+
  (f.busy?'Guardando…':esc(guardado))+'</button>'+
  (alta?'<button class="sm ok" type="button" onclick="ukiRomoGuardarFormulario(true)">Guardar y continuar al pago</button>':'')+
  '<button class="big" style="background:#8a6f5a" type="button" onclick="ir(\'pedidos\')">'+
  (alta?'Volver a Pedidos':f.desdeAlta?'Volver a Pedidos (sin confirmar el pago)':'❌ Cancelar edición (no cancela el pedido)')+'</button></fieldset>';
}
async function ukiRomoContinuarCobroAlta(){
 const f=ukiRomoFormularioSerena,a=f?.altaRegistrada;
 if(!a||f.busy||f.cambioExterno||S.vista!=='nuevo'||ukiMesaBranch()!=='serena')return;
 f.busy=true;f.error='';render();
 let automatico=false;
 try{
  const actual=await ukiRomoPedirCajaSerena('romo-gestion',a.id);
  if(ukiRomoFormularioSerena!==f||S.vista!=='nuevo')return;
  const {subtotal,envio,modalidad,telefono}=a.borrador;
  if(actual.cancelado||actual.cobrado||actual.folio!==a.folio||actual.origenManual!==true&&a.manual||
     actual.subtotal!==subtotal||actual.envio!==envio||actual.modalidad!==modalidad||
     ukiNumeroTimbreWhatsApp(actual.telefono)!==ukiNumeroTimbreWhatsApp(telefono)){
   f.cambioExterno=true;f.error='El pedido ya cambió o el pago ya está registrado. Revisa su estado en Pedidos. No vuelvas a cobrar.';return;
  }
  const borrador={cliente:actual.cliente,telefono:actual.telefono,comanda:actual.comanda,subtotal,envio,modalidad};
  if(f.modo==='retiro')f.pago.medio=f.retiro.medio;
  if(!a.manual){
   const original=extraerMensajeCartaUki(actual.mensaje);
   const medio={edenred:'Edenred',junaeb:'Junaeb'}[actual.medioDeclarado]||
    UKI_ROMO_MEDIOS.find(m=>original.pago.toLowerCase().startsWith(m.toLowerCase()));
   f.pago=ukiRomoNuevoPago(medio);
  }
  Object.assign(f,{tipo:'cobrar',data:actual,original:borrador,borrador:{...borrador},
   desdeAlta:true,altaRegistrada:null,error:'',retiroCobro:a.manual&&f.modo==='retiro'});
  automatico=a.automatico&&(!ukiNumeroTimbreWhatsApp(actual.telefono)||actual.timbre||
   ukiRomoComplementosPago(f,ukiRomoImportesPago(f)).productos>0);
 }catch(e){f.error='El pedido ya se registró. No vuelvas a ingresarlo. '+(e?.message||'No se pudo abrir el pago.');}
 finally{f.busy=false;if(ukiRomoFormularioSerena===f)render();}
 if(automatico&&ukiRomoFormularioSerena===f)await ukiRomoGuardarFormulario();
}
async function ukiRomoGuardarFormulario(continuarCobro=false){
 const f=ukiRomoFormularioSerena;
 if(!f||f.busy||f.cambioExterno||S.vista!=='nuevo'||ukiMesaBranch()!=='serena')return;
 if(f.altaRegistrada)return ukiRomoContinuarCobroAlta();
 const {tipo,data,original}=f;
 let borrador=f.borrador,seleccionCatalogo=null,minutos=f.minutos;
 const responsable=f.responsable.trim(),correccion={revision:data.seguimiento?.revision,responsable};
 const error=txt=>{f.error=txt;render();document.getElementById('ukiRomoErrorFormulario')?.scrollIntoView?.({block:'nearest'});};
 if(tipo==='manual'&&f.modo==='whatsapp'&&f.textoWhatsApp.trim()&&f.whatsProcesado!==f.textoWhatsApp)
  return error('Procesa el mensaje de WhatsApp y revisa los datos antes de guardar.');
 if(tipo==='manual'&&f.modo==='retiro'){
  if(!ukiRetiroValidarAntesGuardar())return;
  const d=f.retiro;
  const salsas=ukiRetiroSalsasComanda({salsasIncluidasRetiro:ukiRetiroSeleccionSalsas().map(([nombre,cantidad])=>({nombre,cantidad}))});
  const comanda=[...d.items.map(i=>i.cant+' × '+i.nombre+(i.det?' · '+i.det:'')),salsas].filter(Boolean).join('\n');
  if(comanda.length>1500)return error('Reduce las indicaciones para que la comanda no se corte.');
  minutos=d.cocinaMinutos??45;
  borrador={...borrador,cliente:d.cliente,modalidad:'Retiro',envio:0,comanda,subtotal:d.items.reduce((n,i)=>n+i.cant*i.precio,0)};
 }else if(tipo==='manual'&&!f.usarCarta){
  const comanda=f.itemsManuales.map(({cant,nombre,det})=>cant+' × '+nombre+(det?' · '+det:'')).join('\n');
  if(comanda.length>1500)return error('Reduce las indicaciones para que la comanda no se corte.');
  borrador={...borrador,comanda,subtotal:ukiRomoSubtotalManual(f)};
 }
 if(tipo==='manual'&&f.usarCarta){
  if(!f.catalogo.cargado||!f.productosCarta.length||f.catalogo.ocupado)return error('Carga la carta de Romo y agrega los productos antes de guardar.');
  const modo=({'Retiro':'retiro','Delivery':'delivery','Consumo en local':'consumo-local'})[borrador.modalidad];
  if(f.productosCarta.some(p=>p.modos.length&&!p.modos.includes(modo)))return error('Revisa los productos. Uno no está disponible para la modalidad elegida.');
  const comanda=f.productosCarta.map(p=>p.cantidad+' × '+p.nombre+(p.nota?' · '+p.nota:'')).join('\n');
  if(comanda.length>1500)return error('Reduce las indicaciones para que la comanda no se corte.');
  borrador={...borrador,comanda,subtotal:ukiRomoSubtotalCarta(f)};
  seleccionCatalogo={revision:f.catalogo.revision,baseSha256:f.catalogo.baseSha256,
   items:f.productosCarta.map(({sku,cantidad,nota})=>({sku,cantidad,nota}))};
 }
 const registrarPagado=tipo==='manual'&&!!f.pago.firmaCompleto;
 if(registrarPagado){
  const p=ukiRomoValidarImportesPago(f,borrador);
  if(p.error)return error(p.error);
  if(f.pago.firmaCompleto!==p.firma)return error('Cambió el importe. Revisa los montos y confirma el pago de nuevo.');
  if(p.transferencia&&f.pago.firmaBanco!==p.firma)return error('Confirma que verificaste el abono en la cuenta de Romo.');
  if(!responsable)return error('Escribe el nombre de quien confirma el pago.');
 }
 if(tipo!=='aceptar'&&tipo!=='manual'&&!responsable)return error('Escribe el nombre de quien hizo este cambio.');
 let extra,action='romo-cambiar';
 if(tipo==='aceptar'||tipo==='manual'||tipo==='editar'){
  if(!borrador.cliente.trim()||!borrador.comanda.trim()||!Number.isSafeInteger(borrador.subtotal)||
      borrador.subtotal<1||borrador.subtotal+borrador.envio>3000000||
      (borrador.modalidad==='Delivery'&&(!Number.isSafeInteger(borrador.envio)||borrador.envio<1||borrador.envio>4000)))
   return error('Revisa cliente, productos y montos antes de guardar.');
  if(tipo==='aceptar'||tipo==='manual'){
   action=tipo==='manual'?'romo-manual':'romo-aceptar';extra={turnoId:data.turnoId,minutos};
   if(tipo==='manual'||JSON.stringify(borrador)!==JSON.stringify(original))extra.borrador=borrador;
   if(seleccionCatalogo)extra.seleccionCatalogo=seleccionCatalogo;
  }else{
   if(JSON.stringify(borrador)===JSON.stringify(original))return error('No hay cambios para guardar.');
   extra={accion:'editar',borrador,...correccion};
  }
 }else if(tipo==='rectificarPago'){
  const r=f.rectificar,monto=Number(r.monto),motivo=f.motivo.trim();
  if(!Number.isSafeInteger(monto)||monto<1||monto>data.pagos.Transferencia||!UKI_ROMO_MEDIOS.includes(r.medio)||r.medio==='Transferencia')
   return error('Revisa el monto que vas a rectificar y el medio que recibiste.');
  if(!r.confirmado||motivo.length<3)return error('Confirma el medio recibido e indica el motivo.');
  const resto=ukiRomoRemanenteTransferencia(f);
  if(resto>0&&!r.banco)return error('Verifica el abono de la transferencia que queda antes de guardar.');
  extra={accion:'rectificarPago',monto,medio:r.medio,motivo,...correccion,confirmado:true,transferenciaRevisada:resto>0&&r.banco};
 }else if(tipo==='quitarCobro'){
  const motivo=f.motivo.trim();if(motivo.length<3)return error('Escribe el motivo para quitar el pago.');
  extra={accion:'quitarCobro',motivo,...correccion};
 }else if(tipo==='cobrar'){
  const p=ukiRomoValidarImportesPago(f);
  if(p.error)return error(p.error);
  if(f.pago.firmaCompleto!==p.firma)return error('Marca Pago completo confirmado después de recibir el pago.');
  if(p.transferencia&&f.pago.firmaBanco!==p.firma)return error('Confirma que verificaste el abono en la cuenta de Romo.');
  if(!p.detalle?.externo?.productos&&ukiNumeroTimbreWhatsApp(data.telefono)&&!data.timbre)
   return error('Envía el timbre por WhatsApp y confirma que pulsaste Enviar. No repitas el cobro.');
  extra={accion:'cobrar',partes:p.partes,transferenciaRevisada:!!p.transferencia,...correccion,
   ...(p.detalle?{detalleCobro:p.detalle}:{})};
 }else return;
 if(action==='romo-cambiar'){
  const huella=JSON.stringify(extra);
  if(f.reintento?.huella!==huella)f.reintento={huella,id:crypto.randomUUID()};
  extra={...extra,opId:f.reintento.id};
 }
 f.busy=true;f.error='';render();
 try{
  if((tipo==='manual'||tipo==='aceptar')&&!f.intentoManual&&!f.intentoAlta){
   const caja=await ukiRomoVincularTurnoAgendador({reintentar:true});
   if(ukiRomoFormularioSerena!==f||ukiMesaBranch()!=='serena')return;
   if(!caja)throw Error(ukiRomoVinculoAgendador?.error||'Inicia el turno de Uki y Romo en Inicio antes de guardar este pedido.');
   data.turnoId=extra.turnoId=caja;
   if(tipo==='manual')f.intentoManual=true;else f.intentoAlta=true;
  }
  const pedido=await ukiRomoPedirCajaSerena(action,data.id,extra);
  if(ukiRomoFormularioSerena!==f||ukiMesaBranch()!=='serena')return;
  if(tipo==='manual'&&ukiRomoBorradoresSerena().some(b=>b.id===data.id)){
   S.borradores=S.borradores.filter(b=>b.marca!=='romo'||b.suc!==S.suc||b.id!==data.id);
   void guardarEnLocalStorage();
  }
  ukiRomoResumenSerena=ukiRomoResumenSerena.filter(x=>x.id!==data.id);
  if(pedido.porCobrar&&(registrarPagado||tipo==='aceptar'&&continuarCobro===true)){
   f.altaRegistrada={id:data.id,folio:pedido.folio,borrador:{...borrador},manual:tipo==='manual',automatico:registrarPagado};
   f.busy=false;await ukiRomoContinuarCobroAlta();return;
  }
  ukiRomoFormularioSerena=null;
  S.vista='pedidos';S.msg=(tipo==='aceptar'||tipo==='manual')?'Pedido de Romo #'+pedido.folio+(pedido.porCobrar?' guardado por cobrar.':' ya guardado.'):
   tipo==='cobrar'?'Pago confirmado en la caja de Romo.':tipo==='quitarCobro'?'Pago corregido en la caja de Romo.':
   tipo==='rectificarPago'?'Transferencia rectificada en Romo. El pedido sigue pagado.':'Cambios guardados en Romo.';
  render();void ukiCartaRemotasActualizar(true,{soloLectura:true});
 }catch(e){
  f.error=e?.message||'No se confirmó el guardado. Revisa el pedido antes de repetir.';
  if(tipo==='cobrar')f.error+=' No vuelvas a cobrar al cliente. Si reintentas con los mismos datos se conserva la referencia.';
 }
 finally{f.busy=false;if(ukiRomoFormularioSerena===f)render();}
}
async function ukiRomoRevisarEnSerena(id){
 if(ukiRomoRevisionSerena||!ukiRomoResumenSerena.some(x=>x.id===id))return;
 const intento={};ukiRomoRevisionSerena=intento;
 try{
  const data=await ukiRomoPedirCajaSerena('romo-revisar',id);
  if(ukiRomoRevisionSerena===intento&&ukiMesaBranch()==='serena'&&S.vista==='pedidos')ukiRomoAbrirFormulario('aceptar',data);
 }catch(e){
  if(ukiMesaBranch()==='serena'&&S.vista==='pedidos')aviso(e?.message||'No se pudo revisar la solicitud.');
 }finally{if(ukiRomoRevisionSerena===intento)ukiRomoRevisionSerena=null;}
}
async function ukiCartaApiSesion(){
 const token=await window.ukiMesasQAToken?.();
 if(!token)throw Error('Este equipo necesita autorización para recibir pedidos. Utiliza la autorización QR existente.');
 return token;
}
async function ukiCartaApiCambio(id,estado,motivo='',extra={},branch=ukiMesaBranch()){
 if(branch!==ukiMesaBranch())throw Error('Cambió la sucursal. Revisa la bandeja.');
 const token=await ukiCartaApiSesion();
 if(branch!==ukiMesaBranch())throw Error('Cambió la sucursal. Revisa la bandeja.');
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
 const revision=ukiCartaRevisionActual(id);
 return ukiCartaApiCambio(id,'reservar','',{claimToken,...(revision?.token===claimToken?{desdeRevision:true}:{})});
}
async function ukiPedirRegaloCuentaV1(body){
 const branch=ukiMesaBranch();
 if(!['arica','serena'].includes(branch)||!(body.marca==='romo'?ukiRegalosCuentaRomoDisponibleV1:ukiRegalosCuentaDisponibleV1))throw Error('El beneficio no está activo en esta sucursal.');
 const token=await ukiCartaApiSesion();
 const response=await fetch(UKI_CARTA_REMOTAS_API,{
  method:'PATCH',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
  body:JSON.stringify({action:'regalos-confirmar-cuenta',branch,...body}),
  cache:'no-store',signal:AbortSignal.timeout(18000)
 });
 const data=await response.json().catch(()=>({}));
 if(!response.ok||!data.ok)throw Error(data.error||'No se confirmó el total. Revisa la misma cuenta antes de cobrar.');
 return data;
}
async function ukiCartaPrepararRegaloCaja(d,{subtotal,envio,compatible}){
 const branch=ukiMesaBranch(),id=d.cartaSolicitudRemotaId;
 if(!['arica','serena'].includes(branch)||!d.regaloCartaCandidatoV1||d.editando)return null;
 const canal={Delivery:'delivery',Retiro:'retiro','Consumo en local':'local'}[d.modalidad];
 const token=await ukiCartaApiSesion();
 const r=await fetch(UKI_CARTA_REMOTAS_API,{method:'PATCH',cache:'no-store',
  headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},
  body:JSON.stringify({action:'regalos-confirmar-carta',branch,id,claimToken:d.cartaReservaToken,
   canal,subtotal,envio,compatible,...(ukiMarcaPedidoRomo(d)?{marca:'romo'}:{}),variante:d.regaloCartaVarianteV1||null}),signal:AbortSignal.timeout(15000)});
 const data=await r.json().catch(()=>({}));
 if(!r.ok||!data.ok)throw Error(data.error||'No se confirmó el beneficio. Reintenta con este mismo pedido.');
 return data.regalo??null;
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
 return ukiCartaCanceladasLegadoCoincidentes(r,pedidos).length===1;
}
function ukiCartaCanceladasLegadoCoincidentes(r,pedidos){
 // Compatibilidad MUY conservadora con cancelaciones antiguas sin ID remoto:
 // exigir folio, WhatsApp completo, mensaje original idéntico y un único candidato.
 // Nunca relacionar por los últimos cuatro dígitos ni solo por el nombre.
 const folio=String(r.codigo_pedido||'').trim().toLowerCase();
 const tel=ukiTelefonoNormalizado(r.telefono);
 const texto=String(r.mensaje||'').replace(/\s+/g,' ').trim();
 if(!folio||tel.length<8||texto.length<25)return [];
 return pedidos.filter(p=>
  p.estado==='Cancelado'&&!String(p.cartaSolicitudRemotaId||'').trim()&&
  String(p.codigoCarta||'').trim().toLowerCase()===folio&&
  ukiTelefonoNormalizado(p.telefono)===tel&&
  String(p.textoOriginal||'').replace(/\s+/g,' ').trim()===texto
 );
}
// Auditoría SOLO de las aceptadas que siguen realmente sin registro visible.
// Un pedido cancelado se conserva en historial y NO cuenta en ventas/timbres.
function ukiCartaAceptadasSinVinculo(){
 return ukiCartaRemotasSucursal().filter(r=>r.estado==='aceptada'&&!ukiCartaSolicitudYaRegistrada(r));
}
let ukiCartaConfirmando=false;
// Solo conciliar un registro real existente con la reserva que lo originó.
// Reconocer un registro respaldado NO cambia la solicitud remota ni crea una venta.
function ukiCartaPedidoRespaldadoCajaCompartida(r,prueba=null){
 const fuente=prueba?.estado?.suc===S.suc?prueba:null;
 const compartida=fuente?fuente.compartida===true:ukiRomoCajaUnicaActiva;
 if(S.suc!=='Uki La Serena'||!compartida||r?.branch!=='serena'||r.marca==='romo'||
    r.estado!=='pendiente'||(!fuente&&window.ukiCancelacionNubeLista?.()!==true)||
    !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(r.id||'')||
    !(r.en_reserva===false||ukiCartaReservaVencidaQA(r)))return null;
 const pedidos=((fuente?.estado||S).pedidos||[]).filter(p=>p.suc===S.suc);
 const exactos=pedidos.filter(p=>String(p.cartaSolicitudRemotaId||'')===r.id);
 const candidatos=exactos.length?exactos:ukiCartaCanceladasLegadoCoincidentes(r,pedidos);
 if(candidatos.length!==1)return null;
 const p=candidatos[0];
 if(p.esPremio||!Number.isSafeInteger(Number(p.id))||Number(p.id)<1||
    !['Pendiente','Entregado','Cancelado'].includes(p.estado))return null;
 return {pedidoId:p.id,estado:p.estado};
}
function ukiCartaResumenPendienteCierre(r,prueba=null){
 return {id:String(r.id||''),codigo:String(r.codigo_pedido||'Carta normal'),
  cliente:String(r.cliente||'Sin nombre'),recibido:r.creado_en,
  pedidoRespaldado:ukiCartaPedidoRespaldadoCajaCompartida(r,prueba)};
}
function ukiCartaPedidoVinculable(r){
 if(!r?.id||r.estado!=='pendiente'||r.marca==='romo'||r.branch!==ukiMesaBranch())return null;
 const coincidencias=(S.pedidos||[]).filter(p=>p.suc===S.suc&&String(p.cartaSolicitudRemotaId||'')===String(r.id));
 if(coincidencias.length!==1)return null;
 const p=coincidencias[0];
 if(p.estado==='Cancelado'||p.esPremio||!/^\d{1,12}$/.test(String(p.id||''))||
    !/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(p.cartaReservaToken||''))return null;
 return p;
}
let ukiCartaVinculandoRegistrado=false;
async function ukiCartaVincularPedidoRegistrado(id){
 const branch=ukiMesaBranch(),suc=S.suc;
 const sincronizado=()=>ukiMesaBranch()===branch&&S.suc===suc&&window.ukiCancelacionNubeLista?.()&&!S.busy;
 if(ukiCartaVinculandoRegistrado)return;
 if(!sincronizado())return aviso('Sincroniza la caja antes de vincular el pedido ya registrado.');
 ukiCartaVinculandoRegistrado=true;
 try{
  await ukiCartaRemotasVerificarCierre();
  if(!sincronizado())throw Error('Cambió la sesión o la caja dejó de estar sincronizada.');
  const r=ukiCartaRemotasSucursal().find(x=>x.id===id&&x.branch===branch);
  if(r?.estado==='aceptada')return aviso('La solicitud ya está confirmada en la bandeja. No se creó otro pedido.');
  const p=ukiCartaPedidoVinculable(r);
  if(!p)throw Error('No hay un único pedido activo con la reserva original. Revisa el comprobante o el historial. No vuelvas a ingresarlo.');
  const data=await ukiCartaApiCambio(id,'aceptada','',{claimToken:p.cartaReservaToken,pedidoId:String(p.id),
     ...((p.regaloPilotoV1||p.pagoDiferidoRegaloV1)?{totalPedido:p.subtotal+Number(p.envio||0)}:{})});
  if(data.id!==id||data.estado!=='aceptada'||String(data.pedido_interno)!==String(p.id))
   throw Error('No se pudo comprobar el vínculo. Actualiza Pedidos antes de repetir.');
  r.estado='aceptada';
  await ukiCartaRemotasVerificarCierre();
  aviso('Solicitud vinculada al pedido #'+(p.numeroTurno||p.id)+' ya guardado. Su pago y la caja no cambiaron.');
 }catch(e){aviso('No se pudo vincular la solicitud: '+String(e.message||e));}
 finally{ukiCartaVinculandoRegistrado=false;}
}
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
    const extra=p?.cartaReservaToken?{claimToken:p.cartaReservaToken,pedidoId:String(p.id),
     ...((p.regaloPilotoV1||p.pagoDiferidoRegaloV1)?{totalPedido:p.subtotal+Number(p.envio||0)}:{})}:{};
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
// El servidor conserva la lista clásica para actualización manual, comprobaciones
// de cierre y versiones anteriores de este panel.
function ukiCartaBandejaCombinarV1(data,previa,branch){
 const delta=data?.bandejaV1,huella=/^[a-f0-9]{32}$/;
 const idValido=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
 if(data?.branch!==branch||!huella.test(delta?.revision||''))throw Error('Revisión inválida.');
 if(delta.sinCambios===true){
  if(!previa||previa.revision!==delta.revision)throw Error('Falta la lista de esta revisión.');
  return previa;
 }
 if(!Array.isArray(delta.indice)||!Array.isArray(delta.cambios)||delta.indice.length>100||delta.cambios.length>delta.indice.length)
  throw Error('Lista incompleta.');
 const nuevas=new Map();
 for(const row of delta.cambios){
  if(!idValido.test(row?.id||'')||row.branch!==branch||nuevas.has(row.id))throw Error('Solicitud inválida.');
  nuevas.set(row.id,row);
 }
 const filas=new Map();
 for(const entrada of delta.indice){
  if(!Array.isArray(entrada)||entrada.length!==2)throw Error('Índice inválido.');
  const [id,revision]=entrada;
  if(!idValido.test(id||'')||!huella.test(revision||'')||filas.has(id))throw Error('Índice inválido.');
  const anterior=previa?.filas.get(id);
  if(nuevas.has(id)){
   filas.set(id,{revision,row:nuevas.get(id)});nuevas.delete(id);
  }else if(anterior?.revision===revision)filas.set(id,anterior);
  else throw Error('Falta un pedido de la lista.');
 }
 if(nuevas.size)throw Error('La lista no corresponde a esta revisión.');
 return {revision:delta.revision,filas};
}
async function ukiCartaBandejaLeerV1({branch,soloUki,automatico,token,previa}){
 const url=new URL(UKI_CARTA_REMOTAS_API);
 url.searchParams.set('branch',branch);
 if(soloUki&&branch==='serena')url.searchParams.set('modo','solo-uki');
 const leer=async destino=>{
  const r=await fetch(destino.toString(),{headers:{Authorization:'Bearer '+token},cache:'no-store',signal:AbortSignal.timeout(15000)});
  const data=await r.json().catch(()=>({}));
  if(!r.ok||!data.ok)throw Error(String(data.error||'No se pudo consultar'));
  return data;
 };
 const completa=async data=>{
  data=data??await leer(url);
  if(!Array.isArray(data.orders)||data.branch!==branch)throw Error('No se pudo confirmar la lista de este local.');
  return {data,orders:data.orders,revision:null};
 };
 if(!automatico)return completa();
 const compacta=new URL(url);
 compacta.searchParams.set('actualizarBandeja','v1');
 if(previa){
  compacta.searchParams.set('revision',previa.revision);
  compacta.searchParams.set('conocidas',Array.from(previa.filas.values(),x=>x.revision).join(','));
 }
 const data=await leer(compacta);
 if(!Object.hasOwn(data,'bandejaV1'))return completa(data); // API anterior o modo clásico.
 let revision;
 try{revision=ukiCartaBandejaCombinarV1(data,previa,branch);}catch{return completa();}
 // La conciliación existente puede editar las filas visibles. No debe alterar
 // la copia del servidor ni hacer que una lectura sin cambios pierda un estado.
 const orders=JSON.parse(JSON.stringify(Array.from(revision.filas.values(),x=>x.row)));
 return {data,orders,revision};
}
async function ukiCartaRemotasActualizar(automatico=false,{soloLectura=false,soloUki=false}={}){
 if(!S.suc||ukiCartaRemotas.busy||document.body.classList.contains('uki-operativo-bloqueado'))return;
 const branch=ukiMesaBranch();if(!branch)return;
 if(branch==='serena')void ukiRomoAbrirEventos();
 const incluirRomo=branch==='serena'&&!soloUki;
 if(incluirRomo)ukiRomoUltimaConsulta=Date.now();
 const sesionRomo=ukiRomoSesionSerena;
 const presentacion=ukiCartaRefrescoSilencioso();
 let leidas=null,romoConfirmado=false;
 const firma=()=>JSON.stringify([ukiCartaRemotas.branch,ukiCartaRemotas.rows,ukiCartaRemotas.status,ukiRomoResumenSerena,ukiRomoActivosSerena,ukiRomoRechazadosSerena,ukiRomoPuedeAceptarSerena,ukiRomoCierreSerena,ukiRomoTurnoCompleto]);
 const antes=firma();
 ukiCartaRemotas.busy=true;ukiCartaRemotas.used=true;
 try{
  const token=await ukiCartaApiSesion();
  const previa=ukiCartaCursorBandeja?.branch===branch&&ukiCartaCursorBandeja?.sesionRomo===sesionRomo&&
   ukiCartaCursorBandeja?.token===token?ukiCartaCursorBandeja.revision:null;
  const {data,orders,revision}=await ukiCartaBandejaLeerV1({branch,soloUki,automatico,token,previa});
  const romo=branch==='serena'&&sesionRomo===ukiRomoSesionSerena?data.romo:null;
  const horaServidor=Date.parse(String(data.ahoraServidor||''));
  if(Number.isFinite(horaServidor))ukiCartaReservaDesfaseServidorQA=horaServidor-Date.now();
  if(branch===ukiMesaBranch()&&sesionRomo===ukiRomoSesionSerena){
   if(branch==='serena'&&data.romoCajaUnica===true&&!ukiRomoCajaUnicaActiva){
    ukiRomoCajaUnicaActiva=true;ukiRomoDetenerEventos(true);
    movimientoMarca='uki';ukiRomoMarcaReporte='uki';
    ukiRomoResumenSerena=[];ukiRomoActivosSerena=[];ukiRomoRechazadosSerena=[];ukiRomoCierreSerena=null;
   }
   ukiCartaCursorBandeja=revision?{branch,sesionRomo,token,revision}:null;
   ukiCartaRemotas.rows=orders.filter(x=>x.branch===branch);
   ukiRegalosCuentaDisponibleV1=data.regalosCuentaDisponible===true;
   ukiRegalosCuentaRomoDisponibleV1=branch==='serena'&&data.regalosCuentaRomoDisponible===true;
   if(incluirRomo&&!ukiRomoCajaUnicaActiva){
    ukiRomoResumenSerena=ukiRomoResumenDeLaSerena(romo,branch);
    ukiRomoActivosSerena=ukiRomoResumenDeLaSerena(romo,branch,'aceptada');
    ukiRomoRechazadosSerena=ukiRomoResumenDeLaSerena(romo,branch,'rechazada');
    ukiRomoCierreSerena=romo?.cierre??null;
    ukiRomoTurnoCompleto=romo?.turnoCompleto===true;
    ukiRomoPuedeManualSerena=romo?.puedeManual===true;
    ukiRomoPuedeAceptarSerena=romo?.ok===true&&romo?.puedeAceptar===true;
    romoConfirmado=romo?.ok===true;
   }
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
  ukiCartaCursorBandeja=null;
  if(incluirRomo){
   ukiRomoResumenSerena=[];
   ukiRomoActivosSerena=[];
   ukiRomoRechazadosSerena=[];ukiRomoCierreSerena=null;
   ukiRomoTurnoCompleto=false;
   ukiRomoPuedeManualSerena=false;
   ukiRomoPuedeAceptarSerena=false;
  }
  ukiCartaRemotas.status='Recepción de carta no disponible: '+String(e?.message||e);
 }}
 finally{
  ukiCartaRemotas.busy=false;
   presentacion?.complete(branch,leidas,antes!==firma(),!automatico);
 }
 // Conserva la conciliación existente solo en bandeja libre. La consulta de fondo no hace PATCH.
 if(!soloLectura&&S.vista==='pedidos'&&!presentacion?.blocked())void ukiCartaConfirmarRespaldados();
 return romoConfirmado;
}
// Comprobación estricta del cierre: no usar una copia antigua de la bandeja.
// Si no hay red o autorización, NO declarar que faltan cero solicitudes.
async function ukiCartaRemotasVerificarCierre(prueba=null){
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
 const horaServidor=Date.parse(String(data.ahoraServidor||''));
 if(Number.isFinite(horaServidor))ukiCartaReservaDesfaseServidorQA=horaServidor-Date.now();
 return pendientes.map(r=>ukiCartaResumenPendienteCierre(r,prueba));
}
function ukiCartaRemotaFicha(r){
 const romoLegado=r.marca==='romo',romo=romoLegado||r.marca_carta==='romo';
 const atendible=!romoLegado||(ukiMesaBranch()==='serena'&&ukiRomoPuedeAceptarSerena===true);
 const d=ukiWhatsAppDatosDesdeTexto(r.mensaje||'');
 d.codigoCarta=String(r.codigo_pedido||d.codigoCarta||'');
 d.cliente=String(r.cliente||d.cliente||'');
 d.telefono=String(r.telefono||d.telefono||'');
 if(romo&&r.modalidad)d.modalidad=r.modalidad;
 if(romoLegado){
  const productos=ukiRomoProductosDesdeComanda(r.mensaje);
  d.items=productos.map(p=>({nombre:p.nombre,cant:p.cantidad,importeLinea:p.importe,det:p.detalle}));
  d.texto=String(r.mensaje||'');
  if(d.modalidad==='Delivery')d.envio=extraerMensajeCartaUki(d.texto).delivery??d.envio;
 }
 const pendiente=r.estado==='pendiente';
 const reservado=pendiente&&r.en_reserva===true;
 const vinculo=pendiente&&!romoLegado?ukiCartaPedidoVinculable(r):null;
 const yaRegistrada=pendiente&&!romoLegado&&ukiCartaSolicitudYaRegistrada(r);
 const yaRegistradaUI=!yaRegistrada?'':'<p class="muted"><b>El pedido ya está registrado en Uki.</b> No lo ingreses ni lo cobres de nuevo.</p>'+
  (vinculo?'<button class="sm ok" type="button" onclick="ukiCartaVincularPedidoRegistrado('+esc(JSON.stringify(r.id))+')">Vincular pedido ya guardado</button>':
   '<p class="muted">No se encontró una reserva original que se pueda vincular. Revisa el pedido en el historial.</p>');
 const recibido=Date.parse(r.creado_en||'');
 const detalle=ukiWhatsAppFicha({id:r.id,marca:romo?'romo':'uki',suc:romo?'Romo’s Sushi · La Serena':S.suc,estado:pendiente?'pendiente':'rechazada',
  codigoCarta:d.codigoCarta,cliente:d.cliente,telefono:d.telefono,
  codigoCliente:ukiCodigoWhatsApp(d.telefono),datos:d,
  creadoEn:Number.isFinite(recibido)?recibido:Date.now(),
  fechaISO:Number.isFinite(recibido)?new Date(recibido).toLocaleString('es-CL'):'Fecha por confirmar',
  motivo:r.motivo_rechazo||'',...(romo?{totalCartaVerificado:r.total_indicado}: {})},false);
 return '<div class="card order-card uki-carta-compacta'+(romo?' uki-romo-pedido':'')+'"><p class="muted">'+(romo?UKI_ROMO_ETIQUETA_PEDIDO+' ':'')+'<b>📲 '+(romo?'Romo’s Sushi · Carta normal':'Carta normal')+' · '+
   (pendiente?'Por confirmar':'Rechazado')+'</b></p>'+
   '<p class="muted uki-whatsapp-check">Verifica el mensaje en WhatsApp antes de aceptarlo.</p>'+
   detalle+(yaRegistrada?yaRegistradaUI:reservado?ukiCartaReservaRelojHTMLQA(r)+'<p class="muted"><b>'+(
    r.reserva_revision===true?'En revisión en otro equipo.':ukiCartaReservaVencidaQA(r)?'Reserva vencida.':'Guardado protegido.'
   )+'</b> '+(
    r.reserva_revision===true?'Puedes retomar el pedido cuando quede disponible.':
    ukiCartaReservaVencidaQA(r)?'No se libera sola: comprueba que nadie haya registrado el pedido.':
    'Actualiza la bandeja antes de continuar. No ingreses este pedido de nuevo.'
   )+'</p>'+(
    !romoLegado&&r.reserva_revision!==true&&ukiCartaReservaVencidaQA(r)&&ukiCartaRecuperacionPuedeQA?
    '<button class="sm uki-accion-recuperar" type="button" onclick="ukiCartaRecuperarReservaQA('+esc(JSON.stringify(r.id))+')">🔓 Recuperar solicitud</button>':''
   ):pendiente&&atendible?'<div class="uki-solicitud-acciones">'+
   '<label class="uki-motivo-rechazo">Motivo del rechazo<select id="ukiCartaMotivo'+esc(r.id)+'" onchange="ukiMotivoRechazoCambio(this)"><option value="">Selecciona un motivo</option>'+
   ['Cliente canceló','Cliente no respondió','Producto no disponible','Otro motivo'].map(x=>'<option value="'+esc(x)+'">'+esc(x)+'</option>').join('')+'</select></label>'+
   '<button class="sm uki-accion-rechazar" type="button" disabled onclick="'+(romoLegado?'ukiRomoRechazarSolicitud':'ukiCartaRemotaRechazar')+'('+esc(JSON.stringify(r.id))+')">✕ Rechazar solicitud</button>'+
   '<div class="uki-separador-acciones" aria-hidden="true">o, si vas a preparar el pedido</div>'+
   '<button class="sm ok uki-accion-aceptar" type="button" onclick="'+(romoLegado?'ukiRomoRevisarEnSerena':'ukiCartaRemotaAbrir')+'('+esc(JSON.stringify(r.id))+')">✅ Aceptar y revisar</button></div>':'')+'</div>';
}
async function ukiRomoRechazarSolicitud(id){
 const sel=document.getElementById('ukiCartaMotivo'+id);
 if(sel?.disabled||!sel?.value||!ukiRomoResumenSerena.some(r=>r.id===id))return;
 const btn=sel.closest('.uki-solicitud-acciones')?.querySelector('.uki-accion-rechazar');
 sel.disabled=true;if(btn)btn.disabled=true;
 try{
  await ukiRomoPedirCajaSerena('romo-rechazar',id,{motivo:sel.value});
  if(ukiMesaBranch()==='serena'){aviso('Solicitud de Romo rechazada. No se registró en caja.');await ukiCartaRemotasActualizar();}
 }catch(e){aviso(e.message);}
 finally{sel.disabled=false;if(btn)btn.disabled=!sel.value;}
}
async function ukiCartaRemotaAbrir(id){
 if(ukiCartaAbriendoRevision)return;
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
 const nuevo=ukiWhatsAppDatosDesdeTexto(String(r.mensaje||''));
 if(r.marca_carta==='romo'&&ukiMesaBranch()==='serena'){
  const q=r.cotizacion_comun;
  if(!q||!Number.isSafeInteger(q.subtotal)||q.subtotal<1||!Number.isSafeInteger(q.envio)||q.envio<0||
    !['delivery','retiro','consumo'].includes(q.modo)||q.subtotal+q.envio!==Number(r.total_indicado))
   return aviso('No se confirmó el detalle original de este pedido Romo.');
  const original=extraerMensajeCartaUki(String(r.mensaje||''));
  if(original.productos!==q.subtotal||!original.lineasCocina.length)
   return aviso('No coinciden los productos de la carta de Romo.');
  nuevo.items=original.items;
  nuevo.modalidad={delivery:'Delivery',retiro:'Retiro',consumo:'Consumo en local'}[q.modo];
  nuevo.envio=q.envio;nuevo.marcaCarta='romo';
  if(q.recargo===300&&q.modo==='delivery')nuevo.tarifaCartaConRecargo=q.envio;
 }
 else delete nuevo.marcaCarta;
 nuevo.codigoCarta=String(r.codigo_pedido||nuevo.codigoCarta||'');
 nuevo.cliente=String(r.cliente||nuevo.cliente||'');nuevo.telefono=String(r.telefono||nuevo.telefono||'');
 nuevo.codigoCliente=ukiCodigoWhatsApp(nuevo.telefono)||nuevo.codigoCliente||'';
 nuevo.cartaSolicitudRemotaId=id; // vínculo exacto, evita confundir pedidos con el mismo código de 3 dígitos
 if(r.branch===ukiMesaBranch()&&r.regalo_piloto){
  nuevo.regaloCartaCandidatoV1={bienvenida:r.regalo_piloto.solicitaBienvenida===true,pagoDiferido:r.regalo_piloto.pagoDiferido===true,
   firma:ukiFirmaItemsRegaloCarta(nuevo)};
  nuevo.regaloCartaVarianteV1=['pollo','kanicama','vegetariano'].includes(r.regalo_piloto.variante)?r.regalo_piloto.variante:'';
 }
 nuevo.pagado=false;nuevo.editando=null;
 const token=crypto.randomUUID(),suc=S.suc,branch=ukiMesaBranch(),vista=S.vista,borrador=D;
 ukiCartaAbriendoRevision=true;
 try{
  const data=await ukiCartaApiCambio(id,'revisar','',{claimToken:token},branch);
  if(data.id!==id||data.estado!=='en_revision'||!Number.isFinite(Date.parse(data.reserva_hasta)))
   throw Error('No se confirmó la revisión. Actualiza Pedidos.');
  if(S.suc!==suc||ukiMesaBranch()!==branch||S.vista!==vista||D!==borrador)return;
  ukiCartaRevisionActiva={id,token,branch,suc,hasta:data.reserva_hasta};
  D=nuevo;
 }catch(e){
  if(S.suc===suc&&ukiMesaBranch()===branch){
   aviso(String(e?.message||e));
   void ukiCartaRemotasActualizar(true,{soloLectura:true});
  }
  return;
 }finally{ukiCartaAbriendoRevision=false;}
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
 const branch=ukiMesaBranch(),suc=S.suc;
 if(!ukiCartaRecuperacionPuedeQA||!['arica','serena'].includes(branch))
  return aviso('Esta sesión o sucursal no puede recuperar reservas vencidas.');
 if(!window.ukiCancelacionNubeLista?.()||S.busy)
  return aviso('Sincroniza la caja y el historial antes de recuperar.');
 if(document.getElementById('ukiCartaRecuperarDialogo'))return;
 const inicial=ukiCartaRemotasSucursal().find(x=>x.id===id&&x.branch===branch);
 if(!inicial||!ukiCartaReservaVencidaQA(inicial))
  return aviso('Esta reserva ya cambió o no está vencida. Actualiza Pedidos.');
 // Mostrar la revisión de inmediato en el panel. Las ventanas nativas
 // encadenadas después de una consulta no son fiables en todos los móviles.
 const d=document.createElement('dialog');
 d.id='ukiCartaRecuperarDialogo';d.className='fondo-dialog';
 d.setAttribute('aria-labelledby','ukiCartaRecuperarTitulo');
 d.innerHTML='<form><h2 id="ukiCartaRecuperarTitulo" tabindex="-1">Recuperar solicitud</h2>'+
  '<p><b>Carta #'+esc(inicial.codigo_pedido)+'</b></p>'+
  '<p class="muted">Si el pedido ya está registrado o alguien lo está terminando, no lo recuperes. Liberar la reserva no acepta ni rechaza el pedido, no registra un pago y no cierra la caja.</p>'+
  '<label class="fondo-field">Nombre de quien recupera<input name="responsable" type="text" minlength="3" maxlength="80" autocomplete="name" required></label>'+
  '<label class="fondo-field">Motivo de recuperación<input name="motivo" type="text" minlength="5" maxlength="200" value="Reserva vencida sin pedido registrado" required></label>'+
  '<label class="check"><input name="revisado" type="checkbox" required> Revisé Pedidos, Caja e Historial y confirmé que nadie más está registrando este pedido.</label>'+
  '<p role="status" aria-live="polite" data-recuperacion-estado></p>'+
  '<button type="button" class="sm" data-recuperacion-volver>Volver</button> '+
  '<button type="submit" class="sm ok">Liberar reserva</button></form>';
 const form=d.querySelector('form'),estado=d.querySelector('[data-recuperacion-estado]');
 const volver=d.querySelector('[data-recuperacion-volver]'),guardar=form.querySelector('[type=submit]');
 let enviando=false;
 const salir=()=>{if(!enviando){if(d.open&&typeof d.close==='function')d.close();d.remove();}};
 volver.addEventListener('click',salir);
 d.addEventListener('close',()=>d.remove());
 d.addEventListener('cancel',e=>{if(enviando)e.preventDefault();});
 form.addEventListener('submit',async e=>{
  e.preventDefault();
  if(enviando)return;
  const nombreResponsable=form.elements.responsable.value.trim(),motivo=form.elements.motivo.value.trim();
  if(nombreResponsable.length<3||nombreResponsable.length>80||motivo.length<5||motivo.length>200||!form.elements.revisado.checked){
   estado.textContent='Escribe tu nombre, un motivo y confirma la revisión de la caja.';return;
  }
  enviando=true;guardar.disabled=true;volver.disabled=true;estado.textContent='Comprobando el estado de la solicitud…';
  try{
   const validarSesion=()=>ukiMesaBranch()===branch&&S.suc===suc&&window.ukiCancelacionNubeLista?.()&&!S.busy;
   if(!validarSesion())throw Error('Sincroniza la caja y el historial antes de recuperar.');
   await ukiCartaRemotasVerificarCierre();
   if(!validarSesion())throw Error('Cambió la sesión o la caja dejó de estar sincronizada.');
   const r=ukiCartaRemotasSucursal().find(x=>x.id===id&&x.branch===branch);
   if(!r||r.reserva_hasta!==inicial.reserva_hasta||!ukiCartaReservaVencidaQA(r))
    throw Error('La reserva cambió. Vuelve a Pedidos y revisa el estado actualizado.');
   if(ukiCartaSolicitudYaRegistrada(r)||ukiCartaPedidoAceptadoEnCaja(r))
    throw Error('Este pedido ya aparece registrado o en el historial. No se liberó la reserva.');
   const token=await ukiCartaApiSesion();
   if(!validarSesion())throw Error('La sesión cambió. Revisa la caja antes de continuar.');
   const response=await fetch(UKI_CARTA_REMOTAS_API,{
    method:'PATCH',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},
    body:JSON.stringify({branch,id,estado:'recuperar',nombreResponsable,motivo,confirmoSinPedido:true}),
    signal:AbortSignal.timeout(15000)
   });
   const data=await response.json().catch(()=>({}));
   if(!response.ok||data.ok!==true||data.id!==id||data.branch!==branch||
      data.estado!=='pendiente'||data.reservaLiberada!==true)
    throw Error(data.error||'La reserva cambió o no fue liberada.');
   enviando=false;salir();
   aviso('Reserva de Carta #'+r.codigo_pedido+' liberada. Ahora puedes aceptar o rechazar la solicitud en Pedidos.');
   await ukiCartaRemotasActualizar(false,{soloLectura:true,soloUki:true});
  }catch(error){estado.textContent=String(error.message||error);}
  finally{enviando=false;guardar.disabled=false;volver.disabled=false;}
 });
 document.body.appendChild(d);
 if(typeof d.showModal==='function')d.showModal();else d.setAttribute('open','');
 d.querySelector('h2').focus();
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
// Romo escucha cambios confirmados. El timer normal conserva la consulta de
// Uki, y solo vuelve a consultar Romo como respaldo si se cae la escucha.
let ukiRomoCanal=null,ukiRomoReconexion=null,ukiRomoEventosFallos=0,ukiRomoUltimaConsulta=0;
let ukiRomoRevisionVista=null,ukiRomoRevisionAvisada=null,ukiRomoEventoPendiente=null,ukiRomoEventoConsultando=false;
const ukiRomoPuedeEscuchar=()=>S.suc&&!ukiRomoCajaUnicaActiva&&ukiMesaBranch()==='serena'&&document.visibilityState!=='hidden'&&
 !document.body.classList.contains('uki-operativo-bloqueado');
function ukiRomoDetenerEventos(limpiar=false){
 clearTimeout(ukiRomoReconexion);ukiRomoReconexion=null;
 clearTimeout(ukiRomoEventoPendiente);ukiRomoEventoPendiente=null;
 const actual=ukiRomoCanal;ukiRomoCanal=null;actual?.control.abort();
 if(limpiar){
  ukiRomoRevisionVista=null;ukiRomoRevisionAvisada=null;ukiRomoUltimaConsulta=0;ukiRomoEventosFallos=0;
 }
}
function ukiRomoProgramarCambio(demora=75){
 if(ukiRomoEventoPendiente||ukiRomoEventoConsultando||!ukiRomoPuedeEscuchar()||
    !ukiRomoRevisionAvisada||ukiRomoRevisionAvisada===ukiRomoRevisionVista)return;
 ukiRomoEventoPendiente=setTimeout(async()=>{
  ukiRomoEventoPendiente=null;
  if(!ukiRomoPuedeEscuchar()||!ukiRomoRevisionAvisada||ukiRomoRevisionAvisada===ukiRomoRevisionVista)return;
  if(ukiCartaRemotas.busy)return ukiRomoProgramarCambio(300);
  const sesion=ukiRomoSesionSerena,rev=ukiRomoRevisionAvisada;
  ukiRomoEventoConsultando=true;
  let ok=false;
  try{
   ok=await ukiCartaRemotasActualizar(true,{soloLectura:true});
   if(ok&&sesion===ukiRomoSesionSerena)ukiRomoRevisionVista=rev;
  }finally{
   ukiRomoEventoConsultando=false;
   ukiRomoProgramarCambio(ok?75:30000);
  }
 },demora);
}
async function ukiRomoAbrirEventos(){
 if(ukiRomoCanal||ukiRomoReconexion||!ukiRomoPuedeEscuchar())return;
 const actual=ukiRomoCanal={control:new AbortController(),enLinea:false};
 const signal=actual.control.signal;
 const vigente=()=>ukiRomoCanal===actual&&ukiRomoPuedeEscuchar();
 let reloj,lector;
 const watchdog=ms=>{clearTimeout(reloj);reloj=setTimeout(()=>actual.control.abort(),ms);};
 try{
  watchdog(15000);
  const token=await ukiCartaApiSesion();
  if(!vigente()||signal.aborted)return;
  const ticket=await fetch(UKI_CARTA_REMOTAS_API+'?branch=serena&modo=romo-en-vivo',{
   headers:{Authorization:'Bearer '+token},cache:'no-store',redirect:'error',signal
  });
  if(!ticket.ok)return;
  const cred=await ticket.json();
  if(!vigente()||!/^[A-Za-z0-9.]{1,175}$/.test(cred?.evento||''))return;
  const stream=await fetch(UKI_ROMO_EVENTOS_API,{headers:{Authorization:'Bearer '+cred.evento},
   cache:'no-store',redirect:'error',signal});
  if(!stream.ok||!stream.body||!stream.headers.get('Content-Type')?.startsWith('text/event-stream'))return;
  lector=stream.body.getReader();
  const decoder=new TextDecoder();
  let pendiente='';
  while(vigente()){
   const {done,value}=await lector.read();
   if(done||!vigente())break;
   watchdog(38000);
   pendiente+=decoder.decode(value,{stream:true});
   if(pendiente.length>4000)return;
   let sep;
   while((sep=pendiente.indexOf('\n\n'))!==-1){
    const frame=pendiente.slice(0,sep);pendiente=pendiente.slice(sep+2);
    if(frame.startsWith('event: no-disponible'))return;
    const cambio=/^event: cambio\ndata: ([a-f0-9]{64})$/.exec(frame);
    if(!cambio)continue;
    actual.enLinea=true;ukiRomoEventosFallos=0;
    ukiRomoRevisionAvisada=cambio[1];ukiRomoProgramarCambio();
   }
  }
 }catch{/* Mantener la consulta de respaldo cuando no haya conexión en vivo. */}
 finally{
  clearTimeout(reloj);actual.control.abort();
  if(lector)void lector.cancel().catch(()=>{});
  if(ukiRomoCanal===actual){
   ukiRomoCanal=null;
   if(ukiRomoPuedeEscuchar()){
    const pasos=[3000,10000,30000,60000,120000];
    const esperar=actual.enLinea?1000:pasos[Math.min(ukiRomoEventosFallos++,pasos.length-1)];
    ukiRomoReconexion=setTimeout(()=>{ukiRomoReconexion=null;void ukiRomoAbrirEventos();},esperar);
   }
  }
 }
}
// La lectura se puede hacer durante un cobro; el refresco visual espera.
setInterval(()=>{
 if(!S.suc||document.visibilityState==='hidden')return;
 void ukiRomoAbrirEventos();
 if(!ukiCartaRemotas.busy)
  void ukiCartaRemotasActualizar(true,{soloUki:ukiMesaBranch()==='serena'&&
   (ukiRomoCanal?.enLinea===true||Date.now()-ukiRomoUltimaConsulta<120000)});
},30000);
document.addEventListener('visibilitychange',()=>{
 if(document.visibilityState==='hidden')ukiRomoDetenerEventos();
 else void ukiRomoAbrirEventos();
});
