import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const html=fs.readFileSync('firebase/uki-sushi-local.html','utf8');
const chunk=(a,b)=>{const i=html.indexOf(a),j=html.indexOf(b,i+a.length);assert.ok(i>=0&&j>i,a);return html.slice(i,j)};
const paymentCode=chunk('function ukiMontoProductosOtroLocal(','// Cobros por local:')+chunk('function ukiErrorDistribucionPago(','function ukiAgregarPago(')+chunk('function ukiSeguimientoHayTransferenciaQA(','// Pedido pegado de WhatsApp');
const baseContext=()=>({MEDIOS:['Efectivo','Transferencia','Débito','Edenred','Otros'],APPS:[],fmt:String,ukiDescuentoRegaloGuardado:()=>0,ukiSubtotalBorradorConRegalo:(p,s)=>s,render(){},D:{},S:{suc:'Uki Regimiento Arica'}});
for(const [suc,marca] of [['Uki Regimiento Arica','uki'],['Uki La Serena','uki'],['Uki La Serena','romo']]){
 test(suc+' '+marca+' efectivo + Edenred no exige banco y cuadra en caja',()=>{
  const c=vm.createContext(baseContext());vm.runInContext(paymentCode,c);
  const p={suc,marcaCarta:marca,modalidad:'Retiro',items:[{nombre:'Sushi',cant:1,precio:12000}],medio:'Transferencia',medioEnvio:'Transferencia',mixtoProductos:true,pagosProductos:[{medio:'Efectivo',monto:'5000'},{medio:'Edenred',monto:'7000'}],pagado:true};
  assert.equal(c.ukiSeguimientoImportesCajaQA(p).montoTransferencia,0);
  assert.equal(c.ukiSeguimientoHayTransferenciaQA(p),false);
  assert.equal(c.ukiErrorDistribucionPago(p,12000,0),'');
  p.pagosProductos[1].monto='6000';assert.notEqual(c.ukiErrorDistribucionPago(p,12000,0),'');
  c.D={medio:'Efectivo'};c.ukiToggleMixto('productos',true);
  assert.equal(c.D.pagosProductos[1].medio,'','no preselecciona transferencia');
 });
}
test('El timbre se puede enviar después al editar; la venta nueva conserva su requisito',()=>{
 const c=vm.createContext({});vm.runInContext(chunk('function ukiTimbreYaEnviadoPedido(','function ukiFirmaTimbreBorrador('),c);
 const d={pagado:true,telefono:'+56912345678',editando:18};
 assert.equal(c.ukiTimbreObligatorioGuardar(d,{pagado:false}),false);
 assert.equal(c.ukiTimbreObligatorioGuardar({...d,editando:null},null),true);
});
test('El botón de edición queda habilitado aun si hay requisitos; una operación en curso sigue protegida',()=>{
 const b={disabled:true},zona={innerHTML:''};
 const c=vm.createContext({D:{editando:1},S:{suc:'Uki Regimiento Arica',pedidos:[]},ukiRectificacionGuardando:false,ukiPideRectificacionPago:()=>false,ukiTimbreObligatorioGuardar:()=>true,ukiTimbreBorradorConfirmado:()=>false,ukiRevisionBancoBorradorValidaQA:()=>false,ukiRectificacionPagoEdicionUI:()=>'',ukiRevisionBancoBorradorUIQA:()=>'',window:{},document:{getElementById:id=>id==='ukiGuardarPedido'?b:zona}});
 vm.runInContext(chunk('function ukiRefrescarCorreccionPagoDirecta(','function ukiMensajeRectificacionEdicion('),c);
 c.ukiRefrescarCorreccionPagoDirecta();assert.equal(b.disabled,false);
 c.ukiRectificacionGuardando=true;c.ukiRefrescarCorreccionPagoDirecta();assert.equal(b.disabled,true);
 assert.match(html,/!D\.editando&&!guardaRectificacion/);
});
test('El script operativo sigue siendo JavaScript válido',()=>{
 const main=[...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)].map(x=>x[1]).find(x=>x.includes('function vNuevo(){'));
 assert.ok(main);assert.doesNotThrow(()=>new vm.Script(main));
});
