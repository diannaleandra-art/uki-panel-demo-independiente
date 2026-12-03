'use strict';
const assert=require('node:assert/strict');
const {test}=require('node:test');
const {createContext,runInContext}=require('node:vm');
const {readFileSync}=require('node:fs');
const context=createContext({setInterval(){},ukiMesaBranch:()=>'serena',esc:s=>String(s).replaceAll('<','&lt;').replaceAll('>','&gt;'),
 S:{suc:'Uki La Serena'},ukiWhatsAppDatosDesdeTexto:()=>({}),ukiWhatsAppFicha:()=>'<p>Ficha compartida</p>',
 ukiCodigoWhatsApp:()=>null,fmt:s=>'$'+s,fechaTxt:s=>String(s)});
runInContext(readFileSync(require.resolve('../firebase/uki-carta-remotas-panel.js'),'utf8'),context);
const romo={id:'49688ebf-e744-4070-9b37-e73c54dcd8d9',estado:'pendiente',marca:'romo',
 codigo_pedido:'R123',creado_en:'2026-12-01T20:01:00Z'};
test('una misma bandeja ordena ambas marcas y conserva coincidencias de folio',()=>{
 const lista=context.ukiRomoResumenDeLaSerena({ok:true,orders:[romo,romo]},'serena');
 assert.equal(lista.length,1);
 const propia={codigo_pedido:'R123',creado_en:'2026-12-01T20:00:00Z'};
 const juntas=context.ukiCartaOrdenPrioridad([propia],lista);
 assert.equal(juntas.length,2);
 assert.equal(juntas[0].marca,'romo');
 assert.equal(juntas[1].marca,'uki');
 assert.equal(juntas[1].p,propia);
 assert.match(context.ukiCartaRomoResumenFicha(lista[0]),/Romo’s Sushi/);
 assert.doesNotMatch(context.ukiCartaRomoResumenFicha(lista[0]),/onclick|Aceptar y revisar|Marcar pagado/);
});
test('Regimiento Arica y el panel sin la conexión mantienen su bandeja sin Romo',()=>{
 assert.equal(context.ukiRomoResumenDeLaSerena({ok:true,orders:[romo]},'arica').length,0);
 assert.equal(context.ukiRomoResumenDeLaSerena({ok:false,orders:[romo]},'serena').length,0);
 const uki=[{id:1},{id:2}];
 assert.deepEqual(Array.from(context.ukiCartaOrdenPrioridad(uki,[]),p=>p.p.id),[1,2]);
});
test('Aceptar y revisar aparece solo con autorización para la caja de Romo y en La Serena',()=>{
 runInContext('ukiRomoPuedeAceptarSerena=true',context);
 try{
  assert.match(context.ukiCartaRomoResumenFicha(romo),/Rechazar solicitud.+Aceptar y revisar/s);
  context.ukiMesaBranch=()=>'arica';
  assert.equal(context.ukiRomoResumenDeLaSerena({ok:true,orders:[romo]},'arica').length,0);
 }finally{context.ukiMesaBranch=()=>'serena';runInContext('ukiRomoPuedeAceptarSerena=false',context);}
});
test('Los registrados de ambas marcas se ordenan juntos. Romo usa la misma tarjeta de Pedidos',()=>{
 const r={...romo,folio:1,cliente:'Cliente Romo',pagado:false,estadoCaja:'Pendiente',fechaISO:'2026-12-01T22:06:00Z',total_indicado:2500};
 const uki={id:1,fechaISO:'2026-12-01T22:07:00Z'};
 assert.deepEqual(Array.from(context.ukiRomoMezclarRegistrados([uki],[r]),x=>x.marca),['uki','romo']);
 assert.match(context.ukiRomoCardRegistrada(r),/data-uki-pedido-id="romo-.+order-head.+Origen: Romo’s Sushi.+Por cobrar/s);
 assert.equal(context.ukiRomoCategoriaRegistrado(r,'sin-pago'),true);
 assert.equal(context.ukiRomoCategoriaRegistrado(r,'pagados'),false);
});
test('lee todas las líneas verificadas de Romo y no convierte una nota en otro artículo',()=>{
 const t='*ROMO’S SUSHI*\n*COCINA*\n*- 1 × Promo 36 piezas*\nRoll 1: pollo y palta\n2 × Salmón extra para roll 1\nImporte línea: $12.000\n\n*- 2 × Gohan*\nImporte línea: $13.000\n\n*ENTREGA*\nDelivery';
 const productos=context.ukiRomoProductosDesdeComanda(t);
 assert.deepEqual(Array.from(productos,p=>[p.cantidad,p.nombre,p.importe]),[[1,'Promo 36 piezas',12000],[2,'Gohan',13000]]);
 assert.match(productos[0].detalle,/Roll 1: pollo y palta/);
 assert.match(context.ukiPedidoProductosCompartidos(productos),/1x Promo 36 piezas/);
 assert.match(context.ukiPedidoOriginalCompartido('<img src=x>'),/&lt;img src=x&gt;/);
});
test('una aceptación después de medianoche sigue en el mismo turno operativo',()=>{
 context.fechaLocalRegistro=s=>s?.slice(0,10);
 const r={...romo,estado:'aceptada',folio:12,registrado_en:'2026-12-03T03:15:00.000Z',estadoCaja:'Entregado',fechaTurno:'2026-12-02',turnoId:'turno-original'};
 const registros=context.ukiRomoResumenDeLaSerena({ok:true,orders:Array.from({length:230},(_,i)=>({...r,id:`12345678-1234-1234-1234-${String(i).padStart(12,'0')}`}))},'serena','aceptada');
 assert.equal(registros.length,230);
 assert.equal(context.ukiRomoFechaPedido(registros[0]),'2026-12-02');
 assert.equal(context.ukiRomoPedidoEnTurno(registros[0],{turnoId:'turno-original',fecha:'2026-12-02',estado:'abierto'}),true);
 assert.equal(context.ukiRomoPedidoEnTurno(registros[0],{turnoId:'otro-turno',fecha:'2026-12-02',estado:'abierto'}),false);
});
test('Inicio muestra el resumen confirmado de Romo por separado y solo en La Serena',()=>{
 const html=readFileSync(require.resolve('../firebase/uki-sushi-local.html'),'utf8');
 assert.match(html,/Resumen · Uki La Serena[\s\S]{0,1000}ukiRomoInicioResumen\(\)/);
 assert.match(html,/S\.vista="inicio";render\(\);\s*if\(s==='Uki La Serena'[^\n]+ukiRomoRefrescarCierre\(\)/);
 assert.match(context.ukiRomoInicioResumen(),/En cuanto se confirme un turno abierto/);
 runInContext("ukiRomoCierreSerena={fecha:'2026-12-02',estado:'abierto',totales:{Efectivo:1000,Transferencia:5000},registrados:2,deliverys:1500,efectivoEsperado:8000}",context);
 try{
  assert.match(context.ukiRomoInicioResumen(),/Resumen · Romo.+Venta del turno.+\$6000.+Pedidos.+>2<.+Deliverys repartidor.+\$1500.+Efectivo en caja.+\$8000.+Ver pedidos de Romo/s);
  context.ukiMesaBranch=()=>'arica';
  assert.equal(context.ukiRomoInicioResumen(),'');
 }finally{context.ukiMesaBranch=()=>'serena';runInContext('ukiRomoCierreSerena=null',context);}
});

test('Pedidos abre por marca y separa turnos distintos aunque tengan el mismo día o queden pendientes',()=>{
 const html=readFileSync(require.resolve('../firebase/uki-sushi-local.html'),'utf8');
 const caja={turnoId:'actual',fecha:'2026-12-03',estado:'abierto'};
 assert.equal(context.ukiRomoPedidoEnTurno({turnoId:'actual',estadoCaja:'Pendiente'},caja),true);
 assert.equal(context.ukiRomoPedidoEnTurno({turnoId:'anterior',fechaTurno:caja.fecha,estadoCaja:'Pendiente'},caja),false);
 assert.equal(context.ukiRomoPedidoEnTurno({turnoId:'actual'},{...caja,estado:'cerrado'}),false);
 assert.equal(context.ukiRomoPedidoEnTurno({turnoId:'actual'},null),false);
 assert.match(html,/let filtroMarcaPedidos='uki'/);
 assert.match(html,/Pendientes de turnos anteriores · Romo/);
 assert.match(html,/diaConsultado\?!archivoRomo:!ukiRomoPedidoEnTurno/);
});
