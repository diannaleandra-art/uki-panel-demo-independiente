import {readFileSync} from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {createContext,runInContext} from 'node:vm';
import {prepararCobroPendienteRomoQA} from '../public/romo-panel-qa/uki-romo-cobro-pendiente-qa.mjs';
import {consultarCajaRomoQA} from '../public/romo-panel-qa/uki-romo-caja-consulta-qa.mjs';

const path=name=>new URL('../public/romo-panel-qa/'+name,import.meta.url);
const html=readFileSync(path('index.html'),'utf8');
const parser=readFileSync(path('uki-retiro-rapido.js'),'utf8');
const suc='Romo’s Sushi La Serena',dia='2026-11-30';
const stamp=Date.parse(dia+'T12:00:00-03:00'),turno=dia+'@'+(stamp-60000);
const cut=(a,b)=>{const i=html.indexOf(a),j=html.indexOf(b,i+a.length);assert.ok(i>=0&&j>i,a);return html.slice(i,j);};

function fixture(){
 const options={className:'',innerHTML:'',hidden:true,replaceChildren(){this.innerHTML='';}};
 const time={value:'otro'}, extra={value:'50'};
 const nodes={ukiRetiroResultados:options,rrTiempo:time,rrTiempoExtra:extra};
 const carta=[...[24,36,60,108].map(n=>({
  sku:'classic:'+n,kind:'classic',nombre:n+' piezas clásicas de prueba',precio:n*250,piezas:n,rolls:n/12,pagos:[]
 })),{sku:'extra:teriyaki',kind:'extra',nombre:'Salsa de teriyaki adicional',precio:500,pagos:[]}];
 const drafts={items:[],modalidad:'Retiro',medio:'Efectivo',cliente:' Cliente ficticio ',propinaModo:'ninguna',fecha:new Date(stamp).toISOString()};
 const casa={suc,vista:'nuevo',nextId:1,pedidos:[],propinas:[],cierres:[],clientes:{},gastos:[],retiros:[],deliveriesManuales:[],ajustesHistoricos:[],cajasDiarias:{
  [suc+'|'+dia]:{turnoAbierto:true,baseConfirmada:true,turnoId:turno}}};
 const avisos=[];
 let revision=0,saves=0;
 const c=createContext({S:casa,D:drafts,modoNuevo:'manual',ukiSolicitudWhatsAppActiva:false,
  ukiCatalogoManual:{suc,items:carta,ingredientes:{},cargado:Date.now()},
  ukiRomoGuardandoManualQA:false,ukiRomoBorradorActivoQA:null,ukiRomoSolicitudesCartaQA:[],
  ROMO_SUCURSAL_QA:suc,ROMO_MEDIOS_COBRO_QA:['Efectivo','Transferencia'],
  document:{querySelector:()=>null},
  window:{ukiRomoSesionRemotaQA:{disponible:()=>true,estado:()=>({revision}),
   guardar:async ()=>{saves++;return {changed:true,revision:++revision};}}},
  Date:class extends Date{constructor(...args){super(...(args.length?args:[stamp]));}static now(){return stamp;}},
  fmt:x=>'$'+String(x),esc:String,$:id=>nodes[id],aviso:m=>avisos.push(m),render(){},setTimeout(){},
  ukiMontoPropina:()=>0,ukiRomoFechaOperativaActualSeguraQA:()=>true,ukiTimbreResponsableActual:()=> 'Prueba interna',
  datosSoloSucursal:()=>structuredClone(c.S),ukiTurnoFolioActual:()=>({numero:1,clave:turno}),
  ukiCodigoWhatsApp:()=>'',ukiDatosCatalogoItem:x=>({piezasUnidad:x.piezasUnidad}),
  validarEstadoSucursal:()=>true,ukiSeguimientoValidarAntesDeCifrarRomoQA:async()=>{},
  nuevoDraft(){c.D={};},ahora:()=>new Date(stamp).toISOString(),
  extraerMensajeCartaUki:()=>({lineasCocina:[],items:[]}),ukiModalidadComanda:p=>p.modalidad.toUpperCase(),
  ukiCambioComandaCocina:()=>null,ukiReferenciaConCarta:p=>'#'+p.id,fechaTxt:String,
 });
 runInContext(parser,c);
 c.window.UkiRetiroRapido=c.UkiRetiroRapido;
 runInContext(cut('function ukiRetiroModo(){','async function ukiTiempoGuardarPedido')+
  cut('function ukiTextoComandaCocina(p){','async function ukiCopiarComandaCocina')+
  cut('async function ukiRomoGuardarPedidoPendienteQA(){','function ukiRomoFirmaSoloQuitarPagoQA'),c);
 return {c,drafts,options,avisos,saves:()=>saves};
}

