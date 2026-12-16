'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'../api/uki-carta-precios-live.js'),'utf8');
const base=[
 {sku:'dish:papitas',kind:'dish',group_key:'entradas',name:'Papitas',description:'Papas fritas',price:3000},
 {sku:'monthly:promo-48',kind:'monthly',group_key:'promos',name:'Promo 48',description:'',price:15000,config:{rollCount:4,size:48}},
 {sku:'classic:48',kind:'classic',group_key:'clasicos',name:'48 piezas',price:15000},
 {sku:'extra:soya',kind:'extra',group_key:'salsas',name:'Soya',price:600},
 {sku:'topping:queso',kind:'topping',group_key:'fusion',name:'Queso',price:1200}
];
const copies=x=>JSON.parse(JSON.stringify(x));
function fixture({enabled=true,missing=false}={}){
 const rows={arica:new Map(),serena:new Map()},calls=[],module={exports:{}};
 const env={VERCEL_ENV:'production',UKI_INVENTARIO_LIVE_ENABLED:'true',UKI_INGREDIENTES_ARMADO_ENABLED:'true',UKI_PROMOS_VISIBILIDAD_ENABLED:'true',UKI_TEXTOS_ORIGINALES_ENABLED:enabled?'true':'false'};
 const sql={query:async(q,p)=>{
  calls.push([q,p]);const [branch,sku]=p;
  if(q.includes('uki_carta_textos_originales_v1')){
   if(missing)throw Object.assign(Error('tabla ausente'),{code:'42P01'});
   const map=rows[branch];
   if(q.startsWith('SELECT'))return [...map.values()].map(copies);
   const old=map.get(sku);
   if(q.startsWith('INSERT')){
    const [,,name,description,version]=p;if((old?.version||0)!==version)return [];
    const data={sku,name,description,active:true,version:version+1};map.set(sku,data);return [{sku,version:data.version}];
   }
   if(q.startsWith('UPDATE')){if(old?.version!==p[2]||!old.active)return [];old.active=false;old.version++;return [{sku,version:old.version}];}
  }
  if(q.includes('uki_carta_items_v1'))return [{sku:'dish:papitas',price:3500,available:false,version:4}];
  if(q.includes('uki_carta_productos_custom_v1')||q.includes('uki_carta_promos_custom_v1')||q.includes('uki_carta_visibilidad_v1'))return [];
  throw Error('SQL inesperado '+q);
 }};
 vm.runInNewContext(source+'\n;authorized=async req=>req.headers.authorization==="Bearer fixture"?{uid:"dueña-fixture"}:null;',{
  module,exports:module.exports,console,process:{env},require(name){
   if(name==='node:crypto')return {randomUUID:()=> 'aabbccdd-eeff'};
   if(name.includes('uki-inventario-db-live'))return {url:()=> 'fixture/no-network'};
   if(name.includes('uki-catalogo-v1'))return {baseItems:async()=>copies(base)};
   if(name.includes('uki-categorias-descuentos'))return {};
   if(name==='@neondatabase/serverless')return {neon:()=>sql};
   throw Error(name);
  }
 });
 async function call(method,branch,body={},token='fixture',origin='https://diannaleandra-art.github.io'){
  const result={},res={setHeader(){},status(n){result.status=n;return this;},json(v){result.data=copies(v);return this;},end(){return this;}};
  await module.exports({method,headers:{authorization:'Bearer '+token,'content-type':'application/json',origin},query:{branch},body:{branch,...body}},res);return result;
 }
 return {call,rows,calls,h:module.exports._testing,sql};
}
const change={action:'editar-texto-original',sku:'dish:papitas',name:'Papas doradas',description:'Porción crujiente',expected_text_version:0};
test('editor real: cambia y restaura solo la ficha comercial de la sucursal; mantiene precio, stock y SKU',async()=>{
 const f=fixture();
 for(const b of ['arica','serena']){
  const r=await f.call('POST',b,{action:'listar'});a.equal(r.status,200);const dish=r.data.items[0];a.equal(dish.textoEditable,true);a.equal(dish.textoVersion,0);a.equal(dish.price,3500);a.equal(dish.available,false);
 }
 a.equal((await f.call('POST','arica',change)).status,200);
 const ar=(await f.call('GET','arica')).data.items[0],se=(await f.call('GET','serena')).data.items[0];
 a.equal(ar.name,'Papas doradas');a.equal(ar.textoOriginal,true);a.equal(ar.description,'Porción crujiente');a.equal(ar.sku,'dish:papitas');a.equal(ar.price,3500);a.equal(ar.version,4);a.equal(ar.available,false);
 a.equal(se.name,'Papitas');a.equal(se.textoVersion,0);
 a.equal((await f.call('POST','arica',change)).status,409);
 a.equal((await f.call('POST','arica',{action:'restaurar-texto-original',sku:change.sku,expected_text_version:1})).status,200);
 const restored=(await f.call('GET','arica')).data.items[0];a.equal(restored.name,'Papitas');a.equal(restored.textoVersion,2);a.equal(restored.textoOriginal,false);
 a.equal((await f.call('POST','arica',change)).status,409);
 a.equal((await f.call('POST','arica',{...change,expected_text_version:2})).status,200);
 a.ok(f.calls.filter(([q])=>/^(INSERT|UPDATE|DELETE)/.test(q)).every(([q])=>q.includes('uki_carta_textos_originales_v1')));
});
test('identidades estructurales, permisos, sucursal y texto inválido: rechazo sin escrituras',async()=>{
 const f=fixture();
 for(const sku of ['extra:soya','classic:48','dish:inexistente'])a.equal((await f.call('POST','arica',{...change,sku})).status,400);
 a.equal((await f.call('POST','arica',{...change,name:'A\nB'})).status,400);
 a.equal((await f.call('POST','arica',change,'otro')).status,403);
 a.equal((await f.call('POST','arica',change,'fixture','https://uki-sushi-pedidos.vercel.app')).status,403);
 a.equal(f.calls.filter(([q])=>/^(INSERT|UPDATE|DELETE)/.test(q)).length,0);
});
test('función apagada o tabla ausente: se conserva catálogo y se desactiva exclusivamente el editor nuevo',async()=>{
 for(const options of [{enabled:false},{missing:true}]){
  const f=fixture(options);
  for(const branch of ['arica','serena']){
   const r=await f.call('GET',branch);a.equal(r.status,200);a.equal(r.data.items[0].name,'Papitas');a.notEqual(r.data.items[0].textoEditable,true);
   a.equal((await f.call('POST',branch,change)).status,503);
  }
  if(options.enabled===false)a.equal(f.calls.some(([q])=>q.includes('uki_carta_textos_originales_v1')),false);
  a.equal(f.calls.some(([q])=>/^(INSERT|UPDATE|DELETE)/.test(q)),false);
 }
});

test('al cambiar un precio después de cambiar texto, la fila original preserva nombre y descripción canónicos',async()=>{
 const f=fixture();
 a.equal((await f.call('POST','arica',change)).status,200);
 const item=(await f.call('GET','arica')).data.items[0];
 await f.h.modifyPrice(f.sql,'arica',item,4200,item.version,'fixture');
 const [q,p]=f.calls.at(-1);
 a.match(q,/INSERT INTO public.uki_carta_items_v1/);
 a.equal(p[4],'Papitas');a.equal(p[5],'Papas fritas');a.equal(p[6],4200);
});
