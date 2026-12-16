'use strict';
// Los mínimos son inclusivos; cambios bajo el piso original o de tasa
// requieren el permiso de compatibilidad avanzada. Las clases permanecen fijas.
const SCOPES=Object.freeze({'uki:arica':'arica','uki:serena':'serena','romo:serena':'romo'});
const LIMITS=Object.freeze({chance:[0,100],discount:[1,50],min12:[100,3000000],min2:[100,3000000],min5:[100,3000000],min1:[100,3000000],
 cap12:[0,1000],cap2:[0,1000],cap5:[0,1000],cap1:[0,1000]});
const DEFAULTS=Object.freeze({chance:20,discount:5,min12:30001,min2:20000,min5:18001,min1:11001,cap12:3,cap2:5,cap5:5,cap1:5});
const scope=store=>Object.hasOwn(SCOPES,store)?SCOPES[store]:null;
const adminOrigin=(origin,store)=>!!scope(store)&&(origin==='https://diannaleandra-art.github.io'||origin==='https://romos-sushi-panel.vercel.app'&&store==='romo:serena');
const enabled=env=>env.UKI_REGALOS_EDITOR_ENABLED==='true';
const advanced=env=>env.UKI_REGALOS_REGLAS_AVANZADAS_ENABLED==='true';
const legacyCompatible=r=>r.discount===5&&['min12','min2','min5','min1'].every(k=>r[k]>=DEFAULTS[k]);
const PRODUCTOS=Object.freeze({"dish:korokes-4":"4 korokes","dish:gyozas-pollo":"Gyozas de pollo","dish:gyozas-camaron":"Gyozas de camarón","dish:alitas-papas":"Alitas fritas con papas","dish:papitas":"Papitas fritas","dish:pollo-furay":"Pollo furay con papas"});
const productsEnabled=env=>advanced(env)&&env.UKI_REGALOS_PRODUCTOS_ENABLED==='true';
function validProducts(rows){
 if(!Array.isArray(rows)||rows.length>Object.keys(PRODUCTOS).length)return false;
 const seen=new Set();
 return rows.every(x=>{
  if(!x||Object.keys(x).sort().join('|')!=='cap|min|quantity|sku'||!Object.hasOwn(PRODUCTOS,x.sku)||seen.has(x.sku))return false;
  seen.add(x.sku);
  return Number.isInteger(x.quantity)&&x.quantity>=1&&x.quantity<=5&&Number.isInteger(x.min)&&x.min>=100&&x.min<=3000000&&Number.isInteger(x.cap)&&x.cap>=0&&x.cap<=1000;
 });
}
const versionOk=v=>Number.isSafeInteger(v)&&v>=0&&v<2147483647;
function validate(r){
 if(!r||typeof r!=='object'||Array.isArray(r)||Object.keys(r).length!==Object.keys(LIMITS).length)return false;
 return Object.entries(LIMITS).every(([key,[min,max]])=>Object.hasOwn(r,key)&&Number.isSafeInteger(r[key])&&r[key]>=min&&r[key]<=max);
}
function validWrite(body){
 return !!body&&!Array.isArray(body)&&Object.keys(body).every(k=>['store','action','expected_version','rules','products'].includes(k))&&
  body.action==='giftRules'&&!!scope(body.store)&&versionOk(body.expected_version)&&validate(body.rules)&&(!Object.hasOwn(body,'products')||validProducts(body.products));
}
async function read(sql,store,showProducts=false){
 const key=scope(store);if(!key)throw Error('Local inválido');
 const rows=await sql.query('SELECT * FROM public.uki_regalos_reglas_v1($1)',[key]);
 if(rows.length!==1)throw Error('Reglas no verificadas');
 const r=rows[0],rules=Object.fromEntries(Object.keys(LIMITS).map(k=>[k,r[k]]));
 if(!versionOk(r.version)||!validate(rules))throw Error('Reglas no verificadas');
 if(showProducts&&!validProducts(r.products))throw Error('Productos de regalo no verificados');
 return {ok:true,store,version:r.version,rules,defaults:DEFAULTS,editorVersion:1,...(showProducts?{products:r.products,productOptions:PRODUCTOS}: {})};
}
async function save(sql,store,body,uid){
 const key=scope(store);
 if(!key||store!==body?.store||!validWrite(body)||typeof uid!=='string'||!uid.length||uid.length>200)throw Error('Configuración inválida');
 const rows=await sql.query('SELECT version FROM public.uki_regalos_guardar_reglas_v1($1,$2,$3::jsonb,$4)',[key,body.expected_version,JSON.stringify({...body.rules,...(Object.hasOwn(body,'products')?{products:body.products}:{})}),uid]);
 if(!rows.length)return null;
 if(rows.length!==1||rows[0].version!==body.expected_version+1)throw Error('Versión no confirmada');
 return {ok:true,store,version:rows[0].version,rules:body.rules,auditado:true,...(Object.hasOwn(body,'products')?{products:body.products}:{})};
}
module.exports={PRODUCTOS,productsEnabled,validProducts,scope,adminOrigin,enabled,advanced,legacyCompatible,versionOk,validate,validWrite,read,save,LIMITS,DEFAULTS};
