import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {confirmarCierre,validarBandejaCierre} from '../firebase/uki-cierre-nube-v1.mjs';
const remoto=readFileSync(new URL('../firebase/uki-carta-remotas-panel.js',import.meta.url),'utf8');
const local=readFileSync(new URL('../firebase/uki-sushi-local.html',import.meta.url),'utf8');
const slice=(src,from,to)=>src.slice(src.indexOf(from),src.indexOf(to,src.indexOf(from)+from.length));
const funcs=slice(remoto,'function ukiCartaPedidoRespaldadoCajaCompartida','function ukiCartaPedidoVinculable')+
 slice(remoto,'async function ukiCartaRemotasVerificarCierre','function ukiCartaRemotaFicha')+
 slice(local,'async function ukiConsultarSeguimientoGuardadoQA','async function ukiSeguimientoPermitirCerrarQA');
const ID='1a2b3c4d-1234-4321-8123-123456789abc';
const another='1a2b3c4d-1234-4321-8123-123456789abd';
const fixtures=[['Uki Regimiento Arica','arica',false,'uki'],['Uki La Serena','serena',true,'uki'],['Uki La Serena','serena',true,'romo']];
function setup([suc,branch,compartida,marca], opts={}){
 const p={suc,id:91,cartaSolicitudRemotaId:ID,estado:'Pendiente',pagado:true,total:18900,marcaCarta:marca};
 const r={id:ID,branch,marca:'uki',marca_carta:marca,estado:'pendiente',en_reserva:false,codigo_pedido:'QA'};
 const c={S:{suc,pedidos:[p]},ukiRomoCajaUnicaActiva:compartida,window:{ukiCancelacionNubeLista:()=>true},
  ukiCartaReservaVencidaQA:r=>r.vencida===true,ukiCartaCanceladasLegadoCoincidentes:()=>opts.legacy||[],
  ukiMesaBranch:()=>c.S.suc==='Uki La Serena'?'serena':'arica',
  ukiCartaApiSesion:async()=> 'mock',UKI_CARTA_REMOTAS_API:'https://demo.invalid/solicitudes',
  ukiCartaRemotas:{rows:[]},ukiCartaReservaDesfaseServidorQA:0,
  AbortController,setTimeout,clearTimeout,fetch:async()=>({ok:true,status:200,json:async()=>({ok:true,orders:[r]})})};
 vm.createContext(c);vm.runInContext(funcs,c);
 return {c,p,r,recognize:(r0=r,prueba=null)=>c.ukiCartaPedidoRespaldadoCajaCompartida(r0,prueba)};
}
for(const f of fixtures){
 const label=f[0]+' · '+f[3];
 test(label+' reconoce el mismo pedido guardado y no lo modifica',()=>{
  const {c,p,recognize}=setup(f),before=JSON.stringify(c.S);
  assert.equal(recognize().pedidoId,p.id);assert.equal(JSON.stringify(c.S),before);
  assert.equal(recognize(undefined,{estado:structuredClone(c.S),compartida:f[2]}).pedidoId,p.id);
 });
 test(label+' bloquea solicitud sin registro, duplicada, cruzada, premio, reserva activa o copia no actual',()=>{
  const {c,p,r,recognize}=setup(f);
  assert.equal(recognize({...r,id:another}),null);
  assert.equal(recognize({...r,branch:r.branch==='serena'?'arica':'serena'}),null);
  assert.equal(recognize({...r,en_reserva:true}),null);
  assert.equal(recognize(r,{estado:{suc:'otra',pedidos:[p]},compartida:f[2]}),null);
  assert.equal(recognize(r,{estado:{suc:p.suc,pedidos:[]},compartida:f[2]}),null);
  c.S.pedidos.push({...p,id:92});assert.equal(recognize(),null);c.S.pedidos.pop();
  p.esPremio=true;assert.equal(recognize(),null);delete p.esPremio;
  c.window.ukiCancelacionNubeLista=()=>false;assert.equal(recognize(),null);
 });
 test(label+' reconoce la cancelación que ya consta exactamente, sin crear cobro',()=>{
  const {p,recognize}=setup(f);p.estado='Cancelado';p.pagado=false;
  assert.equal(recognize().estado,'Cancelado');assert.equal(p.pagado,false);
 });
 test(label+' consulta GET tras fallo transitorio y mantiene los pedidos',async()=>{
  const {c,r}=setup(f),before=JSON.stringify(c.S);let calls=0;
  c.fetch=async (url,op)=>{
   assert.equal(op.method,'GET');assert.equal(op.cache,'no-store');
   assert.ok(url.endsWith('branch='+r.branch));calls++;
   return calls===1?{ok:false,status:503,json:async()=>({ok:false})}:
    {ok:true,status:200,json:async()=>({ok:true,orders:[r,{...r,id:another,branch:r.branch==='arica'?'serena':'arica'}]})};
  };
  const list=await c.ukiCartaRemotasVerificarCierre();
  assert.equal(calls,2);assert.equal(list.length,1);assert.equal(list[0].pedidoRespaldado.pedidoId,91);
  assert.equal(JSON.stringify(c.S),before);
 });
 test(label+' no confunde error de red, autorización o contenido con bandeja vacía',async()=>{
  const {c,r}=setup(f);c.ukiCartaRemotas.rows=[r];
  for(const status of [401,403,503,200]){
   c.fetch=async()=>({ok:status===200,status,json:async()=>({ok:status===200,orders:null})});
   await assert.rejects(c.ukiCartaRemotasVerificarCierre(),/bandeja|autorizó/);
   assert.equal(c.ukiCartaRemotas.rows[0],r);
  }
 });
 test(label+' si la sucursal cambia durante la consulta, no utiliza respuesta',async()=>{
  const {c}=setup(f);let calls=0;
  c.fetch=async()=>{calls++;c.S.suc=f[0]==='Uki La Serena'?'Uki Regimiento Arica':'Uki La Serena';return {ok:true,status:200,json:async()=>({ok:true,orders:[]})}};
  await assert.rejects(c.ukiCartaRemotasVerificarCierre(),/sucursal/);assert.equal(calls,1);
 });
 test(label+' cierre solo con revisión exacta; reintento no duplica y conserva los pedidos',async()=>{
  const {c,p,r}=setup(f);const actual=structuredClone(c.S);
  const intento={id:'demo|'+f.join('|'),revision:5,fechaMs:101,propuesta:{...actual,cierres:[{operacionCierreId:'demo|'+f.join('|'),fechaMs:101}]}};
  let state={estado:actual,revision:5},writes=0;
  const plan={intento,vigente:()=>true,leer:async()=>state,revisar:async estado=>{
    const pending=await c.ukiCartaRemotasVerificarCierre({estado,compartida:f[2]});
    validarBandejaCierre(pending,[{solicitudId:ID,pedidoId:p.id,estado:'Pendiente'}]);
   },guardar:async(rev,estado)=>{assert.equal(rev,state.revision);writes++;state={estado,revision:rev+1}}};
  await confirmarCierre(plan);await confirmarCierre(plan);
  assert.equal(writes,1);assert.deepEqual(state.estado.pedidos,actual.pedidos);assert.equal(state.estado.cierres.length,1);
 });
 test(label+' si falta confirmar una solicitud real, no escribe el cierre',async()=>{
  const {c}=setup(f);c.S.pedidos=[];let writes=0;
  await assert.rejects(confirmarCierre({intento:{id:'prueba',revision:5},vigente:()=>true,leer:async()=>({estado:c.S,revision:5}),
   revisar:async estado=>validarBandejaCierre(await c.ukiCartaRemotasVerificarCierre({estado,compartida:f[2]}),[]),
   guardar:async()=>{writes++}}),{code:'CIERRE_BANDEJA'});
  assert.equal(writes,0);
 });
}
test('Una cancelación sin ID antiguo solo se reconoce en La Serena compartida',()=>{
 const a=setup(fixtures[0],{legacy:[{id:82,estado:'Cancelado'}]});
 const s=setup(fixtures[1],{legacy:[{id:82,estado:'Cancelado'}]});
 a.c.S.pedidos=[];s.c.S.pedidos=[];
 assert.equal(a.recognize(),null);assert.equal(s.recognize().pedidoId,82);
});
test('La consulta de cierre incierto no retira el intento ni guarda otro cierre',()=>{
 const fn=slice(local,'async function reintentarCierreUki','window.ukiReintentarCierre=');
 assert.match(fn,/if\(!p\.conflicto\)\{[\s\S]*?programarCierreUki\(p\);return;/);
 assert.match(fn,/if\(cierre\)result=\{remoto,cierre/);
 assert.match(fn,/if\(!confirm\(/);
});
