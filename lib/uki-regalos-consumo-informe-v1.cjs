'use strict';
const gift=require('../firebase/uki-regalos-consumo-v1.js');
const units={g:['g',1],kg:['g',1000],ml:['ml',1],l:['ml',1000],un:['un',1],porciones:['porciones',1]};
function relevant(facts,source,start,end){
 const seen=new Set(),result=[];let known=0,unknown=0;
 for(const f of facts){
  if(!f||!Number.isFinite(Date.parse(f.at))||Date.parse(f.at)<=Date.parse(start)||Date.parse(f.at)>Date.parse(end))continue;
  const key=f.id+'|'+f.at;if(seen.has(key))continue;seen.add(key);
  if(!Object.hasOwn(f,'gift')){unknown++;continue;}
  if(f.gift===null){known++;continue;}
  if(f.state==='prepared'&&gift.valid(f.gift,source)){known++;result.push(f.gift);}else unknown++;
 }
 return {facts:result,known,unknown};
}
function summarize(sources,recipes,{shared=false}={}){
 const by=new Map(),ingredients=new Map();let known=0,unknown=0,missing=0;
 const giftSources=[];
 for(const s of sources){
  // La caja única de Serena es la fuente de ambos comercios; el panel Romo
  // puede tener otra copia histórica. No duplicar sus regalos en la bodega común.
  if(shared&&s.store==='romo:serena')continue;
  if(!s.giftData) {unknown++;continue;}
  known+=s.giftData.known;unknown+=s.giftData.unknown+(s.partialWindow?1:0);
  giftSources.push(s.store);
  for(const x of s.giftData.facts){
   const key=x.store+'|'+x.sku;const a=by.get(key)||{store:x.store,sku:x.sku,name:gift.name(x.sku),quantity:0,orders:0};
   a.quantity+=x.quantity;a.orders++;by.set(key,a);
  }
 }
 for(const item of by.values()){
  // Los premios históricos de pieza o koroke no se convierten por analogía
  // con una receta de otra porción. Sólo SKU exacto y receta base confirmada.
  const matches=Object.hasOwn(gift.PRODUCTS,item.sku)?recipes.filter(r=>r.store_id===item.store&&r.product_sku===item.sku&&r.variant_key==='base'&&r.confirmed===true):[];
  const r=matches.length===1?matches[0]:null;
  let lines=[],seen=new Set(),valid=!!r&&Array.isArray(r.recipe_lines)&&r.recipe_lines.length>0;
  for(const l of valid?r.recipe_lines:[]){
   const u=units[l.unit],q=Number(l.quantity);
   if(typeof l.sku!=='string'||!l.sku||seen.has(l.sku)||!u||!Number.isFinite(q)||q<=0||!Number.isFinite(q*item.quantity*u[1])){valid=false;break;}
   seen.add(l.sku);lines.push({sku:l.sku,unit:u[0],quantity:q*item.quantity*u[1]});
  }
  item.recipeConfirmed=valid;
  if(!valid){missing+=item.quantity;continue;}
  for(const l of lines){
   const key=item.store+'|'+l.sku+'|'+l.unit;const rec=ingredients.get(key)||{store:item.store,sku:l.sku,unit:l.unit,quantity:0};
   rec.quantity+=l.quantity;ingredients.set(key,rec);
  }
 }
 return {known,unknown,missing,products:[...by.values()],ingredients:[...ingredients.values()],sources:giftSources};
}
module.exports={relevant,summarize};
