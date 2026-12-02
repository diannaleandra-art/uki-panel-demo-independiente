import {initializeApp} from 'https://www.gstatic.com/firebasejs/13.1.0/firebase-app.js';
import {getAuth,GoogleAuthProvider,signInWithPopup,signOut,onAuthStateChanged} from 'https://www.gstatic.com/firebasejs/13.1.0/firebase-auth.js';
import {getFirestore,doc,collection,query,where,orderBy,limit,onSnapshot,runTransaction,getDocFromServer} from 'https://www.gstatic.com/firebasejs/13.1.0/firebase-firestore.js';
import {crearOperacionRomo,MEDIOS,saldoMedioRomo} from './operacion.mjs';

// Firebase web configuration is public. Firestore access is never granted by this key.
const firebaseConfig={apiKey:'AIzaSyBCMCXcd4xLhvHPfThZnuvIcIaL0AjBN28',authDomain:'romo-sushi-la-serena.firebaseapp.com',
 projectId:'romo-sushi-la-serena',messagingSenderId:'357980580915',appId:'1:357980580915:web:d236e34f7b28c4190b4746'};
const $=id=>document.getElementById(id);
const text=(tag,value,cls)=>{const el=document.createElement(tag);el.textContent=value;if(cls)el.className=cls;return el;};
const clp=n=>new Intl.NumberFormat('es-CL',{style:'currency',currency:'CLP',maximumFractionDigits:0}).format(n);
const hora=ms=>new Intl.DateTimeFormat('es-CL',{hour:'2-digit',minute:'2-digit',timeZone:'America/Santiago'}).format(ms);
const fecha=ms=>new Intl.DateTimeFormat('es-CL',{dateStyle:'medium',timeStyle:'short',timeZone:'America/Santiago'}).format(ms);
const banner=(s,mode='')=>{$('estado').textContent=s;$('estado').className='banner '+mode;};
const button=(label,run,primary=false)=>{const b=text('button',label,primary?'primary':'');b.type='button';b.addEventListener('click',run);return b;};
const msg=e=>e?.code==='permission-denied'?'Esta cuenta no está autorizada para esa operación de Romo.':
 e?.code==='unavailable'?'No hay conexión confirmada a Firebase. Revisa el panel antes de repetir.':String(e?.message||'No se pudo confirmar.');
const beforeSubmit=new WeakMap();
const cierresPreparados=new WeakMap();
const idFor=form=>{if(!beforeSubmit.has(form))beforeSubmit.set(form,crypto.randomUUID());return beforeSubmit.get(form);};
const value=(f,n)=>f.elements.namedItem(n).value;
const number=(f,n)=>value(f,n)===''?NaN:Number(value(f,n));
const app=initializeApp(firebaseConfig),auth=getAuth(app),db=getFirestore(app);
const prueba=new URLSearchParams(location.search).get('prueba')==='1';
const area=prueba?'ensayo-serena':'serena';
if(prueba)document.querySelector('header small').textContent='ENSAYO · NO REGISTRES VENTAS REALES';
const ref=p=>doc(db,`romo_operacion_v1/${area}/${p}`);
const coll=p=>collection(db,`romo_operacion_v1/${area}/${p}`);
let actor=null,api=null,turno=null,activos=[],recientes=[],cierres=[],filtro='pendientes',oferta='',modal=null,watchers=[],epoch=0;
let connectedTurno=false;
const enDominio=location.hostname==='romos-sushi-panel.vercel.app';
function show(view){for(const x of document.querySelectorAll('[data-view]'))x.hidden=x.dataset.view!==view;
 for(const x of document.querySelectorAll('nav [data-go]'))x.classList.toggle('selected',x.dataset.go===view);}
