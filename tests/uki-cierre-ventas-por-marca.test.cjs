const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const test = require('node:test');
const vm = require('node:vm');

const html = readFileSync('firebase/uki-sushi-local.html', 'utf8');
const caja = html.slice(html.indexOf('function ukiLineasVentasMarcaCierre('), html.indexOf('function ukiCajaNavegacionSimple('));
const format = n => '$' + n;
const createCaja = ({suc='Uki La Serena', compartida=true, pedidos=[], apps={}}={}) => {
 const contexto = {
  S:{suc,pedidos,gastos:[],retiros:[],propinas:[],deliveriesManuales:[]},
  MEDIOS:['Efectivo','Transferencia','Débito','Uber Eats','Otros'],
  APPS:['Uber Eats'],ukiRomoCajaUnicaActiva:compartida,
  fmt:format,row:(l,v)=>l+' = '+v,
  cajaDelDia:()=>({apps,base:18000}),
  delSucHoy:ps=>ps.filter(x=>x.suc===suc&&!x.turnoPrevio),
  ukiMontoProductosOtroLocal:()=>0,ukiMontoEnvioOtroLocal:p=>p.envioExterno||0,
  ukiDeliveryParaRepartidor:p=>p.envio||0,
  ukiPagoDeliveryDesglose:()=>({total:0,efectivo:0}),
  ukiCobroPendiente:p=>p.ajusteCobroPendiente,
  ukiCobroFisicoPedido:p=>p.ajusteCobroPendiente?.recibido||p.cobros||{},
  ukiReferenciaConCarta:p=>String(p.id||""),
  ukiMarcaPedidoRomo:p=>suc==='Uki La Serena'&&p?.marcaCarta==='romo'
 };
 vm.createContext(contexto);
 vm.runInContext(caja,contexto);
 return contexto;
};
const p = (fields={}) => ({suc:'Uki La Serena',pagado:true,estado:'Entregado',...fields});
test('reconcilia la venta con la caja única sin duplicar cobros ni asignar apps sin marca', () => {
 const ctx = createCaja({
  apps:{'Uber Eats':4200,'Otros':500,Inválido:999},
  pedidos:[
   p({marcaCarta:'romo',modalidad:'Delivery',envio:1000,cobros:{Efectivo:10000,Transferencia:3000}}),
   p({cobros:{Débito:7000}}),
   p({marcaCarta:'romo',pagado:false,cobros:{Efectivo:4999}}),
   p({marcaCarta:'romo',pagado:false,ajusteCobroPendiente:{saldo:300,recibido:{Efectivo:500}}}),
   p({marcaCarta:'romo',estado:'Cancelado',cobros:{Efectivo:9000}}),
   p({marcaCarta:'romo',esPremio:true,cobros:{Efectivo:9000}}),
   p({marcaCarta:'romo',turnoPrevio:true,cobros:{Efectivo:9000}}),
   p({marcaCarta:'romo',suc:'Uki Regimiento Arica',cobros:{Efectivo:9000}}),
  ]
 });
 const t=ctx.totales(), d=JSON.parse(JSON.stringify(t.ventasPorMarca));
 assert.deepEqual(d,{version:1,romo:{cobrado:13500,pagados:1,porCobrar:2,medios:{Efectivo:10500,Transferencia:3000,'Débito':0,'Uber Eats':0,Otros:0}},uki:{cobrado:7000,pagados:1,porCobrar:0,medios:{Efectivo:0,Transferencia:0,'Débito':7000,'Uber Eats':0,Otros:0}},appsSinMarca:4700,mediosAppsSinMarca:{Efectivo:0,Transferencia:0,'Débito':0,'Uber Eats':4200,Otros:500}});
 assert.equal(t.totalMedios,25200);
 assert.equal(t.totalMedios,d.romo.cobrado+d.uki.cobrado+d.appsSinMarca);
 assert.equal(t.efectivoCaja,10500);
 assert.equal(t.pagadosN,2);
 assert.match(ctx.ukiVentasMarcaCierreUI(d),/Romo.*2 por cobrar.*13500/);
 assert.match(ctx.ukiVentasMarcaCierreUI(d,{guardado:true,rectificado:true}),/antes de los ajustes posteriores/);
});
test('muestra cero real en la caja compartida sin fingir desglose en cierres antiguos ni en Regimiento', () => {
 const ctx=createCaja();
 assert.match(ctx.ukiVentasMarcaCierreUI(ctx.totales().ventasPorMarca),/Romo.*\$0/);
 assert.equal(ctx.ukiVentasMarcaCierreUI(undefined),'');
 assert.equal(createCaja({suc:'Uki Regimiento Arica'}).totales().ventasPorMarca,null);
 assert.equal(createCaja({compartida:false}).totales().ventasPorMarca,null);
});
test('compila el panel y conserva el desglose en la vista, guardado, historial y formatos compartidos', () => {
 for(const [,attrs,js] of html.matchAll(/<script([^>]*)>([\s\S]*?)<\/script>/gi)){
  if(js.trim()&&!/type=["']module["']/i.test(attrs))new vm.Script(js);
 }
 assert.match(html,/ukiVentasMarcaCierreUI\(t\.ventasPorMarca,\{medios:t\.medios,venta:t\.totalMedios\}\)/);
 assert.match(html,/\.\.\.\(t\.ventasPorMarca\?\{ventasPorMarca:t\.ventasPorMarca\}:\{\}\)/);
 assert.match(html,/ukiVentasMarcaCierreUI\(cierre\.ventasPorMarca,\{guardado:true,cierre\}\)/);
 assert.match(html,/ukiVentasMarcaCierreUI\(x\.ventasPorMarca,\{guardado:true,rectificado:/);
 assert.match(html,/VENTAS POR MARCA AL CERRAR/);
 assert.match(html,/seccion\("Ventas por marca al cerrar"\)/);
 assert.match(html,/linea\("Al cerrar · "\+marca,monto,detalle\)/);
});
