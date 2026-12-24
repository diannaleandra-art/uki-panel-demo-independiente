'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const html=readFileSync(process.env.UKI_PANEL_TEST_HTML||path.join(__dirname,'../firebase/uki-sushi-local.html'),'utf8');
const chunk=(a,b)=>{const i=html.indexOf(a),j=html.indexOf(b,i);assert.ok(i>=0&&j>i);return html.slice(i,j)};
const source=chunk('/* Native panel candidate. This module never accepts WhatsApp text as proof of payment. */','</script>');
const stamp=chunk('// Mercado Pago conserva una sola compra y una sola confirmación de timbre.','function ukiUltimoPedidoConTimbre(');
const delivery=chunk('async function ukiEntregarPedidoMP(','function ukiCoincideCategoriaPedido(');
const at=Date.parse('2026-12-23T23:15:00-03:00');
const folio='11111111-1111-4111-8111-111111111111';
function fixture(store,{paid=true,duplicate=false,receipt=true,cloud=true,server=true,phone='56912345678'}={}){
 const [marcaCarta,branch]=store.split(':'),suc=branch==='arica'?'Uki Regimiento Arica':'Uki La Serena';
 const r={id:'mp:payment:12345',store,reference:'UKI_MP_'+folio,providerId:'12345',kind:'completo',method:'Mercado Pago',source:'mp-server-confirmed',amount:2500,recordedAt:at,verifiedAt:new Date(at).toISOString()};
 const p={id:17,suc,marcaCarta,cliente:'Prueba',telefono:phone,subtotal:2500,envio:0,total:2500,modalidad:'Retiro',medio:'Mercado Pago',medioEnvio:'Mercado Pago',estado:'Pendiente',pagado:paid,mpReference:r.reference,mpIngresoPendienteV1:true,cartaSolicitudRemotaId:folio,...(receipt?{nav24CobrosV1:[r],mercadoPago:{providerId:r.providerId,reference:r.reference,amount:r.amount,approvedAt:r.verifiedAt}}:{})};
 const c={movimientos:paid?[{tipo:'venta',pedidoId:17}]:[]};
 const S={suc,vista:'pedidos',pedidos:[p],clientes:{a:c,...(duplicate?{b:{movimientos:[{tipo:'venta',pedidoId:17}]}}:{})}};
 const log={avisos:[],server:0,guardado:0,cloud:0,send:0};
 const ctx=vm.createContext({S,window:{UKI_SEGUIMIENTO_AUTO_PAGO_QA_ENABLED:true,confirm:()=>true,ukiConfirmarRetiroNube:async(s,id,verify)=>{log.cloud++;return cloud&&s===suc&&id===17&&verify(p)},open:()=>log.send++},
  fechaOperativaActual:()=>'',ukiTurnoTrabajadorVigente:()=>({nombre:'Prueba'}),
  ukiNumeroTimbreWhatsApp:x=>/^569\d{8}$/.test(x||'')?x:'',
  ukiTimbreYaEnviadoPedido:p=>!!p?.timbreEnviadoEn,
  getCliente:()=>c,ukiMovimientosVinculados:c=>c.movimientos,ventasValidas:c=>c.movimientos.length,
  ukiTimbreTextoPedido:()=> 'tarjeta',ukiTimbreMarcaPedido:p=>({marca:p.marcaCarta}),
  ukiMostrarImagenTimbrePedidoQA:(p,n,t,v,ready)=>{if(v())ready()},
  ukiSeguimientoPermitirCerrarQA:async()=>{log.server++;return server},
  ukiSeguimientoPrepararManualQA:()=>{throw Error('MP never uses manual bank verification')},
  ukiSeguimientoAnotarManualQA:()=>{throw Error('MP never writes manual payment proof')},
  guardarEnLocalStorage:async()=>{log.guardado++;return true},render:()=>{},
  aviso:m=>log.avisos.push(m),esc:String,ukiReferenciaConCarta:p=>String(p.id)});
 vm.runInContext(source,ctx);ctx.window.UkiNav24Operacion=ctx.UkiNav24Operacion;
 vm.runInContext(stamp,ctx);vm.runInContext(delivery,ctx);
 return {ctx,p,r,S,log,c};
}
for(const store of ['uki:arica','uki:serena','romo:serena']){
 test(store+' payment and one stamp, send and deliver only once',async()=>{
  const {ctx,p,S,log,c}=fixture(store);
  assert.equal(ctx.ukiMpTimbreEstado(p),'pendiente');
  assert.match(ctx.ukiMpTimbreResumen(p),/Timbre pendiente/);
  assert.match(ctx.ukiTimbrePedidoUI(p),/Enviar timbre por WhatsApp/);
  const before=JSON.stringify({pagado:p.pagado,total:p.total,receipt:p.nav24CobrosV1,movimientos:c.movimientos});
  await ctx.ukiMarcarTimbreEnviado(17);
  assert.equal(p.timbreEnviadoEn,undefined);
  ctx.ukiAbrirTimbrePedido(17);
  assert.equal(log.send,1);assert.ok(p.timbreWhatsAppAbiertoEn);
  await Promise.all([ctx.ukiMarcarTimbreEnviado(17),ctx.ukiMarcarTimbreEnviado(17)]);
  assert.ok(p.timbreEnviadoEn);
  assert.equal(p.timbreEventos.filter(e=>e.tipo==='declarado_enviado').length,1);
  assert.equal(ctx.ukiMpTimbreEstado(p),'enviado');
  ctx.ukiAbrirTimbrePedido(17);assert.equal(log.send,1);
  assert.doesNotMatch(ctx.ukiTimbrePedidoUI(p),/Enviar timbre por WhatsApp/);
  await Promise.all([ctx.ukiMarcarPedidoEntregado(17),ctx.ukiMarcarPedidoEntregado(17)]);
  assert.equal(p.estado,'Entregado');assert.equal(log.server,1);
  assert.equal(JSON.stringify({pagado:p.pagado,total:p.total,receipt:p.nav24CobrosV1,movimientos:c.movimientos}),before);
  assert.equal(S.pedidos.length,1);
  assert.equal(log.cloud,2);
 });
 test(store+' pending/invalid receipt cannot deliver or issue stamp',async()=>{
  for(const opt of [{paid:false},{receipt:false}]){
   const {ctx,p,log}=fixture(store,opt);
   await ctx.ukiMarcarPedidoEntregado(17);ctx.ukiAbrirTimbrePedido(17);await ctx.ukiMarcarTimbreEnviado(17);
   assert.equal(p.estado,'Pendiente');assert.equal(p.timbreEnviadoEn,undefined);
   assert.equal(log.send,0);assert.equal(log.guardado,0);
  }
 });
 test(store+' duplicate movement is flagged, not reissued; delivery remains independent',async()=>{
  const {ctx,p,log}=fixture(store,{duplicate:true});
  assert.equal(ctx.ukiMpTimbreEstado(p),'revision');ctx.ukiAbrirTimbrePedido(17);await ctx.ukiMarcarTimbreEnviado(17);assert.equal(log.send,0);
  await ctx.ukiMarcarPedidoEntregado(17);assert.equal(p.estado,'Entregado');
 });
 test(store+' image preparation and explicit reversal never add a second stamp',async()=>{
  const {ctx,p,c}=fixture(store);
  ctx.ukiAbrirTimbrePedido(17,true);assert.ok(p.timbreImagenPreparadaEn);
  await ctx.ukiMarcarTimbreEnviado(17);assert.ok(p.timbreEnviadoEn);
  const stamp=p.timbreEnviadoEn;
  await ctx.ukiMarcarTimbreEnviado(17);assert.equal(p.timbreEnviadoEn,stamp);
  await ctx.ukiMarcarTimbreEnviado(17,true);assert.equal(p.timbreEnviadoEn,null);assert.equal(c.movimientos.length,1);
 });
 test(store+' denied server receipt keeps pending; disconnected cloud never says confirmed',async()=>{
  const x=fixture(store,{server:false});await x.ctx.ukiMarcarPedidoEntregado(17);assert.equal(x.p.estado,'Pendiente');assert.equal(x.log.guardado,0);
  const y=fixture(store,{cloud:false});await y.ctx.ukiMarcarPedidoEntregado(17);assert.equal(y.log.avisos.at(-1).includes('respaldo en nube pendiente'),true);
 });
 test(store+' missing WhatsApp does not block delivery',async()=>{
  const {ctx,p}=fixture(store,{phone:''});
  assert.equal(ctx.ukiMpTimbreEstado(p),'sin-whatsapp');await ctx.ukiMarcarPedidoEntregado(17);assert.equal(p.estado,'Entregado');
 });
}
test('native receipt loyalty registration globally checks order ID; visible summary and stamp list',()=>{
 assert.match(html,/Object.values\(S.clientes\|\|\{\}\).some\(c=>\(c.movimientos\|\|\[\]\).some\(m=>m.tipo==='venta'&&Number\(m.pedidoId\)===Number\(p.id\)\)\)/);
 assert.match(html,/seguimiento:ukiSeguimientoAccesoVisibleQA\(p\)\+ukiMpTimbreResumen\(p\)/);
 assert.match(html,/m.pedido&&ukiEsPedidoMPNativo\(m.pedido\)\?ukiTimbrePedidoUI\(m.pedido\)/);
});