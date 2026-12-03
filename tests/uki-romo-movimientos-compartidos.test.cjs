'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{readFileSync}=require('node:fs'),vm=require('node:vm');
const html=readFileSync(require.resolve('../firebase/uki-sushi-local.html'),'utf8');
const js=readFileSync(require.resolve('../firebase/uki-carta-remotas-panel.js'),'utf8');
const mov=html.slice(html.indexOf('function vMovimientos(){'),html.indexOf('function vRegistros(){'));
const {S,MOV_TABS}= {S:{suc:'Uki La Serena',vista:'caja'},MOV_TABS:[['gastos','Gastos'],['apps','Apps'],['delivery','Delivery manual'],['repartidor','Pago repartidor'],['propinas','Propinas'],['retiros','Retiros'],['chica','Caja chica']]};
function contexto(marca,tab,suc=S.suc){
 const ctx=vm.createContext({S:{suc,vista:'caja'},MOV_TABS,movimientoMarca:marca,movimientoTab:tab,cajaTab:'movimientos',setInterval(){},
  ukiMesaBranch:()=>suc===S.suc?'serena':'arica',esc:x=>String(x??''),fmt:x=>'$'+x,row:(k,v)=>'<p>'+k+' '+v+'</p>',
  document:{createElement:()=>({children:Array.from({length:8},()=>({outerHTML:'<div>Formulario original de Uki</div>'}))})},vRegistros:()=>''});
 vm.runInContext(js+'\n'+mov,ctx);
 vm.runInContext("ukiRomoMovimientos={draft:{},data:{movimientos:[],caja:{estado:'abierto',efectivoEsperado:8000,movimientosExtra:{apps:{'Uber Eats':4500,PedidosYa:0,Rappi:0,Otros:0},deliveryManual:1000,chicaInicial:5000,chicaGastos:2500},complementosCobro:{propinas:500,propinasEfectivo:500},desgloseMovimientos:{gastos:0,retiros:0,repartidorDia:0,repartidorAnterior:0}}}}",ctx);
 return ctx;
}
test('Romo tiene las siete secciones y no muestra ni invoca formularios de Uki',()=>{
 const botones=['Agregar gasto','Guardar total de la app','Agregar delivery manual','Registrar pago al repartidor','Registrar propina manual','Agregar retiro','Guardar base de caja chica'];
 for(const [[tab],i] of MOV_TABS.map((r,i)=>[r,i])){
  const vista=contexto('romo',tab).vMovimientos();
  assert.match(vista,/Movimientos del turno · Romo/);
  assert.match(vista,new RegExp(botones[i]));
  for(const [,l] of MOV_TABS)assert.ok(vista.includes(l));
  assert.doesNotMatch(vista,/Formulario original de Uki|addGasto\(|addPropina\(|setApp\(/);
 }
});
test('el selector no modifica los movimientos de Uki ni aparece en Regimiento',()=>{
 const uki=contexto('uki','gastos').vMovimientos();
 assert.match(uki,/Marca de los movimientos/);
 assert.match(uki,/Formulario original de Uki/);
 assert.doesNotMatch(uki,/Gastos · Romo/);
 const arica=contexto('romo','gastos','Uki Regimiento Arica').vMovimientos();
 assert.match(arica,/Formulario original de Uki/);
 assert.doesNotMatch(arica,/Marca de los movimientos|Romo/);
});
