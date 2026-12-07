'use strict';
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const assert=require('node:assert/strict'),test=require('node:test');
const ui=require('../firebase/uki-regalos-cocina-v1.js');
const html=fs.readFileSync(path.join(__dirname,'../firebase/uki-sushi-local.html'),'utf8');
function cargar({pagado=false,changed=false,premio=false}={}){
 const id='bf73b169-0bea-4e41-b0ab-663c60bfb88c',suc='Uki La Serena';
 const D={items:[{nombre:'Sushi de prueba',cant:1,precio:19000}],modalidad:'Delivery',envio:3200,propinaModo:'otro',
  medio:'Transferencia',medioEnvio:'Transferencia',medioPropina:'Efectivo',
  cartaSolicitudRemotaId:id,cartaReservaToken:'ee112fad-9a58-45f0-93d6-7e10ca43695f',pagado,
  regaloCartaCandidatoV1:{firma:changed?'vieja':'original',pagoDiferido:true}};
 const S={suc,pedidos:[],nextId:1};
 const alerts=[],eventos=[];
 const ctx={window:{UkiRegalosCocinaV1:ui,ukiCancelacionNubeLista:()=>true},D,S,Date,ukiSolicitudWhatsAppActiva:null,
  ukiCartaRemotaActiva:null,ukiCartaReservaEnCurso:false,fmt:n=>'$'+n,aviso:m=>alerts.push(m),
  ukiQREsCorreccionDePagoExistente:()=>false,ukiEdicionMantieneCobro:()=>false,ukiSeguimientoHayTransferenciaQA:()=>false,ukiCartaCoincideConCaja:()=>true,
  esMensajeCartaUki:()=>false,ukiCodigoWhatsApp:()=>'',ukiSolicitudAutomaticaYaRecibida:()=>false,
  ukiSolicitudPegadaYaRecibida:()=>false,ukiMontoPropina:()=>500,ukiPropinaConfigurada:()=>true,MEDIOS:['Efectivo'],APPS:[],
  ukiKmRecorridoBorrador:()=>null,ukiDatosPago:(d,sub)=>{eventos.push(['pago',sub]);return {};},ukiErrorDistribucionPago:()=>'',
  ukiValidarTimbreAntesGuardar:()=>true,ukiMarcaPedidoRomo:()=>false,ukiCartaReservarRegistro:async(...a)=>eventos.push(['reserva',a[0]]),
  ukiFirmaItemsRegaloCarta:()=> 'original',ukiSubtotalBorradorConRegalo:(d,n)=>n,
  ukiCartaPrepararRegaloCaja:async(d,b)=>{
   eventos.push(['beneficio',b.compatible,b.subtotal,b.envio]);
   if(!b.compatible)return null;
   return premio?{version:1,estado:'confirmado',tipo:'12-piezas',descuento:0,regalo:{precio:0,variante:'pollo'}}:
    {version:1,estado:'confirmado',tipo:'5-porciento',descuento:950,regalo:null};
  },
  ukiTurnoFolioActual:()=>({numero:1,clave:'turno-prueba'}),ukiDatosCatalogoItem:()=>({}),
  ukiTimbreBorradorConfirmado:()=>false,ukiWhatsAppMarcarAceptada:()=>{},ukiSincronizarPropinaPedido:()=>{},
  ukiQuitarBorradorActivo:()=>{},nuevoDraft:()=>{},render:()=>{},setTimeout(){}};
 vm.createContext(ctx);
 vm.runInContext(html.slice(html.indexOf('async function ukiGuardarFormularioQA'),html.indexOf('let ukiCierreComprobandoSolicitudes')),ctx);
 return {S,ctx,alerts,eventos};
}
test('el guardado real de caja usa el subtotal rebajado y conserva envío y propina',async()=>{
 const {ctx,S,eventos}=cargar();
 await ctx.ukiGuardarFormularioQA(null);
 assert.deepEqual(eventos.map(e=>e[0]),['pago','reserva','beneficio','pago']);
 assert.equal(eventos.at(-1)[1],18050);
 assert.equal(S.pedidos.length,1);
 const p=S.pedidos[0];
 assert.equal(p.pagado,false);assert.equal(p.subtotal,18050);assert.equal(p.envio,3200);
 assert.equal(p.propina,500);assert.equal(p.total,21750);assert.equal(p.regaloPilotoV1.descuento,950);
 assert.equal(p.pagoDiferidoRegaloV1,true);
});
test('no se vuelve a cotizar ni guardar un pedido de campaña marcado como pagado en su primer guardado',async()=>{
 const {ctx,S,alerts,eventos}=cargar({pagado:true});
 await ctx.ukiGuardarFormularioQA(null);
 assert.equal(S.pedidos.length,0);assert.match(alerts[0],/por cobrar/);
 assert.ok(!eventos.some(e=>e[0]==='reserva'||e[0]==='beneficio'));
});
test('un cambio del detalle ya cotejado no aplica un descuento usando la cotización anterior',async()=>{
 const {ctx,S,eventos}=cargar({changed:true});
 await ctx.ukiGuardarFormularioQA(null);
 assert.equal(eventos.find(e=>e[0]==='beneficio')[1],false);
 assert.equal(S.pedidos[0].total,22700);
 assert.equal(S.pedidos[0].regaloPilotoV1,undefined);
});
test('caja guarda el regalo físico con variante y sin cambiar ningún importe',async()=>{
 const {ctx,S}=cargar({premio:true});
 await ctx.ukiGuardarFormularioQA(null);
 const p=S.pedidos[0];
 assert.equal(p.total,22700);
 assert.equal(p.regaloPilotoV1.regalo.precio,0);
 assert.match(ui.lineaCocina(p),/12 piezas gratis · Pollo/);
});
