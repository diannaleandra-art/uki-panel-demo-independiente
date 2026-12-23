'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
require('../firebase/uki-retiro-rapido.js');const lib=globalThis.UkiRetiroRapido;
const catalog=[{sku:'classic:36',kind:'classic',nombre:'Sushi clásico 36 piezas',precio:11800,piezas:36,rolls:3,pagos:[]}];
for(const romo of [false,true])test((romo?'Romo':'Uki')+' conserva armados de nota rápida y adicional manual explícito',()=>{
 const ctx=romo?{classic:{vegetales:[],proteinas:[],envolturas:[]}}:[];
 const rows=lib.parse('36 piezas clásicas\nCarnes cebolla caramelizada tempura\npollo piña panco',catalog,romo,ctx);
 assert.equal(rows.length,1);assert.equal(rows[0].rollLines.length,2);assert.equal(rows[0].rollLines[0].prot,'carne');assert.equal(rows[0].rollLines[1].wrap,'panko');
 let q=lib.quoteRow(catalog[0],rows[0],romo,ctx);assert.equal(q.total,null);assert.deepEqual(q.manualExtras,[{name:'cebolla caramelizada',cant:1}]);
 const included=lib.quoteRow(catalog[0],rows[0],romo,ctx,{'cebolla caramelizada':'0'}),extra=lib.quoteRow(catalog[0],rows[0],romo,ctx,{'cebolla caramelizada':'500'});
 assert.equal(extra.total-included.total,500);assert.equal(lib.quoteRow(catalog[0],rows[0],romo,ctx,{'cebolla caramelizada':''}).total,null);
 assert.equal(lib.quoteRow(catalog[0],rows[0],romo,ctx,{'cebolla caramelizada':'-10'}).total,null);
 });
test('an ingredient explicitly unavailable cannot be priced manually',()=>{
 const ctx=[{category:'vegetal',name:'Cebolla caramelizada',available:false,surcharge:500,surfaces:['classic']}];
 const rows=lib.parse('36 piezas clásicas\nCarne cebolla caramelizada tempura',catalog,false,ctx);
 assert.equal(lib.quoteRow(catalog[0],rows[0],false,ctx,{'cebolla caramelizada':'500'}).total,null);
});
test('UI keeps unsaved price inputs and diagnoses receipt readiness without changing guard',()=>{
 const html=fs.readFileSync(path.join(__dirname,'../firebase/uki-sushi-local.html'),'utf8');
 assert.match(html,/oninput="ukiRetiroImporteEntrada\(this\)"/);
 assert.match(html,/if\(!forzar&&root\.contains\(document\.activeElement\)/);
 assert.match(html,/if\(window\.ukiPuedeRecibirMP\?\.\(\)!==true\)\{mpMostrarConexion\('esperando que termine el guardado'\)/);
 assert.doesNotMatch(html,/mpMostrarConexion\('en pausa mientras trabajas'\)/);
 assert.match(html,/void mpActualizarConexion\(\)/);
 assert.match(html,/await mpConPlazo\(mpNativeGateway\.heartbeat\(branch,rev,manifest\.generacion\),20000\)/);
});
