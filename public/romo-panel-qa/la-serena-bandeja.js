(function(){
 'use strict';
 if(location.origin!=='https://romos-sushi-panel.vercel.app')return;
 const origin='https://diannaleandra-art.github.io',datos=window.LaSerenaPedidosDatos;
 const el=id=>document.getElementById(id);
 const root=el('lsBandejaPedidos'),host=el('laSerenaUkiFrame'),rowsBox=el('lsBandejaFilas');
 const refresh=el('lsBandejaActualizar'),connect=el('lsBandejaConectarUki'),note=el('lsBandejaNota');
 const fecha=el('lsBandejaFecha'),filtro=el('lsBandejaFiltro'),marca=el('lsBandejaMarca');
 const buscar=el('lsBandejaBuscar'),mas=el('lsBandejaMas'),nuevoU=el('lsBandejaNuevoUki'),nuevoR=el('lsBandejaNuevoRomo');
 if(!root||!host||!rowsBox||!refresh||!connect||!note||!datos||!fecha||!filtro||!marca||!buscar||!mas||!nuevoU||!nuevoR)return;
 const media=new Set(['ok','conectar','actualizando','error']);
 const label={romo:'Romo La Serena',uki:'Uki La Serena'};
 const estados={confirmar:'Por confirmar',cobrar:'Por cobrar',entregar:'Pagado · por entregar',
  entregado:'Entregado',cancelado:'Cancelado',rechazado:'Rechazado'};
 const initial=(state='actualizando')=>({state,rows:[],cartasOk:false});
 const states={romo:initial(),uki:initial('conectar')};
 const time=new Intl.DateTimeFormat('es-CL',{hour:'2-digit',minute:'2-digit',timeZone:'America/Santiago'});
 let readID='',reviewID='',reviewTimer=0,readTimer=0,last='',active=false,working=0,version=0,limite=25;
 const token=()=>crypto.randomUUID();
 const caja=()=>window.RomoBandejaLaSerena;
 const vistaUki=()=>window.LaSerenaUkiVista;
 const fechaElegida=()=>datos.diaValido(fecha.value)?fecha.value:'';
 function set(brand,value){
  if(!media.has(value?.state))return;
  if(value.state==='actualizando'&&states[brand].state==='ok')return;
  if(value.state!=='ok'){states[brand]=initial(value.state);return;}
  if(!Array.isArray(value.rows)){states[brand]=initial('error');return;}
  const unique=new Map();
  for(const item of value.rows){
   const r=datos.validar(item);
   if(r)unique.set(r.tipo+'|'+r.id,{...r,brand});
  }
  states[brand]={state:'ok',rows:[...unique.values()],cartasOk:value.cartasOk===true};
 }
 function status(brand,s){
  if(s.state==='ok')return label[brand]+' · '+s.rows.length+(s.cartasOk?'':' · carta sin lectura');
  if(s.state==='conectar')return label[brand]+' · falta conectar';
  if(s.state==='error')return label[brand]+' · sin lectura';
  return label[brand]+' · actualizando';
 }
 function item(tag,text,cls){
  const n=document.createElement(tag);if(cls)n.className=cls;
  n.textContent=text;return n;
 }
 function draw(){
  if(!active)return;
  const signature=JSON.stringify([states,filtro.value,marca.value,buscar.value,limite]);
  if(signature===last)return;
  last=signature;
  el('lsBandejaEstado').textContent=status('romo',states.romo)+'  |  '+status('uki',states.uki);
  connect.hidden=states.uki.state==='ok';
  nuevoU.disabled=states.uki.state!=='ok';
  nuevoR.disabled=states.romo.state!=='ok';
  const needle=buscar.value.trim().toLowerCase().replace(/^#/,'');
  const records=[...states.romo.rows,...states.uki.rows].filter(r=>
   (!marca.value||r.brand===marca.value)&&(!filtro.value||r.estado===filtro.value)&&
   (!needle||[r.folio,r.codigo,r.tipo==='pedido'?r.id:''].some(x=>x.toLowerCase().includes(needle))))
   .sort((a,b)=>{
    const priA=a.estado==='confirmar'?0:1,priB=b.estado==='confirmar'?0:1;
    return priA-priB||(priA===0?a.ts-b.ts:b.ts-a.ts)||a.brand.localeCompare(b.brand)||a.id.localeCompare(b.id);
   });
  const focused=document.activeElement?.dataset?.lsPedido;
  rowsBox.replaceChildren();mas.hidden=records.length<=limite;
  if(!records.length){
   const complete=states.romo.state==='ok'&&states.uki.state==='ok'&&states.romo.cartasOk&&states.uki.cartasOk;
   rowsBox.append(item('li',complete?'No hay pedidos con estos filtros.':'Hay una conexión pendiente. La lista puede estar incompleta.','muted'));
   return;
  }
  for(const row of records.slice(0,limite)){
   const id=row.brand+'|'+row.tipo+'|'+row.id;
   const li=item('li','','ls-bandeja-fila');
   const fields=item('div','','ls-bandeja-datos');
   const ref=row.tipo==='pedido'?'Pedido #'+row.folio+(row.codigo?' · Carta #'+row.codigo:''):
    (row.tipo==='carta'?'Carta':'WhatsApp')+(row.folio?' #'+row.folio:'');
   const hora=row.ts?(datos.fecha(row.ts)!==datos.fecha(Date.now())?datos.fecha(row.ts)+' · ':'')+time.format(row.ts):'';
   fields.append(item('strong',label[row.brand],'ls-marca ls-marca-'+row.brand),
    item('span',ref+(hora?' · '+hora:'')),
    item('b',row.entregadoSinPago?'Entregado · por cobrar':row.sinCobro&&row.estado==='entregar'?'Por entregar · sin cobro':estados[row.estado],'ls-estado-pedido'));
   li.append(fields);rowsBox.append(li);
   if(row.estado==='rechazado')continue;
   const b=item('button',row.reservado?'En revisión o en espera':row.tipo==='pedido'?'Ver pedido':'Revisar y aceptar','sm');
   b.type='button';b.disabled=row.reservado;b.dataset.lsPedido=id;
   b.addEventListener('click',()=>void open(row,b));
   li.append(b);
   if(focused===id&&!el('laSerenaUkiVista')?.open)b.focus();
  }
 }
 function enviarAccion(data){
  if(!active||states.uki.state!=='ok'||!vistaUki()?.mostrar(true))return;
  const id=token();reviewID=id;
  clearTimeout(reviewTimer);
  host.contentWindow?.postMessage({...data,request:id},origin);
  reviewTimer=setTimeout(()=>{
   if(reviewID===id){reviewID='';vistaUki()?.aviso('No se confirmó la apertura. Revisa la conexión de Uki.');}
  },7000);
 }
 async function open(row,button){
  if(!active||button.disabled)return;
  note.textContent='';
  if(row.brand==='uki'){enviarAccion({type:'ls-v2:revisar',id:row.id,tipo:row.tipo});return;}
  button.disabled=true;
  try{if(await caja()?.abrir(row.id,row.tipo)!==true)note.textContent='No se abrió el registro. Revisa la sesión de Romo o actualiza.';}
  catch{note.textContent='No se pudo abrir el pedido de Romo. Actualiza y vuelve a intentar.';}
  finally{if(button.isConnected)button.disabled=false;}
 }
 function pedirUki(){
  if(!active||!vistaUki()?.preparar())return;
  const id=token();readID=id;
  clearTimeout(readTimer);
  readTimer=setTimeout(()=>{
   if(readID===id){readID='';set('uki',{state:'error'});draw();}
  },18000);
  host.contentWindow?.postMessage({type:'ls-v2:leer',request:id,dia:fechaElegida()},origin);
 }
 async function actualizar(forzar=false){
  if(!active||!forzar&&working===version)return;
  const run=++version;
  working=run;refresh.disabled=true;
  pedirUki();
  try{
   const result=await caja()?.leer(fechaElegida());
   if(active&&run===version)set('romo',result||{state:'conectar'});
  }catch{if(active&&run===version)set('romo',{state:'error'});}
  finally{if(run===version){working=0;refresh.disabled=false;draw();}}
 }
 function montar(){
  const now=caja()?.visible()===true;
  if(active===now)return;
  active=now;root.hidden=!now;
  if(now){
   states.romo=initial();states.uki=initial('conectar');
   last='';limite=25;note.textContent='';draw();
   void actualizar(true);
  }else{
   ++version;working=0;readID='';reviewID='';clearTimeout(readTimer);clearTimeout(reviewTimer);
   rowsBox.replaceChildren();
  }
 }
 host.addEventListener('load',pedirUki);
 connect.addEventListener('click',()=>vistaUki()?.mostrar(true));
 refresh.addEventListener('click',()=>void actualizar(true));
 const filtros=()=>{limite=25;draw();};
 filtro.addEventListener('change',filtros);marca.addEventListener('change',filtros);buscar.addEventListener('input',filtros);
 function cambiarDia(){
  states.romo=initial();states.uki=initial();limite=25;draw();void actualizar(true);
 }
 fecha.addEventListener('change',cambiarDia);
 el('lsBandejaHoy')?.addEventListener('click',()=>{fecha.value='';cambiarDia();});
 mas.addEventListener('click',()=>{limite+=25;draw();});
 nuevoR.addEventListener('click',()=>{if(active&&caja()?.nuevo()!==true)note.textContent='Conecta la sesión operativa de Romo antes de ingresar el pedido.';});
 nuevoU.addEventListener('click',()=>enviarAccion({type:'ls-v2:nuevo'}));
 el('laSerenaUkiVista')?.addEventListener('close',()=>void actualizar(true));
 window.addEventListener('ls-romo-vista',montar);
 window.addEventListener('message',e=>{
  if(!active||e.origin!==origin||e.source!==host.contentWindow||!e.data)return;
  const {type,request}=e.data;
  if(type==='ls-v2:estado'&&request&&request===readID){readID='';clearTimeout(readTimer);set('uki',e.data);draw();}
  if(type==='ls-v2:revisado'&&request&&request===reviewID){
   reviewID='';clearTimeout(reviewTimer);
   if(e.data.ok!==true)vistaUki()?.aviso('No se abrió el registro. Revisa el aviso del panel de Uki.');
  }
 });
 setInterval(()=>{if(active&&document.visibilityState==='visible')void actualizar();},20000);
 montar();
})();
