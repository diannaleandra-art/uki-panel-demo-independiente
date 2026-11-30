const LOCAL_NAMES={
 'uki:arica':'Uki · Regimiento Arica',
 'uki:serena':'Uki · La Serena',
 'romo:serena':'Romo · La Serena'
};
const timezone='America/Santiago';
const full=new Intl.DateTimeFormat('es-CL',{timeZone:timezone,day:'2-digit',month:'short',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
const hour=new Intl.DateTimeFormat('es-CL',{timeZone:timezone,hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
const number=new Intl.NumberFormat('es-CL',{maximumFractionDigits:3});
const formatted=(d,fmt=full)=>Number.isFinite(Date.parse(d))?fmt.format(new Date(d)):'';
const pretty=s=>/^\d{4}-\d{2}-\d{2}$/.test(s||'')?s.split('-').reverse().join('/'):'';
const quantity=(qty,unit)=>qty!=null&&Number.isFinite(Number(qty))?number.format(qty)+(unit?' '+unit:' · unidad no registrada'):'Cantidad no verificable';

export function crearVistaOperacion({$,api,getSession,today,isTodayView=()=>true,getClosures=()=>({}),onManualToday=()=>{},doc=document}){
 let hoySeq=0,receiptsSeq=0,timer,last=null;
 const add=(parent,tag,msg,cls='')=>{
  const el=doc.createElement(tag);el.textContent=msg;if(cls)el.className=cls;parent.append(el);return el;
 };
 const label=(store)=>LOCAL_NAMES[store]||'Local';
 const stockText=(row,day)=>{
  if(!row||row.fuente!=='consulta')return 'Inventario no disponible';
  if(row.dia_revision===day&&formatted(row.revision,hour))return 'Inventario de hoy registrado · '+formatted(row.revision,hour);
  return row.dia_revision&&pretty(row.dia_revision)?'Último inventario del '+pretty(row.dia_revision):'Sin inventario registrado';
 };
 function renderHoy(data){
  const host=$('ownerOpsStores');
  host.replaceChildren();
  const closures=getClosures(data.dia);
  const local=(parent,key)=>{
   const status=data.locales.find(x=>x.store===key),n=closures[key];
   const row=add(parent,'div','','owner-ops-line');
   add(row,'strong',label(key));
   add(row,'small',n==null?'Cierre de hoy sin verificar':n===0?'Sin cierre confirmado hoy':n===1?'Cierre de hoy confirmado':n+' cierres de hoy confirmados');
   const t=formatted(status?.reportado);
   add(row,'small',status?.fuente!=='consulta'?'Envío de pedidos no disponible':t?'Último envío para inventario · '+t:'Sin envíos para el reporte de inventario');
  };
  const arica=add(host,'article','','card'),serena=add(host,'article','','card');
  add(arica,'h3','Regimiento Arica');local(arica,'uki:arica');
  add(arica,'p',stockText(data.bodegas.find(x=>x.branch==='arica'),data.dia),'owner-ops-stock');
  add(serena,'h3','La Serena');local(serena,'uki:serena');local(serena,'romo:serena');
  add(serena,'p',(data.compartida?'Bodega compartida · ':'Bodega Uki · ')+stockText(data.bodegas.find(x=>x.branch==='serena'),data.dia),'owner-ops-stock');
  if(!data.compartida)add(serena,'p','El inventario de Romo se consulta en Locales.','hint');
 }
 async function cargarHoy({manual=false}={}){
  const activa=getSession();if(!activa||!isTodayView())return;
  const seq=++hoySeq,valid=()=>seq===hoySeq&&activa===getSession()&&isTodayView();
  const btn=$('ownerOpsReload'),status=$('ownerOpsStatus');
  btn.disabled=true;if(!last||manual)status.textContent='Consultando los locales…';
  try{
   const data=await api('hoy_operacion');
   if(!valid())return;
   if(!Array.isArray(data.locales)||!Array.isArray(data.bodegas)||!pretty(data.dia))throw Error('Vista no disponible');
   last=data;
   $('ownerOpsDate').textContent=pretty(data.dia);
   renderHoy(data);
   status.textContent='Consultado a las '+formatted(data.consultado,hour)+'.';
  }catch{
   if(!valid())return;
   status.textContent=last?'No se actualizó. Sigues viendo la consulta de las '+formatted(last.consultado,hour)+'.':'No se pudo consultar la actividad. Vuelve a intentar.';
  }finally{if(seq===hoySeq)btn.disabled=false;}
 }
 function cerrarHoy(){
  clearInterval(timer);++hoySeq;$('ownerOpsReload').disabled=false;
 }
 function abrirHoy(){
  cerrarHoy();
  void cargarHoy();
  timer=setInterval(()=>{
   if(doc.visibilityState!=='hidden'&&isTodayView()&&!$('ownerOpsReload').disabled)void cargarHoy();
  },30000);
 }
 async function cargarRecepciones(){
  const activa=getSession();if(!activa)return;
  const seq=++receiptsSeq,valid=()=>seq===receiptsSeq&&activa===getSession();
  const entries=$('ownerReceiptRows'),invoices=$('ownerReceiptInvoices'),status=$('ownerReceiptsStatus');
  const btn=$('ownerReceiptReload'),selector=$('ownerReceiptBranch'),bodega=selector.value,desde=$('ownerReceiptFrom').value,hasta=$('ownerReceiptTo').value;
  entries.replaceChildren();invoices.replaceChildren();
  btn.disabled=true;status.textContent='Consultando los registros del equipo…';
  try{
   const data=await api('recepciones_equipo',{bodega,desde,hasta});
   if(!valid())return;
   if(data.bodega!==bodega||!data.entradas||!data.facturas)throw Error('No se pudo verificar la respuesta de esta bodega.');
   selector.options[0].textContent=data.compartida?'La Serena · Bodega compartida':'Uki · La Serena';
   status.textContent='Registros del '+pretty(desde)+' al '+pretty(hasta)+'.';
   const {entradas,facturas}=data;
   if(!entradas.disponible)add(entries,'p','No se pudieron consultar las entradas.','hint');
   else if(!entradas.filas.length)add(entries,'p','No hay entradas guardadas en estas fechas.','hint');
   for(const e of entradas.filas){
    const row=add(entries,'div','','owner-ops-line');
    add(row,'strong',(e.nombre||'Insumo')+' · '+quantity(e.cantidad,e.unidad));
    add(row,'small',[formatted(e.fecha),e.responsable||'Responsable sin registrar'].filter(Boolean).join(' · '));
   }
   if(entradas.limitado)add(entries,'p','Se muestran las últimas 200 entradas. Acota las fechas para consultar otras.','hint');
   if(!facturas.disponible)add(invoices,'p','No se pudieron consultar las recepciones por folio.','hint');
   else if(!facturas.filas.length)add(invoices,'p','No hay recepciones con folio en estas fechas.','hint');
   for(const f of facturas.filas){
    const box=add(invoices,'details','','line');
    add(box,'summary','Folio '+f.folio+' · '+f.rut_emisor+' · Documento '+f.tipo_doc);
    add(box,'p',[formatted(f.ultima),f.responsable&&'Última recepción por '+f.responsable].filter(Boolean).join(' · '),'hint');
    for(const a of f.articulos){
     const line=add(box,'div','','owner-ops-line');
     add(line,'strong',a.nombre);
     add(line,'small','Facturado '+quantity(a.facturado,a.unidad)+' · Recibido '+quantity(a.recibido,a.unidad)+' · Por recibir '+quantity(a.pendiente,a.unidad));
    }
   }
   if(facturas.limitado)add(invoices,'p','Se muestran los últimos 50 folios. Acota las fechas para consultar otros.','hint');
  }catch(error){if(valid())status.textContent=error.message||'No se pudieron consultar las entradas.';}
  finally{if(seq===receiptsSeq)btn.disabled=false;}
 }
 function abrirRecepciones(){
  if(!$('ownerReceiptFrom').value)$('ownerReceiptFrom').value=today();
  if(!$('ownerReceiptTo').value)$('ownerReceiptTo').value=today();
  return cargarRecepciones();
 }
 function limpiar(){
  cerrarHoy();++receiptsSeq;last=null;
  ['ownerOpsDate','ownerOpsStatus','ownerOpsStores','ownerReceiptsStatus','ownerReceiptRows','ownerReceiptInvoices'].forEach(id=>$(id).replaceChildren());
  $('ownerReceiptReload').disabled=false;
 }
 $('ownerOpsReload').onclick=()=>{onManualToday();return cargarHoy({manual:true});};
 $('ownerReceiptReload').onclick=cargarRecepciones;
 $('ownerReceiptBranch').onchange=cargarRecepciones;
 for(const id of ['ownerReceiptFrom','ownerReceiptTo'])$(id).onchange=()=>{
  // Invalidar la búsqueda anterior para no mostrar resultados bajo otras fechas.
  ++receiptsSeq;$('ownerReceiptRows').replaceChildren();$('ownerReceiptInvoices').replaceChildren();
  $('ownerReceiptReload').disabled=false;$('ownerReceiptsStatus').textContent='Pulsa Consultar entradas para aplicar las fechas.';
 };
 return {abrirHoy,cerrarHoy,abrirRecepciones,limpiar,mostrarCierres:()=>{if(last&&getSession()&&isTodayView())renderHoy(last);}};
}
