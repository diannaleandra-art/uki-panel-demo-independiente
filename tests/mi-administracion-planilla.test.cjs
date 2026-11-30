const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const html=fs.readFileSync('public/mi-administracion-duenos.html','utf8');
const apiSrc=fs.readFileSync('api/mi-administracion-live.js','utf8');
const section=(src,start,end)=>src.slice(src.indexOf(start),src.indexOf(end,src.indexOf(start)+start.length));
class Node{
 constructor(tag){this.tag=tag;this.value='';this.items=[];this.textContent='';this.disabled=false}
 get options(){return this.items}
 get childElementCount(){return this.items.length}
 replaceChildren(...items){this.items=items;if(this.tag==='select')this.value=items[0]?.value||''}
 append(...items){this.items.push(...items)}
 add(node){this.append(node)}
}
class Option{constructor(name,value){this.name=name;this.value=value}}
const flatten=node=>[node,...(node.items||[]).flatMap(flatten)];
function setup(){
 const nodes={};
 const $=id=>nodes[id]??=new Node(id==='ownerLedgerScope'?'select':'div');
 $('ownerLedgerMonth').value='2026-11';
 const calls=[];
 const row={id:'r',tipo:'compra',fecha:'2026-11-01',proveedor:'Arriendo',estado:'pendiente',monto:9000,datos:{vence:'2026-11-28'}};
 const branches=['arica','serena','romo'].map(id=>({id,nombre:id,negocio_id:id}));
 const context=vm.createContext({$,Option,tab:'admin',session:'privada',branches,AM:['Efectivo','Transferencia'],
  value:id=>$(id).value,today:()=> '2026-11-29',businessName:id=>id,branchName:id=>id,
  document:{createElement:t=>new Node(t)},confirm:()=>true,pesos:n=>'$'+n,
  notify(){},refresh:async()=>{},switchTab:name=>{context.tab=name},
  api:async(action,body)=>{
   calls.push({action,body});
   if(action==='marcar_pagado'){row.estado='pagado';row.datos.fecha_pago=body.fecha_pago;return {pagado:true}}
   const monto_visible=body.local==='romo'?3000:9000;
   return {filas:[{...row,monto_visible,destinos:['Romo · La Serena','Uki · La Serena']}]};
  }
 });
 vm.runInContext(section(html,"let entradaPlanilla=", "function vistaCompras")+
  section(html,'let ownerLedgerRequest=0','function moneyRows')+
  section(html,'function anexarPagoDueños(','let secuenciaPendientesDueños'),context);
 return {$,row,context,calls,run:code=>vm.runInContext(code,context)};
}
test('consolidado, tres locales, parte asignada y pago sobre la misma fila',async()=>{
 const {$,row,calls,run}=setup();
 await run('cargarPlanillaDueños()');
 const cells=()=>flatten($('ownerLedgerRows'));
 assert.equal(cells().filter(x=>x.tag==='tbody')[0].items.length,1);
 assert.ok(cells().some(x=>x.textContent==='$9000'));
 assert.deepEqual($('ownerLedgerScope').options.map(o=>o.value),['','general','arica','serena','romo']);
 assert.equal($('ownerLedgerScope').options[0].name,'Todos, incluye generales');
 $('ownerLedgerScope').value='romo';
 await run('cargarPlanillaDueños()');
 assert.ok(cells().some(x=>x.textContent==='$3000'));
 assert.ok(cells().some(x=>x.textContent.includes('factura completa por $9000')));
 cells().find(x=>x.textContent?.includes('Registrar pago')).onclick();
 const btn=cells().find(x=>x.textContent==='Confirmar pago realizado');
 await Promise.all([btn.onclick(),btn.onclick()]);
 assert.equal(calls.filter(x=>x.action==='marcar_pagado').length,1);
 assert.equal(row.estado,'pagado');
 assert.ok(cells().some(x=>x.textContent==='Pagado'));
 assert.equal(cells().filter(x=>x.tag==='tbody')[0].items.length,1);
});
test('al guardar, se abre el mes del registro y se retiran filtros que lo ocultan',()=>{
 const {$,context,run}=setup();
 $('ownerLedgerState').value='pagado';$('ownerLedgerScope').value='romo';
 run("volverPlanillaGuardada('2026-10-20','general')");
 assert.equal(context.tab,'admin');
 assert.equal($('ownerLedgerMonth').value,'2026-10');
 assert.equal($('ownerLedgerState').value,'');
 assert.equal($('ownerLedgerScope').value,'');
});
test('tras cerrar sesión, una respuesta tardía no repuebla la planilla',async()=>{
 const {$,context,run}=setup();let reply;
 context.api=()=>new Promise(r=>{reply=r});
 const carga=run('cargarPlanillaDueños()');
 run("session='';limpiarPlanillaDueños()");
 reply({filas:[{concepto:'No mostrar'}]});await carga;
 assert.equal($('ownerLedgerRows').items.length,0);
 assert.equal($('ownerLedgerStatus').textContent,'');
});
test('la consulta privada valida filtros, limita resultados y no escribe',async()=>{
 const code=section(apiSrc,"  if(action==='listar_planilla')","  if(action==='listar_pendientes')");
 assert.ok(apiSrc.indexOf('if(!await authorized')<apiSrc.indexOf(code));
 const action=vm.runInNewContext('(async(body,sql)=>{const action="listar_planilla",res={},uuid=/^[0-9a-f-]{36}$/,validDate=()=>true,fail=(_,status)=>({status}),ok=(_,data)=>data;'+code+'})');
 let queries=0;
 const sql={query:async(q,p)=>{
  queries++;
  assert.match(q,/^SELECT /);
  assert.match(q,/r\.sucursal_id::text=\$2/);
  assert.match(q,/r\.cantidad=0/);
  assert.doesNotMatch(q,/\b(UPDATE|INSERT|DELETE)\b/);
  assert.deepEqual(Array.from(p),['2026-11-01','general','pendiente']);
  return Array.from({length:251},(_,id)=>({id}));
 }};
 assert.equal((await action({mes:'2026-13'},sql)).status,400);
 assert.equal((await action({mes:'2026-11',local:'cualquiera'},sql)).status,400);
 assert.equal(queries,0);
 const out=await action({mes:'2026-11',local:'general',estado:'pendiente'},sql);
 assert.equal(out.filas.length,250);
 assert.equal(out.limitado,true);
});
