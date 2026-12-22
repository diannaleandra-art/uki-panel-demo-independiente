// Adaptador de la foto cifrada de caja. Usa el mismo CAS de la caja ordinaria.
// No habilitado en producción: el llamador debe proporcionar sesión autorizada,
// referencia de pago canónica y el identificador del turno vigente.
const CAJA={'uki:arica':'Uki Regimiento Arica','uki:serena':'Uki La Serena','romo:serena':'Uki La Serena'};
const MEDIOS=['Efectivo','Transferencia','Débito','Edenred','Otros','Mercado Pago'];
const err=m=>{throw Error(m)};
const clone=x=>structuredClone(x);
const validId=x=>typeof x==='string'&&/^[A-Za-z0-9:_|-]{6,180}$/.test(x);
const same=(a,b)=>['reference','reservationId','store','kind','medium','amount','recordedAt'].every(k=>a[k]===b[k])&&(a.fee??null)===(b.fee??null);
function checkMovement(m,suc){
 if(!m||m.verified!==true||CAJA[m.store]!==suc||!validId(m.reference)||!validId(m.reservationId)||
 !['receipt','refund'].includes(m.kind)||!MEDIOS.includes(m.medium)||!Number.isSafeInteger(m.amount)||m.amount<=0||
 (!Number.isFinite(Date.parse(m.recordedAt)))||(m.fee!=null&&(m.medium!=='Mercado Pago'||m.kind!=='receipt'||!Number.isSafeInteger(m.fee)||m.fee<0||m.fee>m.amount)))err('Movimiento de Navidad no verificado');
}
function checkTurn(state,turn){
 if(!turn||state?.suc!==turn.suc||!validId(turn.id)||!/^\d{4}-\d{2}-\d{2}$/.test(turn.day))err('Turno inválido');
 const caja=state.cajasDiarias?.[turn.suc+'|'+turn.day];
 if(!caja||Number(caja.inicioMs)!==turn.startedAt||turn.startedAt<=Number(caja.desdeMs||0))err('El turno ya no está vigente');
 return caja;
}
function refs(state){
 return Object.values(state.cajasDiarias||{}).flatMap(c=>Object.values(c.navidadTurnosV1||{}).flatMap(t=>t.movements||[]));
}
export function addMovement(state,turn,m){
 const caja=checkTurn(state,turn);checkMovement(m,turn.suc);
 const prior=refs(state).find(x=>x.reference===m.reference);
 if(prior){if(!same(prior,m))err('Referencia de pago en conflicto');return state;}
 if(Date.parse(m.recordedAt)<turn.startedAt)err('El cobro corresponde a otro turno');
 const next=clone(state),dest=checkTurn(next,turn);dest.navidadTurnosV1??={};
 const ledger=dest.navidadTurnosV1[turn.id]??={version:1,turnId:turn.id,movements:[]};
 if(ledger.closed)err('Cierre ya guardado');
 ledger.movements.push({...m,turnId:turn.id});
 return next;
}
export function summarize(state,turn){
 const caja=checkTurn(state,turn),movements=caja.navidadTurnosV1?.[turn.id]?.movements||[];
 const byMedium=Object.fromEntries(MEDIOS.map(m=>[m,0])),byStore={};let receipts=0,refunds=0,mpFees=0,mpFeesKnown=true;const seen=new Set();
 for(const m of movements){checkMovement(m,turn.suc);if(m.turnId!==turn.id||seen.has(m.reference))err('Referencia duplicada');seen.add(m.reference);
  const n=m.kind==='receipt'?m.amount:-m.amount;
  byStore[m.store]??={receipts:0,refunds:0,net:0};
  if(n>0){receipts+=n;byStore[m.store].receipts+=n;}else{refunds-=n;byStore[m.store].refunds-=n;}
  byMedium[m.medium]+=n;byStore[m.store].net+=n;if(m.medium==='Mercado Pago'){if(m.fee==null||m.kind==='refund')mpFeesKnown=false;else mpFees+=m.fee;}
 }
 return {version:1,turnId:turn.id,receipts,refunds,net:receipts-refunds,byMedium,byStore,mercadoPago:{gross:byMedium['Mercado Pago'],fees:mpFeesKnown?mpFees:null,netOfFees:mpFeesKnown?byMedium['Mercado Pago']-mpFees:null},references:[...seen]};
}
// Convierte el borrador ordinario en una propuesta única para confirmarCierre.
// La foto histórica ordinaria conserva venta y medios; se añade conciliación
// de efectivo, ingresos y resultado con anticipos, sin contarlos como ventas.
export function attachClosure({original,proposal,turn,closeId,countedCash}){
 if(!validId(closeId)||!Number.isSafeInteger(countedCash)||countedCash<0)err('Cierre inválido');
 const caja=checkTurn(original,turn);
 const report=summarize(original,turn);
 const next=clone(proposal),closure=next.cierres?.find(c=>c.operacionCierreId===closeId);
 if(!closure||closure.suc!==turn.suc||closure.fechaOperativa!==turn.day||!Number.isSafeInteger(closure.efectivo)||!Number.isSafeInteger(closure.venta)||!Number.isSafeInteger(closure.final))err('Cierre ordinario inconsistente');
 if(closure.navidadV1)err('Cierre ya preparado');
 if(caja.navidadTurnosV1?.[turn.id]?.closed)err('Turno cerrado');
 const expected=closure.efectivo+report.byMedium.Efectivo;
 closure.navidadV1={...report,expectedCash:expected,countedCash,difference:countedCash-expected,totalIncome:closure.venta+report.net,finalCash:closure.final+report.byMedium.Efectivo,finalIncludingElectronic:closure.final+report.net};
 const target=next.cajasDiarias?.[turn.suc+'|'+turn.day];if(!target)err('Propuesta sin caja');
 target.navidadTurnosV1??={};target.navidadTurnosV1[turn.id]={version:1,turnId:turn.id,movements:clone(caja.navidadTurnosV1?.[turn.id]?.movements||[]),closed:true,closeId};
 return next;
}
// Adaptador concreto del CAS vigente: leer y guardar son wrappers del snapshot
// cifrado cargar/guardar con la autenticación y password ya existentes.
export function createCashWriter({read,save,verify,active}){
 if([read,save,verify,active].some(x=>typeof x!=='function'))err('Faltan adaptadores');
 return async ({turn,reference})=>{
  if(!active())err('Sesión no vigente');
  const current=await read();const m=await verify({turn,reference});
  if(!active()||m?.reference!==reference)err('Pago no confirmado');
  const next=addMovement(current.estado,turn,m);
  if(next!==current.estado)await save(current.revision,next);
  const confirmed=await read();if(!active())err('Sesión no vigente');
  const saved=refs(confirmed.estado).find(x=>x.reference===reference);
  if(!saved||!same(saved,m))err('Guardado no confirmado. Verifica antes de reintentar');
  return {revision:confirmed.revision,movement:saved};
 };
}
