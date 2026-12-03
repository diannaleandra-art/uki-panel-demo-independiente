import {initializeApp} from 'https://www.gstatic.com/firebasejs/13.1.0/firebase-app.js';
import {getAuth,GoogleAuthProvider,signInWithPopup,signOut,onAuthStateChanged} from 'https://www.gstatic.com/firebasejs/13.1.0/firebase-auth.js';
import {getFirestore,doc,collection,query,orderBy,limit,runTransaction,getDocFromServer,getDocsFromServer} from 'https://www.gstatic.com/firebasejs/13.1.0/firebase-firestore.js';
import {crearOperacionRomo,MEDIOS,saldoMedioRomo,totalesMediosRomoValidos,totalesComplementosRomo,totalesMovimientosRomo,extrasMovimientosRomo} from './operacion.mjs';
import {ACUM_CUENTA,ACUM_MOV,estadoAbonoRomo} from './acumulado.mjs';
import {montarAcumuladoRomoUI} from './acumulado-ui.mjs';

const O_RO='https://romos-sushi-panel.vercel.app',O_UKI='https://diannaleandra-art.github.io';
const $=id=>document.getElementById(id);
const clp=n=>new Intl.NumberFormat('es-CL',{style:'currency',currency:'CLP',maximumFractionDigits:0}).format(n);
const banner=(s,error=false)=>{$('estado').textContent=s;$('estado').dataset.error=String(error);};
const integer=n=>Number.isSafeInteger(n);
function rows(id,items){
 $(id).replaceChildren(...items.map(([label,value])=>{
  const row=document.createElement('div'),k=document.createElement('dt'),v=document.createElement('dd');
  k.textContent=label;v.textContent=value;row.append(k,v);return row;
 }));
}
function cajaValida(t){
 try{if(t){totalesComplementosRomo(t);totalesMovimientosRomo(t);extrasMovimientosRomo(t);}}catch{return false;}
 return t?.marca==='romo'&&t.local==='serena'&&['abierto','cerrado'].includes(t.estado)&&
  /^[a-f0-9-]{36}$/i.test(t.id||'')&&integer(t.version)&&t.version>=1&&
  [t.base,t.ajustes,t.emitidos,t.porCobrar,t.porEntregar].every(integer)&&totalesMediosRomoValidos(t.totales);
}
function esperado(t){return t.base+t.totales.Efectivo+t.ajustes;}
const parametros=new URLSearchParams(location.search||'');
const vista=parametros.get('vista');
const modoIntegrado=vista==='confirmar';
const modoApertura=vista==='apertura';
function pintar(t){
 $('caja').hidden=!t;
 $('borrador').hidden=modoIntegrado||t?.estado!=='abierto';
 $('confirmacion').hidden=true;
 if(!t)return;
 const complementos=totalesComplementosRomo(t);
 const mov=totalesMovimientosRomo(t);
 const extra=extrasMovimientosRomo(t);
 const nota=$('propina-cierre');
 nota.hidden=!complementos.propinasEfectivo;
 nota.textContent=complementos.propinasEfectivo?
  'Separa '+clp(complementos.propinasEfectivo)+' de propinas en efectivo antes de contar. No forman parte de este cierre.':'';
 const saldo=[['Jornada',t.fecha],['Estado',t.estado==='abierto'?'Abierto':'Cerrado'],
  ['Base de efectivo',clp(t.base)],...MEDIOS.map(k=>[k,clp(saldoMedioRomo(t.totales,k))]),
  ['Entradas y salidas de efectivo',clp(t.ajustes)],['Efectivo esperado',clp(esperado(t))],
  ['Pedidos registrados',t.emitidos],['Por cobrar',t.porCobrar],['Por entregar',t.porEntregar]];
 saldo.push(['Propinas (aparte)',clp(complementos.propinas)],['De ellas, en efectivo',clp(complementos.propinasEfectivo)],
  ['Pagado en otro local (no entra a caja)',clp(complementos.otroLocal)]);
 saldo.push(['Gastos registrados',clp(mov.gastos)],['Retiros de caja',clp(mov.retiros)],
  ['Pago al repartidor del día',clp(mov.repartidorDia)],['Abonos anteriores al repartidor',clp(mov.repartidorAnterior)]);
 saldo.push(...Object.entries(extra.apps).map(([m,v])=>[m+' · venta manual',clp(v)]),
  ['Delivery manual (no es venta)',clp(extra.deliveryManual)],
  ['Gastos de caja chica (aparte)',clp(extra.chicaGastos)],
  ['Saldo de caja chica',extra.chicaInicial===null?'Sin base':clp(extra.chicaInicial-extra.chicaGastos)]);
 if(t.estado==='cerrado')saldo.push(['Efectivo contado',clp(t.contado)],['Diferencia',clp(t.diferencia)]);
 if(t.repartoPlan)saldo.push(['Responsable registrado',t.repartoPlan.responsable||'Sin indicar'],
  ['Repartidor del turno',t.repartoPlan.repartidor||'Sin indicar'],
  ['Base del repartidor',IntegerPlan(t.repartoPlan.base)?clp(t.repartoPlan.base):'Sin configurar'],
  ['Observaciones',t.repartoPlan.observaciones||'Sin observaciones']);
 rows('resumen',saldo);
}
function IntegerPlan(n){return integer(n)&&n>=0;}
if(location.origin!==O_RO){
 banner('La caja está disponible en el dominio oficial de Romo.',true);
}else{
 // Public Firebase web configuration. Firestore independently verifies the signed-in owner.
 const app=initializeApp({apiKey:'AIzaSyBCMCXcd4xLhvHPfThZnuvIcIaL0AjBN28',authDomain:'romo-sushi-la-serena.firebaseapp.com',
  projectId:'romo-sushi-la-serena',messagingSenderId:'357980580915',appId:'1:357980580915:web:d236e34f7b28c4190b4746'});
 const auth=getAuth(app),db=getFirestore(app);
 const base='romo_operacion_v1/serena/',ref=p=>doc(db,base+p);
 const modoAcumulado=vista==='acumulado';
 const panel=window.parent!==window?window.parent:window.opener;
 const canalApertura=modoApertura&&/^[a-f0-9-]{36}$/i.test(parametros.get('canal')||'')?parametros.get('canal'):null;
 if(modoApertura){
  document.title=$('titulo').textContent='Abrir caja de Romo';
  $('descripcion').textContent='Cuenta el fondo inicial de Romo. Al abrir, podrás iniciar el turno del trabajador en el panel.';
 }
 if(modoIntegrado){
  document.documentElement.classList.add('integrado');
  $('titulo').textContent='Confirmación del cierre definitivo de Romo';
  $('descripcion').hidden=true;$('resumen').hidden=true;$('volver').hidden=true;
  $('advertencia-final').hidden=false;
  if(!panel)banner('Abre esta confirmación desde Caja → Cierre definitivo → Romo.',true);
 }
 const leerDoc=async path=>{const s=await getDocFromServer(ref(path));return s.exists()?s.data():null;};
 const router={atomic:work=>runTransaction(db,tx=>work({
  get:async path=>{const s=await tx.get(ref(path));return s.exists()?s.data():null;},
  set:(path,data)=>tx.set(ref(path),data)
 }))};
 const acumulada=modoAcumulado?montarAcumuladoRomoUI({$,router,leer:leerDoc,rows,leerMovimientos:async()=>
   (await getDocsFromServer(query(collection(db,base+ACUM_MOV),orderBy('version','desc'),limit(80)))).docs.map(d=>d.data())
 }):null;
 if(acumulada){
  $('titulo').textContent='Efectivo acumulado de Romo';
  $('descripcion').textContent='Este saldo y sus movimientos pertenecen solo a Romo’s Sushi La Serena.';
 }
 let epoch=0,api=null,turno=null,cuenta=null,solicitud=null,ocupado=false,responsable='Dueña de Romo';
 let preparado=null,canal=null,validacion=null;
 const enviar=(d)=>panel?.postMessage({storeId:'romo:serena',canal,...d},O_UKI);
 const notificarApertura=()=>{if(canalApertura&&turno?.estado==='abierto')
  enviar({type:'romo-caja-abierta',canal:canalApertura,turnoId:turno.id});};
 function solicitarVerificacion(){
  return new Promise((resolve,reject)=>{
   if(!canal||!panel){reject(Error('Vuelve a revisar el cierre en el panel.'));return;}
   const intento=crypto.randomUUID();
   const timer=setTimeout(()=>{validacion=null;reject(Error('No se pudo comprobar la caja. Vuelve a revisar.'));},18000);
   validacion={intento,terminar:error=>{
    clearTimeout(timer);validacion=null;
    if(error)reject(Error(error));else resolve();
   }};
   enviar({type:'romo-verificar-cierre',intento});
  });
 }
 function aplicarPreparacion(){
  if(!preparado||!turno||!api||ocupado&&solicitud||turno.estado!=='abierto')return false;
  const p=preparado;preparado=null;
  if(turno.id!==p.turnoId||turno.version!==p.version){
   banner('La caja cambió después de revisar. Vuelve al panel y revisa los montos antes de confirmar.',true);return true;
  }
  $('contado').value=String(p.contado);
  if(modoIntegrado){
   revisarContado(p.contado);
   return true;
  }
  banner('El conteo viene del panel compartido. Verifica el efectivo y continúa para confirmar el cierre.');
  return true;
 }
 window.addEventListener('message',e=>{
  const p=e.data;
  if(modoApertura||modoAcumulado||!panel||e.source!==panel||e.origin!==O_UKI||p?.storeId!=='romo:serena')return;
  if(modoIntegrado&&p.type==='romo-cierre-verificado'&&canal&&p.canal===canal&&validacion?.intento===p.intento){
   validacion.terminar(typeof p.error==='string'?p.error:'No se pudo comprobar la caja de Romo.');return;
  }
  if(p.type!=='romo-cierre-preparado'||!/^[a-f0-9-]{36}$/i.test(p.turnoId||'')||!integer(p.version)||p.version<1||
     !IntegerPlan(p.contado)||p.contado>100000000||
     modoIntegrado&&(canal||!/^[-a-f0-9]{36}$/i.test(p.canal||'')))return;
  if(modoIntegrado)canal=p.canal;
  preparado=p;aplicarPreparacion();
 });
 if(modoIntegrado&&panel){
  enviar({type:'romo-confirmacion-lista'});
  if(window.parent!==window&&typeof ResizeObserver==='function'){
   const main=document.querySelector('main'),enviarAlto=()=>enviar({type:'romo-confirmacion-alto',alto:main.offsetHeight+8});
   new ResizeObserver(enviarAlto).observe(main);
  }
 }
 const error=e=>e?.code==='permission-denied'?'Esta cuenta no tiene permiso para '+(modoApertura?'abrir':'cerrar')+' la caja de Romo.':
  e?.code==='romo-cierre-desactualizado'?e.message:
  'No se pudo confirmar la operación en Romo. Revisa la conexión y el resumen de caja.';
 async function leer(actual=epoch){
  if(!api||ocupado)return;
  const anterior=turno;
  turno=null;solicitud=null;ocupado=true;pintar(null);$('actualizar').disabled=true;
  banner('Consultando la caja de Romo…');
  try{
   if(modoApertura){
    $('apertura').hidden=true;
    const data=await leerDoc('turnos/actual');if(actual!==epoch)return;
    if(data&&!cajaValida(data))throw Error('Caja no confirmada.');
    turno=data;
    if(data?.estado==='abierto'){
     banner('La caja de Romo está abierta · '+data.fecha+'.');notificarApertura();
    }else{
     $('apertura').hidden=false;
     banner('No hay caja abierta. Ingresa el fondo contado para comenzar.');
    }
    return;
   }
   const [data,c]=await Promise.all([leerDoc('turnos/actual'),leerDoc(ACUM_CUENTA)]);
   if(actual!==epoch)return;
   if(!data){banner('Romo no tiene una caja abierta.');return;}
   if(!cajaValida(data))throw Error('Caja no confirmada.');
   cuenta=c;
   turno=data;
   if(anterior?.id!==turno.id)$('contado').value='';
   pintar(turno);
   if(!aplicarPreparacion())banner(turno.estado==='cerrado'?'Esta caja de Romo ya está cerrada.':
    modoIntegrado?'Esperando el cierre revisado desde el panel.':'Revisa los importes y escribe el efectivo que contaste.');
  }catch(e){if(actual===epoch)banner(error(e),true);}
  finally{if(actual===epoch){ocupado=false;$('actualizar').disabled=false;}}
 }
 $('google').addEventListener('click',async()=>{
  $('google').disabled=true;
  try{const p=new GoogleAuthProvider();p.setCustomParameters({prompt:'select_account'});await signInWithPopup(auth,p);}
  catch{
   banner(window.parent!==window?'No se pudo ingresar aquí. Continúa en otra pestaña e ingresa con Google.':
    'No se pudo ingresar con Google. Vuelve a intentarlo con la cuenta dueña de Romo.',true);
   if(modoIntegrado&&window.parent!==window)enviar({type:'romo-acceso-en-otra-pestana'});
  }
  finally{$('google').disabled=false;}
 });
 $('salir').addEventListener('click',async()=>{try{await signOut(auth);}catch{banner('No se pudo cambiar la cuenta.',true);}});
 $('actualizar').addEventListener('click',()=>acumulada?acumulada.cargar():leer());
 let intentoApertura=null;
 $('apertura').addEventListener('submit',async e=>{
  e.preventDefault();
  if(!modoApertura||ocupado||!api||turno?.estado==='abierto')return;
  const input=$('base-apertura'),base=input.valueAsNumber;
  if(!integer(base)||base<0||base>10000000){banner('Ingresa el efectivo inicial contado, incluido 0 si no hay fondo.',true);return;}
  if(intentoApertura&&intentoApertura.base!==base){banner('Revisa el estado de la caja antes de cambiar el efectivo inicial.',true);return;}
  const intento=intentoApertura??={opId:crypto.randomUUID(),base},actual=epoch;
  ocupado=true;
  for(const id of ['actualizar','abrir-caja','base-apertura','salir'])$(id).disabled=true;
  banner('Confirmando la apertura de Romo…');
  try{
   await api.abrir(intento);
   if(actual!==epoch)return;
   const data=await leerDoc('turnos/actual');if(actual!==epoch)return;
   if(!cajaValida(data)||data.estado!=='abierto'||data.id!==intento.opId)throw Error('Apertura no confirmada.');
   turno=data;intentoApertura=null;$('apertura').hidden=true;
   banner('Caja de Romo abierta · '+data.fecha+'.');notificarApertura();
  }catch(e){if(actual===epoch){banner(error(e)+' Usa «Actualizar datos de Romo» para comprobar si ya quedó abierta.',true);}}
  finally{if(actual===epoch){ocupado=false;for(const id of ['actualizar','abrir-caja','base-apertura','salir'])$(id).disabled=false;}}
 });
 onAuthStateChanged(auth,async u=>{
  const current=++epoch;api=null;turno=null;cuenta=null;solicitud=null;ocupado=false;
  acumulada?.cambiarActor(null);
  intentoApertura=null;$('apertura').hidden=true;$('base-apertura').value='';
  $('base-apertura').disabled=false;$('abrir-caja').disabled=false;
  pintar(null);$('contado').value='';$('actualizar').hidden=true;$('actualizar').disabled=false;
  $('confirmar').disabled=false;$('volver').disabled=false;$('salir').disabled=false;
  $('google').hidden=!!u;$('salir').hidden=!u;
  if(!u){banner((modoApertura?'La apertura':'El cierre')+' requiere la cuenta Google autorizada de Romo.');return;}
  banner('Comprobando el permiso de dueña…');
  try{
   const p=await getDocFromServer(ref('personal/'+u.uid));if(current!==epoch)return;
   if(!p.exists()||p.data().activo!==true||p.data().rol!=='duena'){
    banner('Solo una cuenta dueña de Romo puede '+(modoApertura?'abrir':'cerrar')+' esta caja.',true);return;
   }
   const actor={uid:u.uid,rol:'duena'};
   const nombre=String(u.displayName||'').trim().slice(0,80);
   responsable=nombre.length>=2?nombre:'Dueña de Romo';
   $('actualizar').hidden=modoIntegrado;
   if(acumulada){banner('Acceso de dueña confirmado.');acumulada.cambiarActor(actor);await acumulada.cargar();}
   else{api=crearOperacionRomo({db:router,actor});await leer(current);}
  }catch(e){if(current===epoch)banner(error(e),true);}
 });
 $('borrador').addEventListener('submit',e=>{
  e.preventDefault();
  if(!modoIntegrado)revisarContado($('contado').valueAsNumber);
 });
 function revisarContado(n){
  if(!api||turno?.estado!=='abierto'||!integer(n)||n<0||n>100000000||!modoIntegrado&&ocupado)return;
  if(modoIntegrado&&n!==esperado(turno)&&String(turno.repartoPlan?.observaciones||'').trim().length<3){
   banner('Indica el motivo de la diferencia y vuelve a revisar el cierre en el panel.',true);return;
  }
  solicitud={opId:crypto.randomUUID(),contado:n,esperada:{turnoId:turno.id,version:turno.version},responsableAcumulado:turno.repartoPlan?.responsable||responsable};
  $('confirmo-romocierre').checked=false;
  rows('cuadre',[['Efectivo esperado',clp(esperado(turno))],['Efectivo contado',clp(n)],['Diferencia',clp(n-esperado(turno))]]);
  const pre=estadoAbonoRomo(cuenta,{...turno,contado:n,diferencia:n-esperado(turno),cerradoMs:Date.now()});
  $('detalle-abono').textContent=pre==='acreditable'?'Al confirmar, el efectivo contado se abonará una sola vez al acumulado de Romo.':
   pre==='diferencia'?'Hay diferencia de caja. El cierre quedará registrado, pero no se abonará al acumulado automáticamente.':
   'El cierre quedará registrado sin abono automático al efectivo acumulado de Romo.';
  $('pendientes').hidden=!(turno.porCobrar||turno.porEntregar);
  $('pendientes').textContent='Quedan '+turno.porCobrar+' pedido(s) por cobrar y '+turno.porEntregar+' por entregar. El cierre no los cobra ni los marca como entregados.';
  $('borrador').hidden=true;$('confirmacion').hidden=false;
  if(modoIntegrado)banner('Marca la casilla para confirmar. La caja sigue abierta hasta que pulses el botón.');
  else $('confirmar-titulo').focus();
 }
 $('volver').addEventListener('click',()=>{
  if(ocupado)return;
  solicitud=null;pintar(turno);$('contado').focus();
 });
 $('confirmar').addEventListener('click',async()=>{
  if(ocupado||!api||!solicitud)return;
  if(!$('confirmo-romocierre').checked){banner('Marca la confirmación para cerrar definitivamente la caja de Romo.',true);return;}
  const current=epoch;ocupado=true;
  for(const id of ['actualizar','confirmar','volver','salir'])$(id).disabled=true;
  banner('Guardando únicamente el cierre de Romo…');
  try{
   if(modoIntegrado){
    try{await solicitarVerificacion();}
    catch(e){if(current===epoch)banner(e.message,true);return;}
    if(current!==epoch)return;
   }
   const {cierre,acumulacion}=await api.cerrar(solicitud);if(current!==epoch)return;
   turno=cierre;solicitud=null;pintar(turno);
   banner('Cierre de Romo confirmado. '+(acumulacion==='acreditado'?'Efectivo abonado a Romo.':
    acumulacion==='diferencia'?'Queda diferencia pendiente de revisar. No se abonó efectivo.':'No se abonó efectivo al acumulado.'));
   if(modoIntegrado)enviar({type:'romo-caja-cerrada',turnoId:cierre.id});
   else if(window.parent!==window)window.parent.postMessage({type:'romo-caja-cerrada',storeId:'romo:serena'},O_UKI);
  }catch(e){
   if(current!==epoch)return;
   if(e?.code==='romo-cierre-desactualizado'){
    solicitud=null;turno=null;pintar(null);banner(error(e),true);
   }else{
    banner(error(e)+' Si vuelves a confirmar, se usará la misma referencia de cierre.',true);
   }
  }finally{
   if(current===epoch){ocupado=false;for(const id of ['actualizar','confirmar','volver','salir'])$(id).disabled=false;}
  }
 });
}
