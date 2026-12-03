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
 vm.runInContext(html.slice(html.indexOf('function ukiSelectorMarcaCierre(label){'),html.indexOf('function vCierre(){')),ctx);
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
 assert.match(cerrado,/No hay un turno de Romo abierto para cerrar[\s\S]+Ver último cierre en Historial/);
 assert.doesNotMatch(cerrado,/Venta total|Cierre guardado|Compartir por WhatsApp|Cuadre de efectivo|Pago al repartidor/);
});

const medios={Efectivo:8000,Transferencia:10000,'Débito':0,'Crédito':0,Edenred:0,Junaeb:0,Otro:0};
const id='10000000-0000-4000-8000-000000000001',fecha='2026-12-01',hoy='2026-12-02',cerradoMs=1796230200000;
const reparto={responsable:'Encargada',repartidor:'Reparto Romo',base:17000};
const gastos={gastos:1000,gastosEfectivo:1000,repartidorDia:2500,repartidorDiaEfectivo:2500,repartidorAnterior:0,repartidorAnteriorEfectivo:0,retiros:0};
const caja={id,fecha,cerradoMs,contado:8000,esperado:7800,diferencia:200,registrados:2,porCobrar:0,medios,reparto,desgloseMovimientos:gastos,
 complementosCobro:{propinas:150,propinasEfectivo:0,otroLocal:0},movimientosExtra:{apps:{'Uber Eats':4000,PedidosYa:0,Rappi:0,Otros:0},deliveryManual:0,chicaInicial:null,chicaGastos:0}};
