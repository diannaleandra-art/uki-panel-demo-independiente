'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {manage}=require('../lib/mi-administracion-responsables-v1.cjs');
const id='47278e71-42d5-4156-8d07-6d1d2101d50b';
const nombres={pedidos:' Paula  Demo ',caja:'',recepcion:'Valentina Demo',inventario:''};
test('responsables aislados por local activo y guardado con versión',async()=>{
 let saved;
 const db={query:async(q,p)=>{
  assert.equal(p[0],id);
  if(q.includes('FROM public.fin_sucursales'))return [{id}];
  if(q.startsWith('SELECT'))return saved?[saved]:[];
  if(q.startsWith('INSERT')&&saved)return [];
  if(q.startsWith('UPDATE')&&p[3]!==saved.version)return [];
  saved={sucursal_id:id,version:saved?saved.version+1:1,responsables:JSON.parse(p[1])};
  return [saved];
 }};
 const fresh=await manage(db,'owner',{sucursal_id:id},false);
 assert.deepEqual(fresh,{sucursal_id:id,version:0,responsables:{pedidos:'',caja:'',recepcion:'',inventario:''},actualizado_en:null});
 assert.equal((await manage(db,'owner',{sucursal_id:id,version:0,responsables:nombres},true)).responsables.pedidos,'Paula Demo');
 await assert.rejects(manage(db,'second',{sucursal_id:id,version:0,responsables:nombres},true),{status:409});
 assert.equal((await manage(db,'owner',{sucursal_id:id,version:1,responsables:{...nombres,inventario:'Sofía Demo'}},true)).version,2);
 assert.equal((await manage(db,'owner',{sucursal_id:id},false)).responsables.inventario,'Sofía Demo');
});
test('rechaza datos inválidos antes de consultar y no registra un local eliminado',async()=>{
 const noDb={query:()=>{throw Error('No consultar');}};
 for(const b of [{sucursal_id:'otro'},{sucursal_id:id,version:-1,responsables:nombres},{sucursal_id:id,version:0,responsables:{...nombres,pedidos:'a\nb'}},{sucursal_id:id,version:0,responsables:{...nombres,otro:''}}])
  await assert.rejects(manage(noDb,'owner',b,true),{status:400});
 await assert.rejects(manage({query:async()=>[]},'owner',{sucursal_id:id},false),{status:404});
});
test('calendarios únicos siempre a mano, los informes validan fechas y el equipo sigue privado',()=>{
 const html=fs.readFileSync('public/mi-administracion-duenos.html','utf8');
 const api=fs.readFileSync('api/mi-administracion-live.js','utf8');
 assert.ok(api.indexOf("if(!await authorized")<api.indexOf("if(action==='responsables_local'"));
 const scope=html.slice(html.indexOf('id="filterCard"'),html.indexOf('id="v-resumen"'));
 for(const key of ['from','to']){
  assert.equal((html.match(new RegExp('id="'+key+'"','g'))||[]).length,1);
  assert.match(scope,new RegExp('id="'+key+'" type="date"'));
 }
 assert.ok(scope.indexOf('id="to"')<scope.indexOf('id="globalAdvanced"'));
 assert.match(html,/estadisticas:'ownerStatsFilters',informes:'ownerReportFilters'/);
 assert.match(html,/if\(!fechasDuenosValidas\(\)\)return;/);
 assert.doesNotThrow(()=>new vm.Script(html.split('<script type="module">')[1].split('</script>')[0].replace(/^import[^\n]*\n/gm,'')));
 const ids=[...html.matchAll(/\sid="([^"]+)"/g)].map(m=>m[1]);assert.equal(new Set(ids).size,ids.length);
});
test('recetas se abre desde Finanzas y separa el trabajo diario de las herramientas',()=>{
 const html=fs.readFileSync('public/mi-administracion-duenos.html','utf8');
 const stats=html.slice(html.indexOf('id="v-estadisticas"'),html.indexOf('id="v-admin"'));
 const finance=html.slice(html.indexOf('id="v-admin"'),html.indexOf('id="v-locales"'));
 assert.doesNotMatch(stats,/data-go="recetas"/);
 assert.match(finance,/data-go="recetas"/);
 assert.match(html,/id="ownerRecipeCostView">/);
 assert.match(html,/id="ownerRecipeGramsView" hidden>/);
 assert.match(html,/id="ownerRecipeToolsView" hidden>/);
 assert.match(html,/mostrarSeccionReceta\('herramientas'\);\s*\$\('ownerRecipeAdvanced'\)\.open=true;\$\('costRecetasPanel'\)\.open=true/);
 const module=fs.readFileSync('public/mi-administracion-recetas-v1.js','utf8');
 assert.match(module,/consultarRecetas:refresh,consultarPrecios:loadPrices/);
 assert.match(module,/ownerRecipeSimulator.*toggle/);
});
