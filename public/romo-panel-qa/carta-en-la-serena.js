/* Embedded existing Romo editor. Never creates a user, caja, order or database. */
(function(){
'use strict';
const PARENT='https://diannaleandra-art.github.io',STORE='romo:serena';
const estado=document.getElementById('estado'),retry=document.getElementById('reintentar'),root=document.getElementById('romoEditor');
if(window.parent===window){estado.textContent='Abre Carta y precios desde el panel de La Serena.';return;}
const pending=new Map();let running=false;
function complete(id,token){
 const req=pending.get(id);if(!req)return;
 pending.delete(id);clearTimeout(req.timer);req.resolve(token);
}
window.addEventListener('message',ev=>{
 const d=ev.data;
 if(ev.source!==window.parent||ev.origin!==PARENT||d?.type!=='uki-romo-carta-token-response'||d.storeId!==STORE||!pending.has(d.requestId))return;
 complete(d.requestId,typeof d.token==='string'&&d.token.length>=30&&d.token.length<=16000?d.token:null);
});
// Do not persist the session token. Request only when an existing editor operation needs it.
window.ukiInventarioToken=()=>new Promise(resolve=>{
 const requestId=crypto.randomUUID();
 const timer=setTimeout(()=>complete(requestId,null),8000);
 pending.set(requestId,{resolve,timer});
 window.parent.postMessage({type:'uki-romo-carta-token-request',storeId:STORE,requestId},PARENT);
});
function height(){window.parent.postMessage({type:'uki-romo-carta-height',storeId:STORE,height:Math.ceil(document.querySelector('main').getBoundingClientRect().height)},PARENT);}
async function mount(){
 if(running)return;running=true;retry.hidden=true;
 estado.hidden=false;estado.textContent='Comprobando el acceso de administración de Romo…';
 try{
  if(typeof window.romoMontarCartaEditorSeguroQA!=='function')throw Error('No se cargó el editor existente');
  const result=await window.romoMontarCartaEditorSeguroQA({container:root,storeId:STORE});
  if(result!==true)throw Error('No se confirmó una cuenta Google autorizada de dueños de Romo.');
  root.hidden=false;estado.hidden=true;
 }catch(e){
  root.hidden=true;root.replaceChildren();delete root.dataset.romoEditorSeguroQA;
  estado.textContent='No se pudo abrir la administración de Romo: '+String(e.message||e)+'. No se cambió ningún dato.';
  retry.hidden=false;
 }finally{running=false;height();}
}
retry.onclick=()=>void mount();
const rs=new ResizeObserver(height);rs.observe(document.querySelector('main'));
void mount();
})();
