import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import test from 'node:test';
import vm from 'node:vm';
import {crearAutoGuardadoOperativo} from '../firebase/uki-sushi-autoguardado.js';
const html=readFileSync(new URL('../firebase/uki-sushi-local.html',import.meta.url),'utf8');
const parte=(desde,hasta)=>html.slice(html.indexOf(desde),html.indexOf(hasta,html.indexOf(desde)));
const serial=parte('function ukiHuellaCopiaLocal','function cargarDesdeLocalStorage');
const almacen=parte('function crearAlmacenUki','const SUCURSALES=');

test('sintaxis de todos los scripts en el panel y respaldo de emergencia no modal',()=>{
 for(const m of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)){
  if(/type=["']module/.test(m[1])){
   const r=spawnSync(process.execPath,['--check','--input-type=module'],{input:m[2],encoding:'utf8'});
   assert.equal(r.status,0,r.stderr);
  }else new vm.Script(m[2]);
 }
 assert.match(html,/id="ukiRescateLocal" hidden/);
 assert.match(html,/descargarRespaldoCompleto\(true\)/);
 assert.doesNotMatch(serial,/\balert\(/);
 assert.match(parte('function render(){','function pedirPin'),/guardarEnLocalStorage\(\{pasivo:true\}\)/);
});

function escenario(){
 const datos={suc:'Uki Regimiento Arica',cierres:[],vista:'inicio',filtro:''};
 const falla={activo:false},writes=[],avisos=[],notificaciones=[];
 const api={S:datos,falla,writes,avisos,notificaciones,window:{ukiQAOnLocalSaved:s=>notificaciones.push(s)},console};
 const ctx=vm.createContext(api);
 vm.runInContext(`
  let claveSesion={},sucursalSesion=S.suc,saltSesion={},colaGuardado=Promise.resolve(),revisionGuardado=0;
  let ukiUltimoIntentoLocal=null,ukiCopiaConfirmada=null;
  const estadoAccesoLocal=new Map(),claveLocal=s=>s;
  const datosSoloSucursal=()=>JSON.parse(JSON.stringify(S));
  const cifrarLocal=async d=>({cifrado:JSON.stringify(d)});
  const ukiMostrarErrorLocal=e=>avisos.push(e.name);
  const ukiOcultarErrorLocal=()=>avisos.push('oculto');
  const copiasLocales={async guardar(c,p,vigente){
   if(!vigente()) return false;
   if(falla.activo) throw Object.assign(Error('lleno'),{name:'QuotaExceededError'});
   writes.push(JSON.parse(JSON.parse(p).cifrado));return true;
  }};
  ${serial}
  globalThis.guardar=guardarEnLocalStorage;
  globalThis.cambiarSesion=()=>{claveSesion={};revisionGuardado++;};
 `,ctx);
 return api;
}

test('un fallo queda visible, navegar no abre otro aviso ni confirma el cierre',async()=>{
 const e=escenario();
 e.falla.activo=true;
 e.S.cierres.push({fecha:'2026-12-08',total:42000});
 assert.equal(await e.guardar(),false);
 e.S.vista='caja';e.S.filtro='2026-12-08';
 assert.equal(await e.guardar({pasivo:true}),false);
 assert.deepEqual(e.avisos,['QuotaExceededError']);
 assert.equal(e.notificaciones.length,0);
 assert.equal(e.S.cierres.length,1);
 e.falla.activo=false;
 assert.equal(await e.guardar(),true);
 assert.equal(JSON.stringify(e.writes[0].cierres),JSON.stringify(e.S.cierres));
 assert.equal(await e.guardar({pasivo:true}),true);
 assert.equal(e.writes.length,1);
 assert.equal(e.notificaciones.length,1);
});

test('dos operaciones diferentes esperan su propio guardado, una navegación no duplica escritura',async()=>{
 const e=escenario();
 e.S.cierres.push({id:1});
 const uno=e.guardar();
 e.S.vista='historial';
 assert.equal(uno,e.guardar({pasivo:true}));
 e.S.cierres.push({id:2});
 const dos=e.guardar();
 assert.notEqual(uno,dos);
 assert.equal(await uno,true);
 assert.equal(await dos,true);
 assert.deepEqual(e.writes.map(d=>d.cierres.length),[1,2]);
 assert.equal(e.notificaciones.length,1);
});

test('una operación de la sesión anterior no se confirma en otra sesión',async()=>{
 const e=escenario();
 const uno=e.guardar();
 e.cambiarSesion();
 assert.equal(await uno,false);
 assert.equal(e.writes.length,0);
 assert.equal(e.notificaciones.length,0);
});

function memoriaIDB(){
 const data=new Map();
 const control={abortar:false};
 const api={open(){
  const req={};
  queueMicrotask(()=>{
   req.result={createObjectStore(){},close(){},transaction(){
    const tx={aborted:false,abort(){this.aborted=true;queueMicrotask(()=>this.onabort?.());},objectStore(){
     const accion=(key,value,put)=>{
      const r={};
      queueMicrotask(()=>{
       r.result=data.get(key);r.onsuccess?.();
       queueMicrotask(()=>{
        if(tx.aborted)return;
        if(control.abortar){tx.error=new Error('Abortado antes del commit');tx.abort();return;}
        if(put)data.set(key,value);
        tx.oncomplete?.();
       });
      });
      return r;
     };
     return {put:(v,k)=>accion(k,v,true),get:k=>accion(k)};
    }};
    return tx;
   }};
   req.onupgradeneeded?.();req.onsuccess?.();
  });
  return req;
 }};
 return {api,control,data};
}
test('IndexedDB recupera el legado sin borrarlo y solo confirma tras completar la transacción',async()=>{
 const crear=vm.runInNewContext(`${almacen};crearAlmacenUki`);
 const m=memoriaIDB();
 const original=new Map([['reg','cifrado-legacy']]);
 const db=crear({indexedDB:m.api,legado:k=>original.get(k)??null});
 assert.equal(await db.leer('reg'),'cifrado-legacy');
 m.control.abortar=true;
 await assert.rejects(db.guardar('reg','cifrado-nuevo'),/Abortado antes del commit/);
 assert.equal(m.data.has('reg'),false);
 m.control.abortar=false;
 assert.equal(await db.guardar('reg','cifrado-nuevo'),true);
 assert.equal(await db.leer('reg'),'cifrado-nuevo');
 assert.equal(original.get('reg'),'cifrado-legacy');
});

test('La Serena y Regimiento usan la misma base cifrada con copias y legados separados',async()=>{
 const crear=vm.runInNewContext(`${almacen};crearAlmacenUki`);
 const m=memoriaIDB();
 const reg='uki_operativo_v1_cifrado_regimiento',serena='uki_operativo_v1_cifrado_la-serena';
 const legado=new Map([[reg,'legado-regimiento'],[serena,'legado-serena']]);
 const db=crear({indexedDB:m.api,legado:k=>legado.get(k)??null});
 assert.match(html,/const copiasLocales=crearAlmacenUki\(\{indexedDB:globalThis\.indexedDB,legado:clave=>localStorage\.getItem\(clave\)\}\);/);
 assert.equal(await db.leer(serena),'legado-serena');
 const grande='cifrado-serena:'+ 'x'.repeat(6*1024*1024);
 assert.equal(await db.guardar(serena,grande),true);
 assert.equal(await db.leer(serena),grande);
 assert.equal(await db.leer(reg),'legado-regimiento');
 assert.equal(legado.get(serena),'legado-serena');
});

test('la nube no registra un cierre sin copia local confirmada',async()=>{
 let estado={suc:'Regimiento',cierres:[]},confirmada=false;
 const remotos=[];
 const auto=crearAutoGuardadoOperativo({
  getEstado:()=>estado,puedeEnviar:()=>confirmada,avisar:()=>{},
  scheduler:()=>123,cancel:()=>{},
  guardar:async x=>{remotos.push(x.estado);return {revision:x.revisionEsperada+1};}
 });
 auto.activar({suc:estado.suc,rev:2984,estadoBase:estado});
 estado={...estado,cierres:[{id:1}]};
 auto.cambioLocal();
 assert.equal(await auto.confirmar(estado.suc,e=>e.cierres.length===1),false);
 assert.equal(remotos.length,0);
 confirmada=true;auto.cambioLocal();
 assert.equal(await auto.confirmar(estado.suc,e=>e.cierres.length===1),true);
 assert.equal(auto.resumen().revision,2985);
 assert.equal(remotos.length,1);
});
