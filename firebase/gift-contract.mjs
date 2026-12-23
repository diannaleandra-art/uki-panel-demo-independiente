// Shared server/panel contract. No random draw; only the existing campaign decision.
const stores={'uki:arica':'arica','uki:serena':'serena','romo:serena':'romo'};
const recipes={'pollo-palta-panko':'Pollo con palta en panko','pollo-cebolla-panko':'Pollo con cebolla en panko'};
const products={'dish:korokes-4':'4 korokes','dish:gyozas-pollo':'Gyozas de pollo','dish:gyozas-camaron':'Gyozas de camarón','dish:alitas-papas':'Alitas fritas con papas','dish:papitas':'Papitas fritas','dish:pollo-furay':'Pollo furay con papas'};
const pesos=n=>Number.isSafeInteger(n)&&n>=0&&n<=3000000;
const fail=()=>{throw Error('No se pudo confirmar el beneficio de este pedido. Revisa antes de pagar.')};
export function projectGift(raw,gross,eligible,preparation){
 if(!raw||!pesos(gross)||!pesos(eligible)||eligible>gross||!pesos(raw.descuento)||raw.descuento>eligible)fail();
 const {tipo,descuento}=raw;
 if(tipo==='ninguno'&&descuento===0)return null;
 if(tipo==='5-porciento'&&descuento>0&&Number.isInteger(raw.porcentaje)&&raw.porcentaje>=1&&raw.porcentaje<=50&&descuento===Math.round(eligible*raw.porcentaje/100))return {version:1,estado:'confirmado',tipo,descuento,regalo:null};
 if(descuento!==0)fail();
 let regalo={precio:0,variante:null};
 if(tipo==='12-piezas'){if(!Object.hasOwn(recipes,preparation))fail();regalo={precio:0,variante:'pollo',preparacion:preparation,nombre:'12 piezas gratis · '+recipes[preparation]};}
 else if(tipo==='producto-sorpresa'){
  const p=raw.producto;if(!p||products[p.sku]!==p.nombre||!Number.isInteger(p.cantidad)||p.cantidad<1||p.cantidad>5)fail();
  regalo={sku:p.sku,nombre:p.nombre,cantidad:p.cantidad,precio:0};
 }else if(!['2-korokes','koroke-sorpresa'].includes(tipo))fail();
 return {version:1,estado:'confirmado',tipo,descuento,regalo};
}
export function giftText(g){
 if(!g)return '';
 if(g.tipo==='5-porciento')return 'Descuento sorpresa: -$'+g.descuento.toLocaleString('es-CL');
 if(g.tipo==='12-piezas')return g.regalo.nombre+' · $0';
 if(g.tipo==='producto-sorpresa')return g.regalo.cantidad+' × '+g.regalo.nombre+' de regalo · $0';
 return (g.tipo==='2-korokes'?'2 korokes':'1 koroke')+' de regalo · $0';
}
export function validateGift(g,gross,subtotal){
 if(!g)return gross===subtotal;
 if(!pesos(gross)||!pesos(subtotal)||g.version!==1||g.estado!=='confirmado'||!pesos(g.descuento)||gross-g.descuento!==subtotal)return false;
 if(g.tipo==='5-porciento')return g.descuento>0&&g.regalo===null;
 const p=g.regalo;if(g.descuento!==0||!p||p.precio!==0)return false;
 if(g.tipo==='12-piezas')return p.variante==='pollo'&&Object.hasOwn(recipes,p.preparacion)&&p.nombre==='12 piezas gratis · '+recipes[p.preparacion];
 if(g.tipo==='producto-sorpresa')return products[p.sku]===p.nombre&&Number.isInteger(p.cantidad)&&p.cantidad>=1&&p.cantidad<=5;
 return ['2-korokes','koroke-sorpresa'].includes(g.tipo)&&p.variante===null;
}
export function applyConfirmedDecision({store,orderId,grossSubtotal,eligibleSubtotal,delivery,decision,now,preparation}){
 if(!stores[store]||!pesos(grossSubtotal)||!pesos(eligibleSubtotal)||eligibleSubtotal>grossSubtotal||!pesos(delivery)||!decision||decision.store!==store||decision.orderId!==orderId||!['reserved','no-benefit'].includes(decision.state)||!Number.isSafeInteger(decision.expiresAt)||decision.expiresAt<now+25*60000)fail();
 const gift=projectGift(decision.award,grossSubtotal,eligibleSubtotal,preparation),discount=gift?.descuento||0;
 if(decision.state==='no-benefit'&&gift||!validateGift(gift,grossSubtotal,grossSubtotal-discount)||grossSubtotal-discount<=0)fail();
 return {grossSubtotal,subtotal:grossSubtotal-discount,delivery,total:grossSubtotal-discount+delivery,gift,giftText:giftText(gift),hold:decision.hold||null};
}
