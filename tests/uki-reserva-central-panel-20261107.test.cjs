'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const html=fs.readFileSync('firebase/uki-sushi-local.html','utf8');
const remota=fs.readFileSync('firebase/uki-carta-remotas-panel.js','utf8');
const pos=html.indexOf('function ukiRegistroMismoOrigen(');
const end=html.indexOf('// Cruce preventivo:',pos);
assert.ok(pos>0&&end>pos,'Debe existir función de comparación por origen');
function contexto(){
 const c={S:{suc:'Uki Regimiento Arica'},fechaTurnoRegistro:(p)=>p.op,
  fechaOperativaActual:()=> '2026-11-07'};
 vm.createContext(c);
 vm.runInContext(html.slice(pos,end),c);
 return c;
}
const base={suc:'Uki Regimiento Arica',cartaSolicitudRemotaId:'uuid-1',
 codigoCarta:'735',telefono:'56911112222',textoOriginal:'UKI SUSHI - Pedido 735 - Pollo',op:'2026-11-07'};
test('mismo UUID: duplicado verdadero, aun si difiere folio',()=>{
 const c=contexto();
 assert.equal(c.ukiRegistroMismoOrigen(base,{cartaSolicitudRemotaId:'uuid-1',codigoCarta:'999'}),true);
 assert.equal(c.ukiRegistroMismoOrigen(base,{cartaSolicitudRemotaId:'uuid-2',codigoCarta:'735'}),false);
});
test('folios cortos iguales de día distinto o teléfono distinto no bloquean',()=>{
 const c=contexto();
 const p={...base,cartaSolicitudRemotaId:''};
 assert.equal(c.ukiRegistroMismoOrigen({...p,op:'2026-11-06'},
  {codigoCarta:'735',telefono:p.telefono,texto:p.textoOriginal}),false);
 assert.equal(c.ukiRegistroMismoOrigen(p,
  {codigoCarta:'735',telefono:'56977778888',texto:p.textoOriginal}),false);
 assert.equal(c.ukiRegistroMismoOrigen(p,
  {codigoCarta:'735',telefono:p.telefono,texto:p.textoOriginal}),true);
});
test('dos sucursales no cruzan identificaciones',()=>{
 const c=contexto();
 assert.equal(c.ukiRegistroMismoOrigen({...base,suc:'Uki La Serena'},
  {cartaSolicitudRemotaId:'uuid-1'}),false);
});
test('la reserva central es anterior a cualquier venta local',()=>{
 const r=html.indexOf('await ukiCartaReservarRegistro('),s=html.indexOf('S.pedidos.push(nuevoPedido)');
 assert.ok(r>0&&s>r);
 assert.match(html,/cartaReservaToken:String\(D\.cartaReservaToken\|\|""\)/);
 assert.match(html,/if\(ukiCartaReservaEnCurso\)return/);
 assert.match(html,/Sincroniza Firebase antes de registrar/);
});
test('la confirmación de Neon exige el token, ID y respaldo del pedido original',async()=>{
 const from=remota.indexOf('const ukiCartaVinculosEnCurso=new Map();');
 const until=remota.indexOf('async function ukiCartaConciliarCierreTurno',from);
 assert.ok(from>=0&&until>from);
 const id='621bd292-2153-4160-9e85-375978e10352',token='9a1bd292-2153-4160-9e85-375978e10352';
 const p={suc:'Uki Regimiento Arica',id:15,estado:'Pendiente',cartaSolicitudRemotaId:id,cartaReservaToken:token,subtotal:15600,envio:1500,pagoDiferidoRegaloV1:true};
 let calls=[],respaldado=false;const row={id,branch:'arica',estado:'pendiente'};
 const c={S:{suc:p.suc,pedidos:[p]},ukiMesaBranch:()=> 'arica',ukiCartaRemotasSucursal:()=>[row],
  window:{ukiConfirmarRetiroNube:async(s,n,pred)=>{calls.push(['respaldo',s,n]);return respaldado&&pred(p);},ukiCancelacionNubeLista:()=>true},
  ukiCartaApiCambio:async(...args)=>{calls.push(args);return{id,estado:'aceptada',pedido_interno:'15'};}};
 vm.createContext(c);vm.runInContext(remota.slice(from,until),c);
 assert.equal(await c.ukiCartaVincularDesdeCaja(id,15),false);assert.equal(calls.length,1);
 respaldado=true;calls=[];
 const [uno,dos]=await Promise.all([c.ukiCartaVincularDesdeCaja(id,15),c.ukiCartaVincularDesdeCaja(id,15)]);
 assert.equal(uno,true);assert.equal(dos,true);assert.equal(calls.length,2);assert.equal(calls[0][0],'respaldo');
 assert.equal(calls[1][0],id);assert.equal(calls[1][1],'aceptada');assert.equal(calls[1][3].claimToken,token);
 assert.equal(calls[1][3].pedidoId,'15');assert.equal(calls[1][3].totalPedido,17100);assert.equal(calls[1][4],'arica');
 assert.equal(row.estado,'aceptada');assert.equal(row.pedido_interno,'15');
 calls=[];p.estado='Cancelado';assert.equal(await c.ukiCartaVincularDesdeCaja(id,15),false);assert.equal(calls.length,0);
});
test('preservar pago mixto, cierres y detalle sin nuevo formulario',()=>{
 for(const x of ['ukiErrorDistribucionPago','ukiDatosPago(D,sub)','ukiCajaAcumulada',
  'ukiWhatsAppFicha','ukiSincronizarPropinaPedido','ukiQRPermitirCobroDefinitivo',
  'ukiCartaApiCambio']){
  assert.ok(html.includes(x)||remota.includes(x),x);
 }
});

