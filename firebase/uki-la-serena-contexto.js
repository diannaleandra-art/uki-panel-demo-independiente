/* Modo del panel operativo de Uki abierto desde Romo. Sin intercambio de datos. */
(function(){
 'use strict';
 const ROMO='https://romos-sushi-panel.vercel.app';
 const param=new URLSearchParams(location.search);
 const requested=param.get('modo')==='romo-la-serena';
 const framed=window.parent!==window;
 let origin='';
 try{origin=new URL(document.referrer).origin;}catch{}
 const enabled=requested&&framed&&window.parent===window.top&&origin===ROMO;
 const branch='Uki La Serena';
 const blocked=requested&&!enabled;
 window.UkiContextoSerena=Object.freeze({
  enabled,blocked,
  permite:s=>!blocked&&(!enabled||s===branch),
  inicio:enabled?branch:null
 });
 if(blocked){
  // No mostrar ni iniciar un contexto operativo si el modo especial se incrusta
  // fuera del panel oficial. El enlace normal de Uki queda intacto.
  document.documentElement.hidden=true;
  try{location.replace('about:blank');}catch{}
  return;
 }
 if(!enabled)return;
 document.documentElement.classList.add('uki-desde-romo');
 window.addEventListener('DOMContentLoaded',()=>{
  let storage=true;
  try{void localStorage.length;}catch{storage=false;}
  window.parent.postMessage({type:'uki-serena-vista',estado:storage?'lista':'almacenamiento'},ROMO);
 },{once:true});
})();
