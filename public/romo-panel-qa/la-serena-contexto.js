(function(){
 'use strict';
 if(location.origin!=='https://romos-sushi-panel.vercel.app')return;
 const base='https://diannaleandra-art.github.io/uki-panel-demo-independiente/firebase/uki-sushi-local.html';
 const origin=new URL(base).origin;
 const regular=new URL(base);
 regular.searchParams.set('sucursal','la-serena');
 const embedded=new URL(regular);
 embedded.searchParams.set('modo','romo-la-serena');
 // GitHub Pages permite conservar en caché el HTML de la vista incorporada.
 // Actualizar esta revisión cuando cambie su flujo de conexión.
 embedded.searchParams.set('v','20261129-google4');
 const launch=document.getElementById('laSerenaUkiAbrir');
 const dlg=document.getElementById('laSerenaUkiVista');
 const status=document.getElementById('laSerenaUkiEstado');
 const frame=document.getElementById('laSerenaUkiFrame');
 const close=document.getElementById('laSerenaUkiVolver');
 const fallback=document.getElementById('laSerenaUkiAlternativa');
 if(!launch||!dlg||!status||!frame||!close||!fallback||typeof dlg.showModal!=='function')return;
 let started=false,timer=0;
 fallback.href=regular.href;
 launch.hidden=false;
 function preparar(){
  if(!started){
   started=true;status.hidden=false;
   frame.src=embedded.href;
   timer=setTimeout(()=>{
    status.hidden=false;fallback.hidden=false;
    status.textContent='Si la vista no carga en este equipo, usa el acceso habitual de Uki La Serena.';
   },12000);
  }
  return !!frame.contentWindow;
 }
 function mostrar(desdeBandeja=false){
  preparar();
  close.textContent=desdeBandeja?'Volver a la bandeja':'Volver a Romo';
  if(!dlg.open)dlg.showModal();
  close.focus();
  return true;
 }
 function aviso(mensaje){status.hidden=false;status.textContent=String(mensaje||'');}
 window.LaSerenaUkiVista=Object.freeze({preparar,mostrar,aviso});
 launch.addEventListener('click',()=>mostrar(false));
 close.addEventListener('click',()=>dlg.close());
 dlg.addEventListener('close',()=>{const root=document.getElementById('lsBandejaPedidos');if(!root||root.hidden)launch.focus();else document.getElementById('lsBandejaActualizar')?.focus();});
 window.addEventListener('message',event=>{
  if(event.origin!==origin||event.source!==frame.contentWindow||event.data?.type!=='uki-serena-vista')return;
  if(!['lista','almacenamiento','autenticacion'].includes(event.data.estado))return;
  clearTimeout(timer);
  if(event.data.estado==='lista'){status.hidden=true;fallback.hidden=true;return;}
  status.hidden=false;fallback.hidden=false;
  status.textContent=event.data.estado==='autenticacion'?
   'No se completó Google en la bandeja. Si necesitas seguir atendiendo pedidos, abre el panel directo de Uki en Safari.':
   'El navegador no permite abrir el almacenamiento de Uki dentro de esta vista.';
 });
})();
