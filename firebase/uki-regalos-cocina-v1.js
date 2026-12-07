(function(root){
'use strict';
const rellenos=Object.freeze({pollo:'Pollo',kanicama:'Kanicama',vegetariano:'Vegetariano'});
function confirmado(p){
 if(!['Uki La Serena','Uki Regimiento Arica'].includes(p?.suc)||p.estado==='Cancelado'||p.esPremio)return null;
 const b=p.regaloPilotoV1;
 if(b?.version!==1||b.estado!=='confirmado')return null;
 if(b.tipo==='5-porciento'){
  if(!Number.isSafeInteger(b.descuento)||b.descuento<=0||b.regalo)return null;
  return {descuento:b.descuento};
 }
 if(b.descuento!==0||b.regalo?.precio!==0)return null;
 if(b.tipo==='12-piezas'&&Object.hasOwn(rellenos,b.regalo.variante))
  return {nombre:'12 piezas gratis · '+rellenos[b.regalo.variante],precio:0};
 if(b.regalo.variante!=null)return null;
 if(b.tipo==='2-korokes')return {nombre:'2 korokes gratis',precio:0};
 if(b.tipo==='koroke-sorpresa')return {nombre:'1 koroke sorpresa gratis',precio:0};
 return null;
}
function lineaCocina(p){
 const b=confirmado(p);
 return b?.nombre?'🎁 REGALO · '+b.nombre:'';
}
const ui=Object.freeze({confirmado,lineaCocina});
if(typeof module==='object'&&module.exports)module.exports=ui;
else root.UkiRegalosCocinaV1=ui;
})(typeof window==='undefined'?globalThis:window);