test('Nota, sabores, tiempo y total se muestran sin confirmar pago dentro del formulario',()=>{
 assert.match(html,/<script src="\.\/uki-retiro-rapido\.js\?v=[^"]+"><\/script>/);
 const {c,drafts}=fixture();
 c.ukiEntrarRetiroRapido();
 assert.match(c.ukiRetiroRapidoUI(0),/Nota rápida|Tiempo de preparación/);
 const resume=c.ukiRetiroRapidoResumenUI(6000);
 assert.match(resume,/Se guarda por cobrar/);
 assert.doesNotMatch(resume,/rrPagoRecibido|Pago completo recibido|onchange="D\.pagado/);
 assert.match(html,/retiro\?'💾 Guardar por cobrar'/);
 assert.equal(drafts.pagado,undefined);
});

test('24 de retiro conserva $6.000 pollo o kanicama, con salsa incluida y extra separado',()=>{
 const {c,drafts,options}=fixture();
 c.ukiEntrarRetiroRapido();
 for(const protein of ['pollo','kanicama']){
  c.ukiRetiroNotaEntrada('24 piezas de '+protein+'\n1 soya\n1 teriyaki extra');
  c.ukiRetiroNota();
  assert.match(options.innerHTML,/Retiro local/);
  assert.equal(drafts.items[0].precio,6000);
  assert.equal(drafts.items[1].precio,500);
  assert.equal(drafts.rrSalsas.Soya,1);
  assert.equal(c.ukiRetiroValidarAntesGuardar(),true);
 }
 c.ukiRetiroNotaEntrada('24 piezas de carne');c.ukiRetiroNota();
 assert.match(options.innerHTML,/solo de pollo o kanicama/);
 assert.equal(c.ukiRetiroValidarAntesGuardar(),false);
});

test('Las 24, 36, 60 y 108 clásicas leen la cotización de su ficha, no la del retiro de $6.000',()=>{
 const {c,drafts}=fixture();c.ukiEntrarRetiroRapido();
 for(const n of [24,36,60,108]){
  c.ukiRetiroNotaEntrada(n+' piezas clásicas');c.ukiRetiroNota();
  assert.equal(drafts.items[0].piezasUnidad,n);
  assert.equal(drafts.items[0].skuCarta,'classic:'+n);
 }
});

test('El pedido se guarda por cobrar, lleva comanda, y el pago posterior no duplica pedido, caja ni cierre',async()=>{
 const {c,drafts,saves,avisos}=fixture();c.ukiEntrarRetiroRapido();
 c.ukiRetiroNotaEntrada('24 piezas de pollo\n1 soya');c.ukiRetiroNota();
 drafts.pagado=true;drafts.revisionBancoUIQA='borrador antiguo';
 await c.ukiRomoGuardarPedidoPendienteQA();
 assert.match(avisos[0],/Nota rápida por cobrar/);
 assert.equal(saves(),0);
 assert.ok(c.ukiRetiroValidarAntesGuardar());
 assert.equal(drafts.pagado,false);
 assert.equal(drafts.revisionBancoUIQA,'');
 await c.ukiRomoGuardarPedidoPendienteQA();
 assert.equal(saves(),1,avisos.join(' | '));
 const estado=c.S,p=estado.pedidos[0];
 assert.equal(p.cliente,'Cliente ficticio');
 assert.equal(p.cocinaMinutos,50);
 assert.equal(p.pagado,false);
 assert.equal(estado.cierres.length,0);
 const comanda=c.ukiTextoComandaCocina(p);
 for(const text of ['MODALIDAD: RETIRO','Cliente: Cliente ficticio','Ingresado:','12:50','Soya'])assert.ok(comanda.includes(text),comanda);
 assert.equal(consultarCajaRomoQA(estado,{fechaOperativa:dia}).cobrosEnRomo,0);
 const cobrar=()=>prepararCobroPendienteRomoQA(estado,{
   pedidoId:p.id,responsable:'Prueba interna',registradoEn:stamp,
   confirmoRecepcion:true,medioProductos:'Efectivo',medioEnvio:'Efectivo'});
 cobrar();
 assert.equal(estado.pedidos.length,1);
 assert.equal(estado.pedidos[0].id,p.id);
 assert.equal(estado.pedidos[0].pagado,true);
 assert.equal(consultarCajaRomoQA(estado,{fechaOperativa:dia}).cobrosEnRomo,6000);
 assert.throws(cobrar);
});
