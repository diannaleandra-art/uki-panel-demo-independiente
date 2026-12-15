const test=require('node:test'),a=require('node:assert/strict');
const {calcular,week,empty,resumenCompartible,fechaLocal,calcularRango,mensajeCompartible}=require('../firebase/uki-liquidacion-repartidor.js');
const sucursal='Uki La Serena';
const perfil={id:'a',nombre:'Álex',base:15000,descanso:4};
const alt={id:'b',nombre:'Fran',base:10000,descanso:2};
const s=()=>({...empty(),perfiles:[perfil,alt]});
const p=(id,fields={})=>({id,suc:sucursal,estado:'Entregado',modalidad:'Delivery',entregadoEn:'2026-12-12T16:00:00Z',envio:2500,operacionCocinaDeliveryV1:{repartidor:'Alex'},...fields});
const w=(state,pedidos=[],over={})=>calcular({sucursal,pedidos,state,perfil,fecha:'2026-12-11',hoy:'2026-12-14',...over});
test('semana lunes a domingo y huso chileno',()=>{
 a.deepEqual([week('2026-12-13').desde,week('2026-12-13').hasta],['2026-12-07','2026-12-13']);
 a.equal(fechaLocal('2026-12-14T02:30:00Z'),'2026-12-13');
 a.equal(week('2026-02-31'),null);
});
test('descanso sin base, pedidos entregados y misma tarifa de ambas marcas',()=>{
 const z=w(s(),[p(1),p(2,{marcaCarta:'romo',envio:3300,tarifaCartaConRecargo:3300}),p(3,{estado:'Pendiente'}),p(4,{modalidad:'Retiro'}),p(5,{suc:'Uki Regimiento Arica'}),p(1)]);
 a.equal(z.base,90000);a.equal(z.nDias,6);a.equal(z.nEntregas,2);a.equal(z.envio,5800);
 a.equal(z.dias.find(d=>d.fecha==='2026-12-10').base,0);
});
test('entrega sin asignar no se suma y el suplente no suma al titular',()=>{
 const state=s(), x=[p(1,{operacionCocinaDeliveryV1:{repartidor:'Fran'}}),p(2,{operacionCocinaDeliveryV1:null}),p(3,{entregadoEn:'2026-12-10T17:00:00Z'})];
 const z=w(state,x);a.equal(z.envio,0);a.equal(z.sinAsignar.length,1);a.equal(z.conflictos.length,1);
 state.asignaciones['pedido:2']='a';a.equal(w(state,x).envio,2500);a.equal(w(state,x,{perfil:alt}).envio,2500);
});
test('conceptos, anticipos y rendición no duplican ingresos ni se filtran en el resumen',()=>{
 const state=s();state.semanas['a|2026-12-07']={conceptos:[
  {tipo:'interlocal',monto:8000,nota:'NOTA PRIVADA'},{tipo:'bono',monto:10000},
  {tipo:'adelanto',monto:20000},{tipo:'recibido',monto:54000},{tipo:'rendido',monto:45000}
 ]};
 const z=w(state,[p(1,{envio:63000,cliente:'CLIENTE PRIVADO',codigoCarta:'FOLIO PRIVADO'})]);
 a.equal(z.neto,151000);a.equal(z.rendicion,9000);a.equal(z.nEntregas,1);
 const brief=JSON.stringify(resumenCompartible(z));
 for(const name of ['NOTA PRIVADA','CLIENTE PRIVADO','FOLIO PRIVADO','rendido','54.000'])a(!brief.includes(name));
});
test('semana pagada no cambia con futuras tarifas y evita liquidar la misma entrega otra vez',()=>{
 const state=s();const z=w(state,[p(1)]);
 state.semanas['a|2026-12-07']={pagada:{fecha:'2026-12-15',resumen:z}};
 state.asignaciones['pedido:1']='b';
 a.equal(w(state,[p(1,{envio:9000})],{perfil:{...perfil,base:40000}}).neto,z.neto);
 a.equal(w(state,[p(1)],{perfil:alt}).nEntregas,0);
});
test('excepción semanal no cambia la configuración habitual ni añade días futuros',()=>{
 const state=s();state.semanas['a|2026-12-07']={base:12000,descanso:2,dias:{'2026-12-10':'no_trabajo'}};
 const z=w(state,[],{hoy:'2026-12-11'});
 a.equal(z.nDias,3);a.equal(z.base,36000);a.equal(perfil.descanso,4);a.equal(perfil.base,15000);
});
test('rango con dos semanas conserva importes ya pagados y limita conceptos y entregas a las fechas',()=>{
 const state=s();
 state.semanas['a|2026-12-07']={conceptos:[{tipo:'bono',fecha:'2026-12-11',monto:3000,nota:'PRIVADO'},{tipo:'bono',fecha:'2026-12-09',monto:6000}]};
 const one=p(1,{envio:3500,codigoCarta:'FOLIO_PRIVADO'}),two=p(2,{entregadoEn:'2026-12-14T16:00:00Z',envio:2000});
 const z=w(state,[one]);state.semanas['a|2026-12-07'].pagada={fecha:'2026-12-15',resumen:z};
 const args={sucursal,pedidos:[{...one,envio:8000},two],state,perfil:{...perfil,base:16000},hoy:'2026-12-16',folio:x=>x.codigoCarta||x.id};
 const r=calcularRango(args,'2026-12-11','2026-12-14');
 a.equal(r.base,61000);a.equal(r.envio,5500);a.equal(r.neto,69500);a.equal(r.yaLiquidado,51500);a.equal(r.nEntregas,2);
 a.equal(calcularRango(args,'2026-12-14','2026-12-17'),null);
 a.equal(calcularRango(args,'2026-12-15','2026-12-14'),null);
 const msg=mensajeCompartible(r,true);a.equal(msg,'Delivery del 11/12/2026 al 14/12/2026');
 a.equal(mensajeCompartible({...z,pagada:{fecha:'2026-12-15'}}),'Delivery semana 07/12/2026 al 13/12/2026');
});
test('el adelanto se muestra separado de otros conceptos sin modificar el total',()=>{
 const state=s();state.semanas['a|2026-12-07']={conceptos:[{tipo:'bono',monto:5000},{tipo:'adelanto',monto:10000}]};
 const z=w(state,[p(1)]);
 const {lineasResumen}=require('../firebase/uki-liquidacion-repartidor.js');
 const lineas=lineasResumen(z,'simple','semana','2026-12-14');
 a.equal(z.neto,87500);
 a(lineas.some(x=>x.includes('Adelanto ·')&&x.includes('10.000')));
 a(lineas.some(x=>x.includes('Otros conceptos ·')&&x.includes('5.000')));
});
