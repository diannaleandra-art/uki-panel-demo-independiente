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
 const c={window,huellaOperativa,S:{vista:'nuevo'},auth:{currentUser:{uid:'test'}},mpNativeEnabled:()=>true,
  mpNativeRunning:false,mpNativeWriting:false,ocupado:false,recargaRemotaEnCurso:false,
  ukiCierrePendiente:false,ukiRegistrandoIntentoCierre:false,ukiMesaBranch:()=>branch,
  auto:{resumen:()=>({revision}),activar:({rev})=>{revision=rev}},
  cloud:{cargar:async()=>receives?{estado:actualizado,revision:12}:{estado:base,revision:10},
   inspeccionar:async()=>({revision:10,generacion:'a'.repeat(32)})},
  mpNativeGateway:{heartbeat:async()=>{},list:async()=>['id']},
  mpNativeWorker:{receive:async({vigente})=>{assert.ok(vigente());receives++;return {firstAck:true,order:pedido}}},
  claveNube:()=> 'fake',dejarDeVigilar(){},vigilarRevisiones(){},actualizarBloqueo:()=>locks.clear(),
  ukiReferenciaConCarta:()=> 'prueba',console,
  document:{visibilityState:'visible',getElementById:()=>null,querySelector:()=>btn,
   createElement:()=>({dataset:{},style:{},setAttribute(){}}),
   body:{classList:{add:(...a)=>a.forEach(x=>locks.add(x)),remove:x=>locks.delete(x)}}}
 };
 vm.createContext(c);vm.runInContext(source+'\nthis.compatible=mpSoloCambiosRecepcion;',c);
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
