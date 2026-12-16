(function(root){
'use strict';
// Proyección pura de regalos físicos ya entregados. No modifica el pedido, su importe ni el inventario.
const PRODUCTS=Object.freeze({'dish:korokes-4':'4 korokes','dish:gyozas-pollo':'Gyozas de pollo','dish:gyozas-camaron':'Gyozas de camarón','dish:alitas-papas':'Alitas fritas con papas','dish:papitas':'Papitas fritas','dish:pollo-furay':'Pollo furay con papas'});
const LEGACY=Object.freeze({'gift:koroke':'Koroke individual','gift:12-piezas:pollo':'12 piezas · Pollo','gift:12-piezas:kanicama':'12 piezas · Kanicama','gift:12-piezas:vegetariano':'12 piezas · Vegetariano'});
const STORES=['uki:arica','uki:serena','romo:serena'];
const own=(x,k)=>Object.hasOwn(x,k);
function valid(g,source){
 if(!g||Object.keys(g).sort().join('|')!=='quantity|sku|store'||!STORES.includes(source)||
    !(g.store===source||source==='uki:serena'&&g.store==='romo:serena')||!Number.isSafeInteger(g.quantity)||g.quantity<1)return false;
 return own(PRODUCTS,g.sku)?g.quantity<=5:g.sku==='gift:koroke'?g.quantity<=2:own(LEGACY,g.sku)&&g.quantity===1;
}
function fact(p,source){
 if(!p||p.estado!=='Entregado'||p.esPremio)return null;
 const b=p.regaloPilotoV1,g=b?.regalo;
 if(b?.version!==1||b.estado!=='confirmado'||b.descuento!==0||g?.precio!==0)return null;
 const store=source==='uki:serena'&&p.marcaCarta==='romo'?'romo:serena':source;
 let value=null;
 if(b.tipo==='producto-sorpresa'&&g.variante==null&&own(PRODUCTS,g.sku)&&g.nombre===PRODUCTS[g.sku])value={store,sku:g.sku,quantity:g.cantidad};
 if(b.tipo==='koroke-sorpresa'&&g.variante==null)value={store,sku:'gift:koroke',quantity:1};
 if(b.tipo==='2-korokes'&&g.variante==null)value={store,sku:'gift:koroke',quantity:2};
 if(b.tipo==='12-piezas'&&['pollo','kanicama','vegetariano'].includes(g.variante))value={store,sku:'gift:12-piezas:'+g.variante,quantity:1};
 return valid(value,source)?value:null;
}
const name=sku=>PRODUCTS[sku]||LEGACY[sku]||null;
const api=Object.freeze({PRODUCTS,LEGACY,valid,fact,name});
if(typeof module==='object'&&module.exports)module.exports=api;else root.UkiRegalosConsumoV1=api;
})(typeof window==='undefined'?globalThis:window);
