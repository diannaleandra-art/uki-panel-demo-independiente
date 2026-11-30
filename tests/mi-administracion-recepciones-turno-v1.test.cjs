'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const receipts=require('../lib/mi-administracion-recepcion-compra-v1.cjs');
const turn=require('../lib/fin-resumen-turno-v1.cjs');
const {today}=require('../lib/mi-administracion-operacion-v1.cjs');
const endpoint=require('../api/inventario-ventas-live.js');

const uid='10000000-1000-4000-8000-100000000000';
const receipt={bodega:'serena',rut_emisor:'12.345.678-5',tipo_doc:'33',folio:'00027'};
const summary={kind:'resumen_turno_v1',store:'uki:serena',revision:7,fecha_operativa:'2026-11-30',en_curso:4,por_cobrar:2,cobrado:38000};
test('verifica la recepción y el alcance de una posible compra sin modificar datos',async()=>{
 const calls=[];
 const fin={query:async(q,p)=>{assert.match(q,/^SELECT/);calls.push([q,p]);return [];}};
 const inv={query:async(q,p)=>{
  assert.match(q,/^SELECT 1 FROM public.uki_factura_recepciones_live/);
  assert.deepEqual(p,['serena','12345678-5','33','00027']);return [1];
 }};
 for(const shared of [true,false]){
  calls.length=0;
  assert.deepEqual(await receipts.manage(fin,inv,receipt,shared),{compra:null,candidatas:[],limitado:false});
  assert.equal(calls.length,2);
  assert.equal(calls[1][1][4].length,shared?2:1);
  assert.match(calls[1][0],/m\.tipo='compra' AND m\.fuente='factura'/);
  assert.match(calls[1][0],/fin_compra_repartos/);
 }
 await assert.rejects(receipts.manage(fin,{query:async()=>[]},receipt,true),{status:404});
 await assert.rejects(receipts.manage(fin,inv,{...receipt,compra_id:uid},true,{action:'vincular'}),{status:400});
});
test('vincular y quitar un vínculo escribe solo en la tabla de relaciones',async()=>{
 const inventory={query:async(q)=>{assert.match(q,/^SELECT/);return [1];}};
 let linked=false;
 const finance={query:async(q,p)=>{
  assert.match(q,/^(?:INSERT INTO|DELETE FROM|SELECT compra_id FROM) public\.fin_compra_recepcion_v1/);
  if(q.startsWith('INSERT')){
   assert.equal(p.at(-2),uid);assert.equal(p.at(-1),'dueño');
   if(linked)return [];
   linked=true;return [{compra_id:uid}];
  }
  if(q.startsWith('DELETE')){assert.equal(p.at(-1),uid);if(!linked)return [];linked=false;}
  return [{compra_id:uid}];
 }};
 const confirmed={...receipt,compra_id:uid,confirmado:true};
 const options={action:'vincular',uid:'dueño'};
 assert.deepEqual(await receipts.manage(finance,inventory,confirmed,true,options),{vinculado:true});
 assert.deepEqual(await receipts.manage(finance,inventory,confirmed,true,options),{vinculado:true});
 assert.deepEqual(await receipts.manage(finance,inventory,confirmed,true,{action:'desvincular'}),{desvinculado:true});
 await assert.rejects(receipts.manage(finance,inventory,confirmed,true,{action:'desvincular'}),{status:409});
});
test('el resumen acepta solo números mínimos de la sucursal autorizada',async()=>{
 const allowed=endpoint._testing.allowed.get('https://diannaleandra-art.github.io');
 assert.deepEqual(turn.validate(summary,allowed),summary);
 for(const bad of [{store:'romo:serena'},{revision:0},{fecha_operativa:'2026-11-31'},{cliente:'Privado'},{cobrado:-1},{por_cobrar:0.5}]){
  assert.throws(()=>turn.validate({...summary,...bad},allowed));
 }
 assert.deepEqual(await turn.save({query:async(q,p)=>{
  assert.match(q,/WHERE actual\.revision<excluded\.revision/);
  assert.deepEqual(p,['uki:serena',7,'2026-11-30',4,2,38000]);return [];
 }},summary),{ok:true,guardado:false});
});
test('banderas de resumen y consumo son independientes y requieren entorno de producción',()=>{
 const base={UKI_FIN_PRIVATE_ENABLED:'true',VERCEL_ENV:'production',
  UKI_FIN_PRIVATE_DATABASE_URL:'postgresql://test:fixture@ep-silent-cloud-b57g2l4g.c-7.us-east-2.aws.neon.tech/example'};
 const env={...base,UKI_RESUMEN_TURNO_DUENOS_ENABLED:'true'};
 assert.ok(endpoint._testing.config(env,'turno'));assert.equal(endpoint._testing.config(env),null);
 assert.equal(endpoint._testing.config({...env,VERCEL_ENV:'preview'},'turno'),null);
 assert.equal(endpoint._testing.config({...base,UKI_CONSUMO_VENTAS_LIVE_ENABLED:'true'},'turno'),null);
});
test('Hoy no confunde una caja sin datos con una caja de cero ni mezcla locales',async()=>{
 const fin={query:async(q)=>q.includes('resumen_turno_duenos')?[
  {store_id:'uki:arica',fecha_operativa:'2026-11-29',recibido_en:'2026-11-30T00:00:00Z',en_curso:0,por_cobrar:0,cobrado:0},
  {store_id:'romo:serena',fecha_operativa:'2026-11-30',recibido_en:'2026-11-30T13:00:00Z',en_curso:3,por_cobrar:1,cobrado:'13000'},
 ]:[]};
 const now=new Date('2026-11-30T13:10:00Z'),result=await today(fin,null,true,now,true);
 assert.equal(result.locales[0].resumen.cobrado,0);
 assert.equal(result.locales[0].resumen.fecha,'2026-11-29');
 assert.equal(result.locales[1].actividad,'sin_datos');
 assert.equal(result.locales[1].resumen,null);
 assert.equal(result.locales[2].resumen.cobrado,13000);
 const fail=await today({query:async()=>{throw Error('No table');}},null,true,now,true);
 assert.ok(fail.locales.every(x=>x.actividad==='no_disponible'&&x.resumen===null));
});
test('emisor limita metadatos, origen lógico y revisiones, sin bloquear los pedidos',async()=>{
 const sources=[];
 const window={ukiInventarioToken:async()=>'test-token',
  ukiProyectarTurnoConfirmado:()=>({...summary,telefono:'privado',pedidos:[{}]})};
 const get=async(url,request)=>{sources.push([url,JSON.parse(request.body)]);return {ok:true,json:async()=>({ok:true})};};
 vm.runInNewContext(fs.readFileSync('firebase/uki-resumen-turno-live.js','utf8'),{window,fetch:get,AbortSignal,setTimeout});
 await window.ukiEnviarResumenTurnoLive({suc:'Uki La Serena',pedidos:[{nombre:'privado'}]},'Uki La Serena',7);
 await window.ukiEnviarResumenTurnoLive({suc:'Uki La Serena'},'Uki La Serena',6);
 await window.ukiEnviarResumenTurnoLive({suc:'Uki La Serena'},'Uki Regimiento Arica',8);
 assert.equal(sources.length,1);
 assert.deepEqual(sources[0][1],summary);
 const html=fs.readFileSync('firebase/uki-sushi-local.html','utf8');
 assert.match(html,/actualRespaldado===true&&consumoCtx\?\.suc===consumoCloud\.sucursal\)void window\.ukiPublicarConsumoLive/);
 assert.match(fs.readFileSync('firebase/uki-inventario-admin-embebido.js','utf8'),/window\.ukiPublicarConsumoLive=async function\(state,suc,revision\)\{\s*void window\.ukiEnviarResumenTurnoLive\?\.\(state,suc,revision\)/);
});
test('la vista separa cajas y pide confirmación antes de vincular y desvincular',async()=>{
 const {crearVistaOperacion}=await import('../public/mi-administracion-operacion-v1.mjs');
 class Element{
  constructor(tag){this.tag=tag;this.children=[];this.hidden=false;this.options=[{}];this.value='';}
  set textContent(t){this.text=t;this.children=[];}
  get textContent(){return (this.text||'')+this.children.map(c=>c.textContent).join(' ');}
  append(el){this.children.push(el);}
  replaceChildren(){this.children=[];}
  setAttribute(k,v){this[k]=v;}
  find(tag,text){return (this.tag===tag&&this.textContent===text?this:null)||this.children.map(c=>c.find(tag,text)).find(Boolean);}
 }
 const state=new Map(),$=id=>{if(!state.has(id))state.set(id,new Element(id));return state.get(id);};
 $('ownerReceiptBranch').value='serena';
 const today=()=>'2026-11-30';
 let acts=[],linked=false,confirmar=false;
 const purchase={id:uid,proveedor:'Proveedor de prueba',referencia:'Factura 27',estado:'pendiente',negocio:'Uki',local:'La Serena',fecha:today(),monto:34000};
 const view=crearVistaOperacion({$,today,getSession:()=>'fixture',confirmar:()=>confirmar,doc:{createElement:tag=>new Element(tag)},
  api:async(action,fields)=>{
   if(action==='hoy_operacion')return {dia:today(),consultado:'2026-11-30T19:00:00Z',compartida:true,bodegas:[],locales:[
    {store:'uki:arica',actividad:'sin_datos'},
    {store:'uki:serena',resumen:{fecha:today(),confirmado:'2026-11-30T19:00:00Z',en_curso:1,por_cobrar:0,cobrado:34000}},
    {store:'romo:serena',resumen:{fecha:'2026-11-29',confirmado:'2026-11-30T00:05:00Z',en_curso:0,por_cobrar:0,cobrado:0}}]};
   if(action==='recepciones_equipo')return {bodega:fields.bodega,compartida:true,entradas:{disponible:true,filas:[]},
    facturas:{disponible:true,filas:[{...receipt,articulos:[{nombre:'Arroz',unidad:'kg',facturado:10,recibido:6,pendiente:4}]}]}};
   if(action==='consulta_compra_recepcion')return linked?{compra:purchase,candidatas:[]}:{compra:null,candidatas:[purchase]};
   if(['vincular_compra_recepcion','desvincular_compra_recepcion'].includes(action)){
    assert.equal(fields.confirmado,true);
    assert.equal(fields.compra_id,uid);
    acts.push(action);linked=action==='vincular_compra_recepcion';return {};
   }
   throw Error(action);
  }});
 await $('ownerOpsReload').onclick();
 const stores=$('ownerOpsStores');
 assert.match(stores.textContent,/todavía no ha enviado un resumen/);
 assert.match(stores.textContent,/\$34\.000/);
 assert.match(stores.textContent,/Datos del día operativo 29\/11\/2026/);
 await view.abrirRecepciones();
 const invoices=$('ownerReceiptInvoices');
 const click=label=>invoices.find('button',label).onclick();
 await click('Ver compra y pago');
 assert.match(invoices.textContent,/Por recibir 4 kg/);
 assert.match(invoices.textContent,/Por pagar/);
 await click('Vincular esta compra');
 assert.deepEqual(acts,[]);
 confirmar=true;
 await click('Vincular esta compra');
 assert.match(invoices.textContent,/Compra vinculada · Por pagar/);
 await click('Quitar vínculo');
 assert.deepEqual(acts,['vincular_compra_recepcion','desvincular_compra_recepcion']);
});