for(const x of document.querySelectorAll('[data-go]'))x.addEventListener('click',()=>show(x.dataset.go));
function row(name,value){const div=text('div','','row');div.append(text('span',name),text('strong',value));return div;}
function render(){
 const open=turno?.estado==='abierto',owner=actor?.rol==='duena';
 $('titulo-turno').textContent=open?'Caja abierta':'Caja sin abrir';
 $('resumen-turno').textContent=open?turno.fecha+' · Desde '+hora(turno.abiertoMs):'La apertura requiere contar y confirmar la base.';
 $('resumen-pedidos').replaceChildren(...[['Pendientes en bandeja',activos.length],['Pedidos del turno',open?turno.emitidos:0],['Cobrado este turno',clp(open?Object.values(turno.totales).reduce((a,b)=>a+b,0):0)]]
  .map(([k,v])=>{const y=text('div','','tile');y.append(text('small',k),text('strong',v));return y;}));
 $('abrir-form').hidden=!(owner&&!open);$('cerrar-form').hidden=!(owner&&open);$('ajuste-form').hidden=!open;
 const lines=open?[row('Base',clp(turno.base)),...MEDIOS.map(m=>row(m,clp(saldoMedioRomo(turno.totales,m)))),row('Movimientos de efectivo',clp(turno.ajustes)),
  row('Efectivo esperado',clp(turno.base+turno.totales.Efectivo+turno.ajustes)),row('Pendientes de cobro del turno',String(turno.porCobrar))]:[text('p','No hay caja abierta.','muted')];
 $('caja-resumen').replaceChildren(...lines);
 filas();renderCierres();
}
function renderCierres(){
 $('cierres-lista').replaceChildren(...(cierres.length?cierres.map(c=>{
  const card=text('article','','card');card.append(text('h3',fecha(c.cerradoMs)),row('Registrados',String(c.emitidos)),
   ...MEDIOS.map(m=>row(m,clp(saldoMedioRomo(c.totales,m)))),row('Efectivo contado',clp(c.contado)),row('Diferencia',clp(c.diferencia)),
   row('Por cobrar en el cierre',String(c.porCobrar)));return card;
 }):[text('p','Los cierres de este panel aparecerán aquí.','card muted')]));
}
const detalleComanda=p=>p.cartaSolicitudId===p.id&&typeof p.cartaComanda==='string'&&
 p.cartaComanda.length<=12000&&p.cartaComanda.trim()?p.cartaComanda:p.detalle;
function filas(){
 const list=(filtro==='pendientes'?activos:recientes).slice().sort((a,b)=>b.creadoMs-a.creadoMs);
 $('pedidos-lista').replaceChildren(...(list.length?list.map(p=>{
  const section=text('article','','card'),head=text('div','','summary'),actions=text('div','','actions');
  head.append(text('h3',`#${p.folio} · ${p.cliente}`),text('span',p.cancelado?'Cancelado':p.cobrado?'Cobrado':'Por cobrar','status'));
  section.append(head,text('p',`${p.modalidad} · ${clp(p.total)} · ${p.entregado?'Entregado':'No entregado'}`),
   text('p',`Ingresó ${hora(p.creadoMs)} · Cocina ${hora(p.creadoMs+p.minutos*60000)}`,'muted'),text('p',detalleComanda(p),'stack'));
  actions.append(button('Comanda',()=>imprimir(p)));
  if(!p.cancelado){
   if(p.telefono.replace(/\D/g,'').length>=8&&!p.timbre)actions.append(button('Enviar timbre',()=>abrirModal('timbre',p)));
   if(!p.cobrado)actions.append(button('Cobrar',()=>abrirModal('cobro',p),true));
   if(!p.entregado)actions.append(button('Marcar entregado',()=>abrirModal('entrega',p)));
   if(!p.cobrado)actions.append(button('Cancelar',()=>abrirModal('cancelar',p)));
  }
  section.append(actions);return section;
 }):[text('p','No hay pedidos en esta vista.','card muted')]));
}
for(const b of document.querySelectorAll('[data-filter]'))b.addEventListener('click',()=>{
 filtro=b.dataset.filter;for(const x of document.querySelectorAll('[data-filter]'))x.classList.toggle('selected',x===b);filas();
});
function imprimir(p){const node=$('comanda');node.textContent=['ROMO’S SUSHI · LA SERENA',`PEDIDO #${p.folio} · ${p.modalidad}`,p.cliente,
  `Ingreso ${fecha(p.creadoMs)}`,`Cocina ${hora(p.creadoMs+p.minutos*60000)} · ${p.minutos} min`,'',detalleComanda(p)].join('\n');window.print();}
function field(name,label,type,amount=0){const l=text('label',label),i=document.createElement('input');i.name=name;i.type=type;
 if(type==='number'){i.min='0';i.value=String(amount);}else if(type==='text'){i.maxLength=240;i.required=true;}l.append(i);return l;}
