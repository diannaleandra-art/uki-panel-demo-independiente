'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const {entornoGestionRomoAutorizado:read,escrituraGestionRomoAutorizada:write}=require('../lib/romo-entorno-gestion.cjs');
const {entornoPanelRomoAutorizado:operativo}=require('../lib/romo-entorno-panel.cjs');
const {config}=require('../api/romo-carta-ediciones-seguras-qa.js')._internalQA;
const {resolverOrigenLecturaUnificadaRomoQA:origin}=require('../lib/romo-origen-seguro-qa.cjs');
const admin=require('../lib/romo-carta-administracion-qa.cjs');
const prod={VERCEL_ENV:'production',VERCEL_GIT_COMMIT_REF:'release/romo-panel-catalogo-v51-20261219',VERCEL_PROJECT_ID:'prj_5VHLcRLvLuPdaSX4ED4peRVCU2LU',VERCEL_URL:'romos-sushi-panel-simulacion-diannaleandra-7046.vercel.app',ROMO_PANEL_ISOLATED_PROJECT:'romos-sushi-panel',ROMO_PANEL_PRODUCTION_ENABLED:'true',ROMO_PANEL_ALLOWED_ORIGIN:'https://romos-sushi-panel.vercel.app',ROMO_CARTA_ALLOWED_ORIGIN:'https://romos-sushi-serena.vercel.app',ROMO_ADMIN_PRODUCTION_ENABLED:'true',ROMO_ADMIN_PRODUCTION_WRITE_ENABLED:'true',ROMO_CARTA_EDICIONES_QA_ENABLED:'true',ROMO_CARTA_EDICIONES_ESCRITURA_QA_ENABLED:'true',ROMO_PROMOCIONES_PUBLICACION_ENABLED:'true',ROMO_PRIVATE_DATABASE_HOST:'test.neon.tech',ROMO_PRIVATE_DATABASE_URL:'postgres://romos_app_service:test@test.neon.tech/romos_sushi'};
test('cada nueva release Romo conserva acceso propietario a catálogo, sin abrir operaciones',()=>{
 for(const ref of ['release/romo-panel-catalogo-v51-20261219','release/romo-panel-catalogo-v52','release/ajuste-visual-v100']){
  const e={...prod,VERCEL_GIT_COMMIT_REF:ref};assert.equal(read(e),true);assert.equal(write(e),true);assert.equal(operativo(e),false);assert.equal(config(e).carta,'https://romos-sushi-serena.vercel.app');assert.equal(config(e).write,true);
 }
});
test('bloquea otro proyecto, main, host ajeno y banderas desactivadas',()=>{
 for(const e of [{...prod,VERCEL_PROJECT_ID:'otro'},{...prod,VERCEL_URL:'uki-sushi-inventario-abc-diannaleandra-7046.vercel.app'},{...prod,VERCEL_GIT_COMMIT_REF:'main'},{...prod,ROMO_PANEL_ALLOWED_ORIGIN:'https://otro.example'},{...prod,ROMO_PANEL_PRODUCTION_ENABLED:'false'},{...prod,ROMO_ADMIN_PRODUCTION_ENABLED:'false'}]){
  assert.equal(read(e),false);assert.equal(write(e),false);assert.equal(config(e),null);
 }
 assert.equal(config({...prod,ROMO_CARTA_EDICIONES_QA_ENABLED:'false'}),null);
 assert.equal(config({...prod,ROMO_CARTA_CATALOGO_QA_ORIGIN:'https://otro.example'}),null);
 assert.equal(config({...prod,UKI_INVENTARIO_LIVE_DATABASE_URL:'postgres://abc:test@test.neon.tech/other'}),null);
});
test('banderas privadas y editor independiente: no activar escritura al abrir lectura',()=>{
 assert.equal(write({...prod,ROMO_ADMIN_PRODUCTION_WRITE_ENABLED:'false'}),false);
 assert.equal(config({...prod,ROMO_ADMIN_PRODUCTION_WRITE_ENABLED:'false'}).write,false);
 assert.equal(config({...prod,ROMO_CARTA_EDICIONES_ESCRITURA_QA_ENABLED:'false'}).write,false);
 const e={...prod,VERCEL_ENV:'preview',VERCEL_GIT_COMMIT_REF:'preview/romo-gestion-catalogo-v52-20261219',ROMO_ADMIN_CATALOGO_PREVIEW_ENABLED:'true',ROMO_CARTA_CATALOGO_QA_ORIGIN:prod.ROMO_CARTA_ALLOWED_ORIGIN,ROMO_CARTA_ADMIN_ESCRITURA_QA_ENABLED:'true'};
 assert.equal(read(e),true);assert.equal(write(e),false);assert.equal(config(e).write,false);assert.equal(operativo(e),false);
 assert.equal(read({...e,ROMO_ADMIN_CATALOGO_PREVIEW_ENABLED:'false'}),false);
});
test('solo iframe del servidor autorizado; ningún origen compartido puede escribir',()=>{
 const panel=prod.ROMO_PANEL_ALLOWED_ORIGIN;
 assert.ok(origin({method:'GET',headers:{host:'romos-sushi-panel.vercel.app'}},panel));
 assert.ok(origin({method:'POST',headers:{origin:panel}},panel));
 assert.equal(origin({method:'POST',headers:{origin:'https://diannaleandra-art.github.io'}},panel),null);
 assert.equal(origin({method:'POST',headers:{host:'romos-sushi-panel.vercel.app'}},panel),null);
 assert.equal(origin({method:'POST',headers:{origin:'https://otro.example'}},panel,'https://otro.example'),null);
});
test('rutas de administración y fotografía rechazan sin cuenta Google de dueño aun con flags activos',async()=>{
 const Module=require('node:module'),load=Module._load,prev={...process.env};let called=0;
 const endpoints=[require('../api/romo-carta-administracion-qa.js'),require('../api/romo-carta-fotos-qa.js'),require('../api/romo-carta-ediciones-seguras-qa.js')];
 const response=()=>({headers:{},setHeader(k,v){this.headers[k]=v},status(n){this.code=n;return this},json(b){this.body=b;return this},end(){return this}});
 Module._load=function(name,...args){if(name==='@neondatabase/serverless')return {neon:()=>({query:async()=>{called++;throw Error('Una solicitud anónima no debe consultar BD')}})};return load.call(this,name,...args)};
 try{Object.assign(process.env,prod);delete process.env.ROMO_CARTA_CATALOGO_QA_ORIGIN;
  for(const endpoint of endpoints){const r=response();await endpoint({method:'GET',query:{sku:'promo:00000000-0000-4000-8000-000000000001'},headers:{host:'romos-sushi-panel.vercel.app'}},r);assert.equal(r.code,403);assert.match(r.body.error,/dueños/i);}
  assert.equal(called,0);
 }finally{Module._load=load;for(const k of Object.keys(process.env))if(!Object.hasOwn(prev,k))delete process.env[k];Object.assign(process.env,prev)}
});
const store='romo:serena',identity={brand:'romo',role:'duenos',userId:'dueño-prueba'.replace('ñ','n'),branches:['serena']};
const base={ok:true,storeId:store,brand:'romo',branch:'serena',readOnly:true,source:'carta-aprobada-en-codigo',categories:['entradas','mensual','premium','clasicas','salsas'].map(slug=>({slug,nombre:slug})),products:Array.from({length:40},(_,i)=>({sku:'dish:test-'+i,name:'Producto '+i,price:1000,kind:'dish',categoriaSlug:'entradas',available:true,description:''})),ingredients:Array.from({length:20},(_,i)=>({sku:'ingredient:test-'+i,name:'Ingrediente '+i}))};
const hash=crypto.createHash('sha256').update(JSON.stringify({storeId:store,categories:base.categories,products:base.products,ingredients:base.ingredients})).digest('hex');
const ids=[1,2,3].map(i=>'00000000-0000-4000-8000-00000000000'+i);
const cfg={promoType:'sushi',rollCount:3,piecesPerRoll:12,sauceCount:2,korokes:0,payments:['efectivo','transferencia']};
const promos=ids.map((id,i)=>({sku:'monthly:romoq-'+id,name:'Promo prueba '+i,description:'Sushi',price:9500+i*500,available:true,categoriaSlug:'mensual',config:{...cfg},photoVersion:i+1}));
function fixture(){return {store_id:store,revision:17,base_sha256:hash,contenido:{storeId:store,revision:17,overrides:{},gestion:{categories:[],products:[],promotions:structuredClone(promos)}}};}
test('editar otra categoría o producto conserva toda promoción y su versión de foto',async()=>{
 const lib=await import('../lib/romo-carta-ediciones-seguras-qa.mjs'),row=fixture();
 const shared={carta:base,row,identity,expectedRevision:17,baseSha256:hash,motivo:'Prueba cambio carta'};
 const cat=lib.prepararGestionRomoQA({...shared,action:'category-create',fields:{nombre:'Novedades'}});
 assert.deepEqual(cat.contenido.gestion.promotions,promos);assert.equal(cat.revision,18);
 const product=lib.prepararCambioRomoQA({...shared,sku:'dish:test-0',patch:{price:1200}});
 assert.deepEqual(product.contenido.gestion.promotions,promos);
 assert.deepEqual(row.contenido.gestion.promotions,promos);
 assert.throws(()=>lib.prepararGestionRomoQA({...shared,expectedRevision:16,action:'category-create',fields:{nombre:'Nueva'}}),/cambi/i);
 const changed={...base,products:base.products.map((p,i)=>i===0?{...p,name:'Nueva referencia'}:p)};
 assert.throws(()=>lib.prepararGestionRomoQA({...shared,carta:changed,action:'category-create',fields:{nombre:'Nueva'}}),/concilia/i);
});
test('editar y publicar una promoción conserva el SKU, fotografía y las otras promociones; no publica sin foto',async()=>{
 const lib=await import('../lib/romo-carta-ediciones-seguras-qa.mjs');
 let row=fixture(),photo=1;const wanted=ids[0],draft={store_id:store,revision:14,contenido:{...admin.empty(),promotions:[{sku:'promo:'+wanted,name:'Promo editada',description:'Sushi',price:9900,available:true,...cfg}]}};
 const db={query:async(q,args)=>{if(q.startsWith('SELECT store_id,revision,base_sha256,contenido'))return [row];if(q.startsWith('SELECT store_id,revision,contenido'))return [draft];if(q.startsWith('SELECT version FROM'))return photo?[{version:photo}]:[];if(q.includes('locked_photo')){assert.equal(args[11],photo);row={...row,revision:row.revision+1,contenido:JSON.parse(args[3])};return [{revision:row.revision}];}throw Error('Consulta inesperada');}};
 const options={db,carta:base,identity,adminRevision:14,commercialRevision:17,sku:'promo:'+wanted,retirar:false,motivo:'Prueba edición promo'};
 const result=await lib.publicarPromoRomoQA(options);assert.equal(result.revisionComercial,18);
 assert.equal(row.contenido.gestion.promotions[0].sku,promos[0].sku);assert.equal(row.contenido.gestion.promotions[0].photoVersion,1);assert.equal(row.contenido.gestion.promotions[0].price,9900);
 assert.deepEqual(row.contenido.gestion.promotions.slice(1),promos.slice(1));
 photo=0;await assert.rejects(lib.publicarPromoRomoQA({...options,commercialRevision:18}),/fotografía/i);
 assert.equal(row.revision,18);
});
