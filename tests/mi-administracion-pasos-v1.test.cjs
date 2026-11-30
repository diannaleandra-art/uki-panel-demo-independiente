'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
test('calendarios únicos siempre a mano, los informes validan fechas y el equipo sigue privado',()=>{
 const html=fs.readFileSync('public/mi-administracion-duenos.html','utf8');
 const api=fs.readFileSync('api/mi-administracion-live.js','utf8');
 assert.ok(api.indexOf("if(!await authorized")<api.indexOf("if(action==='exportar_informes'"));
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
test('recetas se abre desde Operación locales y separa el trabajo diario de las herramientas',()=>{
 const html=fs.readFileSync('public/mi-administracion-duenos.html','utf8');
 const stats=html.slice(html.indexOf('id="v-estadisticas"'),html.indexOf('id="v-admin"'));
 const finance=html.slice(html.indexOf('id="v-admin"'),html.indexOf('id="v-locales"'));
 assert.doesNotMatch(stats,/data-go="recetas"/);
 assert.doesNotMatch(finance,/data-go="recetas"/);
 const locales=html.slice(html.indexOf('id="v-locales"'),html.indexOf('id="v-ventas"'));
 assert.match(locales,/<h2>Operación locales<\/h2>/);
 assert.match(locales,/data-go="recetas"/);
 assert.match(html,/<button type="button" class="soft owner-return" data-go="locales">Volver a Operación locales<\/button>/);
 assert.match(html,/id="ownerRecipeCostView">/);
 assert.match(html,/id="ownerRecipeGramsView" hidden>/);
 assert.match(html,/id="ownerRecipeToolsView" hidden>/);
 assert.match(html,/mostrarSeccionReceta\('herramientas'\);\s*\$\('ownerRecipeAdvanced'\)\.open=true;\$\('costRecetasPanel'\)\.open=true/);
 const module=fs.readFileSync('public/mi-administracion-recetas-v1.js','utf8');
 assert.match(module,/consultarRecetas:refresh,consultarPrecios:loadPrices/);
 assert.match(module,/ownerRecipeSimulator.*toggle/);
});

test('Equipo mantiene sus registros, cierres y avisos sin asignaciones de personal',()=>{
 const html=fs.readFileSync('public/mi-administracion-duenos.html','utf8');
 const equipo=html.slice(html.indexOf('id="v-negocios"'),html.indexOf('id="v-informes"'));
 assert.match(equipo,/data-go="recepciones"/);
 assert.match(equipo,/data-go="locales"/);
 assert.match(equipo,/id="ownerTeamNotices"/);
 assert.match(equipo,/Mis negocios y locales/);
 assert.doesNotMatch(equipo,/ownerTeamPanel|ownerTeamUnavailable|Guardar responsables/);
 const api=fs.readFileSync('api/mi-administracion-live.js','utf8');
 assert.doesNotMatch(api,/responsables_disponibilidad|responsables_local|guardar_responsables_local/);
 assert.equal(fs.existsSync('sql/fin-responsables-local-v1.sql'),false);
});
