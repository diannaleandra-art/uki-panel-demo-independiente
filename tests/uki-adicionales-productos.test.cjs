'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'../api/uki-carta-precios-live.js'),'utf8');
const moduleFixture={exports:{}};
vm.runInNewContext(source,{
 module:moduleFixture,exports:moduleFixture.exports,console,process:{env:{}},
 require(name){
  if(name==='node:crypto')return {randomUUID:()=> 'aabbccdd-eeff-1111'};
  if(name.includes('uki-inventario-db-live'))return {url:()=> 'fixture/no-network'};
  if(name.includes('uki-catalogo-v1'))return {baseItems:()=>[]};
  if(name.includes('uki-categorias-descuentos'))return {};
  throw Error(name);
 }
});
const h=moduleFixture.exports._testing;
test('nuevas salsas y toppings tienen tipo propio; entradas y pizzas preservan su validación',()=>{
 const f=(kind,group,name='Ají mayo',branch='arica')=>h.validNew({kind,group,name,description:'',price:900},branch);
 a.equal(f('extra','salsas').kind,'extra');a.equal(f('topping','fusion').kind,'topping');
 a.equal(f('extra','entradas'),null);a.equal(f('topping','salsas'),null);a.equal(f('extra','salsas','__proto__'),null);
 a.equal(f('extra','salsas','x\nfoo'),null);a.equal(f('extra','salsas','constructor'),null);
 a.equal(f('pizza','pizzas','Pizza','serena'),null);a.equal(f('dish','entradas').kind,'dish');
});
test('evita colisión con salsas originales y nuevos nombres de la misma sucursal',()=>{
 const base=[{kind:'extra',sku:'extra:soya',name:'Soya adicional',custom:false},{kind:'topping',sku:'topping:tofu',name:'Tofu',custom:true}];
 a.equal(h.nombreAdicionalDuplicado(base,'extra','SOYA'),true);
 a.equal(h.nombreAdicionalDuplicado(base,'topping','Tofu','topping:tofu'),false);
 a.equal(h.nombreAdicionalDuplicado(base,'topping','Tofu'),true);
 a.equal(h.nombreAdicionalDuplicado(base,'extra','Tofu'),false);
});
test('la creación de adicionales está apagada salvo habilitación explícita de publicación',()=>{
 const env={VERCEL_ENV:'production',UKI_INVENTARIO_LIVE_ENABLED:'true',UKI_PROMOS_VISIBILIDAD_ENABLED:'true',UKI_INGREDIENTES_ARMADO_ENABLED:'true',UKI_CATEGORIAS_DESCUENTOS_ENABLED:'true'};
 a.equal(h.adicionalesHabilitados(env),false);a.equal(h.adicionalesHabilitados({...env,UKI_ADICIONALES_PRODUCTOS_ENABLED:'true'}),true);
 a.equal(h.adicionalesHabilitados({...env,UKI_ADICIONALES_PRODUCTOS_ENABLED:'true',UKI_PROMOS_VISIBILIDAD_ENABLED:'false'}),false);
});
test('preparación de adicionales en Arica y Serena: apagado, migración faltante, parcial, completa o error de lectura',async()=>{
 const env={VERCEL_ENV:'production',UKI_INVENTARIO_LIVE_ENABLED:'true',UKI_PROMOS_VISIBILIDAD_ENABLED:'true',UKI_INGREDIENTES_ARMADO_ENABLED:'true',UKI_CATEGORIAS_DESCUENTOS_ENABLED:'true',UKI_ADICIONALES_PRODUCTOS_ENABLED:'true'};
 let queries=0;
 const mock=(constraint,index)=>({query:async(q,args)=>{
  queries++;a.match(q,/convalidated/);a.match(q,/indisunique AND indisvalid AND indisready/);
  a.match(q,/uki_carta_productos_custom_v1_tipos_adicionales_v4/);a.match(q,/uki_carta_adicionales_nombre_uq_v4/);
  a.doesNotMatch(q,/INSERT|UPDATE|DELETE|ALTER/i);a.equal(args.length,0);return [{ready:constraint&&index}];
 }});
 a.equal(await h.adicionalesListos(mock(true,true),{...env,UKI_ADICIONALES_PRODUCTOS_ENABLED:'false'}),false);
 a.equal(queries,0);
 for(const [constraint,index,ready] of [[false,false,false],[true,false,false],[false,true,false],[true,true,true]])a.equal(await h.adicionalesListos(mock(constraint,index),env),ready);
 a.equal(await h.adicionalesListos({query:async()=>{throw Error('permisos');}},env),false);
 a.equal(await h.adicionalesListos({query:async()=>[]},env),false);
 a.equal(h.eliminable({custom:true,visible:false,kind:'dish'},false),true);
 a.equal(h.eliminable({custom:true,visible:false,kind:'extra'},false),false);
 a.equal(h.eliminable({custom:true,visible:false,kind:'extra'},true),true);
});
