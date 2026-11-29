(function(){
 'use strict';
 if(location.origin!=='https://romos-sushi-panel.vercel.app')return;
 const origin='https://diannaleandra-art.github.io',datos=window.LaSerenaPedidosDatos;
 const el=id=>document.getElementById(id);
 const host=el('laSerenaUkiFrame'),dialog=el('laSerenaUkiVista');
 const api=()=>window.RomoBandejaLaSerena;
 const vista=()=>window.LaSerenaUkiVista;
 if(!host||!dialog||!datos)return;
 const label={uki:'Uki La Serena',romo:'Romo La Serena'};
 const status={confirmar:'Por confirmar',cobrar:'Por cobrar',entregar:'Pagado · por entregar',
  entregado:'Entregado',cancelado:'Cancelado',rechazado:'Rechazado'};
 const time=new Intl.DateTimeFormat('es-CL',{hour:'2-digit',minute:'2-digit',timeZone:'America/Santiago'});
 const pesos=new Intl.NumberFormat('es-CL',{style:'currency',currency:'CLP'});
 let scope='',marca='',active=false,revision=0,reading=false,req='',timer,review='',reviewTimer;
 let cache={},ultimoContenedor=null,ultimaClave='';
 function estadoInicial(state='actualizando'){return {state,rows:[],cartasOk:false};}
 function q(){return api()?.consulta?.();}
 function config(){const c=q();return c&&datos.diaValido(c.dia)?c:null;}
 function item(tag,txt,css){
  const x=document.createElement(tag);if(css)x.className=css;x.textContent=txt;return x;
 }
 function set(brand,data){
  if(data?.state==='ok'&&Array.isArray(data.rows)){
   const unique=new Map();
   for(const raw of data.rows){
    const row=datos.validar(raw);
    // Defensa en ambos extremos: ningún pendiente viejo entra en el día elegido.
    if(row&&datos.fecha(row.ts)===scope)unique.set(row.tipo+'|'+row.id,row);
   }
   cache[brand]={state:'ok',rows:[...unique.values()],cartasOk:data.cartasOk===true};
  }else if(cache[brand]?.state!=='ok'||data?.state!=='actualizando'){
   cache[brand]=estadoInicial(['conectar','actualizando'].includes(data?.state)?data.state:'error');
  }
 }
 function coincide(r,c){
  const x=String(c.buscar||'').trim().toLowerCase().replace(/^#/,'');
  if(x&&![r.folio,r.codigo,r.cliente,r.tipo==='pedido'?r.id:''].some(s=>s.toLowerCase().includes(x)))return false;
  if(c.filtro==='todos')return true;
  if(c.filtro==='por-confirmar')return r.estado==='confirmar';
  if(c.filtro==='sin-pago')return r.estado==='cobrar';
  if(c.filtro==='pagados')return ['entregar','entregado'].includes(r.estado)&&!r.sinCobro;
  if(c.filtro==='pendientes')return ['cobrar','entregar'].includes(r.estado);
  if(c.filtro==='entregados')return r.estado==='entregado';
  if(c.filtro==='cancelados')return r.estado==='cancelado';
  if(c.filtro==='rechazados')return r.estado==='rechazado';
  if(c.filtro==='mesas')return r.modalidad==='Consumo en local'&&r.tipo==='pedido';
  return false;
 }
 function abrirUki(data){
  if(!active||cache.uki?.state!=='ok'||!vista()?.mostrar(true))return;
  const id=crypto.randomUUID();review=id;
  clearTimeout(reviewTimer);
  host.contentWindow?.postMessage({...data,request:id},origin);
  reviewTimer=setTimeout(()=>{
   if(review===id){review='';vista()?.aviso('No se abrió el pedido de Uki. Revisa la conexión y vuelve a intentarlo.');}
  },9000);
 }
 function tarjeta(r,brand){
  const clase=r.estado==='cancelado'||r.estado==='rechazado'?'uki-pedido-cancelado':
   r.estado==='entregado'?'uki-pedido-entregado':r.estado==='entregar'?'uki-pedido-pagado':'uki-pedido-cobrar';
  const card=item('article','','card order-card ls-tarjeta '+clase);
  card.dataset.lsInsertado=brand;card.dataset.lsTs=r.ts;card.dataset.lsTipo=r.estado;
  card.append(item('span',label[brand],'ls-marca ls-marca-'+brand));
  const cabecera=item('div','','order-head'),left=item('div','','ls-tarjeta-datos'),right=item('div','','order-right');
  const referencia=r.tipo==='pedido'?[r.codigo&&'Carta #'+r.codigo,'Turno #'+r.folio].filter(Boolean).join(' · '):
   (r.tipo==='carta'?'Carta':'WhatsApp')+(r.folio?' #'+r.folio:'');
  left.append(item('b',referencia+(r.cliente?' · '+r.cliente:'')));
  left.append(item('span',[r.ts?time.format(r.ts):'',r.modalidad].filter(Boolean).join(' · '),'muted'));
  if(r.total!==null)right.append(item('strong',pesos.format(r.total)));
  right.append(item('small',r.entregadoSinPago?'Entregado · por cobrar':
   r.sinCobro&&r.estado==='entregar'?'Por entregar · sin cobro':status[r.estado],'uki-estado-badge'));
  cabecera.append(left,right);card.append(cabecera);
  if(r.estado==='rechazado')return card;
  const action=item('button',r.reservado?'En revisión o en espera':
   r.tipo==='pedido'?'Ver detalle':'Aceptar y revisar','sm '+(r.tipo==='pedido'?'':'ok'));
  action.type='button';action.disabled=r.reservado;
  action.setAttribute('aria-label',action.textContent+' '+label[brand]+' '+referencia);
  action.addEventListener('click',async()=>{
   if(brand==='uki'){abrirUki({type:'ls-v2:revisar',id:r.id,tipo:r.tipo});return;}
   action.disabled=true;
   try{
    if(await api()?.abrir(r.id,r.tipo)!==true&&el('lsResumenPedidos'))
     el('lsResumenPedidos').textContent='No se abrió el pedido de Romo. Actualiza y vuelve a intentarlo.';
   }catch{
    if(el('lsResumenPedidos'))el('lsResumenPedidos').textContent='No se abrió el pedido de Romo. Actualiza y vuelve a intentarlo.';
   }finally{if(action.isConnected)action.disabled=false;}
  });
  card.append(action);return card;
 }
 function resumen(c){
  if(!c)return 'Para ver el historial de Uki, elige una fecha.';
  let texto=c.hoy?'Pedidos de hoy':'Pedidos del '+scope;
  const porConfirmar=['romo','uki'].map(x=>[x,(cache[x]?.rows||[]).filter(r=>r.estado==='confirmar').length])
   .filter(([x,n])=>n>0&&(!marca||x===marca));
  if(porConfirmar.length)texto+=' · Por confirmar: '+porConfirmar.map(([x,n])=>n+' '+label[x]).join(' · ');
  if(cache.uki?.state==='conectar')texto+=' · Uki sin conectar';
  if(cache.uki?.state==='error')texto+=' · No se pudo leer Uki';
  if(cache.uki?.state==='actualizando')texto+=' · Consultando Uki…';
  if(cache.uki?.state==='ok'&&!cache.uki.cartasOk)texto+=' · La carta de Uki no respondió';
  return texto;
 }
 function dibujar(){
  if(!active)return;
  const list=el('lsPedidosUnicos'),ctl=el('lsMarcaPedido'),txt=el('lsResumenPedidos'),con=el('lsConectarUki');
  if(!list||!ctl||!txt||!con)return;
  const c=config(),op=q();
  ctl.value=marca;
  const t=resumen(c);if(txt.textContent!==t)txt.textContent=t;
  con.hidden=!c||cache.uki?.state==='ok';
  const nuevo=el('lsNuevoUki');if(nuevo)nuevo.disabled=cache.uki?.state!=='ok';
  const key=JSON.stringify([cache,op,marca]);
  if(ultimoContenedor===list&&ultimaClave===key)return;
  ultimaClave=key;ultimoContenedor=list;
  for(const nodo of list.querySelectorAll('[data-ls-insertado]'))nodo.remove();
  const nativas=[...list.querySelectorAll('[data-ls-romo-pedido]')];
  for(const card of nativas)card.classList.toggle('ls-oculto',marca==='uki');
  if(c){
   const nuevos=['romo','uki'].flatMap(brand=>(marca&&marca!==brand?[]:(cache[brand]?.rows||[])
    .filter(r=>!(brand==='romo'&&r.tipo==='pedido')&&coincide(r,c)).map(r=>({r,brand}))));
   nuevos.sort((a,b)=>(b.r.estado==='confirmar')-(a.r.estado==='confirmar')||b.r.ts-a.r.ts);
   for(const {r,brand} of nuevos){
    const antes=r.estado==='confirmar'?nativas[0]:nativas.find(n=>Number(n.dataset.lsTs)<r.ts);
    list.insertBefore(tarjeta(r,brand),antes||null);
   }
  }
  const empty=el('lsPedidosVacio');
  if(empty)empty.hidden=!c||!list.children.length&&cache.uki?.state!=='ok'||
   [...list.children].some(x=>!x.classList.contains('ls-oculto')&&x.style.display!=='none'&&!x.hidden);
 }
 function pedirUki(){
  if(!active||!scope||!vista()?.preparar())return;
  const id=crypto.randomUUID();req=id;clearTimeout(timer);
  timer=setTimeout(()=>{if(req===id){req='';set('uki',{state:'error'});dibujar();}},18000);
  host.contentWindow?.postMessage({type:'ls-v3:leer',request:id,dia:scope},origin);
 }
 async function actualizar(force=false){
  if(!active||!scope||reading&&!force)return;
  const fecha=scope,ver=++revision;
  reading=true;pedirUki();
  try{
   const r=await api()?.leer(fecha);
   if(active&&ver===revision&&fecha===scope)set('romo',r);
  }catch{
   if(active&&ver===revision)set('romo',{state:'error'});
  }finally{if(ver===revision){reading=false;dibujar();}}
 }
 function montar(){
  const now=api()?.visible?.()===true&&!!el('lsPedidosUnicos');
  const launch=el('laSerenaUkiAbrir');if(launch)launch.hidden=now;
  if(!now){
   if(active){active=false;scope='';cache={};++revision;reading=false;req='';review='';clearTimeout(timer);clearTimeout(reviewTimer);}
   return;
  }
  const next=config()?.dia||'',reload=!active||scope!==next;
  active=true;
  if(reload){
   scope=next;cache={uki:estadoInicial(),romo:estadoInicial()};req='';clearTimeout(timer);
   ++revision;reading=false;void actualizar(true);
  }
  dibujar();
 }
 document.addEventListener('click',e=>{
  if(!active)return;
  const id=e.target.closest?.('button')?.id;
  if(id==='lsConectarUki')vista()?.mostrar(true);
  if(id==='lsActualizarPedidos')void actualizar(true);
  if(id==='lsNuevoUki')abrirUki({type:'ls-v2:nuevo'});
  if(id==='lsNuevoRomo'&&api()?.nuevo()!==true&&el('lsResumenPedidos'))
   el('lsResumenPedidos').textContent='No se abrió Nuevo pedido de Romo. Verifica que la sesión esté conectada.';
 });
 document.addEventListener('change',e=>{
  if(active&&e.target.id==='lsMarcaPedido'){marca=e.target.value;dibujar();}
 });
 document.addEventListener('input',e=>{if(active&&e.target.id==='romoBuscarPedidoQA')dibujar();});
 host.addEventListener('load',pedirUki);
 dialog.addEventListener('close',()=>void actualizar(true));
 window.addEventListener('ls-romo-vista',montar);
 window.addEventListener('message',e=>{
  if(!active||e.origin!==origin||e.source!==host.contentWindow||!e.data)return;
  if(e.data.type==='ls-v3:estado'&&req&&e.data.request===req){
   req='';clearTimeout(timer);set('uki',e.data);dibujar();
  }
  if(e.data.type==='ls-v2:revisado'&&review&&e.data.request===review){
   review='';clearTimeout(reviewTimer);
   if(e.data.ok!==true)vista()?.aviso('Revisa el aviso en la ficha de Uki.');
  }
 });
 setInterval(()=>{
  if(!active||document.visibilityState!=='visible')return;
  if(config()?.dia!==scope)montar();else void actualizar();
 },20000);
 montar();
})();
