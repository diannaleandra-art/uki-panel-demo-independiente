(function(){
 'use strict';
 if(location.origin!=='https://romos-sushi-panel.vercel.app')return;
 const origin='https://diannaleandra-art.github.io';
 const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[a-f0-9]{12}$/i;
 const el=id=>document.getElementById(id);
 const root=el('lsBandejaPedidos'),host=el('laSerenaUkiFrame'),rowsBox=el('lsBandejaFilas');
 const refresh=el('lsBandejaActualizar'),connect=el('lsBandejaConectarUki'),note=el('lsBandejaNota');
 if(!root||!host||!rowsBox||!refresh||!connect||!note)return;
 const media=new Set(['ok','conectar','actualizando','error']);
 const label={romo:'Romo',uki:'Uki'};
 const states={romo:{state:'actualizando',rows:[]},uki:{state:'conectar',rows:[]}};
 const time=new Intl.DateTimeFormat('es-CL',{hour:'2-digit',minute:'2-digit',timeZone:'America/Santiago'});
 let readID='',reviewID='',reviewTimer=0,last='',active=false,working=false;
 const token=()=>crypto.randomUUID();
 const caja=()=>window.RomoBandejaLaSerena;
 const vistaUki=()=>window.LaSerenaUkiVista;
 function validRows(value,brand){
  if(!Array.isArray(value)||value.length>100)return null;
  const unique=new Set(),out=[];
  for(const r of value){
   if(!r||!uuid.test(String(r.id||''))||unique.has(r.id))continue;
   unique.add(r.id);
   out.push({brand,id:String(r.id),folio:String(r.folio||'').slice(0,42),
    ts:Number.isFinite(r.ts)&&r.ts>0&&r.ts<8640000000000000?r.ts:0,reservado:r.reservado===true});
  }
  return out;
 }
 function set(brand,value){
  if(!media.has(value?.state))return;
  if(value.state==='actualizando'&&states[brand].state==='ok')return;
  const rows=value.state==='ok'?validRows(value.rows,brand):[];
  states[brand]=rows?{state:value.state,rows}:{state:'error',rows:[]};
 }
 function status(brand,s){
  if(s.state==='ok')return label[brand]+' · '+s.rows.length+' por aceptar';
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
  const signature=JSON.stringify(states);
  if(signature===last)return;
  last=signature;
  el('lsBandejaEstado').textContent=status('romo',states.romo)+'  |  '+status('uki',states.uki);
  connect.hidden=states.uki.state==='ok';
  const records=[...states.romo.rows,...states.uki.rows].sort((a,b)=>(a.ts||Infinity)-(b.ts||Infinity)||a.folio.localeCompare(b.folio));
  const focused=document.activeElement?.dataset?.lsPedido;
  rowsBox.replaceChildren();
  if(!records.length){
   const complete=states.romo.state==='ok'&&states.uki.state==='ok';
   rowsBox.append(item('p',complete?'No hay pedidos de carta esperando confirmación.':'Conecta ambas sucursales para ver la bandeja completa.','muted'));
   return;
  }
  for(const row of records){
   const id=row.brand+'|'+row.id;
   const li=item('li','','ls-bandeja-fila');
   const fields=item('div','','ls-bandeja-datos');
   fields.append(item('strong',label[row.brand], 'ls-marca ls-marca-'+row.brand),
    item('span',(row.folio?'Carta #'+row.folio:'Solicitud de carta')+(row.ts?' · '+time.format(row.ts):'')));
   const b=item('button',row.reservado?'En revisión':'Revisar y aceptar','sm');
   b.type='button';b.disabled=row.reservado;b.dataset.lsPedido=id;
   b.setAttribute('aria-label',(row.reservado?'En revisión: ':'Revisar y aceptar: ')+label[row.brand]+(row.folio?' carta '+row.folio:''));
   b.addEventListener('click',()=>void open(row,b));
   li.append(fields,b);rowsBox.append(li);
   if(focused===id&&!document.getElementById('laSerenaUkiVista')?.open)b.focus();
  }
 }
 async function open(row,button){
  if(!active||button.disabled)return;
  note.textContent='';
  if(row.brand==='romo'){
   button.disabled=true;
   try{if(await caja()?.abrir(row.id)!==true)note.textContent='No se abrió la solicitud. Revisa el aviso de Romo o actualiza la bandeja.';}
   catch{note.textContent='No se pudo abrir el pedido de Romo. Actualiza y vuelve a intentar.';}
   finally{if(button.isConnected)button.disabled=false;}
   return;
  }
  if(states.uki.state!=='ok'||!vistaUki()?.mostrar(true))return;
  const id=token();reviewID=id;
  clearTimeout(reviewTimer);
  host.contentWindow?.postMessage({type:'ls-v1:revisar',request:id,id:row.id},origin);
  reviewTimer=setTimeout(()=>{
   if(reviewID===id){
    reviewID='';vistaUki()?.aviso('No se confirmó la apertura. Revisa la sesión de Uki antes de aceptar.');
   }
  },7000);
 }
 function pedirUki(){
  if(!active||!vistaUki()?.preparar())return;
  readID=token();
  host.contentWindow?.postMessage({type:'ls-v1:leer',request:readID},origin);
 }
 async function actualizar(){
  if(!active||working)return;
  working=true;refresh.disabled=true;
  pedirUki();
  try{
   const result=await caja()?.leer();
   if(active)set('romo',result||{state:'conectar'});
  }catch{if(active)set('romo',{state:'error'});}
  finally{working=false;refresh.disabled=false;draw();}
 }
 function montar(){
  const now=caja()?.visible()===true;
  if(active===now)return;
  active=now;root.hidden=!now;
  if(now){
   // Una vista de otra sesión no vuelve a mostrar solicitudes antiguas.
   states.romo={state:'actualizando',rows:[]};
   states.uki={state:'conectar',rows:[]};
   last='';note.textContent='';draw();
   void actualizar();
  }else{readID='';reviewID='';clearTimeout(reviewTimer);rowsBox.replaceChildren();}
 }
 host.addEventListener('load',pedirUki);
 connect.addEventListener('click',()=>vistaUki()?.mostrar(true));
 refresh.addEventListener('click',()=>void actualizar());
 el('laSerenaUkiVista')?.addEventListener('close',()=>void actualizar());
 window.addEventListener('ls-romo-vista',montar);
 window.addEventListener('message',e=>{
  if(!active||e.origin!==origin||e.source!==host.contentWindow||!e.data)return;
  const {type,request}=e.data;
  if(type==='ls-v1:estado'&&request&&request===readID){readID='';set('uki',e.data);draw();}
  if(type==='ls-v1:revisado'&&request&&request===reviewID){
   reviewID='';clearTimeout(reviewTimer);
   if(e.data.ok!==true)vistaUki()?.aviso('No se abrió la solicitud. Revisa el aviso de Uki o actualiza la bandeja.');
  }
 });
 setInterval(()=>{if(active&&document.visibilityState==='visible')void actualizar();},20000);
 montar();
})();
