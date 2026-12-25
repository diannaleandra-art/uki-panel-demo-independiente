import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';
const html=fs.readFileSync(new URL('../firebase/uki-sushi-local.html',import.meta.url),'utf8');
const source=html.slice(html.indexOf('function ukiMpPrecomandaDatos('),html.indexOf('function ukiMpAceptacionesFicha('));
const printed=[];
const context={extraerMensajeCartaUki:()=>({codigoCarta:'MP-QA',cliente:'QA',pago:'Mercado Pago',productos:2500,delivery:null,total:2500,modalidad:'Retiro',lineasCocina:['1 × Handroll','Pollo sin cebollín']}),window:{confirm:()=>true},ukiImprimirDocumentoPedido:(...args)=>printed.push(args)};
vm.createContext(context);vm.runInContext(html.slice(html.indexOf('function ukiComandaLineasClaras('),html.indexOf('function ukiComandaIdentificacion('))+html.slice(html.indexOf('function ukiTelefonoNormalizado('),html.indexOf('function ukiTextoBusqueda('))+source,context);
const notice={id:'qa-id',code:'MP-QA',store:'uki:arica',customer:'QA',amount:2500};
const job={id:notice.id,store:notice.store,code:notice.code,customer:notice.customer,total:2500,subtotal:2500,delivery:0,mode:'Retiro',message:'pedido original',receipt:{orderId:notice.id,store:notice.store,live:true,kind:'completo',source:'mp-server-confirmed',method:'Mercado Pago',amount:2500}};
test('solo recibo verificado de la sucursal correcta, imprime la comanda original con código, no cobro',()=>{
 const d=context.ukiMpPrecomandaServidor(job,notice,'Uki Regimiento Arica');assert.ok(d);assert.deepEqual(Array.from(d.lineas),['1 × Handroll','  Pollo sin cebollín']);context.ukiMpImprimirPrecomanda(d);
 assert.equal(printed.length,1);assert.match(printed[0][1],/MP-QA/);assert.match(printed[0][1],/NO COBRAR/);assert.match(printed[0][1],/NO preparar otra vez/);
 assert.equal(context.ukiMpPrecomandaServidor(job,notice,'Uki La Serena'),null);
 for(const patch of [{receipt:{...job.receipt,live:false}},{receipt:{...job.receipt,amount:100}},{receipt:{...job.receipt,source:'manual'}},{total:100},{id:'otro'},{special:'reservation'},{giftRequiresManual:true}])assert.equal(context.ukiMpPrecomandaServidor({...job,...patch},notice,'Uki Regimiento Arica'),null);
});
test('impresión manual requiere confirmar; no se ejecuta automáticamente al aceptar',()=>{
 const d=context.ukiMpPrecomandaServidor(job,notice,'Uki Regimiento Arica');context.window.confirm=()=>false;const before=printed.length;context.ukiMpImprimirPrecomanda(d);assert.equal(printed.length,before);
 const accept=html.slice(html.indexOf('async function ukiMpAceptarPagado('),html.indexOf('function ukiMpIngresoEnVerificacion('));assert.doesNotMatch(accept,/ImprimirPrecomanda|window\.print/);
});
test('confirmación física en caja impide solo la segunda comanda automática, no la cuenta',async()=>{
 const {createRequire}=await import('node:module');
 const {documentosParaImpresion}=createRequire(import.meta.url)('../firebase/uki-cocina-delivery.js');
 const ref='receipt-verified',providerId='12345',approvedAt='2026-12-24T12:00:00Z';
 const p={id:10,suc:'Uki Regimiento Arica',marcaCarta:'uki',estado:'Pendiente',medio:'Mercado Pago',pagado:true,total:2500,modalidad:'Retiro',mpReference:ref,mpAceptadoEnV1:approvedAt,productos:[{nombre:'Handroll',cantidad:1,precioUnit:2500}],nav24CobrosV1:[{source:'mp-server-confirmed',method:'Mercado Pago',kind:'completo',store:'uki:arica',reference:ref,providerId,amount:2500,verifiedAt:approvedAt}],mercadoPago:{reference:ref,providerId,amount:2500,approvedAt}};
 const ctx={sucursal:p.suc,periodo:()=>true,esRomo:()=>false,esTransferencia:()=>false};
 assert.deepEqual(documentosParaImpresion(p,ctx),['cocina','cuenta']);
 assert.deepEqual(documentosParaImpresion({...p,mpPrecomandaConfirmadaV1:ref},ctx),['cuenta']);
 assert.deepEqual(documentosParaImpresion({...p,mpPrecomandaConfirmadaV1:'otro'},ctx),['cocina','cuenta']);
 assert.deepEqual(documentosParaImpresion({...p,mpAceptacionPendienteV1:true,mpPrecomandaConfirmadaV1:ref},ctx),[]);
});
