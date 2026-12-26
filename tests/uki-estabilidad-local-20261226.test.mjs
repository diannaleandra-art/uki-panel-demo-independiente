import {test} from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';
const html=fs.readFileSync('firebase/uki-sushi-local.html','utf8');
const remote=fs.readFileSync('firebase/uki-carta-remotas-panel.js','utf8');
const slice=(s,a,b)=>s.slice(s.indexOf(a),s.indexOf(b,s.indexOf(a)+a.length));
const create=vm.runInNewContext(slice(html,'function crearAlmacenUki(','const SUCURSALES=')+';crearAlmacenUki',{setTimeout,clearTimeout,Error,TypeError,Promise});
const pause=ms=>new Promise(r=>setTimeout(r,ms));
function dbFixture(){
 let tx,request,mode='hang',opens=0,aborts=0,writes=0;
 const db={close(){},transaction(){const t={abort(){if(mode==='commit')throw Error('InvalidStateError');aborts++;},objectStore(){return {put(){const req={};queueMicrotask(()=>req.onsuccess?.());return req}}}};tx=t;return t}};
 const idx={open(){opens++;request={result:db};const r=request;if(mode!=='open')queueMicrotask(()=>r.onsuccess());return r}};
 return {idx,get tx(){return tx},get request(){return request},set mode(x){mode=x},get opens(){return opens},get aborts(){return aborts},get writes(){return writes}};
}
for(const suc of ['regimiento','la-serena']){
 test(suc+' — timeout de apertura permite un nuevo acceso y no confirma copia',async()=>{
  const f=dbFixture();f.mode='open';const c=create({indexedDB:f.idx,plazoMs:10});
  await assert.rejects(c.guardar(suc,'a'),{name:'TimeoutError'});
  const viejo=f.request;viejo.onsuccess();f.mode='hang';
  const p=c.guardar(suc,'b');await pause(1);f.tx.oncomplete();assert.equal(await p,true);assert.equal(f.opens,2);
 });
 test(suc+' — cancela preparación local sin confirmación; siguiente intento conserva clave original',async()=>{
  const f=dbFixture();const c=create({indexedDB:f.idx,plazoMs:10});
  await assert.rejects(c.guardar(suc,'cifrado'),{name:'TimeoutError'});assert.equal(f.aborts,1);
  const p=c.guardar(suc,'cifrado');await pause(1);f.tx.oncomplete();assert.equal(await p,true);
 });
 test(suc+' — una confirmación local incierta no se declara fallida ni se repite',async()=>{
  const f=dbFixture();f.mode='commit';const c=create({indexedDB:f.idx,plazoMs:10});
  let confirmado=false;const p=c.guardar(suc,'cifrado').then(v=>{confirmado=v;});
  await pause(25);assert.equal(confirmado,false);assert.equal(f.aborts,0);
  f.tx.oncomplete();await p;assert.equal(confirmado,true);
 });
}
for(const [suc,branch,marca] of [['Uki Regimiento Arica','arica','uki'],['Uki La Serena','serena','uki'],['Uki La Serena','serena','romo']]){
 test(marca+' '+branch+' — solicitud histórica asociada no vuelve a ser nueva cuando nube pendiente',()=>{
  const id='1a2b3c4d-1234-4321-8123-123456789abc',other='1a2b3c4d-1234-4321-8123-123456789abd';
  const S={suc,pedidos:[{suc,id:608,cartaSolicitudRemotaId:id,pagado:true}]},antes=JSON.stringify(S);
  const remotasTodas=[{id,branch,marca_carta:marca,estado:'pendiente',creado_en:'2026-12-03'},{id:other,branch,estado:'pendiente',creado_en:'2026-12-25'}];
  const c={S,window:{},ukiTelefonoNormalizado:x=>String(x||"").replace(/\D/g,""),remotasTodas,ukiCartaPedidoRespaldadoCajaCompartida:()=>null};
  vm.createContext(c);
  vm.runInContext(slice(remote,'function ukiCartaSolicitudYaRegistrada','// Auditoría SOLO')+slice(html,'const solicitudesConPedido=','// El turno muestra solo rechazos')+';globalThis.result={porConciliar:solicitudesPorConciliar.map(r=>r.id),nuevas:remotasTurno.map(r=>r.id)};',c);
  assert.equal(JSON.stringify(c.result),JSON.stringify({porConciliar:[id],nuevas:[other]}));assert.equal(JSON.stringify(S),antes);
 });
}
test('no se retoma un borrador ligado al pedido #608 durante un guardado ni tras registro local',()=>{
 const S={suc:'Uki La Serena',pedidos:[{id:608,suc:'Uki La Serena',cartaSolicitudRemotaId:'r-608',pagado:true}]},avisos=[];
 const c={S,D:{},window:{ukiEstadoGuardadoPedido:{ocupado:()=>true}},aviso:x=>avisos.push(x),ukiBorradoresSucursal:()=>[{id:'b1',datos:{cartaSolicitudRemotaId:'r-608'}}]};
 vm.createContext(c);vm.runInContext(slice(html,'function ukiRetomarBorrador','function ukiEliminarBorrador'),c);
 c.ukiRetomarBorrador('b1');assert.match(avisos.pop(),/se conserva/);
 c.window.ukiEstadoGuardadoPedido.ocupado=()=>false;c.ukiRetomarBorrador('b1');assert.match(avisos.pop(),/ya tiene un registro asociado/);assert.equal(S.pedidos.length,1);
});
test('reintento manual solo confirma la copia existente; no cobra de nuevo ni reemplaza conflictos',async()=>{
 const suc='Uki La Serena',S={suc,pedidos:[{id:608,pagado:true,total:20300}]};
 const antes=JSON.stringify(S);let local=0,envios=0,recuperaciones=0,estado={activo:true,sucursal:suc,estado:'pendiente',actualRespaldado:false};
 const c={window:{ukiQAGet:()=>({suc,estado:S}),ukiEstadoGuardadoPedido:{ocupado:()=>false}},
  el:()=>({textContent:''}),auto:{resumen:()=>estado,enviar:async()=>{envios++;estado={...estado,estado:'sincronizado',actualRespaldado:true}},recuperar:async()=>{recuperaciones++}},auth:{currentUser:{uid:'fixture'}},ocupado:false,ukiCierrePendiente:false,ukiRegistrandoIntentoCierre:false,guardarEnLocalStorage:async()=>{local++;return true}};
 vm.createContext(c);vm.runInContext(slice(html,'let ukiReintentoRespaldoEnCurso=','async function retomarCajaTrasConexion'),c);
 assert.equal(await c.window.ukiReintentarRespaldoActual(),true);
 assert.equal(JSON.stringify(S),antes);assert.equal(local,1);assert.equal(envios,1);assert.equal(recuperaciones,0);
 estado={...estado,estado:'conflicto',actualRespaldado:false,bloqueado:true};
 assert.equal(await c.window.ukiReintentarRespaldoActual(),false);assert.equal(envios,1);assert.equal(local,1);
});
test('al recuperar conexión solo se envía el respaldo pendiente confirmado de la misma caja',async()=>{
 const suc='Uki La Serena',S={suc,pedidos:[{id:608,pagado:true}]};let envios=0,local=true,guardando=false,estado={activo:true,sucursal:suc,estado:'pendiente'};
 const c={navigator:{onLine:true},auth:{currentUser:{uid:'fixture'}},ukiUltimoIntentoLocal:null,document:{hidden:false},ocupado:false,ukiCierrePendiente:false,ukiRegistrandoIntentoCierre:false,vigilanciaCajaInterrumpida:null,
 window:{ukiQAGet:()=>({suc,estado:S}),ukiQACopiaLocalConfirmada:x=>local&&x===S,ukiEstadoGuardadoPedido:{ocupado:()=>guardando}},
 auto:{recuperar:async()=>{},resumen:()=>estado,enviar:async()=>{envios++;estado={...estado,estado:'sincronizado'}}}};
 vm.createContext(c);vm.runInContext(slice(html,'async function retomarCajaTrasConexion','let recargaRemotaEnCurso'),c);
 local=false;await c.retomarCajaTrasConexion();assert.equal(envios,0);
 local=true;guardando=true;await c.retomarCajaTrasConexion();assert.equal(envios,0);
 guardando=false;await c.retomarCajaTrasConexion();await c.retomarCajaTrasConexion();assert.equal(envios,1);assert.equal(S.pedidos.length,1);
});
