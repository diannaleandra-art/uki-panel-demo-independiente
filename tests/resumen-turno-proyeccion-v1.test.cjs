'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const romo=fs.existsSync('public/romo-panel-qa/uki-resumen-turno-live.js');
const path=romo?'public/romo-panel-qa/index.html':'firebase/uki-sushi-local.html';
const html=fs.readFileSync(path,'utf8');
function take(left,right){
 const from=html.indexOf(left),end=html.indexOf(right,from+left.length);
 assert.ok(from>=0&&end>from,'No está la función de caja '+left);
 return html.slice(from,end);
}
const evaluate=new Function('window',[
 'let S={suc:"otra sucursal"},original=S;const ahora=()=>"2026-11-30T15:30";',
 'const ROMO_SUCURSAL_QA="Romo’s Sushi La Serena";const ukiRomoCajaUnicaActiva=true;const ukiReferenciaConCarta=p=>p.codigoCarta||"";',
 ...(!romo?[take('function ukiMarcaPedidoRomo','function ukiCartaCoincideConCaja'),take('function ukiNuevoMediosMarcaCierre','// Vista de solo lectura:'),take('function ukiDeliveryParaRepartidor','function ukiDesgloseDeliverysTurno')]:[]),
 ...(!romo&&html.includes('function ukiNav24PagoCierre()')?[take('/* Native panel candidate.','</script>').replace("typeof globalThis==='object'?globalThis:this","window"),take('function ukiNav24Meta(p)','function ukiNav24ResumenCobros'),take('function ukiNav24PagoCierre(){','const UKI_CATEGORIAS_PEDIDOS=')]:[]),
 ...(!romo?[take('function resumenTraspasos(','function resumenTraspasosUI(')]:[]),
 take('const MEDIOS=','let S='),
 take('const delSuc=','\nconst pedidosSuc='),
 take('function hoyLocal()', 'const row='),
 take('function ukiPagoDeliveryDesglose','function savePD'),
 take('function ukiMontoProductosOtroLocal','// Cobros por local:'),
 take('function ukiCobrosRealesMedios','function ukiPrepararAjusteCobro'),
 take(romo?'function ukiRomoRectificacionesTurnoEnCajaQA':'function totales',romo?'function vCaja()':'function ukiCajaNavegacionSimple'),
 take('window.ukiProyectarTurnoConfirmado=', 'window.ukiQAGet='),
 'return {run:saved=>window.ukiProyectarTurnoConfirmado(saved),restored:()=>S===original};'
].join('\n'));
test('proyección de caja real conserva cortes, excluye pagos ajenos y no altera el estado',()=>{
 const suc=romo?'Romo’s Sushi La Serena':'Uki La Serena';
 const at='2026-11-30T19:00:00Z',corte=Date.parse('2026-11-30T17:00:00Z');
 const pedido=(extra={})=>({suc,fechaISO:at,subtotal:10000,modalidad:'Retiro',estado:'Pendiente',pagado:true,medio:'Transferencia',...extra});
 const freeze=o=>{if(o&&typeof o==='object'){Object.values(o).forEach(freeze);Object.freeze(o);}return o;};
 const saved=freeze({suc,fechaOperativa:'2026-11-30',pedidos:[
  pedido({modalidad:'Delivery',envio:1800,envioPagadoOtroLocal:true,pagosProductos:[{medio:'Transferencia',monto:6000},{medio:'Efectivo',monto:4000}]}),
  pedido({pagado:false}),
  pedido({estado:'Entregado'}),
  pedido({estado:'Cancelado'}),
  pedido({esPremio:true,estado:'Entregado'}),
  pedido({fechaISO:'2026-11-30T16:00:00Z'}),
  pedido({suc:'Otra caja'}),
 ],cajasDiarias:{[suc+'|2026-11-30']:{desdeMs:corte,inicioMs:corte,apps:{PedidosYa:5000}}},
  gastos:[],retiros:[],propinas:[{suc,fechaISO:at,medio:'Efectivo',monto:500}],
  deliveriesManuales:[{suc,fechaISO:at,monto:3000}],cierres:[]});
 const calc=evaluate({});
 assert.deepEqual(calc.run(saved),{fecha_operativa:'2026-11-30',en_curso:2,por_cobrar:1,cobrado:25000});
 assert.equal(calc.restored(),true);
 assert.throws(()=>calc.run({...saved,propinas:null}));
 assert.equal(calc.restored(),true);
 if(romo){
  assert.match(html,/void window\.ukiEnviarResumenTurnoLive\?\.\(unlocked\.estado,s,unlocked\.revision\)/);
  assert.match(html,/session\.confirmarSobreAceptado\(\{estado,revision\}\);\s*void window\.ukiPublicarConsumoLive/);
 }
});
