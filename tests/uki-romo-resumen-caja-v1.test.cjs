'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),{readFileSync}=require('node:fs');
const js=readFileSync(require.resolve('../firebase/uki-carta-remotas-panel.js'),'utf8');
const html=readFileSync(require.resolve('../firebase/uki-sushi-local.html'),'utf8');
const bloque=html.slice(html.indexOf('function vCajaResumen(){'),html.indexOf('function vMovimientos(){'));
test('Caja y Cierre dan acceso al mismo detalle de Romo sin sustituir el resumen Uki',()=>{
 const ctx=vm.createContext({setInterval(){},S:{suc:'Uki La Serena',vista:'caja'},cajaTab:'resumen',movimientoMarca:'romo',
  ukiMesaBranch:()=>'serena',esc:v=>String(v??'').replaceAll('<','&lt;'),fmt:v=>'$'+v,
  totales:()=>({ventaCorregida:7000}),cajaDelDia:()=>({}),ukiCobrosExternosTurno:()=>'',ukiAuditoriaPagosUI:()=>'',ukiAuditoriaTimbresUI:()=>''});
 vm.runInContext(html.split('\n').find(s=>s.startsWith('const row='))+'\n'+js+'\n'+bloque,ctx);
 const data={estado:'abierto',fecha:'2026-12-03',venta:15000,ventaSinDelivery:12500,efectivoEsperado:8000,final:12000,medios:{Efectivo:15000},
  registrados:2,pagados:1,porCobrar:1,porEntregar:1,gastos:{gastos:1000,gastosEfectivo:1000,repartidorDia:2000,repartidorAnterior:0,retiros:0},
  complementos:{propinas:150},extra:{apps:{},chicaInicial:1000,chicaGastos:500},movimientos:[{tipo:'gasto',concepto:'Palta',medio:'Efectivo',monto:1000}],
  delivery:{pedidos:[{folio:2,cliente:'<Cliente>',monto:2500}],manuales:[{tipo:'delivery-manual',concepto:'Ruta',monto:1500}],
   total:4000,pedidosMonto:2500,manualesMonto:1500,cobradoEnRomo:2500,cobradoFuera:0,pagoRepartidor:2000}};
 ctx.dato=data;vm.runInContext('ukiRomoResumenTurnoDetalle={ok:true,info:dato}',ctx);
 const romo=ctx.vCajaResumen();
 for(const f of [/Resumen de caja · Romo/,/deliverys uno por uno/,/Interno #2/,/&lt;Cliente>/,/Subtotal manuales \(no es venta\)/,
  /Ver detalle de gastos/,/Palta · Efectivo/,/demás movimientos/,/Resultado final · Romo/])assert.match(romo,f);
 assert.doesNotMatch(romo,/<Cliente>/);
 ctx.movimientoMarca='uki';assert.match(ctx.vCajaResumen(),/Resumen de hoy/);
 assert.doesNotMatch(ctx.vCajaResumen(),/Palta/);
 ctx.movimientoMarca='romo';ctx.S.suc='Uki Regimiento Arica';assert.doesNotMatch(ctx.vCajaResumen(),/Marca del resumen|Romo/);
 assert.match(ctx.ukiRomoResumenEnCierre({medios:{}}),/Ver detalle de delivery y movimientos de Romo/);
});
