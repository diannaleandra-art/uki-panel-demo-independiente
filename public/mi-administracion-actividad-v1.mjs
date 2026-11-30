const locales={'uki:arica':'Uki · Regimiento Arica','uki:serena':'Uki · La Serena','romo:serena':'Romo · La Serena'};
const destinos={arica:'Regimiento Arica',serena:'La Serena',...locales};
const dinero=new Intl.NumberFormat('es-CL',{style:'currency',currency:'CLP',maximumFractionDigits:0});
const cantidad=new Intl.NumberFormat('es-CL',{maximumFractionDigits:3});
const fechaHora=new Intl.DateTimeFormat('es-CL',{timeZone:'America/Santiago',day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
const fecha=s=>/^\d{4}-\d{2}-\d{2}$/.test(s||'')?s.split('-').reverse().join('/'):'';
const hora=s=>Number.isFinite(Date.parse(s))?fechaHora.format(new Date(s)):'';
const pesos=n=>Number.isSafeInteger(n)?dinero.format(n):'—';

export function crearVistaActividad({$,api,getSession,esVisible,doc=document}){
 let seq=0,pendiente=null;
 const estado={actividad:null,caja:null};
 const pane={actividad:'ownerTodayActivity',caja:'ownerSalesCash'};
 const status={actividad:'ownerTodayActivityStatus',caja:'ownerSalesCashStatus'};
 function add(p,tag,text='',className=''){
  const el=doc.createElement(tag);el.textContent=text;if(className)el.className=className;p.append(el);return el;
 }
 const arrows={traspaso_entrada:'Recibido',traspaso_salida:'Enviado'};
 function bloque(parent,key,title,rows,type,open){
  const estado=rows?.estado;
  if(estado==='no_aplica'||estado==='no_disponible'||!estado){
   add(parent,'p',title+' · '+(estado==='no_aplica'?'No registrado en esta caja':'Sin datos disponibles'),'hint');
   return;
  }
  const parcial=estado==='parcial',mov=rows.cantidad||0,moneda=type!=='stock';
  const cifra=parcial?(mov?'Datos parciales':'No verificado'):
   type==='transfer'?'Entró '+pesos(rows.entrada)+' · Salió '+pesos(rows.salida):
   moneda?pesos(rows.monto):cantidad.format(mov)+(mov===1?' registro':' registros');
  if(!rows.filas?.length){
   add(parent,'div',title+' · '+(parcial?cifra:'Sin movimientos hoy'),'owner-activity-empty');return;
  }
  const box=add(parent,'details','','owner-activity-detail');
  box.dataset.activityKey=key;box.open=open.has(key);
  add(box,'summary',title+' · '+cifra);
  if(parcial)add(box,'p','La consulta no contiene todos los movimientos. No se muestra un total.','hint');
  const ul=add(box,'ul','','owner-activity-list');
  for(const x of rows.filas){
   const li=add(ul,'li');
   if(moneda){
    add(li,'strong',(arrows[x.tipo]?arrows[x.tipo]+' · ':'')+pesos(Math.abs(x.monto)));
    const info=[x.concepto,destinos[x.destino],hora(x.fecha)].filter(Boolean);
    if(info.length)add(li,'small',info.join(' · '));
   }else{
    const info=[arrows[x.tipo],x.nombre,x.cantidad!=null&&Number.isFinite(x.cantidad)?cantidad.format(x.cantidad)+' '+(x.unidad||''):'Cantidad sin verificar'];
    add(li,'strong',info.filter(Boolean).join(' · '));
    const meta=[x.folio&&'Folio '+x.folio,destinos[x.contraparte],hora(x.fecha)].filter(Boolean);
    if(meta.length)add(li,'small',meta.join(' · '));
   }
  }
  if(mov>rows.filas.length)add(box,'p','Se muestran los '+rows.filas.length+' movimientos más recientes.','hint');
 }
 function render(modo,data){
  const host=$(pane[modo]),open=new Set([...host.querySelectorAll('details[open][data-activity-key]')].map(el=>el.dataset.activityKey));
  host.replaceChildren();
  if(!data)return;
  const money=add(host,'div','','owner-activity-grid');
  for(const c of data.cajas){
   const card=add(money,'article','','owner-activity-card');
   add(card,'h4',locales[c.store]||'Caja');
   const s=c.saldo??{};
   add(card,'strong',s.estado==='confirmado'?pesos(s.monto):s.estado==='sin_iniciar'?'Caja sin iniciar':'Saldo no disponible','owner-cash-value');
   if(s.actualizado&&hora(s.actualizado))add(card,'small','Saldo actualizado '+hora(s.actualizado),'hint');
   const m=c.movimientos??{};
   bloque(card,c.store+'/gastos','Gastos de caja',m.gastos,'money',open);
   bloque(card,c.store+'/entradas','Entradas de efectivo',m.entradas,'money',open);
   bloque(card,c.store+'/traspasos','Traspasos de efectivo',m.traspasos,'transfer',open);
  }
  if(modo==='actividad'&&data.bodegas.length){
   add(host,'h3','Mercadería de hoy');
   add(host,'p','Entradas de mercadería y movimientos de traspaso. No se suman al efectivo.','hint');
   const grid=add(host,'div','','owner-activity-grid');
   for(const b of data.bodegas){
    const card=add(grid,'article','','owner-activity-card');
    add(card,'h4',b.branch==='arica'?'Bodega · Regimiento Arica':data.compartida?'Bodega compartida · La Serena':'Bodega Uki · La Serena');
    bloque(card,'bodega/'+b.branch+'/entradas','Entradas de mercadería',b.entradas,'stock',open);
    bloque(card,'bodega/'+b.branch+'/traspasos','Traspasos de mercadería',b.traspasos,'stock',open);
   }
  }
 }
 async function consultar(modo,{manual=false}={}){
  const sesion=getSession();if(!sesion||!esVisible(modo))return;
  if(pendiente===modo&&!manual)return;
  pendiente=modo;const id=++seq;
  const valida=()=>id===seq&&sesion===getSession()&&esVisible(modo);
  const label=$(status[modo]);
  if(!estado[modo]||manual)label.textContent='Consultando los registros…';
  try{
   const data=await api('actividad_locales_duenos',{vista:modo});
   if(!valida())return;
   if(data.soloLectura!==true||!fecha(data.dia)||!Array.isArray(data.cajas)||!Array.isArray(data.bodegas))
    throw Error('Datos no verificables');
   const firma=JSON.stringify([data.dia,data.compartida,data.cajas,data.bodegas]);
   if(firma!==estado[modo]){render(modo,data);estado[modo]=firma;}
   label.textContent='Movimientos del '+fecha(data.dia)+(hora(data.consultado)?' · Consultado '+hora(data.consultado):'')+'.';
  }catch{
   if(valida())label.textContent=estado[modo]?'No se actualizó. Se mantiene la última consulta.':'No se pudieron consultar los registros. Vuelve a intentar.';
  }finally{if(id===seq)pendiente=null;}
 }
 function limpiar(){
  ++seq;pendiente=null;
  for(const modo of Object.keys(pane)){
   estado[modo]=null;$(pane[modo]).replaceChildren();$(status[modo]).textContent='';
  }
 }
 return {consultar,limpiar};
}
