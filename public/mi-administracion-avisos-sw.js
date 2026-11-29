'use strict';
const path='/mi-administracion-duenos.html';
const sections=new Set(['inicio','cierres','inventario']);
self.addEventListener('push',event=>{
 let p=null;
 try{p=event.data?.json();}catch{}
 const section=sections.has(p?.section)?p.section:'inicio';
 const title=typeof p?.title==='string'?p.title.slice(0,90):'Mi Administración';
 const body=typeof p?.body==='string'?p.body.slice(0,110):'Tienes un aviso nuevo.';
 const tag=/^duenos-(?:prueba|[a-f0-9]{24})$/.test(p?.tag)?p.tag:undefined;
 event.waitUntil(self.registration.showNotification(title,{body,tag,
  icon:'/mi-administracion-avisos-192.png',data:{section}}));
});
self.addEventListener('notificationclick',event=>{
 event.notification.close();
 const section=sections.has(event.notification.data?.section)?event.notification.data.section:'inicio';
 const target=new URL(path,self.location.origin);target.searchParams.set('aviso',section);
 event.waitUntil((async()=>{
  const tabs=await self.clients.matchAll({type:'window',includeUncontrolled:true});
  const old=tabs.find(c=>new URL(c.url).pathname===path);
  if(old){await old.focus();old.postMessage({type:'aviso-duenos',section});return;}
  await self.clients.openWindow(target.href);
 })());
});
