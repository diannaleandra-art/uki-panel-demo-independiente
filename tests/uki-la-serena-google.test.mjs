import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {abrirGoogleUki,prepararPaginaGoogleUki,UKI_ORIGIN} from '../firebase/uki-la-serena-google.mjs';

const request='00000000-0000-4000-8000-000000000017';
const tag='uki-google-la-serena-v1:',ticket='prueba.solo.simulada';
const baseUrl=UKI_ORIGIN+'/uki-panel-demo-independiente/firebase/uki-sushi-local.html?modo=romo-la-serena';
const later=()=>new Promise(r=>setImmediate(r));
function windowStub(){
 const events=new Set();
 const win={origin:UKI_ORIGIN,events,
  addEventListener(_,fn){events.add(fn)},removeEventListener(_,fn){events.delete(fn)},
  dispatch(e){for(const cb of [...events])void cb(e)}};
 win.top=win;
 return win;
}
function kit(){
 const child=windowStub(),pop=windowStub(),sent=[],recibidos=[];
 const childRef={postMessage(data,origin){
  sent.push(['aUki',data.type,origin]);queueMicrotask(()=>child.dispatch({origin,source:popRef,data}));}};
 const popRef={postMessage(data,origin){
  sent.push(['aPestaña',data.type,origin]);queueMicrotask(()=>pop.dispatch({origin,source:childRef,data}));}};
 pop.opener=childRef;
 function abrir(opts={}){
  return abrirGoogleUki({win:child,baseUrl,random:()=>request,
   abrir:url=>{
    assert.equal(new URL(url).hash,'#'+request);
    assert.equal(new URL(url).origin,UKI_ORIGIN);
    assert.match(new URL(url).pathname,/uki-google-la-serena-acceso\.html$/);
    return popRef;
   },
   autenticar:x=>{recibidos.push(x);return Promise.resolve({uid:'simulacion'})},...opts});
 }
 return {child,pop,popRef,childRef,abrir,sent,recibidos};
}
test('El ID de Google vuelve al iframe exacto de Uki, nunca al panel de Romo',async()=>{
 const k=kit(),resultado=k.abrir();
 const pasos=[];
 const flujo=prepararPaginaGoogleUki({win:k.pop,nonce:request,
  onDisponible:()=>pasos.push('disponible'),onConectada:()=>pasos.push('conectada'),onFallo:()=>pasos.push('fallo')});
 assert.equal(flujo.entregar(ticket),false);
 await later();
 assert.deepEqual(pasos,['disponible']);
 assert.equal(flujo.entregar(ticket),true);
 assert.equal(flujo.entregar(ticket),false);
 assert.deepEqual(await resultado,{uid:'simulacion'});
 await later();
 assert.deepEqual(pasos,['disponible','conectada']);
 assert.deepEqual(k.recibidos,[ticket]);
 assert.ok(k.sent.every(x=>x[2]===UKI_ORIGIN));
 assert.equal(k.child.events.size,0);assert.equal(k.pop.events.size,0);
});
test('Rechaza una credencial anticipada, origen Romo, ventana equivocada o nonce ajeno',async()=>{
 const k=kit(),out=k.abrir();
 const data={type:tag+'credencial',nonce:request,ticket};
 const recibir=(d,e={})=>k.child.dispatch({origin:UKI_ORIGIN,source:k.popRef,data:d,...e});
 recibir(data);
 recibir({type:tag+'lista',nonce:request});
 recibir(data,{origin:'https://romos-sushi-panel.vercel.app'});
 recibir(data,{source:{}});
 recibir({...data,nonce:'otro'});
 recibir({...data,ticket:'no-es-una-credencial'});
 assert.deepEqual(k.recibidos,[]);
 recibir(data);
 await out;
 assert.deepEqual(k.recibidos,[ticket]);
});
test('Notifica la ventana bloqueada y una cancelación sin autenticar ni dejar eventos',async()=>{
 const k=kit();
 await assert.rejects(k.abrir({abrir:()=>null}),{code:'uki/ventana-bloqueada'});
 assert.equal(k.child.events.size,0);
 const out=k.abrir(),rechazado=assert.rejects(out,{code:'uki/cancelado'});
 const flujo=prepararPaginaGoogleUki({win:k.pop,nonce:request,onDisponible(){},onConectada(){},onFallo(){}});
 await later();flujo.cancelar();
 await rechazado;assert.deepEqual(k.recibidos,[]);assert.equal(k.child.events.size,0);
});
test('Sin opener legítimo ni nonce válido, la página no habilita ingresar',()=>{
 const k=kit();
 for(const opts of [{win:{...k.pop,top:{}}},{nonce:'no-valido'},{win:windowStub()}])
  assert.equal(prepararPaginaGoogleUki({win:k.pop,nonce:request,onDisponible(){},...opts}),null);
});
test('El acceso directo de Uki mantiene su sesión y su botón originales',()=>{
 const html=readFileSync(new URL('../firebase/uki-sushi-local.html',import.meta.url),'utf8');
 assert.match(html,/const auth=ukiDesdeRomoLaSerena\?\s*initializeAuth\(appFirebase,\{persistence:\[browserSessionPersistence,inMemoryPersistence\]\}\):getAuth\(appFirebase\)/);
 const handler=html.slice(html.indexOf('el("ukiLoginQA").addEventListener'),html.indexOf('el("ukiLoadQA").addEventListener'));
 assert.match(handler,/if\(ukiDesdeRomoLaSerena\)/);
 assert.match(handler,/await signInWithPopup\(auth,new GoogleAuthProvider\(\)\)/);
 assert.doesNotMatch(handler,/window\.parent\.postMessage\([^\n]*ticket/);
});
