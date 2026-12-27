import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {verificarGuardadoUki} from '../firebase/uki-seguimiento-guardado-nube-v1.mjs';
const html=fs.readFileSync('firebase/uki-sushi-local.html','utf8');
const chunk=(a,b)=>html.slice(html.indexOf(a),html.indexOf(b,html.indexOf(a)+a.length));
const code=chunk('function ukiMontoProductosOtroLocal(','// Cobros por local:')+chunk('function ukiErrorDistribucionPago(','function ukiAgregarPago(')+chunk('function ukiSeguimientoHayTransferenciaQA(','// Pedido pegado de WhatsApp');
for(const [suc,marcaCarta] of [['Uki Regimiento Arica','uki'],['Uki La Serena','uki'],['Uki La Serena','romo']]){
 test(suc+' '+marcaCarta+': una línea vacía antigua no bloquea Efectivo + Edenred',async()=>{
  const c=vm.createContext({MEDIOS:['Efectivo','Transferencia','Débito','Edenred','Otros'],APPS:[],fmt:String,ukiDescuentoRegaloGuardado:()=>0,ukiSubtotalBorradorConRegalo:(p,s)=>s,S:{suc}});
  vm.runInContext(code,c);
  const p={id:616,suc,marcaCarta,estado:'Pendiente',modalidad:'Delivery',subtotal:12000,envio:3900,total:15900,pagado:true,medio:'Transferencia',medioEnvio:'Efectivo',pagosProductos:[{medio:'Efectivo',monto:5000},{medio:'Edenred',monto:7000},{medio:'Transferencia',monto:0}]};
  assert.equal(c.ukiSeguimientoHayTransferenciaQA(p),false);
  assert.equal(c.ukiSeguimientoImportesCajaQA(p).montoTransferencia,0);
  assert.equal(c.ukiErrorDistribucionPago(p,12000,3900),'');
  const next={...p,medio:'Efectivo',pagosProductos:p.pagosProductos.slice(0,2)};
  const run=(prev,nuevo)=>verificarGuardadoUki({anterior:{suc,pedidos:[prev]},nuevo:{suc,pedidos:[nuevo]},sucursal:suc,importes:c.ukiSeguimientoImportesCajaQA,hayTransferencia:c.ukiSeguimientoHayTransferenciaQA,leerLineasPago:c.ukiLineasPago,manualValido:()=>false,consultar:async()=>{throw Error('No consultar para una transferencia inexistente');}});
  assert.equal((await run(p,next)).ok,true);
  // Los importes inválidos siguen sin reconocerse como pagos.
  const incompleto={...p,pagosProductos:[{medio:'Edenred',monto:7000},{medio:'Transferencia',monto:0}]};
  assert.equal(c.ukiSeguimientoHayTransferenciaQA(incompleto),true);
  assert.equal(c.ukiSeguimientoImportesCajaQA(incompleto),null);
  await assert.rejects(()=>run(incompleto,next),/corrección autorizada/);
  const real={...p,pagosProductos:[{medio:'Transferencia',monto:5000},{medio:'Edenred',monto:7000}]};
  assert.equal(c.ukiSeguimientoImportesCajaQA(real).montoTransferencia,5000);
  await assert.rejects(()=>run(real,next),/corrección autorizada/);
  const comprobado={...p,transferenciaManualQA:{firma:{monto:5000}}};
  assert.equal(c.ukiSeguimientoHayTransferenciaQA(comprobado),true);
  const draft={...p,items:[{nombre:'Roll',cant:1,precio:12000}]};delete draft.total;
  assert.notEqual(c.ukiErrorDistribucionPago(draft,12000,3900),'');
 });
}
test('La rectificación compara el reparto actual y pide confirmación antes de autorizar',()=>{
  const c=vm.createContext({ukiPendienteManualSinCobroQA:()=>false,ukiPlanDiferenciaEdicionQA:()=>null,ukiPlanTransferenciaPrevistaQA:()=>null,ukiCambioRetiroSinAbonoQA:()=>false,ukiPuedeRectificarPago:()=>true,ukiSeguimientoImportesCajaQA:()=>({montoTransferencia:0}),ukiSeguimientoHayTransferenciaQA:()=>true,ukiPagoTransferenciaMonto:()=>3900,ukiPagoAnteriorRectificacion:()=>[]});
  vm.runInContext(chunk('function ukiPideRectificacionPago(','function ukiFirmaOtrosCambiosRectificacion('),c);
  assert.equal(c.ukiPideRectificacionPago({modalidad:'Delivery',envio:3900},{modalidad:'Retiro'}),true);
  assert.match(html,/if\(!window.confirm\(mensaje\+' Se conservará el mismo pedido\.'\)\)return;\s*ukiConfirmarRectificacionEdicionQA/);
  assert.match(html,/lib\.comprobarCambio\(original,propuesta,ukiLineasPago,ukiPagoAnteriorRectificacion\)/);
});

