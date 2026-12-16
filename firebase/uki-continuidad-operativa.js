(function(root){
'use strict';
const ORDEN='liquidacionRepartidorV1';
const VISTA=new Set(['vista','pinSuc','codigos','msg','busy','confirmCierre','filtro','filtroFecha','filtroCliente']);
const igual=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const objeto=x=>!!x&&typeof x==='object'&&!Array.isArray(x);
function operacionIgual(a,b,ignorarLiquidacion){
 if(!objeto(a)||!objeto(b))return false;
 for(const key of new Set([...Object.keys(a),...Object.keys(b)])){
  if(VISTA.has(key)||(ignorarLiquidacion&&key===ORDEN))continue;
  if(!igual(a[key],b[key]))return false;
 }
 return true;
}
function sinCambiosEnPagos(base,local){
 if(!objeto(local)||!objeto(local.semanas))return false;
 const b=base?.semanas??{};
 if(!objeto(b))return false;
 for(const k of new Set([...Object.keys(b),...Object.keys(local.semanas)])){
  const antes=Object.hasOwn(b,k)?b[k]:undefined;
  const ahora=Object.hasOwn(local.semanas,k)?local.semanas[k]:undefined;
  if(!igual(antes?.pagada,ahora?.pagada)||!igual(antes?.pagosParciales,ahora?.pagosParciales))return false;
 }
 return true;
}
function planificar(base,local,remoto,sucursal){
 if([base,local,remoto].some(x=>!objeto(x)||x.suc!==sucursal))return null;
 if(operacionIgual(base,local,false))return {estado:remoto,reintentar:false};
 // Solo avances locales exclusivamente de liquidación, sin pagos,
 // si ningún equipo cambió esa misma liquidación en la nube.
 if(!operacionIgual(base,local,true)||!igual(base[ORDEN],remoto[ORDEN])||
  !sinCambiosEnPagos(base[ORDEN],local[ORDEN]))return null;
 return {estado:{...remoto,[ORDEN]:local[ORDEN]},reintentar:true};
}
const selector='[data-uki-liquidacion-contexto]';
const campos='input:not([type=checkbox]):not([type=radio]):not([type=hidden]):not([type=password]),textarea,select';
let contexto='',draft=new Map();
function configurar(scope){
 const c=scope?.dataset.ukiLiquidacionContexto;
 if(!c)return false;
 if(c!==contexto){contexto=c;draft.clear();}
 return true;
}
function clave(el){
 const f=el.form?.getAttribute('onsubmit');
 if(f&&el.name)return JSON.stringify([f,el.name]);
 if(el.closest(selector)?.dataset.ukiBorradorTurno==='true'&&
  /^(pdDia|pdDiaMed|pdAnterior|pdAnteriorMed|pdConceptoAnterior|romoRepartidorPagoQA|romoPagoDeliveryMontoQA|romoPagoDeliveryMedioQA)$/.test(el.id))
  return 'turno:'+el.id;
 return null;
}
function inicial(el){
 if(el.tagName!=='SELECT')return el.defaultValue;
 const opts=[...el.options];
 return opts.filter(o=>o.defaultSelected).at(-1)?.value??opts[0]?.value??'';
}
function recordar(e){
 const el=e.target;
 if(!el?.matches?.(campos)||!configurar(el.closest(selector)))return;
 const id=clave(el);
 if(id&&el.value.length<=200)draft.set(id,{valor:el.value,inicial:inicial(el)});
}
function restaurar(app){
 const scope=app?.querySelector(selector);
 if(!configurar(scope))return;
 for(const el of scope.querySelectorAll(campos)){
  const id=clave(el),d=draft.get(id);
  if(!d||el.disabled)continue;
  if(id.startsWith('turno:')&&d.inicial!==inicial(el)){draft.delete(id);continue;}
  if(el.tagName!=='SELECT'||[...el.options].some(o=>o.value===d.valor))el.value=d.valor;
 }
}
function limpiarFormulario(form){
 if(!form?.matches?.('form'))return;
 for(const el of form.querySelectorAll(campos))draft.delete(clave(el));
}
function limpiar(){contexto='';draft.clear();}
function medirBarra({alto,visible,escala=1,enEditor=false,antes=false,ios=false}){
 const diferencia=alto-visible;
 return escala>1.08||(ios&&enEditor)||(diferencia>105&&(enEditor||antes));
}
const api={planificar,operacionIgual,medirBarra,restaurar,limpiarFormulario,limpiar};
if(typeof module==='object'&&module.exports)module.exports=api;
else if(root.document){
 root.ukiContinuidadOperativa=api;
 const doc=root.document,vp=root.visualViewport;
 doc.addEventListener('input',recordar,true);
 doc.addEventListener('change',recordar,true);
 const ios=/iPhone|iPad|iPod/.test(root.navigator.userAgent)||
  (root.navigator.platform==='MacIntel'&&root.navigator.maxTouchPoints>1);
 let raf=0,antes=false,reposoHasta=0;
 function medir(){
  raf=0;
  if(!vp)return;
  const focus=doc.activeElement;
  const enEditor=!!focus?.matches?.('input:not([type=button]):not([type=checkbox]):not([type=radio]):not([type=submit]):not([type=range]),textarea,[contenteditable=true]');
  antes=medirBarra({alto:root.innerHeight,visible:vp.height,escala:vp.scale,enEditor,antes,ios});
  if(Date.now()<reposoHasta)antes=true;
  doc.documentElement.classList.toggle('uki-teclado-visible',antes);
 }
 function agendar(){if(!raf)raf=root.requestAnimationFrame(medir);}
 if(vp){
  vp.addEventListener('resize',agendar,{passive:true});
  // iOS puede mover la vista visual sin cambiar su tamaño (teclado/PWA).
  vp.addEventListener('scroll',agendar,{passive:true});
  root.addEventListener('resize',agendar,{passive:true});
  root.addEventListener('pageshow',agendar);
  // Al regresar de otra app, cancelar una medición vieja congelada y
  // actualizar con su viewport actual sin recargar ni tocar el formulario.
  doc.addEventListener('visibilitychange',()=>{
   if(doc.hidden)return;
   if(raf){root.cancelAnimationFrame(raf);raf=0;}
   agendar();
  });
  doc.addEventListener('focusin',agendar);
  doc.addEventListener('focusout',()=>{
   if(antes&&ios){reposoHasta=Date.now()+250;root.setTimeout(agendar,260);}
   agendar();
  });
  agendar();
 }
}
})(typeof window==='undefined'?globalThis:window);
