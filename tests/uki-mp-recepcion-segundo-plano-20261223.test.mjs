import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {huellaOperativa} from '../firebase/uki-sushi-autoguardado.js';
const html=readFileSync(new URL('../firebase/uki-sushi-local.html',import.meta.url),'utf8');
const segmento=(a,b)=>html.slice(html.indexOf(a),html.indexOf(b,html.indexOf(a)));
const source=segmento('const mpNativeCursor=', 'async function recuperarLiquidacionConRevision');
const base={suc:'Uki La Serena',nextId:2,pedidos:[{id:1,total:1000}],clientes:{},cajasDiarias:{},vista:'nuevo'};
const pedido={id:2,pagado:true,medio:'Mercado Pago',mpReference:'prueba',mpIngresoPendienteV1:true,cartaSolicitudRemotaId:'prueba'};
const actualizado={...base,nextId:3,pedidos:[...base.pedidos,pedido]};
function entorno(branch='serena'){
 let estado=structuredClone(base),revision=10,draws=0,receives=0,locks=new Set(),guard=true,safe=false;
 let draft={texto:'pedido en edición',items:[{nombre:'Sushi'}]};
 const btn={querySelector:()=>null,append(){}};
 const window={
  ukiQAGet:()=>({suc:estado.suc,estado:structuredClone(estado)}),
  ukiPuedeRecibirMP:()=>guard,ukiPuedeRecargarRemoto:()=>safe,
  ukiCancelacionNubeLista:()=>true,
  ukiAplicarRemotoLimpio:async(data,vigente)=>{assert.ok(vigente());estado=structuredClone(data);return true},
  ukiRenderRemotoLimpio:()=>draws++
 };
 const c={window,huellaOperativa,setTimeout,clearTimeout,S:{vista:'nuevo'},auth:{currentUser:{uid:'test'}},mpNativeEnabled:()=>true,
  mpNativeRunning:false,mpNativeWriting:false,ocupado:false,recargaRemotaEnCurso:false,
  ukiCierrePendiente:false,ukiRegistrandoIntentoCierre:false,ukiMesaBranch:()=>branch,
  auto:{resumen:()=>({revision}),activar:({rev})=>{revision=rev}},
  cloud:{cargar:async()=>receives?{estado:actualizado,revision:12}:{estado:base,revision:10},
   inspeccionar:async()=>({revision,generacion:'a'.repeat(32)})},
  mpNativeGateway:{heartbeat:async()=>({ok:true}),list:async()=>['id']},
  mpNativeWorker:{prepare:async({vigente},id)=>{assert.ok(vigente());assert.equal(locks.size,0);return {id}},receive:async({vigente},id,preparado)=>{assert.ok(vigente());assert.equal(preparado?.id,id);assert.ok(locks.has('uki-mp-recibiendo'));receives++;return {firstAck:true,order:pedido}}},
  claveNube:()=> 'fake',dejarDeVigilar(){},vigilarRevisiones(){},actualizarBloqueo:()=>locks.clear(),
  ukiReferenciaConCarta:()=> 'prueba',console,
  document:{visibilityState:'visible',getElementById:()=>null,querySelector:()=>btn,
   createElement:()=>({dataset:{},style:{},setAttribute(){}}),
   body:{classList:{add:(...a)=>a.forEach(x=>locks.add(x)),remove:x=>locks.delete(x)}}}
 };
 vm.createContext(c);vm.runInContext(source+'\nthis.compatible=mpSoloCambiosRecepcion;this.comprobar=mpActualizarConexion;this.heartbeats=mpNativeHeartbeat;this.estadoReintento=mpEstadoReintento;this.vigencia=mpVigenciaConexion;',c);
 return {window,c,estado:()=>estado,draws:()=>draws,receives:()=>receives,locks,draft,setGuard:v=>guard=v,setSafe:v=>safe=v};
}
for(const branch of ['arica','serena'])test('recibe en formulario activo sin redibujar '+branch,async()=>{
 const e=entorno(branch);const before=structuredClone(e.draft);
 await e.window.ukiProcesarMPNative();
 assert.equal(e.receives(),1);assert.equal(e.draws(),0);assert.equal(e.estado().pedidos.length,2);
 assert.deepEqual(e.draft,before);assert.equal(e.locks.size,0);
 e.setSafe(true);await e.window.ukiProcesarMPNative();assert.equal(e.draws(),1);
});
test('una operación efectiva bloquea la recepción temporalmente',async()=>{
 const e=entorno();e.setGuard(false);await e.window.ukiProcesarMPNative();assert.equal(e.receives(),0);
});
test('no sustituye ediciones de pedidos ni cierres ajenos mientras hay formulario',()=>{
 const {c}=entorno();
 assert.equal(c.compatible(base,actualizado),true);
 assert.equal(c.compatible(base,{...actualizado,pedidos:[{id:1,total:1200},pedido]}),false);
 assert.equal(c.compatible(base,{...actualizado,cajasDiarias:{cierre:true}}),false);
});
test('control de redibujado separado del guardado y observador de revisiones',()=>{
 assert.match(html,/window\.ukiPuedeRecibirMP=\(\)=>!ukiCierrePendiente/);
 assert.match(html,/if\(soloMP&&!mpSoloCambiosRecepcion/);
 assert.match(html,/mpRefrescoPendiente\.add\(branch\)/);
 assert.doesNotMatch(source,/en pausa mientras trabajas/);
});

test('renueva la conexión sin descifrar toda la caja y reintenta el fallo',async()=>{
 const {c}=entorno();let intentos=0;
 c.cloud.cargar=async()=>{throw Error('no debe releer caja')};
 c.mpNativeGateway.heartbeat=async()=>{intentos++;if(intentos===1)throw Error('sin red');return {ok:true}};
 await c.comprobar();assert.equal(c.heartbeats.serena,null);
 await c.comprobar();assert.equal(intentos,2);assert.equal(c.heartbeats.serena.revision,10);
 await c.comprobar();assert.equal(intentos,2);
 c.auto.activar({rev:11});await c.comprobar();
 assert.equal(c.heartbeats.serena.revision,11);assert.equal(intentos,3);
});
test('no confirma una revisión distinta de la caja ni sesión que cambió',async()=>{
 const {c}=entorno();
 c.cloud.inspeccionar=async()=>({revision:9,generacion:'a'.repeat(32)});
 await c.comprobar();assert.equal(c.heartbeats.serena,null);
 c.cloud.inspeccionar=async()=>({revision:10,generacion:'a'.repeat(32)});
 c.mpNativeGateway.heartbeat=async()=>{c.auth.currentUser={uid:'otro'};return {ok:true}};
 await c.comprobar();assert.equal(c.heartbeats.serena,null);
});
test('la bandeja no espera una respuesta de conexión y puede trabajar en segundo plano',async()=>{
 const e=entorno();let resolver;const pendiente=new Promise(r=>resolver=r);
 e.c.document.visibilityState='hidden';e.c.document.hidden=true;
 e.c.mpNativeGateway.heartbeat=()=>pendiente;
 await e.window.ukiProcesarMPNative();assert.equal(e.receives(),1);assert.equal(e.draws(),0);
 resolver({ok:true});
});


const deferred=()=>{let resolve;const promise=new Promise(r=>resolve=r);return {resolve,promise}};
const tick=()=>new Promise(r=>setImmediate(r));
for(const [branch,brand] of [['arica','uki'],['serena','uki'],['serena','romo']]){
 test(branch+'/'+brand+' MP no bloquea mientras prepara respaldo o espera ACK; borrador intacto y venta visible antes de ACK',async()=>{
  const e=entorno(branch),before=structuredClone(e.draft),preparing=deferred(),committing=deferred(),acking=deferred();
  let entered=false,saved=false,ackStarted=false;
  const result={state:'saved',revision:12,estado:structuredClone(actualizado),order:{...pedido,marcaCarta:brand}};
  result.estado.pedidos[1]=result.order;
  e.c.cloud.inspeccionar=async()=>({revision:saved?12:10,generacion:'a'.repeat(32)});
  e.c.mpNativeWorker.commitOnlyLock=true;
  e.c.mpNativeWorker.receive=async(ctx)=>{
   assert.equal(e.locks.size,0);entered=true;
   await preparing.promise;
   assert.equal(ctx.antesCommit(),true);assert.ok(e.locks.has('uki-mp-recibiendo'));
   await committing.promise;saved=true;return result;
  };
  e.c.mpNativeWorker.acknowledge=async(ctx,r)=>{
   ackStarted=true;assert.equal(e.locks.size,0);assert.equal(ctx.ackVigente(),true);
   assert.equal(e.estado().pedidos.filter(x=>x.pagado&&x.medio==='Mercado Pago').length,1);
   await acking.promise;return {...r,state:'kitchen',firstAck:true};
  };
  const processing=e.window.ukiProcesarMPNative();await tick();assert.equal(entered,true);assert.equal(e.locks.size,0);
  e.draft.texto+=' y una salsa';preparing.resolve();await tick();assert.ok(e.locks.has('uki-mp-recibiendo'));
  committing.resolve();await tick();assert.equal(ackStarted,true);assert.equal(e.locks.size,0);assert.equal(e.draws(),0);
  e.draft.items.push({nombre:'Soya'});acking.resolve();await processing;
  assert.equal(e.draft.texto,before.texto+' y una salsa');assert.deepEqual(e.draft.items,[...before.items,{nombre:'Soya'}]);
  assert.equal(e.estado().pedidos.length,2);assert.equal(e.estado().pedidos[0].total,1000);assert.equal(e.locks.size,0);
 });
}

test('guardado normal y recepción MP llevan su propio contexto de validación',()=>{
 assert.doesNotMatch(html,/\bmpNativeWriting\b/);
 assert.match(html,/validar:async\(\{anterior,nuevo,sucursal,operacionMP=false\}\)=>\{/);
 assert.match(html,/if\(operacionMP===true\)\{/);
});

for(const branch of ['arica','serena'])test('indicador '+branch+': inicio sin falsa desconexión, fallo breve y pérdida sostenida',async()=>{
 const {c}=entorno(branch);
 const t=100000;
 assert.equal(c.estadoReintento(branch,'test',t),'verificando conexión');
 assert.equal(c.estadoReintento(branch,'test',t+29000),'verificando conexión');
 assert.equal(c.estadoReintento(branch,'test',t+30000),'reconectando automáticamente');
 c.heartbeats[branch]={at:t+31000,uid:'test',revision:10};
 assert.equal(c.estadoReintento(branch,'test',t+50000),'recepción confirmada recientemente · verificando conexión');
 assert.equal(c.estadoReintento(branch,'test',t+92000),'reconectando automáticamente');
 assert.equal(c.estadoReintento(branch,'otro',t+92000),'verificando conexión');
 assert.equal(c.estadoReintento(branch,undefined,t+92000),'inicia sesión con Google');
 const badge={textContent:'',hidden:false};c.S.suc='abierta';
 c.document.getElementById=id=>id==='ukiEstadoMP'?badge:null;c.navigator={onLine:true};
 c.heartbeats[branch]=null;
 await c.comprobar();assert.equal(badge.textContent,'Mercado Pago: servidor conectado · recepción confirmada');
 c.navigator.onLine=false;c.vigencia();
 assert.equal(badge.textContent,'Mercado Pago: sin conexión · reintento automático');
});
test('los pagos ya aceptados no generan otra alerta; se conservan en filtros y los nuevos sí se presentan',()=>{
 assert.doesNotMatch(html,/Ver pedidos pagados pendientes/);
 assert.match(html,/Pagados · por aceptar/);
 assert.match(html,/Aceptar pedido pagado/);
 assert.match(html,/const visibles=todos.filter\(p=>ukiCoincideCategoriaPedido/);
 assert.match(html,/Mercado Pago · pagado · por entregar/);
 assert.match(html,/const mpPrioritarios=.*todos.filter\(mpPagadoPorEntregar\)/);
});
