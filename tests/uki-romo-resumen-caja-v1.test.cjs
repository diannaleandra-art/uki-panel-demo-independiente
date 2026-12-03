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
 const data={id:'10000000-0000-4000-8000-000000000001',estado:'abierto',fecha:'2026-12-03',venta:15000,ventaSinDelivery:12500,efectivoEsperado:8000,final:12000,medios:{Efectivo:15000},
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
 assert.match(ctx.ukiRomoResumenTurnoVista({cierre:true}),/Cierre · Romo’s Sushi La Serena[\s\S]+deliverys uno por uno/);
 assert.doesNotMatch(html.slice(html.indexOf('function vCierre(){'),html.indexOf('// Fechas independientes:')),/ukiRomoResumenEnCierre/);
 ctx.S.suc='Uki La Serena';ctx.vCierre=()=>'<p>Detalle y cierre exclusivo de Uki</p>';
 vm.runInContext(html.slice(html.indexOf('function vCierrePorMarca(){'),html.indexOf('function vCierre(){')),ctx);
 const cierreRomo=ctx.vCierrePorMarca();
 assert.match(cierreRomo,/Pago al repartidor de Romo[\s\S]+Base diaria[\s\S]+deliverys uno por uno[\s\S]+Ver detalle de gastos[\s\S]+Resultado final[\s\S]+Cuadre de efectivo/);
 assert.doesNotMatch(cierreRomo,/cierre exclusivo de Uki/);
 assert.match(cierreRomo,/Pedidos del día[\s\S]+Pedidos pagados[\s\S]+Cobros en otros locales[\s\S]+Pedidos cobrados por medio de pago[\s\S]+Auditoría de timbres[\s\S]+Pago al repartidor[\s\S]+Resultado final[\s\S]+Cuadre de efectivo[\s\S]+Responsable[\s\S]+Observaciones[\s\S]+Revisar cierre definitivo/);
 assert.doesNotMatch(cierreRomo,/Resumen del turno|Ir al resumen de Romo|ukiRomoAbrirCajaDialogo/);
 ctx.movimientoMarca='uki';
 assert.match(ctx.vCierrePorMarca(),/cierre exclusivo de Uki/);
 assert.doesNotMatch(ctx.vCierrePorMarca(),/Pago al repartidor de Romo/);
 ctx.movimientoMarca='romo';ctx.cajaTab='cierre';
 data.estado='cerrado';data.confirmado={contado:8000,diferencia:0};
 const cerrado=ctx.vCierrePorMarca();
 assert.match(cerrado,/Cierre guardado · Romo[\s\S]+Compartir por WhatsApp[\s\S]+PDF[\s\S]+Excel[\s\S]+Pago al repartidor de Romo/);
});

test('WhatsApp solo abre un borrador del cierre confirmado de Romo y permite copiar si se bloquea',async()=>{
 const opened=[],prompts=[],clipboard=[];
 const ctx=vm.createContext({setInterval(){},S:{suc:'Uki La Serena',vista:'caja'},cajaTab:'cierre',movimientoMarca:'romo',
  ukiMesaBranch:()=>'serena',fmt:v=>'$'+v,aviso(){},
  navigator:{clipboard:{writeText:s=>{clipboard.push(s);return Promise.resolve();}}},
  window:{open:(url,target)=>{opened.push([url,target]);return {};},prompt:(...a)=>prompts.push(a)}});
 vm.runInContext(js,ctx);
 ctx.dato={estado:'abierto',fecha:'2026-12-03',venta:19500,ventaSinDelivery:17000,efectivoEsperado:8000,final:16000,
  medios:{Efectivo:19500},pagados:1,gastos:{gastos:1000,repartidorDia:2500,repartidorAnterior:0,retiros:0},
  complementos:{propinas:150},reparto:{responsable:'Encargada',repartidor:'Reparto Romo',base:17000},
  movimientos:[{tipo:'gasto',concepto:'Palta',medio:'Efectivo',monto:1000},{tipo:'gasto',concepto:'Reversado',reversado:true}],
  delivery:{pedidos:[{}],manuales:[],total:2500},confirmado:{contado:8000,diferencia:0,cerradoMs:1796313000000}};
 vm.runInContext('ukiRomoResumenTurnoDetalle={ok:true,info:dato}',ctx);
 ctx.ukiRomoExportarCierre('whatsapp');assert.equal(opened.length,0);
 ctx.dato.estado='cerrado';
 ctx.ukiRomoExportarCierre('whatsapp');assert.equal(opened.length,1);
 const [url,target]=opened[0].map((v,i)=>i===0?new URL(v):v), body=url.searchParams.get('text');
 assert.equal(url.origin,'https://api.whatsapp.com');assert.equal(url.pathname,'/send');assert.equal(target,'_blank');
 assert.equal(url.searchParams.has('phone'),false);
 for(const re of [/ROMO’S SUSHI LA SERENA/,/Fecha y hora de cierre/,/Total calculado para el repartidor: \$19500/,/Palta · Efectivo · \$1000/,/Efectivo contado: \$8000/])assert.match(body,re);
 assert.doesNotMatch(body,/Reversado|UKI SUSHI/);
 await ctx.ukiRomoExportarCierre('copiar');assert.equal(clipboard[0],body);
 ctx.window.open=()=>null;ctx.ukiRomoExportarCierre('whatsapp');assert.equal(prompts[0][1],body);
 ctx.movimientoMarca='uki';ctx.ukiRomoExportarCierre('whatsapp');assert.equal(prompts.length,1);
});

