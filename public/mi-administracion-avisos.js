'use strict';
window.AvisosAdministracion=({root,call,openSection})=>{
 const status=root.querySelector('[data-aviso-estado]');
 const enable=root.querySelector('[data-aviso-activar]');
 const test=root.querySelector('[data-aviso-prueba]');
 const remove=root.querySelector('[data-aviso-desactivar]');
 let reg=null,key=null,working=false,active=false,generation=0,requested=null;
 const supported='serviceWorker' in navigator&&'PushManager' in window&&'Notification' in window;
 function display(){enable.disabled=!key||active||working;test.disabled=!active||working;remove.disabled=!active||working;}
 function say(s){status.textContent=s;display();}
 function decode(s){return Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/').padEnd(Math.ceil(s.length/4)*4,'=')),c=>c.charCodeAt(0));}
 async function refresh(){
  const epoch=++generation;active=false;key=null;
  if(!supported){say('En iPhone abre Mi Administración desde su icono de la pantalla de inicio.');return;}
  say('Comprobando avisos…');
  try{
   const result=await call('config');
   if(epoch!==generation)return;
   const scope='/mi-administracion-duenos.html';
   const registration=await navigator.serviceWorker.register('/mi-administracion-avisos-sw.js',{scope});
   const ready=await navigator.serviceWorker.ready;
   if(epoch!==generation)return;
   if(ready.scope!==registration.scope)throw Error('No se pudo preparar el servicio de avisos.');
   reg=ready;key=decode(result.publicKey);
   const sub=await reg.pushManager.getSubscription();
   const enabled=sub&&Notification.permission==='granted'&&(await call('estado',{endpoint:sub.endpoint})).active===true;
   if(epoch!==generation)return;
   active=!!enabled;
   say(active?'Avisos activos en este equipo.':'Activa los avisos de cierres e inventario en este equipo.');
  }catch(e){if(epoch===generation){key=null;say(e.message||'No se pudieron preparar los avisos.');}}
 }
 async function act(fn){
  if(working||!reg||!key)return;
  working=true;display();
  try{await fn();}catch(e){say(e.message||'No se pudo confirmar la acción.');}
  finally{working=false;display();}
 }
 enable.onclick=()=>void act(async()=>{
  if(Notification.permission==='denied')throw Error('Permite los avisos de Mi Administración en Ajustes del iPhone.');
  // Invocar en el mismo toque, sin esperar una petición antes de pedir permiso.
  const sub=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:key});
  const r=await call('activar',{subscription:sub.toJSON()});active=r.active===true;
  say('Avisos activos en este equipo.');
 });
 test.onclick=()=>void act(async()=>{
  const sub=await reg.pushManager.getSubscription();
  if(!sub)throw Error('Vuelve a activar los avisos en este equipo.');
  await call('prueba',{endpoint:sub.endpoint});
  say('Aviso de prueba enviado al servicio de notificaciones.');
 });
 remove.onclick=()=>void act(async()=>{
  const sub=await reg.pushManager.getSubscription();
  if(sub){await call('desactivar',{endpoint:sub.endpoint});await sub.unsubscribe();}
  active=false;say('Avisos desactivados en este equipo.');
 });
 const sections=new Set(['inicio','cierres','inventario']);
 requested=new URL(location.href).searchParams.get('aviso');
 navigator.serviceWorker?.addEventListener('message',e=>{
  if(!e.source||e.source.scriptURL!==new URL('/mi-administracion-avisos-sw.js',location.origin).href)return;
  if(e.data?.type==='aviso-duenos'&&sections.has(e.data.section)){
   if(root.closest('[hidden]'))requested=e.data.section;
   else openSection(e.data.section);
  }
 });
 return {refresh,clear(){generation++;key=null;active=false;display();},openPending(){
  if(sections.has(requested)){openSection(requested);requested=null;}
 }};
};
