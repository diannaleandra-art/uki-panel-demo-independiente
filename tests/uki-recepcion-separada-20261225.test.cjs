const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const script=fs.readFileSync(require('node:path').join(__dirname,'../firebase/uki-recepcion-panel.js'),'utf8');
function escenario({suc='Uki La Serena',marca='romo',pago='Efectivo',conectado=true}={}){
 const id='12345678-1234-1234-1234-123456789abc',r={id,estado:'pendiente',codigo_pedido:'123',marca_carta:marca,cliente:'Ejemplo',mensaje:'pedido',total_indicado:500};
 const d={codigoCarta:'123',cliente:'Ejemplo',pago,productos:500,delivery:0,total:500,modalidad:'Retiro',lineasCocina:['1 × Soya']};
 const calls=[],p={id:5,suc,estado:'Pendiente',mpAceptacionPendienteV1:true,mpReference:'mp-5',pagado:true};
 const x={URLSearchParams,location:{search:'?recepcion=1'},document:{documentElement:{classList:{add(){}}},querySelector(){},querySelectorAll(){return[]},getElementById(){return null}},S:{suc,vista:'pedidos',pedidos:[]},D:{},MEDIOS:['Efectivo','Transferencia','Mercado Pago'],ukiRomoCajaUnicaActiva:true,
 ukiCartaRemotasSucursal:()=>[r],ukiCartaSolicitudYaRegistrada:()=>false,ukiMpSolicitudEnRecepcion:()=>false,ukiEsAvisoPagoMP:()=>false,
 extraerMensajeCartaUki:()=>d,ukiCartaRemotaAbrir:i=>{calls.push(['abrir',i]);x.D={cartaSolicitudRemotaId:i,pagado:false};x.S.vista='nuevo';},ndGuardar:async print=>{calls.push(['guardar',print]);x.S.vista='pedidos';r.estado='aceptada';},
 ukiMpReciboLocalValido:()=>true,ukiMpEsperaAceptacion:p=>p.mpAceptacionPendienteV1===true,
 ukiMpIngresoEnVerificacion:()=>false,ukiEsPedidoMPNativo:()=>true,ukiMpPrecomandaLocal:()=>({lineas:['1 × Soya']}),ukiMarcaPedidoRomo:()=>marca==='romo',
 ukiReferenciaConCarta:()=> '123',esc:s=>String(s),fmt:n=>'$'+n,render(){},ukiMpAceptarPagado:async()=>{calls.push(['aceptar']);p.mpAceptacionPendienteV1=false;return true;},ukiImprimirComandaCocina:i=>calls.push(['imprimir',i]),
 window:{ukiCancelacionNubeLista:()=>conectado,ukiMpAceptacionConfirmada:()=>true}};
 vm.createContext(x);vm.runInContext(script,x);
 return {x,r,d,p,id,calls};
}
for(const [suc,marca] of [['Uki La Serena','romo'],['Uki La Serena','uki'],['Uki Regimiento Arica','uki']])test(suc+' '+marca+' usa un solo guardado por cobrar e impresión existente',async()=>{
 const {x,id,calls}=escenario({suc,marca});await Promise.all([x.ukiRecepcionAceptarCarta(id),x.ukiRecepcionAceptarCarta(id)]);assert.deepEqual(calls,[['abrir',id],['guardar',true]]);
});
test('MP no se transforma en pedido por cobrar',async()=>{const {x,id,calls}=escenario({pago:'Mercado Pago'});await x.ukiRecepcionAceptarCarta(id);assert.equal(calls.length,0);});
test('la reserva, el total incorrecto y regalo especial requieren revisión',async()=>{const {x,id,r,calls}=escenario();r.en_reserva=true;await x.ukiRecepcionAceptarCarta(id);r.en_reserva=false;r.total_indicado=499;await x.ukiRecepcionAceptarCarta(id);r.total_indicado=500;r.regalo_piloto={solicitaBienvenida:true};await x.ukiRecepcionAceptarCarta(id);assert.equal(calls.length,0);});
test('pago MP confirmado: aceptar una vez e imprimir solo después de aceptación confirmada',async()=>{const {x,p,calls}=escenario();x.S.pedidos=[p];await Promise.all([x.ukiRecepcionAceptarMP(5),x.ukiRecepcionAceptarMP(5)]);assert.deepEqual(calls,[['aceptar'],['imprimir',5]]);});
test('MP con precomanda ya entregada no imprime otra',async()=>{const {x,p,calls}=escenario();p.mpPrecomandaConfirmadaV1=p.mpReference;x.S.pedidos=[p];await x.ukiRecepcionAceptarMP(5);assert.deepEqual(calls,[['aceptar']]);});
test('sin conexión no acepta ni imprime',async()=>{const {x,p,id,calls}=escenario({conectado:false});x.S.pedidos=[p];await x.ukiRecepcionAceptarMP(5);await x.ukiRecepcionAceptarCarta(id);x.ukiRecepcionReimprimir(5);assert.equal(calls.length,0);});
