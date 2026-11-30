const LOCAL_NAMES={
 'uki:arica':'Uki · Regimiento Arica',
 'uki:serena':'Uki · La Serena',
 'romo:serena':'Romo · La Serena'
};
const timezone='America/Santiago';
const full=new Intl.DateTimeFormat('es-CL',{timeZone:timezone,day:'2-digit',month:'short',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
const hour=new Intl.DateTimeFormat('es-CL',{timeZone:timezone,hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
const number=new Intl.NumberFormat('es-CL',{maximumFractionDigits:3});
const pesos=new Intl.NumberFormat('es-CL',{style:'currency',currency:'CLP',maximumFractionDigits:0});
const formatted=(d,fmt=full)=>Number.isFinite(Date.parse(d))?fmt.format(new Date(d)):'';
const pretty=s=>/^\d{4}-\d{2}-\d{2}$/.test(s||'')?s.split('-').reverse().join('/'):'';
const quantity=(qty,unit)=>qty!=null&&Number.isFinite(Number(qty))?number.format(qty)+(unit?' '+unit:' · unidad no registrada'):'Cantidad no verificable';

export function crearVistaOperacion({$,api,getSession,today,isTodayView=()=>true,getClosures=()=>({}),onManualToday=()=>{},onConsultarHoy=()=>{},doc=document,confirmar=message=>globalThis.confirm(message)}){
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
   const r=status?.resumen;
   if(r&&formatted(r.confirmado)&&pretty(r.fecha)){
    if(r.fecha!==data.dia)add(row,'small','Datos del día operativo '+pretty(r.fecha),'owner-ops-previous');
    const metrics=add(row,'dl','','owner-ops-metrics');
    for(const [name,value] of [['En curso',number.format(r.en_curso)],['Por cobrar',number.format(r.por_cobrar)],['Cobrado',pesos.format(r.cobrado)]]){
     const item=add(metrics,'div','');
     add(item,'dt',name);add(item,'dd',value);
    }
    add(row,'small','Último registro confirmado · '+formatted(r.confirmado));
   }else{
    const msg={sin_activar:'Resumen de caja sin activar',sin_datos:'El local todavía no ha enviado un resumen',no_disponible:'No se pudo consultar el resumen de caja'};
    add(row,'small',msg[status?.actividad]||'Sin resumen de caja confirmado');
   }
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
  onConsultarHoy({manual});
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
 function comprasParaRecepcion(box,f,bodega,valid){
  const panel=add(box,'div','','owner-receipt-purchase');
  const btn=add(panel,'button','Ver compra y pago','soft');btn.type='button';
  const body=add(panel,'div','');body.hidden=true;
  const key={bodega,rut_emisor:f.rut_emisor,tipo_doc:f.tipo_doc,folio:f.folio};
  let busy=false;
  const pago=p=>({pagado:'Pagada',pendiente:'Por pagar',anulado:'Anulada'})[p.estado]||'Pago sin verificar';
  const description=p=>[p.proveedor||'Proveedor sin nombre',pretty(p.fecha),pesos.format(p.monto),p.negocio,p.local].filter(Boolean).join(' · ');
  async function cargar(action='consulta_compra_recepcion',compra=null){
   if(busy||!valid())return;
   busy=true;
   btn.textContent='Ocultar compra y pago';btn.disabled=true;body.hidden=false;
   body.replaceChildren();
   add(body,'p',compra?'Confirmando el vínculo…':'Buscando la compra…','hint').setAttribute('role','status');
   try{
    if(compra)await api(action,{...key,compra_id:compra.id,confirmado:true});
    if(!valid())return;
    const data=await api('consulta_compra_recepcion',key);
    if(!valid())return;
    body.replaceChildren();
    if(data.compra){
     const p=data.compra;
     add(body,'strong','Compra vinculada · '+pago(p));
     add(body,'p',description(p),'hint');
     const unlink=add(body,'button','Quitar vínculo','soft');unlink.type='button';
     unlink.onclick=()=>{if(valid()&&confirmar('¿Quitar el vínculo? La compra, el pago y la mercadería quedarán tal como están.'))return cargar('desvincular_compra_recepcion',p);};
    }else if(Array.isArray(data.candidatas)&&data.candidatas.length){
     add(body,'p','Revisa que el proveedor corresponda al RUT '+f.rut_emisor+' antes de vincular. Compartir folio no basta.','hint');
     for(const p of data.candidatas){
      const item=add(body,'div','','owner-ops-line');
      add(item,'strong',p.referencia||'Factura');
      add(item,'small',description(p)+' · '+pago(p));
      const link=add(item,'button','Vincular esta compra','soft');link.type='button';
      link.onclick=()=>{if(valid()&&confirmar('¿Vincular la recepción con '+(p.proveedor||'este proveedor')+' · '+(p.referencia||'esta factura')+'? No cambia el pago ni el inventario.'))return cargar('vincular_compra_recepcion',p);};
     }
     if(data.limitado)add(body,'p','Se muestran solo las 30 compras más recientes con ese folio.','hint');
    }else add(body,'p','No hay una factura con este folio disponible para vincular. Revisa Compras y facturas.','hint');
   }catch(error){
    if(!valid())return;
    body.replaceChildren();
    add(body,'p',error.message||'No se pudo consultar la compra.','hint').setAttribute('role','status');
    const retry=add(body,'button','Consultar de nuevo','soft');retry.type='button';retry.onclick=()=>cargar();
   }finally{busy=false;if(valid())btn.disabled=false;}
  }
  btn.onclick=()=>{
   if(!body.hidden){body.hidden=true;btn.textContent='Ver compra y pago';return;}
   return cargar();
  };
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
    comprasParaRecepcion(box,f,bodega,valid);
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
