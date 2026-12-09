import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {huellaOperativa} from '../firebase/uki-sushi-autoguardado.js';

const html=readFileSync(new URL('../firebase/uki-sushi-local.html',import.meta.url),'utf8');
const inicio=html.indexOf('el("ukiLoadQA").addEventListener("click"');
const fin=html.indexOf('el("ukiSaveQA").addEventListener("click"',inicio);
assert.ok(inicio>=0&&fin>inicio);
const handler=html.slice(inicio,fin);
const serena='Uki La Serena',arica='Uki Regimiento Arica';

function simular({suc=serena,desdeRomo=true,estadoRemoto={suc,pedidos:[{id:1}]},revision=7}={}){
 const elementos=new Map(),eventos=[];
 const el=id=>{
  if(!elementos.has(id))elementos.set(id,{hidden:true,
   addEventListener(_,fn){this.click=fn;},focus(){this.enfocado=true;}});
  return elementos.get(id);
 };
 const clave=el('ukiCloudPass');clave.value='clave-de-prueba';
 let estado={suc,pedidos:[]};
 const auth={currentUser:{uid:'usuario-prueba'}};
 const window={ukiQAGet:()=>({suc,estado}),
  async ukiQASet(data){eventos.push(['aplicar',data]);estado=data;}};
 const ctx={window,el,auth,huellaOperativa,ukiCierrePendiente:null,ukiDesdeRomoLaSerena:desdeRomo,AbortController,setTimeout,clearTimeout,
  contexto:()=>({...window.ukiQAGet(),clave:clave.value}),
  accion:async fn=>fn(),
  cloud:{async cargar(sucursal){eventos.push(['leer',sucursal]);return {estado:estadoRemoto,revision};}},
  auto:{desactivar(){eventos.push(['desactivar']);},activar({suc,rev}){eventos.push(['activar',suc,rev]);}},
  dejarDeVigilar(){},vigilarRevisiones(){},msg(){},
  confirm(){eventos.push(['confirmación nativa']);return true;}};
 runInNewContext(handler,ctx);
 return {el,clave,auth,eventos,click:()=>el('ukiLoadQA').click()};
}
const esperar=()=>new Promise(resolve=>setImmediate(resolve));

test('Romo espera confirmación en pantalla y conecta solamente el respaldo de Uki La Serena',async()=>{
 const x=simular();
 const carga=x.click();
 await esperar();
 assert.equal(x.el('ukiConfirmarNubeSerena').hidden,false);
 assert.equal(x.el('ukiAplicarNubeSerena').enfocado,true);
 assert.deepEqual(x.eventos,[['leer',serena]]);
 x.el('ukiAplicarNubeSerena').onclick();
 await carga;
 assert.equal(x.el('ukiConfirmarNubeSerena').hidden,true);
 assert.deepEqual(x.eventos,[['leer',serena],['desactivar'],['aplicar',{suc:serena,pedidos:[{id:1}]}],['activar',serena,7]]);
 assert.equal(x.el('ukiAutoCheck').checked,true);
});

test('Romo no activa el guardado al cancelar, cambiar de sesión o recibir un respaldo inválido',async()=>{
 const cancelada=simular(),carga=cancelada.click();
 await esperar();
 cancelada.el('ukiCancelarNubeSerena').onclick();
 await carga;
 assert.deepEqual(cancelada.eventos,[['leer',serena]]);
 const cambiada=simular(),resultado=assert.rejects(cambiada.click(),/Cambió la sesión/);
 await esperar();
 cambiada.auth.currentUser={uid:'otra-sesion'};
 cambiada.el('ukiAplicarNubeSerena').onclick();
 await resultado;
 assert.deepEqual(cambiada.eventos,[['leer',serena]]);
 for(const datos of [{estadoRemoto:null},{estadoRemoto:{suc:arica}},{revision:0}]){
  const inválida=simular(datos);
  await assert.rejects(inválida.click(),/No se encontró un respaldo válido/);
  assert.deepEqual(inválida.eventos,[['leer',serena]]);
 }
});

test('La carga habitual fuera de Romo conserva la confirmación existente',async()=>{
 for(const suc of [serena,arica]){
  const x=simular({suc,desdeRomo:false});
  await x.click();
  assert.equal(x.el('ukiConfirmarNubeSerena').hidden,true);
  assert.deepEqual(x.eventos.map(x=>x[0]),suc===arica?
   ['leer','confirmación nativa','desactivar','aplicar','activar']:
   ['leer','desactivar','confirmación nativa','aplicar','activar']);
 }
});
