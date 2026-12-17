'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'../api/uki-carta-precios-live.js'),'utf8');
const clone=x=>JSON.parse(JSON.stringify(x));
const sauce={sku:'extra:aji-1234abcd',kind:'extra',group_key:'salsas',name:'Ají',description:'',price:900,available:true,version:1};
const top={sku:'topping:tofu-1234abcd',kind:'topping',group_key:'fusion',name:'Tofu',description:'',price:1500,available:true,version:1};
const dish={sku:'dish:papitas',kind:'dish',group_key:'entradas',name:'Papitas',description:'',price:3000,available:true,version:1};
const standard={sku:'extra:soya',kind:'extra',group_key:'salsas',name:'Soya adicional',description:'',price:600};
const base=[standard,{sku:'topping:sesamo',kind:'topping',group_key:'fusion',name:'Sésamo',price:1000}];
function fixture({enabled=true,schemaReady=true}={}){
 const env={VERCEL_ENV:'production',UKI_INVENTARIO_LIVE_ENABLED:'true',UKI_INGREDIENTES_ARMADO_ENABLED:'true',UKI_PROMOS_VISIBILIDAD_ENABLED:'true',UKI_CATEGORIAS_DESCUENTOS_ENABLED:'true',UKI_ADICIONALES_PRODUCTOS_ENABLED:enabled?'true':'false'};
 const stores=Object.fromEntries(['arica','serena'].map(branch=>[branch,{products:new Map([sauce,top,dish].map(x=>[x.sku,clone(x)])),vis:new Map(),photos:new Set([sauce.sku,top.sku]),discounts:new Set([sauce.sku,top.sku]),categories:new Set([sauce.sku,top.sku])}]));
 const calls=[],module={exports:{}};
 const sql={query:async(q,p)=>{
  calls.push([q,p]);
  if(q.includes('FROM pg_catalog.pg_constraint'))return [{ready:schemaReady}];
  const [branch,sku,version,value]=p;
  const s=stores[branch];if(!s)throw Error('Sucursal SQL inesperada');
  if(q.startsWith('WITH ')&&q.includes('DELETE FROM public.uki_carta_productos_custom_v1')){
   a.match(q,/vis_retirada AS MATERIALIZED/);a.match(q,/visible=FALSE AND version=\$4 FOR UPDATE/);a.match(q,/branch=\$1 AND sku=\$2 AND version=\$3 AND EXISTS \(SELECT 1 FROM vis_retirada\)/);
   const row=s.products.get(sku),vis=s.vis.get(sku);
   if(!row||row.version!==version||vis?.visible!==false||vis.version!==value)return [];
   for(const table of ['uki_carta_producto_categoria_v1','uki_carta_descuentos_v1','uki_carta_fotos_v1','uki_carta_visibilidad_v1'])a.ok(q.includes('DELETE FROM public.'+table));
   s.products.delete(sku);s.vis.delete(sku);s.photos.delete(sku);s.discounts.delete(sku);s.categories.delete(sku);return [{sku}];
  }
  if(q.startsWith('INSERT INTO public.uki_carta_visibilidad_v1')){
   a.match(q,/ON CONFLICT\(branch,sku\) DO NOTHING/);
   if(s.vis.has(sku))return [];
   const row={sku,visible:version,version:1};s.vis.set(sku,row);return [clone(row)];
  }
  if(q.startsWith('UPDATE public.uki_carta_visibilidad_v1')){
   a.match(q,/WHERE branch=\$1 AND sku=\$2 AND version=\$4 AND visible IS DISTINCT FROM \$3/);
   const row=s.vis.get(sku);if(!row||row.version!==value||row.visible===version)return [];
   row.visible=version;row.version++;return [clone(row)];
  }
  if(q.startsWith('SELECT')){
   if(q.includes('FROM public.uki_carta_productos_custom_v1'))return [...s.products.values()].map(clone);
   if(q.includes('FROM public.uki_carta_visibilidad_v1'))return [...s.vis.values()].map(clone);
   return [];
  }
  throw Error('SQL inesperado '+q);
 }};
 vm.runInNewContext(source+'\n;authorized=async req=>req.headers.authorization==="Bearer owner"?{uid:"owner-test"}:null;',{
  module,exports:module.exports,console,process:{env},require(name){
   if(name==='node:crypto')return {randomUUID:()=> 'aabbccdd-eeff'};
   if(name.includes('uki-inventario-db-live'))return {url:()=> 'fixture/no-network'};
   if(name.includes('uki-catalogo-v1'))return {baseItems:async()=>clone(base)};
   if(name.includes('uki-categorias-descuentos'))return {mostrarDescuento:i=>({precioFinal:i.price})};
   if(name==='@neondatabase/serverless')return {neon:()=>sql};
   throw Error(name);
  }
 });
 async function call(branch,body,token='owner'){
  const result={},res={setHeader(){},status(n){result.status=n;return this;},json(v){result.data=clone(v);return this;},end(){return this;}};
  await module.exports({method:'POST',headers:{authorization:'Bearer '+token,'content-type':'application/json',origin:'https://diannaleandra-art.github.io'},body:{branch,...body}},res);return result;
 }
 return {call,stores,calls};
}
const payload=(action,item,visibility,version=item.version)=>({action,sku:item.sku,expected_version:version,expected_visibility_version:visibility});
test('en ambas Uki, retirar/restaurar y volver a retirar una salsa y un topping; borrar sólo en la sucursal elegida',async()=>{
 for(const branch of ['arica','serena']){
  const f=fixture(),other=branch==='arica'?'serena':'arica';
  for(const product of [sauce,top]){
   a.equal((await f.call(branch,payload('eliminar-producto',product,0))).status,409);
   a.equal((await f.call(branch,payload('retirar-producto',product,0))).status,200);
   a.equal((await f.call(branch,payload('restaurar-producto',product,1))).status,200);
   a.equal((await f.call(branch,payload('eliminar-producto',product,1))).status,409);
   a.equal((await f.call(branch,payload('retirar-producto',product,2))).status,200);
   a.equal((await f.call(branch,payload('eliminar-producto',product,1))).status,409);
   a.equal((await f.call(branch,payload('eliminar-producto',product,3,0))).status,409);
   a.equal((await f.call(branch,payload('eliminar-producto',product,3),'worker')).status,403);
   const deleted=await f.call(branch,payload('eliminar-producto',product,3));a.equal(deleted.status,200);a.equal(deleted.data.eliminado,true);
   const here=f.stores[branch];for(const key of ['products','vis','photos','discounts','categories'])a.equal(here[key].has(product.sku),false);
   a.equal(f.stores[other].products.has(product.sku),true);a.equal(f.stores[other].photos.has(product.sku),true);
   a.equal((await f.call(branch,payload('restaurar-producto',product,3))).status,404);
  }
  a.equal(f.stores[branch].products.has(dish.sku),true);
  a.ok(f.calls.filter(([q])=>q.includes('DELETE')).every(([q,p])=>p[0]===branch&&!/pedido|caja|inventario|timbre|cierres/i.test(q)));
 }
});
test('la protección de originales y los flags no cambian; productos de plato propio conservan eliminación anterior',async()=>{
 const f=fixture({enabled:false});
 for(const [item,version] of [[standard,0],[sauce,1],[top,1],[dish,1]]){
  const i={...item,version};
  a.equal((await f.call('arica',payload('retirar-producto',i,0))).status,200);
  const r=await f.call('arica',payload('eliminar-producto',i,1));
  a.equal(r.status,item===dish?200:409);
 }
 a.equal(f.stores.arica.products.has(sauce.sku),true);
 a.equal(f.stores.arica.products.has(top.sku),true);
 a.equal(f.stores.serena.products.has(dish.sku),true);
});
test('botones reales del panel: borrado sólo de adicionales propios retirados, confirmación y sucursal capturada',async()=>{
 const input={value:'arica'},requests=[],messages=[];
 const window={ukiInventarioPanelHTML:()=>'',ukiInventarioMontar(){},ukiInventarioToken:async()=>'fixture',confirm:()=>true};
 const document={getElementById:id=>id==='invBranch'?input:null,createElement:()=>({style:{},isConnected:true,setAttribute(){}})};
 const js=fs.readFileSync(path.join(__dirname,'../firebase/uki-carta-precios-admin.js'),'utf8');
 const exposed=js.replace(/\}\)\(\);\s*$/, 'window.test={state,eliminarProductoControl,visibilityControl};})();');
 vm.runInNewContext(exposed,{window,document,location:{hostname:'fixture'},console,fetch:async(url,opts)=>{requests.push(clone(JSON.parse(opts.body)));return {ok:true,json:async()=>({ok:true,items:[]})}}});
 const {state,eliminarProductoControl,visibilityControl}=window.test;
 Object.assign(state,{branch:'arica',categoriasDescuentosHabilitados:true,adicionalesHabilitados:true});
 for(const p of [sauce,top]){
  a.equal(eliminarProductoControl({...p,custom:true,visible:true}),null);
  a.equal(eliminarProductoControl({...p,custom:false,visible:false}),null);
  state.adicionalesHabilitados=false;a.equal(eliminarProductoControl({...p,custom:true,visible:false}),null);state.adicionalesHabilitados=true;
  const record={...p,custom:true,visible:false,visibilityVersion:1};
  const button=eliminarProductoControl(record),restore=visibilityControl(record);
  a.ok(button);
  input.value='serena';state.branch='serena';await button.onclick();await restore.onclick();a.equal(requests.length,0);
  input.value='arica';state.branch='arica';button.isConnected=false;await button.onclick();a.equal(requests.length,0);
  button.isConnected=true;window.confirm=()=>false;await button.onclick();a.equal(requests.length,0);window.confirm=()=>true;
 }
});

test('migración pendiente en ambas Uki no cambia lectura, retirada ni restauración, y protege creación/eliminación de adicionales',async()=>{
 for(const branch of ['arica','serena']){
  const f=fixture({schemaReady:false});
  const list=await f.call(branch,{action:'listar'});
  a.equal(list.status,200);a.equal(list.data.adicionalesHabilitados,false);
  a.equal((await f.call(branch,{action:'crear-producto',item:{kind:'extra',group:'salsas',name:'Salsa nueva',description:'',price:500}})).status,503);
  a.equal((await f.call(branch,payload('retirar-producto',sauce,0))).status,200);
  a.equal((await f.call(branch,payload('eliminar-producto',sauce,1))).status,409);
  a.equal((await f.call(branch,payload('restaurar-producto',sauce,1))).status,200);
  a.equal(f.stores[branch].products.has(sauce.sku),true);
  a.equal((await f.call(branch,payload('retirar-producto',dish,0))).status,200);
  a.equal((await f.call(branch,payload('eliminar-producto',dish,1))).status,200);
 }
});
