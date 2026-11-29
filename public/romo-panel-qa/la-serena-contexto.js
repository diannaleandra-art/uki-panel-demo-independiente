(function(){
 'use strict';
 if(location.origin!=='https://romos-sushi-panel.vercel.app')return;
 const base='https://diannaleandra-art.github.io/uki-panel-demo-independiente/firebase/uki-sushi-local.html';
 const origin=new URL(base).origin;
 const regular=new URL(base);
 regular.searchParams.set('sucursal','la-serena');
 const embedded=new URL(regular);
 embedded.searchParams.set('modo','romo-la-serena');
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
 launch.addEventListener('click',()=>{
  if(dlg.open)return;
  dlg.showModal();
  if(!started){
   started=true;status.hidden=false;
   frame.src=embedded.href;
   timer=setTimeout(()=>{
    status.hidden=false;fallback.hidden=false;
    status.textContent='Si la vista no carga en este equipo, usa el acceso habitual de Uki La Serena.';
   },12000);
  }
  close.focus();
 });
 close.addEventListener('click',()=>dlg.close());
 dlg.addEventListener('close',()=>launch.focus());
 window.addEventListener('message',event=>{
  if(event.origin!==origin||event.source!==frame.contentWindow||event.data?.type!=='uki-serena-vista')return;
  if(!['lista','almacenamiento'].includes(event.data.estado))return;
  clearTimeout(timer);
  if(event.data.estado==='lista'){status.hidden=true;fallback.hidden=true;return;}
  status.hidden=false;fallback.hidden=false;
  status.textContent='El navegador no permite abrir el almacenamiento de Uki dentro de esta vista.';
 });
})();
