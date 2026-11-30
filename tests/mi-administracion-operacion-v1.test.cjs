'use strict';
const test=require('node:test'), assert=require('node:assert/strict'),fs=require('node:fs');
const {today,receptionParams,receipts}=require('../lib/mi-administracion-operacion-v1.cjs');
const valid={desde:'2026-11-01',hasta:'2026-11-30',bodega:'serena'};
test('recepciones valida la bodega y fechas de Chile de hasta 31 días',()=>{
 assert.deepEqual(receptionParams(valid),['serena','2026-11-01','2026-11-30']);
 for(const bad of [{bodega:'romo'},{desde:'2026-10-21'},{desde:'2026-11-31'},{hasta:'2026-10-01'}])
  assert.throws(()=>receptionParams({...valid,...bad}),{status:400});
});
test('misma bodega y los mismos movimientos sin tocar inventario ni finanzas',async()=>{
 const queries=[];
 const sql={query:async(statement,params)=>{
  queries.push(statement);
  assert.match(statement,/^(SELECT|WITH) /);
  assert.doesNotMatch(statement,/\b(INSERT|UPDATE|DELETE)\b/);
  assert.deepEqual(params,['serena','2026-11-01','2026-11-30']);
  assert.match(statement,/America\/Santiago/);
  if(statement.includes('AS recepciones'))return [{nombre:'Pollo',cantidad:'6.000',unidad:'kg',fecha:'2026-11-30T15:00:00Z',responsable:'Turno de prueba',sku:'private',id:'private'}];
  return [{rut_emisor:'12345678-9',tipo_doc:'33',folio:'27',ultima:'2026-11-30T15:00:00Z',articulos:[{nombre:'Pollo',unidad:'kg',facturado:10,recibido:6}]}];
 }};
 const data=await receipts(sql,receptionParams(valid));
 assert.equal(data.bodega,'serena');assert.equal(data.soloLectura,true);
 assert.equal(data.entradas.filas.length,1);
 assert.equal(data.entradas.filas[0].cantidad,6);
 assert.equal(Object.hasOwn(data.entradas.filas[0],'id'),false);
 assert.equal(data.facturas.filas[0].articulos[0].pendiente,4);
 assert.equal(queries.length,2);
});
test('un folio no disponible no oculta una recepción verificada y el truncamiento se reconoce',async()=>{
 const data=await receipts({query:async statement=>{
  if(statement.startsWith('WITH'))throw Error('DB');
  return Array.from({length:201},()=>({cantidad:null}));
 }},receptionParams(valid));
 assert.equal(data.entradas.disponible,true);
 assert.equal(data.entradas.limitado,true);
 assert.equal(data.entradas.filas.length,200);
 assert.equal(data.entradas.filas[0].cantidad,null);
 assert.equal(data.facturas.disponible,false);
});
test('Hoy usa la fecha chilena, agrupa la bodega una vez y no inventa caja o actividad',async()=>{
 const d=new Date('2026-12-01T01:00:00.000Z');
 const data=await today({query:async(q,p)=>{
  assert.match(q,/^SELECT (?!.*facts)/);assert.equal(p[0].length,3);
  return [{store_id:'uki:serena',captured_at:'2026-11-30T18:00:00Z'}];
 }},{query:async(q,p)=>{
  assert.match(q,/^SELECT/);assert.deepEqual(p,[['arica','serena']]);
  return [{branch:'serena',fecha:'2026-11-30',created_at:'2026-11-30T17:00:00Z'}];
 }},true,d);
 assert.equal(data.dia,'2026-11-30');assert.equal(data.compartida,true);
 assert.equal(data.bodegas.length,2);assert.equal(data.locales.length,3);
 assert.equal(data.locales[0].reportado,null);
 assert.equal(data.locales[1].reportado,'2026-11-30T18:00:00.000Z');
 assert.equal(data.bodegas[1].dia_revision,'2026-11-30');
 const absent=await today({query:async()=>{throw Error('DB');}},null,false,d);
 assert.ok(absent.locales.every(x=>x.fuente==='no_disponible'));
 assert.ok(absent.bodegas.every(x=>x.fuente==='no_disponible'));
});
test('se conserva el acceso de dueños y las funciones anteriores quedan en rutas visibles',()=>{
 const api=fs.readFileSync('api/mi-administracion-live.js','utf8');
 assert.ok(api.indexOf("if(!await authorized")<api.indexOf("if(action==='hoy_operacion'"));
 const html=fs.readFileSync('public/mi-administracion-duenos.html','utf8');
 for(const [id,nav] of [['resumen','Hoy'],['admin','Finanzas'],['ventas','Ventas'],['negocios','Equipo']]){
  assert.match(html,new RegExp('id="v-'+id+'"'));
  assert.match(html,new RegExp('data-tab="'+id+'"[^>]*><i[^>]*>[^<]+</i>'+nav));
 }
 assert.match(html,/data-tab="locales" aria-label="Operación locales"/);
 for(const route of ['recetas','informes','recepciones','locales','gastos','estadisticas'])assert.match(html,new RegExp('data-go="'+route+'"'));
 assert.match(html,/data-owner-entry="factura"/);
 const ids=[...html.matchAll(/\sid="([^"]+)"/g)].map(m=>m[1]);
 assert.equal(new Set(ids).size,ids.length);
 assert.doesNotThrow(()=>new (require('node:vm').Script)(html.split('<script type="module">')[1].split('</script>')[0].replace(/^import[^\n]*\n/gm,'')));
});
