import {test} from 'node:test';
import a from 'node:assert/strict';
import {addMovement,summarize,attachClosure,createCashWriter} from '../firebase/uki-navidad-caja-persistente-v1.mjs';
const stores=['uki:arica','uki:serena','romo:serena'];
const now=Date.parse('2026-12-21T15:00:00Z');
const turn=suc=>({suc,id:'turno-test-001',day:'2026-12-21',startedAt:now-1000});
const state=t=>({suc:t.suc,pedidos:[{id:123,suc:t.suc}],cierres:[{operacionCierreId:'cierre-viejo',venta:200}],cajasDiarias:{[t.suc+'|'+t.day]:{inicioMs:t.startedAt,desdeMs:0}}});
const m=(store,i=0)=>({verified:true,reference:'recibo-test-'+i,reservationId:'reserva-test-'+i,store,kind:'receipt',medium:i===0?'Efectivo':'Transferencia',amount:10000,recordedAt:new Date(now).toISOString()});
for(const [suc,ss] of [['Uki Regimiento Arica',stores.slice(0,1)],['Uki La Serena',stores.slice(1)]]){
 test(suc+' conserva pedidos y cierres y suma anticipos en una única foto',()=>{
 const t=turn(suc),initial=state(t);let current=initial;
 for(const [i,store] of ss.entries())current=addMovement(current,t,m(store,i));
 a.deepEqual(current.pedidos,initial.pedidos);a.deepEqual(current.cierres,initial.cierres);
 a.equal(summarize(current,t).net,ss.length*10000);
 a.equal(addMovement(current,t,m(ss[0])),current);
 const proposed=structuredClone(current);proposed.cierres.push({operacionCierreId:'cierre-test-001',suc,fechaOperativa:t.day,efectivo:50000,venta:100000,final:80000});
 proposed.cajasDiarias[suc+'|'+t.day].desdeMs=now;
 const closed=attachClosure({original:current,proposal:proposed,turn:t,closeId:'cierre-test-001',countedCash:60000});
 a.equal(closed.cierres.at(-1).navidadV1.expectedCash,60000);a.equal(closed.cierres.at(-1).navidadV1.difference,0);
 a.equal(closed.cierres.at(-1).venta,100000);a.equal(closed.cierres.at(-1).navidadV1.totalIncome,100000+ss.length*10000);
 a.deepEqual(closed.cierres[0],initial.cierres[0]);a.throws(()=>addMovement(closed,t,m(ss[0],9)),/vigente/);
 });
}
test('CAS: escrituras independientes por local, reintento idempotente, cobro sin validar rechazado',async()=>{
 const t=turn('Uki La Serena');let remote={revision:5,estado:state(t)};let writes=0;
 const write=createCashWriter({read:async()=>structuredClone(remote),save:async(rev,estado)=>{if(rev!==remote.revision)throw Error('conflicto');remote={revision:rev+1,estado};writes++},active:()=>true,verify:async({reference})=>({...m('romo:serena'),reference,verified:reference==='recibo-test-0'})});
 await write({turn:t,reference:'recibo-test-0'});await write({turn:t,reference:'recibo-test-0'});a.equal(writes,1);
 await a.rejects(write({turn:t,reference:'recibo-falso'}),/verificado/);a.equal(writes,1);
 a.equal(summarize(remote.estado,t).net,10000);
});
import {confirmarCierre} from '../firebase/uki-cierre-nube-v1.mjs';
test('confirmarCierre real usa una sola escritura CAS y relee comprobante con anexo',async()=>{
 const t=turn('Uki La Serena'),current=addMovement(state(t),t,m('romo:serena'));
 let remote={revision:8,estado:current},writes=0;
 const proposed=structuredClone(current);
 proposed.cierres.push({operacionCierreId:'cierre-test-001',suc:t.suc,fechaOperativa:t.day,efectivo:50000,venta:100000,final:80000,fechaMs:now});
 proposed.cajasDiarias[t.suc+'|'+t.day].desdeMs=now;
 const args={intento:{id:'cierre-test-001',fechaMs:now,revision:8,propuesta:proposed,navidadV1:{turn:t,countedCash:60000}},leer:async()=>structuredClone(remote),guardar:async(revision,estado)=>{a.equal(revision,remote.revision);writes++;remote={revision:revision+1,estado}},revisar:async()=>{},vigente:()=>true};
 const response=await confirmarCierre(args);
 a.equal(response.cierre.navidadV1.totalIncome,110000);a.equal(response.cierre.navidadV1.difference,0);
 a.equal(writes,1);await confirmarCierre(args);a.equal(writes,1);
 a.deepEqual(remote.estado.pedidos,current.pedidos);
});

for(const [suc,store] of [['Uki Regimiento Arica','uki:arica'],['Uki La Serena','romo:serena'],['Uki La Serena','uki:serena']]){
 test('Mercado Pago '+store+' no aumenta efectivo y no duplica',()=>{
  const t=turn(suc),initial=state(t),movement={...m(store,4),medium:'Mercado Pago'};
  const current=addMovement(initial,t,movement);
  a.equal(summarize(current,t).byMedium['Mercado Pago'],10000);
  a.equal(summarize(current,t).byMedium.Efectivo,0);
  a.equal(addMovement(current,t,movement),current);
  a.deepEqual(initial.pedidos,current.pedidos);
  a.throws(()=>addMovement(current,t,{...movement,amount:9000}),/conflicto/);
 });
}

for(const [suc,ss] of [['Uki Regimiento Arica',['uki:arica']],['Uki La Serena',['uki:serena','romo:serena']]]){
 test('Cierre '+suc+' separa abono y saldo MP, comisiones y efectivo',()=>{
  const t=turn(suc),initial=state(t);let current=initial;
  for(const [i,store] of ss.entries()){
   const abono={...m(store,i),medium:'Mercado Pago',fee:300};const saldo={...abono,reference:'recibo-saldo-'+i,amount:12000,fee:400};
   current=addMovement(current,t,abono);current=addMovement(current,t,saldo);
   a.equal(addMovement(current,t,saldo),current);
  }
  const summary=summarize(current,t);a.equal(summary.byMedium.Efectivo,0);a.equal(summary.mercadoPago.gross,ss.length*22000);a.equal(summary.mercadoPago.fees,ss.length*700);a.equal(summary.mercadoPago.netOfFees,ss.length*21300);
  const proposed=structuredClone(current);proposed.cierres.push({operacionCierreId:'cierre-test-001',suc,fechaOperativa:t.day,efectivo:50000,venta:100000,final:50000});
  proposed.cajasDiarias[suc+'|'+t.day].desdeMs=now;
  const closed=attachClosure({original:current,proposal:proposed,turn:t,closeId:'cierre-test-001',countedCash:50000});
  const c=closed.cierres.at(-1).navidadV1;a.equal(c.expectedCash,50000);a.equal(c.finalCash,50000);a.equal(c.difference,0);a.equal(c.totalIncome,100000+ss.length*22000);a.deepEqual(current.pedidos,initial.pedidos);
 });
}
test('Comisión no informada y pago no verificado no se consideran dinero disponible',()=>{
 const t=turn('Uki La Serena'),current=addMovement(state(t),t,{...m('romo:serena'),medium:'Mercado Pago'});
 a.equal(summarize(current,t).mercadoPago.netOfFees,null);
 a.throws(()=>addMovement(current,t,{...m('uki:serena',3),medium:'Mercado Pago',verified:false}),/verificado/);
 a.throws(()=>addMovement(current,t,{...m('uki:serena',4),medium:'Mercado Pago',fee:20000}),/verificado/);
});