const inicial=()=>{
 const calls=[],opened=[],prompts=[],clipboard=[],descargas=[];
 const ctx=vm.createContext({setInterval(){},S:{suc:'Uki La Serena',vista:'caja'},cajaTab:'historial',movimientoMarca:'romo',
  ukiMesaBranch:()=>'serena',render(){},esc:String,row:(k,v)=>k+' '+v,fmt:v=>'$'+v,aviso(){},
  ukiCrearPdfCierreLocal:(c,{romo})=>{assert.equal(romo,true);return {c};},
  descargarTextoArchivo:(...args)=>descargas.push(args),csvSeguro:v=>'"'+String(v).replaceAll('"','""')+'"',
  navigator:{clipboard:{writeText:s=>{clipboard.push(s);return Promise.resolve();}}},AbortSignal,
  window:{open:(url,target)=>{opened.push([url,target]);return {};},prompt:(...args)=>prompts.push(args)}});
 vm.runInContext(js+'\n'+html.slice(html.indexOf('function ukiDesplazarFechaISO('),html.indexOf('function ukiMoverDiaPedidos(')),ctx);
 ctx.ukiRomoHoyChile=()=>hoy;ctx.ukiCartaApiSesion=async()=>'fake';
 ctx.archivados=[caja];ctx.act=null;
 ctx.fetch=async(_url,o)=>{
  const j=JSON.parse(o.body);calls.push([o.method,j]);
  const body=j.action==='romo-reporte'?{ok:true,storeId:'romo:serena',desde:j.desde,hasta:j.hasta,
   cierres:ctx.archivados.filter(c=>j.desde<=c.fecha&&j.hasta>=c.fecha)}:{ok:true,storeId:'romo:serena',branch:'serena',resumen:ctx.act};
  return {ok:true,json:async()=>body};
 };
 return {ctx,calls,opened,prompts,clipboard,descargas};
};
test('Historial abre con el cierre del día anterior aunque no haya cierre hoy, y cada marca conserva su vista',async()=>{
 const {ctx,calls,opened}=inicial();
 ctx.vHistorialCompacto=()=>'<p>Historial exclusivo de Uki</p>';
 vm.runInContext(html.slice(html.indexOf('function ukiSelectorMarcaCierre(label){'),html.indexOf('function vCierre(){'))+'\n'+
  html.slice(html.indexOf('function vHistorialPorMarca(){'),html.indexOf('function vHistorialCompacto(){')),ctx);
 assert.match(ctx.vHistorialPorMarca(),/Buscar por día · Romo/);
 ctx.ukiRomoCompartirCierreHistorial('whatsapp',0);assert.equal(opened.length,0);
 await ctx.ukiRomoBuscarCierresHistorial();
 assert.deepEqual(calls[0],['PATCH',{action:'romo-reporte',branch:'serena',desde:'2026-11-02',hasta:hoy}]);
 assert.match(ctx.vHistorialPorMarca(),/history-entry[\s\S]+Turno: 2026-12-01[\s\S]+\$22000[\s\S]+Compartir por WhatsApp[\s\S]+PDF[\s\S]+Excel/);
 assert.doesNotMatch(ctx.vHistorialPorMarca(),/Historial exclusivo de Uki|No hay cierres/);
 await ctx.ukiRomoBuscarCierresHistorial(hoy);
 assert.match(ctx.ukiRomoHistorialCierresVista(),/No hay cierres confirmados de Romo para ese día/);
 await ctx.ukiRomoBuscarCierresHistorial(fecha);
 assert.match(ctx.ukiRomoHistorialCierresVista(),/class="card history-entry" open/);
 ctx.movimientoMarca='uki';
 assert.match(ctx.vHistorialPorMarca(),/Historial exclusivo de Uki/);
 assert.doesNotMatch(ctx.vHistorialPorMarca(),/Buscar por día · Romo/);
 ctx.ukiRomoCompartirCierreHistorial('whatsapp',0);assert.equal(opened.length,0);
 ctx.S.suc='Uki Regimiento Arica';ctx.movimientoMarca='romo';ctx.ukiMesaBranch=()=>'regimiento';
 assert.equal(ctx.vHistorialPorMarca(),'<p>Historial exclusivo de Uki</p>');
});
test('WhatsApp, PDF y Excel salen de Historial, conservan los montos confirmados y no mezclan el turno actual',async()=>{
 const {ctx,opened,prompts,clipboard,descargas}=inicial();
 const act={id,estado:'cerrado',fecha,venta:22000,ventaSinDelivery:19500,efectivoEsperado:7800,final:18500,
  medios:{Efectivo:8000},gastos,complementos:caja.complementosCobro,extra:caja.movimientosExtra,
  movimientos:[{tipo:'gasto',concepto:'Palta',medio:'Efectivo',monto:1000},{tipo:'gasto',concepto:'Reversado',reversado:true}],
  delivery:{pedidos:[{folio:1,monto:2500}],manuales:[],total:2500},confirmado:{contado:8000,diferencia:200,cerradoMs}};
 ctx.act={...act,id:'10000000-0000-4000-8000-000000000002'};
 await ctx.ukiRomoBuscarCierresHistorial(fecha);
 ctx.ukiRomoCompartirCierreHistorial('pdf',0);
 assert.equal(descargas[0][1].c.dels,null);
 assert.equal(descargas[0][1].c.ventaSinDelivery,undefined);
 ctx.act=act;
 await ctx.ukiRomoBuscarCierresHistorial(fecha,{forzar:true});
 ctx.ukiRomoCompartirCierreHistorial('whatsapp',0);assert.equal(opened.length,1);
 const url=new URL(opened[0][0]),body=url.searchParams.get('text');
 assert.equal(url.origin,'https://api.whatsapp.com');assert.equal(url.searchParams.has('phone'),false);
 for(const re of [/ROMO’S SUSHI LA SERENA/,/Fecha y hora de cierre/,/Uber Eats: \$4000/,/Venta total con delivery: \$22000/,/Total calculado para el repartidor: \$19500/,/Palta · Efectivo · \$1000/,/Efectivo contado: \$8000/])assert.match(body,re);
 assert.doesNotMatch(body,/Reversado|UKI SUSHI/);
 await ctx.ukiRomoCompartirCierreHistorial('copiar',0);assert.equal(clipboard[0],body);
 ctx.window.open=()=>null;ctx.ukiRomoCompartirCierreHistorial('whatsapp',0);assert.equal(prompts[0][1],body);
 ctx.ukiRomoCompartirCierreHistorial('pdf',0);ctx.ukiRomoCompartirCierreHistorial('excel',0);
 assert.equal(descargas[1][1].c.dels[0].monto,2500);
 assert.match(descargas[2][1],/Cierre Romo La Serena[\s\S]+2026-12-01[\s\S]+22000[\s\S]+8000/);
 ctx.cajaTab='cierre';ctx.ukiRomoCompartirCierreHistorial('whatsapp',0);assert.equal(prompts.length,1);
});

