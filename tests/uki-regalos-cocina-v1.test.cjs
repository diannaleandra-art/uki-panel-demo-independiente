'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const test=require('node:test');
const ui=require('../firebase/uki-regalos-cocina-v1.js');
const file=fs.readFileSync(path.join(__dirname,'../firebase/uki-sushi-local.html'),'utf8');
const inicio=file.indexOf('function ukiTextoComandaCocina(');
const fin=file.indexOf('async function ukiCopiarComandaCocina',inicio);
assert.ok(inicio>=0&&fin>inicio);
const p={id:1042,numeroTurno:7,codigoCarta:'582',suc:'Uki La Serena',estado:'Pendiente',modalidad:'Delivery',subtotal:32500,envio:3200,
 total:35700,productos:[{nombre:'Sushi clásico',cantidad:1,precioUnit:32500}],
 regaloPilotoV1:{version:1,estado:'confirmado',tipo:'12-piezas',descuento:0,
  regalo:{nombre:'texto que cocina no debe usar',precio:0,variante:'vegetariano'}}};
const contexto={
 window:{UkiRegalosCocinaV1:ui},
 S:{suc:p.suc},URL,
 extraerMensajeCartaUki:()=>({lineasCocina:[],items:[]}),
 ukiModalidadComanda:p=>p.modalidad.toUpperCase(),
 ukiCambioComandaCocina:()=>null,ukiMarcaPedidoRomo:p=>p.marcaCarta==='romo',
 ukiReferenciaCorta:q=>q.numeroTurno?'Turno #'+String(q.numeroTurno).padStart(2,'0'):'Interno #'+q.id,
 ukiComandaHoras:()=>[],ukiRetiroSalsasComanda:()=>'',fmt:n=>'$'+n,
 ukiCodigoClienteVisible:()=>'6789',ukiTelefonoNormalizado:s=>String(s||'').replace(/\D/g,''),
 ukiDescuentoRegaloGuardado:()=>0,ukiMontoProductosOtroLocal:()=>0,ukiMontoEnvioOtroLocal:()=>0
};
vm.createContext(contexto);
function agregar(desde,hasta){
 const a=file.indexOf(desde),b=file.indexOf(hasta,a);
 assert.ok(a>=0&&b>a);vm.runInContext(file.slice(a,b),contexto);
}
agregar('function ukiCodigoPedidoPanel(', 'function ukiFolioBorrador(');
agregar('function ukiDetalleCuentaTexto(', 'function ukiDetalleCuentaVista(');
agregar('function ukiRepartidorTextoBreve(', 'function ukiRepartidorAccion(');
vm.runInContext(file.slice(inicio,fin),contexto);
const comando=contexto.ukiTextoComandaCocina;

test('cuenta, cocina y repartidor muestran el mismo código del panel separado de la carta y del cliente',()=>{
 const link={telefono:'56910001234',direccion:'Dirección de prueba',gps:''};
 const cocina=comando(p),cuenta=contexto.ukiDetalleCuentaTexto(p);
 const entrega=contexto.ukiRepartidorMensaje(p,link);
 for(const doc of [cocina,cuenta,entrega,contexto.ukiRepartidorPlano(entrega)])
  assert.match(doc,/^(?:\*)?Pedido del panel #1042(?:\*)?$/m);
 assert.match(cuenta,/Código del cliente: 6789/);
 assert.match(cuenta,/Carta #582 · Turno #07/);
 assert.doesNotMatch(cocina,/Código del cliente/);
 assert.doesNotMatch(entrega,/Código del cliente/);
 assert.match(comando({...p,numeroTurno:22,codigoCarta:'900'}),/Pedido del panel #1042/);
 assert.equal(contexto.ukiCodigoPedidoPanel({id:1050}),'Pedido del panel #1050');
 assert.equal(contexto.ukiCodigoPedidoPanel({id:null}),'');
});

test('la función del panel que alimenta Cocina muestra el regalo confirmado una sola vez',()=>{
 const before=JSON.stringify(p);
 const texto=comando(p);
 assert.match(texto,/MODALIDAD: DELIVERY/);
 assert.match(texto,/1 × Sushi clásico/);
 assert.equal(texto.split('12 piezas gratis · Vegetariano').length,2);
 assert.doesNotMatch(texto,/texto que cocina no debe usar/);
 assert.equal(p.total,35700);
 assert.equal(JSON.stringify(p),before);
 assert.match(file,/comanda:ukiTextoComandaCocina,entrega:/);
 const cocina=fs.readFileSync(path.join(__dirname,'../firebase/uki-cocina-delivery.js'),'utf8');
 assert.match(cocina,/const detalle=deps\.comanda\(p\)/);
});

test('no muestra regalos de borradores, otras marcas, Regimiento o pedidos cancelados',()=>{
 for(const q of [{...p,suc:'Uki Regimiento Arica'},{...p,marcaCarta:'romo'},{...p,estado:'Cancelado'},
  {...p,esPremio:true},{...p,regaloPilotoV1:{...p.regaloPilotoV1,estado:'borrador'}},
  {...p,regaloPilotoV1:{...p.regaloPilotoV1,regalo:{precio:1,variante:'vegetariano'}}}]){
  assert.doesNotMatch(comando(q),/REGALO/);
 }
});

test('el descuento es un ajuste de caja, no un producto de cocina',()=>{
 const q={...p,regaloPilotoV1:{version:1,estado:'confirmado',tipo:'5-porciento',descuento:1625,regalo:null}};
 assert.deepEqual(ui.confirmado(q),{descuento:1625});
 assert.doesNotMatch(comando(q),/REGALO|descuento/);
});