test('doble clic y cambio de formulario durante reserva no generan dos ventas',()=>{
 const guardar=html.slice(html.indexOf('async function ndGuardar(){'),html.indexOf('async function ukiGuardarFormularioQA('));
 assert.match(guardar,/if\(ukiGuardadoSolicitudEnCurso\|\|ukiQRComprobandoCobro\)return/);
 assert.ok(guardar.indexOf('ukiGuardadoSolicitudEnCurso=true')<guardar.indexOf('await ukiGuardarFormularioQA'));
 assert.match(guardar,/finally\{ukiGuardadoSolicitudEnCurso=false;/);
 const r=html.indexOf('if(D.cartaSolicitudRemotaId){\n   if(ukiCartaReservaEnCurso)return;'),add=html.indexOf('S.pedidos.push(nuevoPedido)',r);
 assert.ok(r>=0&&add>r);
 const bloque=html.slice(r,add);
 assert.match(bloque,/const cajaLista=\(\)=>firmaAntesReserva===JSON\.stringify\(\{sucursal:S\.suc,datos:D\}\)&&window\.ukiCancelacionNubeLista/);
 assert.match(bloque,/const yaExiste=\(\)=> \(S\.pedidos\|\|\[\]\)\.some\(p=>p\.suc===suc&&String\(p\.cartaSolicitudRemotaId\|\|''\)===id\)/);
 assert.match(bloque,/if\(yaExiste\(\)\)throw Error/);
 const pasos=['await ukiCartaApiCambio(id,\'prevalidar\'','await ukiCartaPrepararRegaloCaja','await ukiCartaReservarRegistro'];
 for(const paso of pasos){
  const i=bloque.indexOf(paso);assert.ok(i>=0);
  assert.match(bloque.slice(i),/if\(!cajaLista\(\)\|\|yaExiste\(\)\)throw Error/);
 }
 assert.match(bloque,/No crees otro pedido/);
});
test('solicitudes aceptadas sin vínculo se señalan sin crear ventas',()=>{
 assert.match(remota,/function ukiCartaAceptadasSinVinculo\(\)/);
 assert.match(remota,/r\.estado==='aceptada'&&!ukiCartaSolicitudYaRegistrada\(r\)/);
 assert.match(html,/const aceptadasPendientesDeConciliar=/);
 assert.match(html,/Revisar \$\{aceptadasPendientesDeConciliar\.length\}/); 
});

test('revisión visual solo alerta sobre aceptados sin pedido vinculado, jamás sobre rechazados',()=>{
 const context={
  window:{},ukiTelefonoNormalizado:x=>String(x||'').replace(/\D/g,''),
  S:{suc:'Uki Regimiento Arica',pedidos:[
   {suc:'Uki Regimiento Arica',id:15,estado:'Pendiente',cartaSolicitudRemotaId:'uuid-aceptada-1'},
   {suc:'Uki La Serena',id:16,estado:'Pendiente',cartaSolicitudRemotaId:'uuid-aceptada-2'},
   {suc:'Uki Regimiento Arica',id:17,estado:'Cancelado',cartaSolicitudRemotaId:'uuid-cancelada-vinculada'}
  ]},
  ukiCartaRemotasSucursal:()=>[
   {id:'uuid-aceptada-1',estado:'aceptada'},
   {id:'uuid-aceptada-2',estado:'aceptada'},
   {id:'uuid-rechazada',estado:'rechazada'},
   {id:'uuid-cancelada-vinculada',estado:'aceptada'},
   {id:'uuid-pendiente',estado:'pendiente'}
  ]
 };
 vm.createContext(context);
 const from=remota.indexOf('function ukiCartaPedidoAceptadoEnCaja(');
 const until=remota.indexOf('let ukiCartaConfirmando=',from);
 assert.ok(from>0&&until>from);
 vm.runInContext(remota.slice(from,until),context);
 assert.equal(context.ukiCartaAceptadasSinVinculo().length,1);
 assert.equal(context.ukiCartaAceptadasSinVinculo()[0].id,'uuid-aceptada-2');
 assert.match(html,/sin vínculo visible en esta copia de caja/);
 assert.match(html,/No las ingreses otra vez ni las marques pagadas/);
});