test('Inicio compartido oculta los importes cerrados sin borrar Historial',async()=>{
 const {ctx}=inicial();
 ctx.S.vista='inicio';
 assert.doesNotMatch(ctx.ukiRomoPrecierreVista('inicio'),/Abrir caja de Romo/);
 vm.runInContext(`ukiRomoCierreSerena={fecha:'2026-12-01',estado:'cerrado',turnoId:'antiguo',totales:{Efectivo:774500},registrados:30};ukiRomoPrecierre={data:{caja:{estado:'cerrado'}}};`,ctx);
 assert.doesNotMatch(ctx.ukiRomoPrecierreVista('inicio'),/Abrir caja de Romo/);
 assert.match(ctx.ukiRomoInicioResumen(),/No hay un turno abierto de Romo[\s\S]+Ver historial de Romo/);
 assert.doesNotMatch(ctx.ukiRomoInicioResumen(),/774500|2026-12-01|Venta de hoy|Efectivo en caja/);
 assert.equal(ctx.ukiRomoFechaTurnoActual(),hoy);
 ctx.ir=view=>{ctx.S.vista='caja';ctx.cajaTab=view;};
 ctx.ukiRomoAbrirHistorial();
 assert.equal(ctx.cajaTab,'historial');
 assert.equal(ctx.movimientoMarca,'romo');
 await ctx.ukiRomoBuscarCierresHistorial();
 assert.match(ctx.ukiRomoHistorialCierresVista(),/2026-12-01/);
 ctx.S.vista='inicio';
 vm.runInContext(`ukiRomoCierreSerena={fecha:'2026-12-02',estado:'abierto',turnoId:'nuevo',totales:{Efectivo:0},registrados:0,deliverys:0,efectivoEsperado:8000};ukiRomoPrecierre={data:{caja:{estado:'abierto'}}};`,ctx);
 assert.match(ctx.ukiRomoPrecierreVista('inicio'),/se inicia una sola vez en Inicio/);
 assert.doesNotMatch(ctx.ukiRomoPrecierreVista('inicio'),/Abrir caja de Romo/);
 assert.match(ctx.ukiRomoInicioResumen(),/Pedido[s]?[\s\S]+>0<[\s\S]+Efectivo en caja[\s\S]+\$8000/);
 assert.doesNotMatch(ctx.ukiRomoInicioResumen(),/774500|2026-12-01/);
});

test('Un turno de Uki prepara Romo y muestra una sola entrada a Pedidos',async()=>{
 const {ctx}=inicial();
 ctx.S.vista='inicio';
 ctx.document={activeElement:null};
 ctx.ukiTurnoTrabajadorVigente=()=>({nombre:'Agendador de ensayo',inicioMs:1796328000000,compartidoId:id});
 vm.runInContext(html.slice(html.indexOf('function vInicioTrabajador(){'),html.indexOf('function vPrecierreTrabajadores(){')),ctx);
 assert.match(ctx.vInicioTrabajador(),/Turno iniciado · Uki y Romo/);
 assert.doesNotMatch(ctx.vInicioTrabajador(),/Abrir caja de Romo|Google/);
 assert.match(ctx.vInicioTrabajador(),/Ir a pedidos/);
 const requests=[];
 ctx.fetch=async(_url,o)=>{
  const j=JSON.parse(o.body);requests.push(j);
  return {ok:true,json:async()=>({id,cajaId:id,ok:true,abierta:true,branch:'serena',storeId:'romo:serena'})};
 };
 assert.equal(await ctx.ukiRomoVincularTurnoAgendador(),id);
 assert.equal(await ctx.ukiRomoVincularTurnoAgendador(),id);
 assert.deepEqual(requests,[{action:'romo-precierre',tarea:'compartir',branch:'serena',opId:id,nombre:'Agendador de ensayo',inicioMs:1796328000000}]);
 assert.match(ctx.vInicioTrabajador(),/Uki y Romo listos para recibir pedidos/);
 ctx.ukiTurnoTrabajadorVigente=()=>null;
 assert.match(ctx.vInicioTrabajador(),/Iniciar turno · Uki y Romo[\s\S]+una sola vez/);
 assert.equal(await ctx.ukiRomoVincularTurnoAgendador(),null);
});

test('El cálculo del repartidor descuenta solo el ajuste verificado de la carta de Uki La Serena',()=>{
 const {ctx}=inicial();
 vm.runInContext(html.slice(html.indexOf('function esMensajeCartaUki('),html.indexOf('function extraerMensajeCartaUki('))+
  html.slice(html.indexOf('function ukiDeliveryParaRepartidor('),html.indexOf('function ukiDesgloseDeliverysTurno(')),ctx);
 const p={suc:'Uki La Serena',modalidad:'Delivery',envio:1800,textoOriginal:'*UKI SUSHI*\nN.º de pedido: 111\nDelivery: $1.800\nAjuste de tarifa de La Serena incluido: $300\nTotal con delivery: $9.800'};
 assert.equal(ctx.ukiDeliveryParaRepartidor(p),1500);
 assert.equal(p.envio,1800);
 assert.equal(ctx.ukiDeliveryParaRepartidor({...p,suc:'Uki Regimiento Arica'}),1800);
 assert.equal(ctx.ukiDeliveryParaRepartidor({...p,envio:1900}),1900);
 assert.equal(ctx.ukiDeliveryParaRepartidor({...p,textoOriginal:''}),1800);
});
