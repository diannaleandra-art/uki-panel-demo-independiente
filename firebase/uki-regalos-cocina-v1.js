(function(root){
'use strict';
const productos=Object.freeze({"dish:korokes-4":"4 korokes","dish:gyozas-pollo":"Gyozas de pollo","dish:gyozas-camaron":"Gyozas de camarón","dish:alitas-papas":"Alitas fritas con papas","dish:papitas":"Papitas fritas","dish:pollo-furay":"Pollo furay con papas"});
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
 if(b.tipo==='producto-sorpresa'){
  const g=b.regalo;if(g.variante!=null||!Object.hasOwn(productos,g.sku)||productos[g.sku]!==g.nombre||!Number.isInteger(g.cantidad)||g.cantidad<1||g.cantidad>5)return null;
  return {nombre:g.cantidad+' × '+g.nombre+' de regalo',precio:0,sku:g.sku,cantidad:g.cantidad};
 }
 if(b.tipo==='12-piezas'&&Object.hasOwn(rellenos,b.regalo.variante)){
  const prep={'pollo-palta-panko':'Pollo con palta en panko','pollo-cebolla-panko':'Pollo con cebolla en panko'};
  const nombre=p.mpRegaloConfirmadoV1&&Object.hasOwn(prep,b.regalo.preparacion)?prep[b.regalo.preparacion]:rellenos[b.regalo.variante];
  return {nombre:'12 piezas gratis · '+nombre,precio:0};
 }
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