for(const [suc,marcaCarta,storeId] of [['Uki Regimiento Arica','uki','uki:arica'],['Uki La Serena','uki','uki:serena'],['Uki La Serena','romo','uki:serena']]){
 test(suc+' '+marcaCarta+': caso #616 exacto, reparto previsto cruzado de $19.900',async()=>{
  const c=vm.createContext({MEDIOS:['Efectivo','Transferencia','Débito','Edenred','Otros','Mercado Pago'],APPS:[],fmt:String,ukiDescuentoRegaloGuardado:()=>0,ukiSubtotalBorradorConRegalo:(p,s)=>s,S:{suc},ukiPendienteManualSinCobroQA:()=>false,ukiPlanTransferenciaPrevistaQA:()=>null,ukiCambioRetiroSinAbonoQA:()=>false,aviso:m=>{throw Error(m)}});
  vm.runInContext(code+chunk('function ukiSeguimientoValidarCambioMedioQA(','function ukiPedidoTrasRectificarParaConfirmarQA('),c);
  const id='a4123456-1234-4234-9234-123456789abc';
  const p={id:616,suc,marcaCarta,estado:'Pendiente',modalidad:'Delivery',subtotal:16000,envio:3900,total:19900,pagado:false,medio:'Edenred',medioEnvio:'Efectivo',cartaSolicitudRemotaId:id,
   pagosProductos:[{medio:'Edenred',monto:12000},{medio:'Transferencia',monto:0}],
   pagosEnvio:[{medio:'Efectivo',monto:7900},{medio:'Transferencia',monto:0}]};
  const siguiente={...p,pagado:true,pagosProductos:[{medio:'Edenred',monto:12000},{medio:'Efectivo',monto:4000}],pagosEnvio:[]};
  assert.equal(c.ukiSeguimientoImportesCajaQA(p),null,'reparto antiguo sigue siendo inválido para cobrar');
  assert.equal(c.ukiSeguimientoHayTransferenciaQA(p),false,'no hay un abono que retirar');
  assert.equal(c.ukiSeguimientoValidarCambioMedioQA(p,siguiente),true);
  assert.equal(c.ukiErrorDistribucionPago(siguiente,16000,3900),'');
  assert.equal(c.ukiSeguimientoImportesCajaQA(siguiente).montoTransferencia,0);
  let consultas=0;
  const proof={ok:true,storeId,orderId:id,pedidoInterno:'616',permitido:true,total:19900,montoTransferencia:0};
  const run=(prev,nuevo,resp=proof)=>verificarGuardadoUki({anterior:{suc,pedidos:[prev]},nuevo:{suc,pedidos:[nuevo]},sucursal:suc,importes:c.ukiSeguimientoImportesCajaQA,hayTransferencia:c.ukiSeguimientoHayTransferenciaQA,leerLineasPago:c.ukiLineasPago,manualValido:()=>false,consultar:async()=>{consultas++;return resp;}});
  assert.equal((await run(p,siguiente)).ok,true);
  assert.equal(consultas,1,'se sigue verificando la carta al marcar pagado');
  await assert.rejects(()=>run(p,siguiente,{...proof,permitido:false}),/Transferencia pendiente/);
  await assert.rejects(()=>run(p,siguiente,{...proof,montoTransferencia:4000}),/Transferencia pendiente/);
  const pagado={...p,pagado:true};
  const positivo={...p,pagosProductos:[{medio:'Edenred',monto:11000},{medio:'Transferencia',monto:1000}]};
  const incompleto={...p,pagosEnvio:[{medio:'Efectivo',monto:7000},{medio:'Transferencia',monto:0}]};
  for(const anterior of [pagado,positivo,{...p,transferenciaManualQA:{firma:{monto:1000}}}]){
   assert.equal(c.ukiSeguimientoHayTransferenciaQA(anterior),true);
   await assert.rejects(()=>run(anterior,siguiente),/corrección autorizada/);
  }
  for(const anterior of [incompleto,{...p,regaloPilotoV1:{id:'regalo'},pagoDiferidoRegaloV1:true},{...p,total:20900},{...p,pagado:undefined}]) {
   assert.equal(c.ukiSeguimientoHayTransferenciaQA(anterior),false);
   assert.equal((await run(anterior,siguiente)).ok,true);
  }
 });
}