test('historial reenvía el cierre confirmado elegido, no el turno actual ni otra marca',async()=>{
 const calls=[],opened=[];
 const fecha='2026-12-02',medios={Efectivo:8000,Transferencia:10000,'Débito':0,'Crédito':0,Edenred:0,Junaeb:0,Otro:0};
 let caja={fecha,contado:8000,esperado:7800,diferencia:200,registrados:2,porCobrar:0,medios,
  reparto:{base:16000},movimientosExtra:{apps:{'Uber Eats':4000,PedidosYa:0,Rappi:0,Otros:0},deliveryManual:0,chicaInicial:null,chicaGastos:0}};
 let branch='serena';
 const ctx=vm.createContext({setInterval(){},S:{suc:'Uki La Serena',vista:'caja'},cajaTab:'historial',
  ukiMesaBranch:()=>branch,fechaOperativaActual:()=>fecha,render(){},esc:String,row:(k,v)=>k+' '+v,fmt:v=>'$'+v,
  AbortSignal,fetch:async(url,o)=>{
   calls.push([o.method,JSON.parse(o.body)]);
   return {ok:true,json:async()=>({ok:true,storeId:'romo:serena',desde:fecha,hasta:fecha,cierres:[caja]})};
  },window:{open:url=>{opened.push(new URL(url).searchParams.get('text'));return {};}}});
 vm.runInContext(js,ctx);
 ctx.ukiCartaApiSesion=async()=>'fake';
 assert.match(ctx.ukiRomoHistorialCierresVista(),/Buscar cierres de Romo/);
 ctx.ukiRomoCompartirCierreHistorial('whatsapp',0);assert.equal(opened.length,0);
 await ctx.ukiRomoBuscarCierresHistorial(fecha);
 assert.deepEqual(calls,[['PATCH',{action:'romo-reporte',branch:'serena',desde:fecha,hasta:fecha}]]);
 assert.match(ctx.ukiRomoHistorialCierresVista(),/Cierres guardados · Romo[\s\S]+\$22000[\s\S]+Compartir por WhatsApp/);
 ctx.ukiRomoCompartirCierreHistorial('whatsapp',0);
 for(const re of [/Turno: 2026-12-02/,/Uber Eats: \$4000/,/Venta total con delivery: \$22000/,/Base diaria: \$16000/])assert.match(opened[0],re);
 assert.doesNotMatch(opened[0],/Venta sin delivery|Fecha y hora de cierre/);
 caja={...caja,diferencia:0};await ctx.ukiRomoBuscarCierresHistorial(fecha);
 assert.match(ctx.ukiRomoHistorialCierresVista(),/No se pudo confirmar/);
 ctx.ukiRomoCompartirCierreHistorial('whatsapp',0);assert.equal(opened.length,1);
 branch='regimiento';assert.equal(ctx.ukiRomoHistorialCierresVista(),'');
 await ctx.ukiRomoBuscarCierresHistorial(fecha);assert.equal(calls.length,2);
});