function abrirModal(tipo,p){
 modal={tipo,p};const box=$('dialogo-campos'),form=$('dialogo-form');beforeSubmit.delete(form);box.replaceChildren();$('dialogo-error').textContent='';
 $('dialogo-titulo').textContent={timbre:'Timbre por WhatsApp',cobro:'Confirmar cobro',entrega:'Confirmar entrega',cancelar:'Cancelar pedido'}[tipo];
 $('dialogo-info').textContent=`#${p.folio} · ${p.cliente} · ${clp(p.total)}`;
 if(tipo==='cobro'){const grid=text('div','','fields');MEDIOS.forEach((m,i)=>grid.append(field('medio'+i,m,'number',i===0?p.total:0)));box.append(grid);
  const label=field('verificado','Revisé la transferencia en la cuenta bancaria de Romo','checkbox');box.append(label);}
 if(tipo==='cancelar')box.append(field('motivo','Motivo','text'));
 if(tipo==='timbre'){
  const n=p.telefono.replace(/\D/g,'');const to=n.length===9?'56'+n:n;
  const a=text('a','Abrir WhatsApp');a.href='https://wa.me/'+to+'?text='+encodeURIComponent(`Hola ${p.cliente}, registramos tu pedido #${p.folio} de Romo’s Sushi La Serena. Gracias por tu pedido.`);a.target='_blank';a.rel='noopener noreferrer';
  box.append(a,text('p','Confirma aquí únicamente después de enviarlo.','muted'));
 }
 $('dialogo').showModal();
}
$('dialogo-volver').addEventListener('click',()=>$('dialogo').close());
async function submit(form,Ev,work,{done,onError}={}){
 Ev.preventDefault();const b=form.querySelector('button[type=submit]');if(b.disabled)return;
 if(!api||!connectedTurno){(onError??(s=>banner(s,'error')))('Firebase no confirmó una conexión actual. No se envió el cambio.');return;}
 const opId=idFor(form);b.disabled=true;const label=b.textContent;b.textContent='Guardando…';
 try{const r=await work(opId);beforeSubmit.delete(form);done?.(r);
  const mensaje=r?.acumulacion==='acreditado'?'Cierre guardado. Efectivo abonado únicamente a Romo.':
   r?.acumulacion==='diferencia'?'Cierre guardado con diferencia. No se abonó efectivo al acumulado.':
   r?.cierre?'Cierre guardado sin abono al acumulado.':r?.repetido?'Ya estaba guardado en Firebase.':'Guardado en Firebase.';
  banner(mensaje,'ok');}
 catch(e){(onError??(s=>banner(s,'error')))(msg(e));}
 finally{b.disabled=false;b.textContent=label;}
}
const pf=$('pedido-form');
function modo(){const es=value(pf,'modalidad')==='Delivery';$('envio').hidden=!es;if(!es)pf.elements.envio.value='0';
 if(value(pf,'modalidad')!=='Retiro'){oferta='';$('proteina').hidden=true;}}
pf.elements.modalidad.addEventListener('change',modo);
for(const b of document.querySelectorAll('[data-promo]'))b.addEventListener('click',()=>{
 oferta=b.dataset.promo==='retiro24'?'retiro24':'';$('proteina').hidden=!oferta;
 const extra=oferta?'24 piezas · Promoción retiro local':`${b.dataset.promo} piezas`;
 pf.elements.detalle.value=pf.elements.detalle.value?pf.elements.detalle.value+'\n'+extra:extra;
 if(oferta){pf.elements.modalidad.value='Retiro';pf.elements.subtotal.value=6000;modo();}
});
pf.addEventListener('submit',e=>submit(pf,e,opId=>api.registrar({opId,input:{cliente:value(pf,'cliente'),telefono:value(pf,'telefono'),
 modalidad:value(pf,'modalidad'),minutos:number(pf,'minutos'),detalle:value(pf,'detalle')+(oferta?'\nProteína: '+value(pf,'proteina'):''),
 envio:number(pf,'envio'),subtotal:number(pf,'subtotal'),proteina:value(pf,'proteina'),oferta}}),{done:()=>{pf.reset();oferta='';$('proteina').hidden=true;modo();show('pedidos');}}));
