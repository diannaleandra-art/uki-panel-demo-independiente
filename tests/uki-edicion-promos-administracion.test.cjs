'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'../api/uki-carta-precios-live.js'),'utf8');
const clone=x=>JSON.parse(JSON.stringify(x));
const original={sku:'monthly:sesenta-ahorro',kind:'monthly',group_key:'mensual',name:'Promo 60 piezas',price:16000,config:{rollCount:5,piecesPerRoll:12,size:60}};
const custom={sku:'monthly:promo-fixture-12345',name:'Promo 60 piezas',description:'Sushi',price:16000,available:true,visible:false,published_at:null,roll_count:5,pieces_per_roll:12,size:60,sauce_count:4,korokes:2,payments:['transferencia','debito'],promo_type:'sushi',customizable:true,version:1};
function fixture(){
 const data={arica:new Map([[custom.sku,clone(custom)]]),serena:new Map([[custom.sku,clone(custom)]])},calls=[],module={exports:{}};
 const env={VERCEL_ENV:'production',UKI_INVENTARIO_LIVE_ENABLED:'true',UKI_INGREDIENTES_ARMADO_ENABLED:'true',UKI_PROMOS_VISIBILIDAD_ENABLED:'true',UKI_CATEGORIAS_DESCUENTOS_ENABLED:'true'};
 const sql={query:async(q,p)=>{
  calls.push([q,p]);const [branch,sku]=p,map=data[branch];
  if(q.startsWith('SELECT')){
   if(q.includes('FROM public.uki_carta_promos_custom_v1'))return [...map.values()].map(clone);
   if(q.includes('FROM public.uki_carta_fotos_v1'))return [{photo:1}];
   return [];
  }
  if(q.startsWith('INSERT INTO public.uki_carta_promos_custom_v1')){
   const [,,name,description,price,roll_count,pieces_per_roll,sauce_count,korokes,payments,promo_type,customizable]=p;
   const row={sku,name,description,price,roll_count,pieces_per_roll,size:roll_count*pieces_per_roll,sauce_count,korokes,payments,promo_type,customizable,visible:false,available:true,version:1};map.set(sku,row);return [{sku,version:1,visible:false}];
  }
  if(q.startsWith('UPDATE public.uki_carta_promos_custom_v1')){
   const row=map.get(sku);
   if(q.includes('SET name=')){
    const [,,name,description,price,roll_count,pieces_per_roll,sauce_count,korokes,payments,promo_type,customizable,version]=p;
    if(!row||row.version!==version)return [];
    Object.assign(row,{name,description,price,roll_count,pieces_per_roll,size:roll_count*pieces_per_roll,sauce_count,korokes,payments,promo_type,customizable,version:version+1});return [{sku,version:row.version}];
   }
   if(q.includes('SET visible=')){if(!row||row.version!==p[3])return [];row.visible=p[2];row.version++;return [{sku,visible:row.visible,version:row.version}];}
  }
  if(q.startsWith('WITH eliminado AS')){
   const row=map.get(sku);if(!row||row.visible||row.version!==p[2])return [];map.delete(sku);return [{sku}];
  }
  throw Error('SQL inesperado '+q);
 }};
 vm.runInNewContext(source+'\n;authorized=async req=>req.headers.authorization==="Bearer owner"?{uid:"fixture"}:null;',{
  module,exports:module.exports,console,process:{env},require(name){
   if(name==='node:crypto')return {randomUUID:()=> 'aabbccdd-eeff'};
   if(name.includes('uki-inventario-db-live'))return {url:()=> 'fixture/no-network'};
   if(name.includes('uki-catalogo-v1'))return {baseItems:async()=>clone([original])};
   if(name.includes('uki-categorias-descuentos'))return {mostrarDescuento:i=>({precioFinal:i.price})};
   if(name==='@neondatabase/serverless')return {neon:()=>sql};
   throw Error(name);
  }
 });
 async function call(branch,body,token='owner'){
  const result={},res={setHeader(){},status(n){result.status=n;return this;},json(v){result.data=clone(v);return this;},end(){return this;}};
  await module.exports({method:'POST',headers:{authorization:'Bearer '+token,'content-type':'application/json',origin:'https://diannaleandra-art.github.io'},body:{branch,...body}},res);return result;
 }
 return {call,data,calls,h:module.exports._testing};
}
const item={name:'Promo 60 piezas',description:'Sushi a elección',price:17000,promoType:'sushi',rollCount:5,piecesPerRoll:12,sauceCount:4,korokes:2,payments:['transferencia','debito']};
test('crear, editar y publicar validan piezas y pagos, sin modificar la otra sucursal',async()=>{
 for(const branch of ['arica','serena']){
  const f=fixture(),other=branch==='arica'?'serena':'arica';
  const create=i=>f.call(branch,{action:'crear-promocion',item:i});
  const edit=i=>f.call(branch,{action:'editar-promocion',sku:custom.sku,expected_version:1,item:i});
  for(const op of [create,edit]){
   a.equal((await op({...item,name:'Promo 48 pzas'})).status,400);
   a.equal((await op({...item,payments:['credito']})).status,400);
  }
  a.equal(f.calls.filter(([q])=>/^(INSERT|UPDATE|DELETE)/.test(q)).length,0);
  const edited=await edit(item);a.equal(edited.status,200);
  a.deepEqual(clone(f.data[branch].get(custom.sku).payments),item.payments);
  a.equal(f.data[other].get(custom.sku).price,custom.price);
  // Un borrador antiguo con un error no se altera automáticamente ni se publica.
  const row=f.data[branch].get(custom.sku);row.name='Promo 72 piezas';
  const publish=()=>f.call(branch,{action:'publicar-promocion',sku:custom.sku,expected_version:2});
  a.equal((await publish()).status,409);a.equal(row.visible,false);
  row.name=item.name;a.equal((await publish()).status,200);
  const created=await create(item);a.equal(created.status,201);
  a.equal(f.data[branch].get(created.data.item.sku).visible,false);
  a.equal(f.data[other].size,1);
 }
});
test('la validación no interpreta un combo fijo como sushi; original conserva cantidad, precio y pagos',async()=>{
 const f=fixture();
 const fixed={...item,promoType:'combo',customizable:false,name:'Combo 24 piezas y bebida',description:'24 piezas y bebida',sauceCount:1};
 a.equal(f.h.desajustePiezasPromo(fixed),false);
 a.equal(f.h.validPromo(fixed).rollCount,0);
 a.equal((await f.call('arica',{action:'eliminar-producto',sku:original.sku,expected_version:0,expected_visibility_version:0})).status,409);
 const mismatch=f.h.desajustePiezasPromo({...item,rollCount:6});a.equal(mismatch,true);
 a.equal(f.h.desajustePiezasPromo({...item,name:'Sushi especial'}),false);
});
function domFixture(){
 const nodes=new Map(),node=tag=>({tagName:tag.toUpperCase(),style:{},children:[],isConnected:true,value:'',append(...c){this.children.push(...c);for(const child of c)if(child&&typeof child==='object')child.parentElement=this;},replaceChildren(...c){this.children=[];this.append(...c);},setAttribute(){},insertAdjacentElement(_,child){this.adjacent=child;},add(o){this.append(o);}});
 const window={ukiInventarioPanelHTML:()=>'',ukiInventarioMontar(){},confirm:()=>true};
 const document={getElementById:id=>nodes.get(id)||null,createElement:node,createTextNode:s=>({textContent:s})};
 const js=fs.readFileSync(path.join(__dirname,'../firebase/uki-carta-precios-admin.js'),'utf8');
 const exposed=js.replace(/\}\)\(\);\s*$/, 'window.test={state,conectarMediosPromo,modoMediosPromo,renderPromoResumen,desajustePiezasPromo};line=()=>document.createElement("div");visibilityControl=()=>document.createElement("button");})();');
 vm.runInNewContext(exposed,{window,document,location:{hostname:'fixture'},console});
 return {node,nodes,...window.test};
}
test('el control conserva exactamente los medios preexistentes y permite elegir sólo los habilitados',()=>{
 const f=domFixture();
 for(const list of [['transferencia'],['efectivo','debito'],['transferencia','debito','credito'],['edenred'],['efectivo','transferencia','debito','credito','edenred']]){
  const sel=f.node('select'),read=f.conectarMediosPromo(sel,list);
  a.deepEqual(clone(read()),list);
  if(list.length===1&&list[0]==='transferencia')a.equal(sel.value,'personalizado');
  sel.value='todos';sel.onchange();a.deepEqual(clone(read()),['efectivo','transferencia','debito','edenred']);
  const first=sel.adjacent.children[1].children[0];first.checked=false;first.onchange();
  a.equal(sel.value,'personalizado');a.deepEqual(clone(read()),['transferencia','debito','edenred']);
 }
 a.match(f.desajustePiezasPromo({...item,rollCount:6}),/60 piezas.*72/);
});
test('el resumen real ofrece eliminar definitivamente sólo promociones propias retiradas',()=>{
 const f=domFixture();f.nodes.set('ukiPromosListaResumen',f.node('section'));
 const collect=(el)=>[el.textContent,...el.children.flatMap(collect)];
 f.state.branch='arica';f.state.promocionesHabilitadas=true;f.state.categoriasDescuentosHabilitados=true;
 for(const [own,visible,expected] of [[true,false,true],[true,true,false],[false,false,false]]){
  f.state.items=[{...custom,kind:'monthly',custom:own,visible}];f.renderPromoResumen();
  a.equal(collect(f.nodes.get('ukiPromosListaResumen')).includes('🗑 Eliminar definitivamente'),expected);
 }
});
