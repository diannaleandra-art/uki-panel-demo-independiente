'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const source=fs.readFileSync(process.env.UKI_EDITOR_SOURCE||path.join(__dirname,'../firebase/uki-carta-precios-admin.js'),'utf8');
class El {
 constructor(tag,id=''){this.tagName=tag;this.id=id;this.children=[];this.style={};this.dataset={};this.value='';this.textContent='';this.isConnected=true;}
 append(...xs){this.children.push(...xs);}
 replaceChildren(...xs){for(const el of this.children)if(el instanceof El)el.isConnected=false;this.children=xs;}
 setAttribute(){}
 add(x){this.append(x);}
 remove(){this.isConnected=false;}
 querySelector(){return null;}
}
const walk=n=>[n,...n.children.filter(x=>x instanceof El).flatMap(walk)];
const deferred=()=>{let resolve,reject;const promise=new Promise((r,j)=>{resolve=r;reject=j});return {promise,resolve,reject};};
const tick=async()=>{for(let i=0;i<20;i++)await Promise.resolve();};
function fixture(){
 const fields=Object.fromEntries(['invBranch','ukiPreciosPanel','ukiPriceList','ukiPromosListaResumen','ukiCategoriesList','ukiCategoriaAsignaciones','ukiPriceMessage','ukiPriceCreate','ukiPromoCreate','ukiCategoryCreate'].map(id=>[id,new El('div',id)]));
 fields.invBranch.value='arica';const sent=[],pending=[],photos=[],paint=[];
 const win={ukiInventarioPanelHTML(){return ''},ukiInventarioMontar(){},confirm:()=>true};
 const context={window:win,location:{hostname:'diannaleandra-art.github.io'},document:{getElementById:id=>fields[id]||null,createElement:t=>new El(t)},Option:class extends El{constructor(t,v){super('option');this.textContent=t;this.value=v}},console,AbortSignal,fetch:async(url)=>{const branch=new URL(url).searchParams.get('branch');const d=deferred();photos.push({branch,d});const result=await d.promise;return {ok:true,json:async()=>({ok:true,branch,items:Object.keys(result).map(sku=>({sku,version:1}))})};}};
 // Execute the actual module with injected fake transport and render observers; no live calls.
 const code=source.replace(/\}\)\(\);\s*$/, `
 request=async(api,action,fields,branch)=>{sent.push({action,fields,branch});if(action==='listar'){const d=deferred();pending.push({branch,d});return d.promise;}return {ok:true,branch};};
 renderCategories=()=>paint.push(['categorias',state.branch,state.items.map(x=>x.name)]);
 renderPrices=()=>paint.push(['precios',state.branch,state.items.map(x=>x.name)]);
 renderPromoResumen=()=>paint.push(['promos',state.branch,state.items.map(x=>x.name)]);
 window.test={state,loadPrices,line,extraProducto,photoControls,clear:typeof invalidateCatalog==='function'?invalidateCatalog:()=>{},}; 
 })();`);
 Object.assign(context,{sent,pending,photos,paint,deferred});
 vm.runInNewContext(code,context);
 const api=win.test;api.state.branch='arica';api.state.ready=true;
 const swap=branch=>{fields.invBranch.value=branch;api.clear(branch);api.state.branch=branch;};
 const data=(branch,name)=>({ok:true,branch,items:[{sku:'dish:shared',name,price:9000,version:0,kind:'dish',available:true}],categorias:[],promocionesHabilitadas:true,categoriasDescuentosHabilitados:true,adicionalesHabilitados:true});
 return {api,fields,sent,pending,photos,paint,swap,data};
}

test('ficha antigua de precio, descuento y categoría no escribe en otro local',async()=>{
 const f=fixture(),p={sku:'dish:shared',name:'Arica',price:9000,version:0,kind:'dish',available:true}; 
 const card=f.api.line(p);const save=walk(card).find(x=>x.textContent==='Guardar precio');walk(card).find(x=>x.tagName==='input').value='9100';
 const extra=f.api.extraProducto(p);const discount=walk(extra).find(x=>x.textContent==='Guardar descuento');walk(extra).find(x=>x.tagName==='input').value='10';
 const category=walk(extra).find(x=>x.textContent==='Guardar categoría');
 f.swap('serena');void save.onclick();void discount.onclick();void category.onclick();await tick();
 assert.equal(f.sent.filter(x=>x.action!=='listar').length,0);
});

test('una ficha vigente sigue guardando en su propia sucursal',async()=>{
 const f=fixture(),card=f.api.line({sku:'dish:shared',name:'Arica',price:9000,version:0,kind:'dish',available:true});
 walk(card).find(x=>x.tagName==='input').value='9100';const action=walk(card).find(x=>x.textContent==='Guardar precio').onclick();
 await tick();assert.equal(f.sent[0].branch,'arica');assert.equal(f.sent[0].fields.price,9100);
 f.pending[0].d.resolve(f.data('arica','Arica vigente'));await tick();f.photos[0].d.resolve({});await action;
});

test('carga anterior con fotos lentas no pinta el catálogo de Arica en Serena',async()=>{
 const f=fixture();const first=f.api.loadPrices();await tick();f.pending[0].d.resolve(f.data('arica','Arica antigua'));await tick();
 assert.equal(f.photos.length,1);
 f.swap('serena');const second=f.api.loadPrices();await tick();f.pending[1].d.resolve(f.data('serena','Serena vigente'));await tick();
 f.photos[1].d.resolve({serena:1});await second;f.photos[0].d.resolve({arica:1});await first;
 assert.equal(f.api.state.items[0].name,'Serena vigente');assert.deepEqual(Object.keys(f.api.state.photos),['serena']);
 assert.equal(f.paint.filter(x=>x[1]==='serena'&&x[2].includes('Arica antigua')).length,0);
 assert.equal(f.paint.filter(x=>x[0]==='precios').length,1);
});

test('una respuesta equivocada no muestra fichas editables ni habilita altas',async()=>{
 const f=fixture();f.swap('serena');const result=f.api.loadPrices();await tick();f.pending[0].d.resolve(f.data('arica','Arica incorrecta'));await tick();
 // El editor nuevo rechaza la respuesta antes de consultar fotos.
 if(f.photos.length)f.photos[0].d.resolve({});await result;
 assert.equal(f.api.state.ready,false);assert.equal(f.api.state.items.length,0);assert.equal(f.fields.ukiPriceCreate.disabled,true);
});

test('cambiar de sucursal elimina las fichas y precios anteriores durante la carga',()=>{
 const f=fixture();const old=new El('article');f.fields.ukiPriceList.append(old);f.api.state.photos={old:1};f.api.state.categorias=[{slug:'old'}];
 f.swap('serena');assert.equal(f.fields.ukiPriceList.children.length,0);assert.equal(f.api.state.ready,false);assert.equal(Object.keys(f.api.state.photos).length,0);
 assert.equal(f.fields.ukiPriceCreate.disabled,true);
});
