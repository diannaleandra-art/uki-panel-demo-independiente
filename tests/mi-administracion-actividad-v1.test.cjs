'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const {actividadLocales,projectCaja}=require('../lib/mi-administracion-actividad-v1.cjs');
const now=new Date('2026-12-01T01:00:00Z'),dia='2026-11-30';
const updated='2026-11-30T14:00:00Z';
const movimiento=(tipo,monto,creado_en=updated,other={})=>({tipo,monto,creado_en,concepto:'Prueba',...other});

test('saldo confirmado es independiente del período. Solo gastos, entradas y traspasos de hoy por dirección',()=>{
 const r=projectCaja('uki:arica',{initialized:true,balance:'24000',updated_at:updated},[
  movimiento('gasto',-2500),movimiento('entrada','4600'),
  movimiento('traspaso_entrada',1000),
  movimiento('traspaso_salida',-3000,updated,{sucursal_destino:'serena',actor_uid:'no-incluir'}),
  movimiento('cierre',41000),movimiento('retiro',-2000),movimiento('ajuste_cierre',3000),
  movimiento('gasto',-500,'2026-11-30T02:59:59Z')
 ],dia);
 assert.equal(r.saldo.monto,24000);
 assert.deepEqual([r.movimientos.gastos.monto,r.movimientos.entradas.monto,r.movimientos.traspasos.entrada,r.movimientos.traspasos.salida],[2500,4600,1000,3000]);
 assert.equal(r.movimientos.traspasos.filas[1].destino,'serena');
 assert.equal(Object.hasOwn(r.movimientos.traspasos.filas[1],'actor_uid'),false);
 assert.equal(projectCaja('uki:serena',null,[],dia).saldo.estado,'sin_iniciar');
 assert.equal(projectCaja('uki:serena',{initialized:true,balance:0},[],dia).saldo.monto,0);
});
test('no se convierten faltantes o límites en cero ni se publican totales parciales',()=>{
 const many=Array.from({length:250},()=>movimiento('gasto',-1));
 const r=projectCaja('romo:serena',{initialized:true,balance:99},many,dia,{isRomo:true});
 assert.equal(r.movimientos.gastos.estado,'parcial');
 assert.equal(r.movimientos.gastos.monto,null);
 assert.equal(r.movimientos.gastos.filas.length,10);
 assert.equal(r.movimientos.traspasos.estado,'no_aplica');
 many[many.length-1]=movimiento('gasto',-1,'2026-11-29T12:30:00Z');
 assert.equal(projectCaja('romo:serena',null,many,dia,{isRomo:true}).movimientos.gastos.monto,249);
 const invalid=projectCaja('uki:serena',{initialized:true,balance:null},[movimiento('gasto','')],dia);
 assert.equal(invalid.saldo.estado,'no_disponible');assert.equal(invalid.movimientos.gastos.monto,null);
});
test('Hoy consulta fuentes por separado, una sola bodega en La Serena y ninguna escritura',async()=>{
 let requests=0,qs=[];
 const db={query:async(sql,params)=>{
  qs.push([sql,params]);
  assert.match(sql,/^SELECT/);assert.doesNotMatch(sql,/\b(INSERT|UPDATE|DELETE|DROP|TRUNCATE)\b/);
  assert.match(sql,/America\/Santiago/);
  if(sql.includes('caja_acum_cuentas'))return [{branch:'serena',cuenta:{balance:123,initialized:true},movimientos:[]}];
  if(sql.includes('inventario_justificaciones')){
   if(params[0]==='arica')throw Error('Tabla no disponible');
   return [{nombre:'Arroz',cantidad:'4',unidad:'kg',fecha:updated,tipo:'traspaso_entrada',folio:'TEST-1',contraparte:'uki:arica'}];
  }
  assert.match(sql,/accion='entrada'/);
  return [{nombre:'Sal',cantidad:'2',unidad:'kg',fecha:updated,responsable:'no devolver'}];
 }};
 const fetcher=async(url,options)=>{
  requests++;
  assert.equal(url,'https://romos-sushi-panel.vercel.app/api/romo-caja-acumulada-qa');
  assert.equal(options.headers.Authorization,'Bearer test');
  assert.equal(options.redirect,'error');
  assert.deepEqual(JSON.parse(options.body),{action:'libro'});
  return {ok:true,text:async()=>JSON.stringify({ok:true,storeId:'romo:serena',soloRomo:true,
   cuenta:{store_id:'romo:serena',balance:450,initialized:true},movimientos:[movimiento('gasto',-12)]})};
 };
 const d=await actividadLocales(db,{now,shared:true,authorization:'Bearer test',fetcher});
 assert.equal(d.dia,dia);assert.equal(d.soloLectura,true);
 assert.deepEqual(d.cajas.map(x=>x.store),['uki:arica','uki:serena','romo:serena']);
 assert.equal(d.cajas[0].saldo.estado,'no_disponible');assert.equal(d.cajas[1].saldo.monto,123);assert.equal(d.cajas[2].saldo.monto,450);
 assert.deepEqual(d.bodegas.map(x=>x.branch),['arica','serena']);assert.equal(d.compartida,true);
 assert.equal(d.bodegas[0].traspasos.estado,'no_disponible');assert.equal(d.bodegas[0].entradas.cantidad,1);
 assert.equal(d.bodegas[1].traspasos.filas[0].folio,'TEST-1');
 assert.equal(Object.hasOwn(d.bodegas[1].entradas.filas[0],'responsable'),false);
 assert.equal(requests,1);assert.equal(qs.length,5);
 qs=[];const only=await actividadLocales(db,{now,includeStock:false,authorization:'invalid',fetcher});
 assert.equal(requests,1);assert.equal(qs.length,1);assert.deepEqual(only.bodegas,[]);
});
test('Romo devuelve no disponible ante error de rol, datos o red sin ocultar las dos cajas Uki',async()=>{
 for(const fetcher of [async()=>{throw Error('timeout');},async()=>({ok:false}),
  async()=>({ok:true,text:async()=>JSON.stringify({ok:true,storeId:'uki:serena',soloRomo:true,cuenta:{balance:500}})})]){
  const db={query:async()=>[{branch:'arica',cuenta:{initialized:true,balance:40},movimientos:[]}]};
  const data=await actividadLocales(db,{now,authorization:'Bearer test',includeStock:false,fetcher});
  assert.equal(data.cajas[0].saldo.monto,40);assert.equal(data.cajas[2].saldo.estado,'no_disponible');
 }
});
test('la vista de dueños separa caja de bodega, rompe la espera de una consulta anterior y no retiene datos al salir',async()=>{
 const {crearVistaActividad}=await import('../public/mi-administracion-actividad-v1.mjs');
 class Element{
  constructor(tag){this.tag=tag;this.children=[];this.dataset={};this.open=false;}
  set textContent(s){this.text=s;this.children=[];}
  get textContent(){return (this.text||'')+this.children.map(c=>c.textContent).join(' ');}
  append(e){this.children.push(e);}
  replaceChildren(){this.children=[];this.text='';}
  querySelectorAll(){return [];}
 }
 const elements=new Map(),$=id=>{if(!elements.has(id))elements.set(id,new Element(id));return elements.get(id);};
 let active='privada',mode='actividad',resolve,wait=false;
 const result={dia,soloLectura:true,compartida:true,consultado:updated,cajas:[
  projectCaja('uki:arica',{initialized:true,balance:4567},[movimiento('traspaso_salida',-250)],dia),
  {store:'romo:serena',saldo:{estado:'no_disponible'}}
 ],bodegas:[{branch:'serena',entradas:{estado:'confirmado',cantidad:1,filas:[{nombre:'Arroz',cantidad:2,unidad:'kg'}]}}]};
 const view=crearVistaActividad({$,getSession:()=>active,esVisible:key=>mode===key,doc:{createElement:tag=>new Element(tag)},
  api:async(action,fields)=>{assert.equal(action,'actividad_locales_duenos');if(wait)return new Promise(r=>resolve=r);return {...result,bodegas:fields.vista==='caja'?[]:result.bodegas};}});
 await view.consultar('actividad');
 const today=$('ownerTodayActivity').textContent;
 assert.match(today,/\$4\.567/);assert.match(today,/Entró \$0 · Salió \$250/);
 assert.match(today,/Saldo no disponible/);assert.match(today,/Bodega compartida · La Serena/);
 assert.match(today,/Arroz · 2 kg/);
 mode='caja';await view.consultar('caja');
 assert.doesNotMatch($('ownerSalesCash').textContent,/Arroz|Mercadería/);
 mode='actividad';wait=true;
 const loading=view.consultar('actividad');active='';view.limpiar();resolve(result);
 await loading;
 assert.equal($('ownerTodayActivity').textContent,'');assert.equal($('ownerSalesCash').textContent,'');
});
test('Ventas y cierres, efectivo e informes quedan accesibles y un gasto general usa sucursal nula',()=>{
 const html=fs.readFileSync('public/mi-administracion-duenos.html','utf8');
 const ventas=html.slice(html.indexOf('id="v-ventas"'),html.indexOf('id="v-gastos"'));
 assert.match(ventas,/<h2>Ventas y cierres<\/h2>/);assert.match(ventas,/data-go="informes"/);
 for(const id of ['ownerVentasFilters','ownerVentaTotal','ownerVentaCierres','ownerSalesCashPanel'])assert.match(ventas,new RegExp('id="'+id+'"'));
 assert.match(html,/aria-label','Ventas, cierres y gastos por día'/);
 assert.match(html,/id="ownerReportPreview"/);
 assert.match(html,/for="expenseBranch">Sucursal o general<\/label>/);
 assert.match(html,/const destino=value\('expenseBranch'\),general=destino==='general',\s*s=general\?null:/);
 assert.doesNotMatch(html,/id="expenseScope"/);
 const api=fs.readFileSync('api/mi-administracion-live.js','utf8');
 assert.ok(api.indexOf('if(!await authorized')<api.indexOf("if(action==='actividad_locales_duenos')"));
});
test('los accesos a caja desplazan al título, conservan el foco y respetan movimiento reducido',()=>{
 const vm=require('node:vm');
 const html=fs.readFileSync('public/mi-administracion-duenos.html','utf8');
 const inicial=html.indexOf('function irASeccionDueños(');
 const fin=html.indexOf("$('ownerSalesCashReload')",inicial);
 assert.ok(fin>inicial&&inicial>0);
 const eventos=[],nodes=new Map();
 const $=id=>{if(!nodes.has(id))nodes.set(id,{
  focus:opts=>eventos.push([id,'focus',opts.preventScroll]),
  scrollIntoView:opts=>eventos.push([id,'scroll',opts.behavior,opts.block])
 });return nodes.get(id);};
 let reducir=true;
 const window={matchMedia:value=>{assert.equal(value,'(prefers-reduced-motion: reduce)');return {matches:reducir};}};
 vm.runInNewContext(html.slice(inicial,fin),{$,window});
 $('ownerTodayCashJump').onclick();
 reducir=false;
 $('ownerSalesCashJump').onclick();
 assert.deepEqual(eventos,[
  ['ownerTodayCashTitle','focus',true],['ownerTodayCashTitle','scroll','auto','start'],
  ['ownerSalesCashTitle','focus',true],['ownerSalesCashTitle','scroll','smooth','start']
 ]);
 for(const id of ['ownerTodayCashTitle','ownerSalesCashTitle'])assert.match(html,new RegExp('id="'+id+'" tabindex="-1"'));
 assert.match(html,/@media\(max-width:380px\)\{\s*\.owner-sales-heading\{[^}]*flex-direction:column[^}]*\}\s*\.owner-sales-daily\{[^}]*table-layout:fixed/);
});