function cerrarDesdeCaja(f,opId){
 const contado=number(f,'contado');
 if(!Number.isSafeInteger(contado)||contado<0||contado>100000000)throw Error('Escribe el efectivo que contaste.');
 let solicitud=cierresPreparados.get(f);
 if(solicitud?.opId!==opId){
  solicitud={opId,contado,esperada:{turnoId:turno?.id,version:turno?.version},responsableAcumulado:actor.nombre};
  cierresPreparados.set(f,solicitud);
 }
 if(solicitud.contado!==contado)throw Error('Cambiaste el conteo. Actualiza el panel antes de volver a cerrar.');
 return api.cerrar(solicitud).catch(e=>{
  if(e?.code==='romo-cierre-desactualizado'){cierresPreparados.delete(f);beforeSubmit.delete(f);}
  throw e;
 });
}
for(const [id,work] of [['abrir-form',(f,opId)=>api.abrir({opId,base:number(f,'base')})],['cerrar-form',cerrarDesdeCaja],
 ['ajuste-form',(f,opId)=>api.ajustar({opId,tipo:value(f,'tipo'),monto:number(f,'monto'),concepto:value(f,'concepto')})]]){
 const form=$(id);form.addEventListener('submit',e=>submit(form,e,opId=>work(form,opId),{done:()=>{form.reset();if(id==='cerrar-form')show('historial');}}));
}
const mf=$('dialogo-form');mf.addEventListener('submit',e=>submit(mf,e,opId=>{
 const {tipo,p}=modal,id=p.id;
 if(tipo==='cobro'){const partes=MEDIOS.map((medio,i)=>({medio,monto:number(mf,'medio'+i)})).filter(x=>x.monto!==0);
  return api.cobrar({opId,id,partes,transferenciaRevisada:mf.elements.verificado.checked});}
 if(tipo==='cancelar')return api.cancelar({opId,id,motivo:value(mf,'motivo')});
 return (tipo==='timbre'?api.timbre:api.entregar)({opId,id});
},{done:()=>$('dialogo').close(),onError:s=>{$('dialogo-error').textContent=s;}}));

const router={atomic:fn=>runTransaction(db,t=>fn({get:async p=>{const s=await t.get(ref(p));return s.exists()?s.data():null;},set:(p,val)=>t.set(ref(p),val)}))};
function vigilar(u){
 watchers.push(onSnapshot(ref('turnos/actual'),{includeMetadataChanges:true},s=>{
  if(auth.currentUser?.uid!==u.uid)return;
  if(s.metadata.fromCache||s.metadata.hasPendingWrites){connectedTurno=false;banner('Esperando confirmación de Firebase…');return;}
  const was=connectedTurno;connectedTurno=true;turno=s.exists()?s.data():null;if(!was)banner('Conectado a Firebase · Romo La Serena','ok');render();
 },e=>{connectedTurno=false;banner(msg(e),'error');}));
 const queries=[['activos',query(coll('pedidos'),where('pendiente','==',true),limit(200))],
  ['recientes',query(coll('pedidos'),orderBy('creadoMs','desc'),limit(90))],['cierres',query(coll('cierres'),orderBy('cerradoMs','desc'),limit(65))]];
 for(const [group,q] of queries)watchers.push(onSnapshot(q,s=>{
  if(auth.currentUser?.uid!==u.uid||s.metadata.fromCache||s.metadata.hasPendingWrites)return;
  const rows=s.docs.map(x=>x.data());if(group==='activos')activos=rows;else if(group==='recientes')recientes=rows;else cierres=rows;render();
 },e=>banner(msg(e),'error')));
}
$('google').addEventListener('click',async()=>{try{const p=new GoogleAuthProvider();p.setCustomParameters({prompt:'select_account'});await signInWithPopup(auth,p);}catch(e){banner(msg(e),'error');}});
$('salir').addEventListener('click',()=>signOut(auth));
onAuthStateChanged(auth,async u=>{
 const current=++epoch;watchers.forEach(stop=>stop());watchers=[];connectedTurno=false;actor=null;api=null;turno=null;activos=[];recientes=[];cierres=[];
 $('operacion').hidden=true;$('navegacion').hidden=true;$('login').hidden=!enDominio;$('salir').hidden=!u;$('google').hidden=!!u;$('identificador').textContent='';
 if(!enDominio){banner('El acceso solo está disponible en el dominio oficial de Romo.','error');return;}
 if(!u){banner('Ingresa con Google para abrir el panel.');return;}
 try{
  banner('Comprobando el acceso de esta cuenta…');
  const p=await getDocFromServer(ref('personal/'+u.uid));if(current!==epoch)return;
  if(!p.exists()||p.data().activo!==true||!['duena','equipo'].includes(p.data().rol)){
   $('identificador').textContent='Cuenta conectada. Identificador para administración: '+u.uid;
   banner('Esta cuenta Google todavía no tiene acceso al panel operativo de Romo.','error');return;}
  const nombre=String(u.displayName||'').trim().slice(0,80);
  actor={uid:u.uid,rol:p.data().rol,nombre:nombre.length>=2?nombre:'Dueña de Romo'};api=crearOperacionRomo({db:router,actor});$('login').hidden=true;$('operacion').hidden=false;$('navegacion').hidden=false;
  show('inicio');render();vigilar(u);
 }catch(e){if(current===epoch)banner(msg(e),'error');}
});
