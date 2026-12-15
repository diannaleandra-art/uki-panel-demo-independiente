/* Consulta independiente del pedido: usa la ruta y el importe que devuelve la carta de la marca. */
(function(root){
'use strict';
const origins={arica:{lat:-29.9495625,lng:-71.269984375},serena:{lat:-29.9154375,lng:-71.2523125}};
// El panel del personal se abre en GitHub Pages; las rutas existen en Vercel.
const routePath=marca=>'https://uki-sushi-inventario.vercel.app/api/uki-tarifa-'+(marca==='romo'?'romo':'uki');
const cartaURL=marca=>marca==='romo'?'https://romos-sushi-serena.vercel.app/':'https://uki-sushi-pedidos.vercel.app/';
const permiteMarca=(branch,eleccion)=>branch==='serena'&&eleccion===true;
const limite=marca=>marca==='romo'?8:9;
function addressResults(data){return (data?.features||[]).flatMap(f=>{const p=f.properties||{},c=f.geometry?.coordinates;if(!Array.isArray(c)||!Number.isFinite(c[0])||!Number.isFinite(c[1])||p.countrycode?.toUpperCase()!=='CL'||c[1]<-30.3||c[1]>-29.5||c[0]<-71.7||c[0]>-70.8)return [];const street=[p.street||p.name,p.housenumber].filter(Boolean).join(' '),label=[street,p.locality||p.district,p.city].filter(Boolean).join(', ');return label?[{lat:c[1],lng:c[0],label,exact:!!p.housenumber}]:[]})}
function searchURL(address){const u=new URL('https://photon.komoot.io/api/');u.search=new URLSearchParams({q:address,lat:'-29.94',lon:'-71.27',bbox:'-71.7,-30.3,-70.8,-29.5',limit:'5'});return u.href}
function resultOf(body,marca='uki'){const max=limite(marca);if(body?.status==='outside'&&Number.isFinite(body.km)&&body.km>max)return {status:'outside',km:body.km};if(body?.status==='priced'&&Number.isFinite(body.km)&&body.km>=0&&body.km<=max&&Number.isSafeInteger(body.fee)&&body.fee>0&&body.fee<10000)return {status:'priced',km:body.km,fee:body.fee};return {status:'error'}}
if(typeof module==='object'&&module.exports){module.exports={addressResults,searchURL,routePath,resultOf,cartaURL,permiteMarca};return}
let leaflet;
function loadMap(){
 if(root.L)return Promise.resolve(root.L);
 if(!leaflet)leaflet=new Promise((resolve,reject)=>{
 const css=document.createElement('link');css.rel='stylesheet';css.href='https://uki-sushi-pedidos.vercel.app/candidata/vendor/leaflet/leaflet.css';document.head.append(css);
 const s=document.createElement('script');s.src='https://unpkg.com/leaflet@1.9.4/dist/leaflet.js';s.integrity='sha256-20nQCchB9co0qIjJZRGuk2/Z9VM+kNiyxNV1lvTlZBo=';s.crossOrigin='anonymous';
 s.onload=()=>resolve(root.L);s.onerror=()=>{leaflet=null;s.remove();reject(Error('mapa'))};document.head.append(s);
 });
 return leaflet;
}
const money=n=>'$'+n.toLocaleString('es-CL');
let current=null;
function open(o){
 if(!origins[o.branch]||!o.vigente())return;
 if(current)current.close();
 let marca=o.marca==='romo'&&o.branch==='serena'?'romo':'uki',seq=0,ctrl,map,marker,selected=null,quoted=null,closed=false;
 const dialog=document.createElement('dialog');dialog.setAttribute('aria-label','Calculadora de delivery');dialog.setAttribute('data-uki-delivery','');
 if(!document.getElementById('uki-delivery-hidden-css')){const css=document.createElement('style');css.id='uki-delivery-hidden-css';css.textContent='[data-uki-delivery] [hidden]{display:none!important}';document.head.append(css);}dialog.style.cssText='width:min(94vw,560px);max-height:90dvh;overflow:auto;box-sizing:border-box;border:1px solid #ead6c4;border-radius:18px;padding:17px;color:#30251e;background:white';
 dialog.innerHTML='<div style="display:flex;justify-content:space-between;align-items:center;gap:8px"><h2 style="margin:0">Consultar delivery</h2><button type="button" data-close class="sm">Cerrar</button></div><p data-marca class="muted"></p><label data-choice hidden>Marca <select data-select><option value="uki">Uki Sushi La Serena</option><option value="romo">Romo Sushi La Serena</option></select></label><label>Dirección del cliente</label><input data-address type="search" maxlength="180" placeholder="Calle, número, comuna" autocomplete="off"><button type="button" data-search class="big">Buscar dirección</button><p data-status role="status" class="muted"></p><div data-results style="display:grid;gap:5px"></div><button type="button" data-manual class="sm">Ubicar punto en mapa</button><div data-map-wrap hidden><p class="muted">Mueve el marcador hasta la entrada y confirma el punto de entrega.</p><div data-map style="height:240px;border-radius:10px;overflow:hidden"></div><button type="button" data-confirm class="big">Confirmar punto y calcular</button></div><p data-quote role="status" style="font-size:18px;font-weight:750"></p><button data-apply type="button" class="big" hidden>Usar este valor en el pedido</button><p style="margin-bottom:0"><a data-carta target="_blank" rel="noopener noreferrer">Ver carta digital</a></p>';
 const $=k=>dialog.querySelector('[data-'+k+']');
 const active=()=>!closed&&o.vigente();
 const updateMarca=()=>{$('marca').textContent=marca==='romo'?'Romo Sushi La Serena':o.branch==='arica'?'Uki Regimiento Arica':'Uki La Serena';$('carta').href=cartaURL(marca);$('carta').textContent=marca==='romo'?'Ver carta de Romo':'Ver carta de Uki';};
 $('choice').hidden=!permiteMarca(o.branch,o.permitirMarca);$('select').value=marca;updateMarca();
 function invalidate(){seq++;ctrl?.abort();ctrl=null;quoted=null;$('apply').hidden=true;$('quote').textContent='';}
 function request(){ctrl?.abort();ctrl=new AbortController();const req=ctrl,timer=setTimeout(()=>req.abort(),20000);return {req,done:()=>clearTimeout(timer)}}
 async function spot(p,label){
  invalidate();const id=seq;selected=null;$('status').textContent='Abriendo mapa…';
  try{const L=await loadMap();if(!active()||id!==seq)return;$('map-wrap').hidden=false;if(!map){map=L.map($('map'),{scrollWheelZoom:false});L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'&copy; OpenStreetMap'}).addTo(map);marker=L.marker(p,{draggable:true,title:'Punto de entrega',icon:L.divIcon({className:'',html:'<span style="display:block;width:22px;height:22px;border:3px solid white;border-radius:50%;background:#ec6e25;box-shadow:0 1px 6px #555"></span>',iconSize:[22,22],iconAnchor:[11,11]})}).addTo(map);map.on('click',e=>{marker.setLatLng(e.latlng);invalidate()});marker.on('dragend',invalidate)}marker.setLatLng(p);map.setView(p,18);requestAnimationFrame(()=>map?.invalidateSize());$('status').textContent=label||'Revisa el punto de entrega.';}catch{$('status').textContent='No pudimos abrir el mapa. Consulta nuevamente, sin estimar la tarifa.'}
 }
 async function search(){
  const q=$('address').value.trim();if(q.length<5){$('status').textContent='Escribe calle, número y comuna.';return}
  invalidate();const id=seq;const {req,done}=request();$('search').disabled=true;$('results').replaceChildren();$('map-wrap').hidden=true;$('status').textContent='Buscando dirección…';
  try{const r=await fetch(searchURL(q),{credentials:'omit',signal:req.signal});if(!r.ok)throw Error();const hits=addressResults(await r.json());if(!active()||id!==seq)return;$('status').textContent=hits.length?'Elige la coincidencia y confirma el punto.':'No encontramos la dirección. Puedes ubicar el punto en el mapa.';for(const p of hits){const b=document.createElement('button');b.type='button';b.className='sm';b.textContent=p.label+(p.exact?'':' · revisar punto');b.onclick=()=>spot(p,p.label);$('results').append(b)}}
  catch{if(active()&&id===seq)$('status').textContent='No se pudo buscar. Intenta de nuevo o ubica el punto en el mapa.'}
  finally{done();if(active())$('search').disabled=false}
 }
 async function quote(){
  if(!marker||!active())return;invalidate();const id=seq,p=marker.getLatLng();selected={lat:p.lat,lng:p.lng};const {req,done}=request();$('quote').textContent='Calculando recorrido por calles…';$('confirm').disabled=true;
  try{const url=routePath(marca)+'?'+new URLSearchParams({branch:o.branch,lat:String(p.lat),lng:String(p.lng)});const r=await fetch(url,{signal:req.signal,cache:'no-store',credentials:'omit'});if(!r.ok)throw Error();const q=resultOf(await r.json(),marca);if(!active()||id!==seq)return;if(q.status==='priced'){quoted=q;$('quote').textContent='Delivery: '+money(q.fee)+' · '+q.km.toFixed(2).replace('.',',')+' km';$('apply').hidden=!o.aplicar}else $('quote').textContent=q.status==='outside'?'Recorrido sobre '+limite(marca)+' km · consultar valor con el local.':'No pudimos verificar el recorrido. No hay una tarifa confirmada.';}
  catch{if(active()&&id===seq)$('quote').textContent='No se pudo confirmar la tarifa. No se calculará con distancia en línea recta.'}
  finally{done();if(active())$('confirm').disabled=false}
 }
 $('address').addEventListener('input',()=>{invalidate();$('results').replaceChildren();$('map-wrap').hidden=true;$('status').textContent=''});
 $('search').onclick=search;$('address').addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();void search()}});
 $('manual').onclick=()=>spot(origins[o.branch],'Ubica el destino del cliente en el mapa.');
 $('confirm').onclick=quote;$('select').onchange=()=>{if(!permiteMarca(o.branch,o.permitirMarca)){ $('select').value=marca;return; }marca=$('select').value==='romo'?'romo':'uki';invalidate();updateMarca()};
 $('apply').onclick=()=>{if(!active()||!quoted||!o.aplicar)return;if(o.aplicar(quoted))dialog.close();else $('quote').textContent='El pedido cambió. Vuelve a abrir el cotizador.'};
 $('close').onclick=()=>dialog.close();dialog.addEventListener('close',()=>{closed=true;invalidate();map?.remove();dialog.remove();if(current===dialog)current=null},{once:true});
 document.body.append(dialog);current=dialog;dialog.showModal();
}
root.ukiCotizarDelivery={open};
})(typeof window==='undefined'?globalThis:window);
