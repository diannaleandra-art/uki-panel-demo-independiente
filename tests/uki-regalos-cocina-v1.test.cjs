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
const p={suc:'Uki La Serena',estado:'Pendiente',modalidad:'Delivery',subtotal:32500,envio:3200,
 total:35700,productos:[{nombre:'Sushi clásico',cantidad:1,precioUnit:32500}],
 regaloPilotoV1:{version:1,estado:'confirmado',tipo:'12-piezas',descuento:0,
  regalo:{nombre:'texto que cocina no debe usar',precio:0,variante:'vegetariano'}}};
const contexto={
 window:{UkiRegalosCocinaV1:ui},
 extraerMensajeCartaUki:()=>({lineasCocina:[],items:[]}),
 ukiModalidadComanda:p=>p.modalidad.toUpperCase(),
 ukiCambioComandaCocina:()=>null,ukiMarcaPedidoRomo:p=>p.marcaCarta==='romo',
 ukiReferenciaCorta:p=>p.numeroTurno?'Turno #'+String(p.numeroTurno).padStart(2,'0'):'Interno #'+p.id,
 ukiCodigoClienteVisible:p=>p.codigoCliente||'',ukiComandaHoras:()=>[],
 ukiRetiroSalsasComanda:()=>''
};
vm.createContext(contexto);
vm.runInContext(file.slice(file.indexOf('function ukiCodigoPanel('),file.indexOf('function ukiFolioBorrador(')),contexto);
vm.runInContext(file.slice(inicio,fin),contexto);
const comando=contexto.ukiTextoComandaCocina;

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

test('muestra sólo regalos confirmados de sucursales Uki, incluidas las compras Romo de la caja compartida',()=>{
 assert.match(comando({...p,suc:'Uki Regimiento Arica'}),/REGALO/);
 assert.match(comando({...p,marcaCarta:'romo'}),/REGALO/);
 for(const q of [{...p,suc:'Otro local'},{...p,estado:'Cancelado'},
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

test('los documentos identifican el pedido del panel con la secuencia del turno y no con el ID interno',()=>{
 const pedido={...p,id:227,numeroTurno:8,codigoCarta:'959',codigoCliente:'1319'};
 const texto=comando(pedido);
 const esperado=['Código del panel: LS-000227','Secuencia de caja: #08','Código de carta: #959','Código del cliente: 1319'];
 assert.ok(texto.includes(esperado.join('\n')));
 assert.doesNotMatch(texto,/#227|Turno #08/);
 assert.equal(contexto.ukiCodigosDocumentoLineas(pedido).join('\n'),esperado.join('\n'));
 assert.doesNotMatch(comando({...pedido,codigoCarta:'',codigoCliente:''}),/Código de carta|Código del cliente/);
 assert.equal(contexto.ukiCodigosDocumentoLineas(pedido,true).join('\n'),
  '*Código del panel:* LS-000227\n*Secuencia de caja:* #08\n*Código de carta:* #959\n*Código del cliente:* 1319');
 assert.match(file,/\.\.\.ukiCodigosDocumentoLineas\(p,true\)/);
 assert.match(file,/\.\.\.ukiCodigosDocumentoLineas\(p\),fecha/);
});

test('los pedidos históricos sin secuencia no muestran un ID interno en su lugar',()=>{
 const pedido={...p,id:227,codigoCarta:'RS-00042',codigoCliente:'0039'};
 assert.equal(contexto.ukiCodigosDocumentoLineas(pedido).join('\n'),'Código del panel: LS-000227\nCódigo de carta: #RS-00042\nCódigo del cliente: 0039');
 assert.doesNotMatch(comando(pedido),/#227|Pedido del panel/);
});
