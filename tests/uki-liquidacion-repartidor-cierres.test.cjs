const test=require('node:test'),a=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),{randomUUID}=require('node:crypto');
const {calcular,empty,partePendiente,calcularRango,lineasResumen}=require('../firebase/uki-liquidacion-repartidor.js');
const sucursal='Uki La Serena';
const perfil={id:'r',nombre:'René',base:18000,descanso:2};
const otro={id:'j',nombre:'Javiera',base:15000,descanso:4};
const c=(id,fecha,envios,dels,extra={})=>({operacionCierreId:id,suc:sucursal,fechaOperativa:fecha,envios,dels,...extra});
const rej=(id,envio,extra={})=>({id,envio,...extra});
const clave='r|2026-12-07';
const calcularSemana=(state,cierres,opts={})=>calcular({
 sucursal,fecha:'2026-12-07',hoy:'2026-12-14',perfil,state,cierres,pedidos:[],...opts
});
const cierres=[
 c('am','2026-12-07',6100,[rej(1,2800,{marcaCarta:'romo',folio:'Carta #28'}),rej('M42',3300)]),
 c('pm','2026-12-07',2200,[rej(3,2200)]),
 c('dom','2026-12-13',1900,[rej(4,1900)],{fechaISO:'2026-12-14T06:00:00Z'}),
 c('otra','2026-12-07',99,[rej(2,99)],{suc:'Uki Regimiento Arica'}),
 c('siguiente','2026-12-14',99,[rej(2,99)])
];
test('usa el monto cerrado de pedidos y manuales, por fecha operativa y sucursal, sin sumar base ni repartos abiertos',()=>{
 const state={...empty(),perfiles:[perfil]};
 const pedidos=[{id:1,suc:sucursal,estado:'Pendiente',envio:9000},{id:5,suc:sucursal,estado:'Entregado',envio:9000}];
 const r=calcularSemana(state,cierres,{pedidos});
 a.equal(r.totalCaja,10200);a.equal(r.envio,10200);a.equal(r.base,36000);
 a.equal(r.nEntregas,4);a.deepEqual(r.dias.flatMap(d=>d.entregas).map(d=>d.key),['pedido:1','manual:42','pedido:3','pedido:4']);
 a.equal(r.dias[0].entregas[0].marca,'Romo’s Sushi');
});
test('quitar un manual solo modifica esta liquidación y volver a incluir lo restaura',()=>{
 const state={...empty(),perfiles:[perfil]};
 state.semanas[clave]={repartosExcluidos:['manual:42']};
 const r=calcularSemana(state,cierres);
 a.equal(r.totalCaja,10200);a.equal(r.envio,6900);a.equal(r.excluidas[0].monto,3300);
 state.semanas[clave].repartosExcluidos=[];
 a.equal(calcularSemana(state,cierres).envio,10200);a.equal(cierres[0].dels[1].envio,3300);
});
test('con varios repartidores respeta la asignación individual, el nombre del cierre y suma automáticamente los que no tienen nombre al responsable',()=>{
 const state={...empty(),perfiles:[perfil,otro]};
 const cs=[c('a','2026-12-07',6000,[rej(1,1000,{repartidor:'Javiera'}),rej('M2',5000)],{repartidorNombre:'Rene'}),
  c('b','2026-12-08',1000,[rej(3,1000)])];
 const r=calcularSemana(state,cs);
 a.equal(r.totalCaja,7000);a.equal(r.envio,6000);a.equal(r.sinAsignar.length,0);
 a.equal(calcularSemana(state,cs,{perfil:otro}).envio,1000);
 state.asignaciones['pedido:3']=perfil.id;
 a.equal(calcularSemana(state,cs).envio,6000);
 delete state.asignaciones['pedido:3'];state.responsableCierres=otro.id;
 a.equal(calcularSemana(state,cs).envio,5000);a.equal(calcularSemana(state,cs,{perfil:otro}).envio,2000);
});
test('no vuelve a liquidar un manual o pedido pagado en un parcial y no recalcula semanas pagadas',()=>{
 const state={...empty(),perfiles:[perfil]};
 const original=calcularSemana(state,cierres);
 const parte=partePendiente(original,['2026-12-07'],'2026-12-14');
 state.semanas[clave]={pagosParciales:[{id:'p',fecha:'2026-12-14',monto:parte.neto,dias:parte.dias,conceptos:[]}]};
 let r=calcularSemana(state,cierres);
 a.equal(r.envio,10200);a.equal(r.dias.flatMap(d=>d.entregas).filter(i=>i.liquidada).length,3);
 a.equal(partePendiente(r,['2026-12-07'],'2026-12-14').neto,0);
 state.semanas[clave].pagada={fecha:'2026-12-15',resumen:r};
 r=calcularSemana(state,[]);
 a.equal(r.envio,10200);a.equal(r.neto,original.neto);a.equal(r.totalCaja,0);
});
test('conserva un total antiguo sin detalle y señala inconsistencias sin inflar el pago',()=>{
 const state={...empty(),perfiles:[perfil]};
 let r=calcularSemana(state,[c('viejo','2026-12-07',8400,undefined)]);
 a.equal(r.totalCaja,8400);a.equal(r.envio,8400);a.equal(r.dias[0].entregas[0].agrupado,true);
 r=calcularSemana(state,[c('inc','2026-12-07',1000,[rej(1,2200)])]);
 a.equal(r.totalCaja,1000);a.equal(r.envio,0);a.equal(r.cajaAlertas.length,1);
 r=calcularSemana(state,[c('a','2026-12-07',2000,[rej(1,2000)]),c('b','2026-12-08',2000,[rej(1,2000)])]);
 a.equal(r.totalCaja,4000);a.equal(r.envio,2000);a.equal(r.cajaAlertas.length,1);
});
test('la interfaz comparte solo el concepto y el historial diferencia preparar de enviar',async()=>{
 let vista='',respaldos=0,impreso='';
 const win={open:()=>({document:{write:s=>{impreso=s;},close(){}}})};
 vm.runInNewContext(fs.readFileSync(require.resolve('../firebase/uki-liquidacion-repartidor.js'),'utf8'),
  {window:win,crypto:{randomUUID},setTimeout});
 const S={suc:sucursal,cierres,pedidos:[],liquidacionRepartidorV1:{...empty(),perfiles:[perfil]}};
 const api=win.ukiLiquidacionRepartidor;
 const opts={get:()=>S,save:async()=>true,sincronizado:()=>true,render:()=>{vista=api.html(opts);},confirmarEnvio:async(s,id,h)=>{respaldos++;return S.suc===s&&S.liquidacionRepartidorV1.enviosWhatsApp.some(e=>e.id===id&&JSON.stringify(e)===h);}};
 opts.render();api.abrir();api.semana('2026-12-07');
 a.match(vista,/Importe deliverys de los cierres/);
 const whatsapp=[...vista.matchAll(/https:\/\/wa\.me\/\?text=([^"]+)/g)].map(m=>decodeURIComponent(m[1]));
 a.match(whatsapp[0],/^Liquidación de repartidor\nNombre · René\nSemana · 07\/12\/2026 al 13\/12\/2026\nFecha de liquidación · \d{2}\/\d{2}\/\d{4}/);
 a.match(whatsapp[0],/Base · \$36.000\nConcepto: repartos · \$10.200\nTotal liquidación · \$46.200/);
 a.doesNotMatch(whatsapp[0],/Lunes|Domingo|Carta #28|Romo/);
 a.match(whatsapp[1],/Lunes 07\/12 · Total \$26.300\nBase \$18.000 · Repartos \$8.300/);
 a.match(whatsapp[1],/Domingo 13\/12 · Total \$19.900/);
 a.doesNotMatch(whatsapp[1],/Carta #28|Romo/);
 api.imprimir();a.match(impreso,/<h1>Delivery semana 07\/12\/2026 al 13\/12\/2026<\/h1>/);a.doesNotMatch(impreso,/10.200|René|Carta/);
 a.equal(api.prepararEnvio('seleccion','simple'),true);await new Promise(setImmediate);
 a.equal(api.prepararEnvio('seleccion','simple'),true);await new Promise(setImmediate);
 const [envio]=S.liquidacionRepartidorV1.enviosWhatsApp;
 a.equal(envio.mensaje,whatsapp[0]);a.equal(envio.formato,'simple');
 a.equal(S.liquidacionRepartidorV1.enviosWhatsApp.length,1);
 a.equal(envio.enviadoEn,undefined);a.match(vista,/Pendiente de confirmar/);
 api.marcarEnviado(envio.id);await new Promise(setImmediate);
 a.equal(respaldos,1);a.match(vista,/1 enviados/);a.doesNotMatch(vista,/Pendiente de confirmar/);
 api.alternarReparto('manual:42');await new Promise(setImmediate);
 a.match(vista,/Volver a incluir/);a.match(vista,/Delivery en esta liquidación/);
});

const viajes=Array.from({length:11},(_,i)=>rej(i%2?'M'+(100+i):100+i,2100,{folio:i===0?'Carta #501':undefined,repartidor:i===2?'UN NOMBRE HISTÓRICO':undefined}));
const unCierre=c('l','2026-12-07',23100,viajes,{base:18000,repartidorNombre:'René del turno'});
test('cada día usa el mismo Importe deliverys del WhatsApp y la base archivada, sin dejar manuales o carta afuera',()=>{
 const state={...empty(),perfiles:[perfil,otro]};
 const cs=[unCierre,c('x','2026-12-09',3000,[rej('M399',3000)],{base:19000,repartidorNombre:'René'}),
  c('o','2026-12-07',999,[rej(200,999)],{suc:'Uki Regimiento Arica'})];
 const r=calcularSemana(state,cs);
 const lunes=r.dias[0];a.equal(lunes.base,18000);a.equal(lunes.totalCaja,23100);
 a.equal(lunes.detalleCaja.length,11);a.equal(lunes.entregas.length,11);a.equal(lunes.base+lunes.entregas.reduce((a,i)=>a+i.monto,0),41100);
 a.equal(r.dias[1].base,0);a.equal(r.dias[1].tieneCierre,false);
 a.equal(r.totalCaja,26100);a.equal(r.neto,63100);
 const rango=calcularRango({sucursal,pedidos:[],cierres:cs,state,perfil,hoy:'2026-12-14'},'2026-12-07','2026-12-07');
 a.equal(rango.totalCaja,23100);a.equal(rango.neto,41100);
});
test('el ajuste diario no cambia el cierre y se registra con el pago parcial una sola vez',()=>{
 const state={...empty(),perfiles:[perfil,otro]};
 const antes=calcularSemana(state,[unCierre]),dia=antes.dias[0];
 const huella=JSON.stringify(dia.entregas.map(i=>[i.key,i.monto]).sort((a,b)=>a[0].localeCompare(b[0])));
 state.semanas[clave]={deliveryDiaTotales:{'2026-12-07':{monto:20000,huella}},conceptos:[{id:'e',fecha:'2026-12-07',tipo:'interlocal',monto:1500}]};
 let r=calcularSemana(state,[unCierre]);
 a.equal(r.totalCaja,23100);a.equal(r.envio,20000);a.equal(r.neto,39500);a.equal(r.nEntregas,11);
 const parcial=partePendiente(r,['2026-12-07'],'2026-12-14');
 a.equal(parcial.neto,39500);
 state.semanas[clave].pagosParciales=[{id:'p',fecha:'2026-12-14',monto:parcial.neto,dias:parcial.dias,conceptos:parcial.conceptos}];
 r=calcularSemana(state,[unCierre]);
 a.equal(r.totalCaja,23100);a.equal(r.neto,39500);a.equal(r.saldo,0);
 a.equal(calcularSemana(state,[unCierre],{perfil:otro}).envio,0);
 a.equal(partePendiente(r,['2026-12-07'],'2026-12-14').neto,0);a.equal(unCierre.envios,23100);
});
test('la vista por día muestra $41.100, permite modificar el importe y quitar un manual sin tocar el cierre',async()=>{
 let vista='';
 const win={};
 vm.runInNewContext(fs.readFileSync(require.resolve('../firebase/uki-liquidacion-repartidor.js'),'utf8'),
  {window:win,crypto:{randomUUID},setTimeout,FormData:class {constructor(f){this.f=f;}get(k){return this.f[k];}}});
 const S={suc:sucursal,cierres:[unCierre],pedidos:[],liquidacionRepartidorV1:{...empty(),perfiles:[perfil,otro]}};
 const api=win.ukiLiquidacionRepartidor;
 const opts={get:()=>S,save:async()=>true,sincronizado:()=>true,render:()=>{vista=api.html(opts);}};
 opts.render();api.abrir();api.semana('2026-12-07');api.periodo('dia');
 a.equal((vista.match(/data-dia-liquidacion=/g)||[]).length,1);
 a.match(vista,/Lunes 07\/12/);a.match(vista,/Importe deliverys del cierre<\/span><b>\$23.100/);
 a.match(vista,/Base del día<\/span><b>\$18.000/);a.match(vista,/Total del día<\/span><b>\$41.100/);
 a.match(vista,/Ver repartos del cierre · 11/);a.doesNotMatch(vista,/sin asignar|Asignar a René/);
 api.guardarDeliveryDia({preventDefault(){},currentTarget:{monto:'22500'}},'2026-12-07');await new Promise(setImmediate);
 a.match(vista,/Total del día<\/span><b>\$40.500/);
 api.alternarReparto('manual:101');await new Promise(setImmediate);
 a.match(vista,/Total del día<\/span><b>\$39.000/);a.match(vista,/Volver a incluir/);
 a.equal(unCierre.envios,23100);api.periodo('semana');a.equal((vista.match(/data-dia-liquidacion=/g)||[]).length,7);
});

test('los descuentos quedan visibles en el resumen semanal y en el día elegido, sin cambiar los cierres',async()=>{
 let vista='',pdf='';
 const win={open:()=>({document:{write:s=>{pdf=s;},close(){}}})};
 vm.runInNewContext(fs.readFileSync(require.resolve('../firebase/uki-liquidacion-repartidor.js'),'utf8'),
  {window:win,crypto:{randomUUID},setTimeout,FormData:class {constructor(f){this.f=f;}get(k){return this.f[k];}}});
 const S={suc:sucursal,cierres:[unCierre],pedidos:[],liquidacionRepartidorV1:{...empty(),perfiles:[perfil,otro]}};
 const api=win.ukiLiquidacionRepartidor;
 const opts={get:()=>S,save:async()=>true,sincronizado:()=>true,render:()=>{vista=api.html(opts);}};
 opts.render();api.abrir();api.semana('2026-12-07');
 const concepto=(tipo,monto,nota='')=>api.concepto({preventDefault(){},target:{tipo,monto,fecha:'2026-12-07',nota}});
 concepto('ajuste','10000','Motivo interno sensible');await new Promise(setImmediate);
 a.match(vista,/Subtotal antes de conceptos<\/span><b>\$41.100/);a.match(vista,/Descuento o ajuste<\/span><b>− \$10.000/);
 a.match(vista,/Total de la semana, con conceptos<\/span><b>\$31.100/);a.match(vista,/Total del día<\/span><b>\$31.100/);
 a.match(vista,/value="ajuste">Descuento o ajuste · resta/);
 concepto('rendido','8000');await new Promise(setImmediate);
 a.match(vista,/Total de la semana, con conceptos<\/span><b>\$31.100/);
 concepto('bono','1200');await new Promise(setImmediate);
 a.match(vista,/Total de la semana, con conceptos<\/span><b>\$32.300/);a.equal(unCierre.envios,23100);
 api.periodo('dia');const WA=[...vista.matchAll(/https:\/\/wa\.me\/\?text=([^"]+)/g)].map(m=>decodeURIComponent(m[1]));
 a.match(WA[0],/Nombre · René\nFecha · 07\/12\/2026/);
 a.match(WA[0],/Base · \$18.000\nConcepto: repartos · \$23.100\nOtros conceptos · − \$8.800\nTotal liquidación · \$32.300/);
 a.doesNotMatch(WA[0],/Detalle por día|Descuento o ajuste/);
 a.match(WA[1],/Lunes 07\/12 · Total \$32.300/);a.match(WA[1],/Descuento o ajuste incluido · − \$10.000/);
 a.doesNotMatch(WA.join('\n'),/Motivo interno|rendido|Carta #501/);
 api.imprimirResumen('seleccion','diario');a.match(pdf,/<p>Lunes 07\/12 · Total \$32.300<\/p>/);
 api.imprimirResumen('seleccion','simple');a.match(pdf,/<p>Nombre · René<\/p>/);a.doesNotMatch(pdf,/Detalle por día/);
});
test('el detalle suma los conceptos del rango y distingue el saldo de un total ya liquidado',()=>{
 const state={...empty(),perfiles:[perfil]};
 const r=calcularSemana(state,[unCierre]);
 const parte=partePendiente(r,['2026-12-07'],'2026-12-14');
 state.semanas[clave]={pagosParciales:[{id:'a',fecha:'2026-12-14',monto:parte.neto,dias:parte.dias,conceptos:parte.conceptos}]};
 const rango=calcularRango({sucursal,pedidos:[],cierres:[unCierre],state,perfil,hoy:'2026-12-14'},'2026-12-07','2026-12-07');
 const detalle=lineasResumen(rango,'diario','dia','2026-12-14');
 a.deepEqual(detalle.slice(0,4),['Liquidación de repartidor','Nombre · René','Fecha · 07/12/2026','Fecha de liquidación · 14/12/2026']);
 a.deepEqual(detalle.slice(-2),['Lunes 07/12 · Total $41.100','Base $18.000 · Repartos $23.100']);
 a(detalle.includes('Estado · Liquidación registrada'));
 const pagada={...r,neto:41100,pagada:{fecha:'2026-12-15'}};
 const recibo=lineasResumen(pagada,'simple','semana','2026-12-21');
 a(recibo.includes('Fecha de liquidación · 15/12/2026'));
 a(!recibo.includes('Detalle por día'));
 const parcial=lineasResumen({...pagada,pagada:null,totalParcial:10000,saldo:31100},'simple','semana','2026-12-15');
 a(parcial.includes('Saldo pendiente · $31.100'));
});
