import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const cargar=async nombre=>{
 const codigo=await readFile(new URL('../firebase/'+nombre,import.meta.url));
 return import('data:text/javascript;base64,'+codigo.toString('base64'));
};
const [{crearAutoGuardadoOperativo},{crearSnapshotsUki},blocks,codec]=await Promise.all(
 ["uki-sushi-autoguardado.js","uki-sushi-nube.js","uki-particion-local.js","uki-cifrado-bloques.js"].map(cargar)
);
const clave='PruebaFicticiaSinProduccion#217';
const suc='Uki Regimiento Arica';
const netError=()=>Object.assign(new Error('Conexión simulada cortada'),{code:'unavailable'});
const clone=structuredClone;
function red(){
 const r={online:true,corte:null,commits:0,docs:new Map(),espera:null,fallarLectura:false};
 const auth={currentUser:{uid:'operador-ficticio'}};
 const snapshot=key=>({
  exists:()=>r.docs.has(key),data:()=>clone(r.docs.get(key)),
  metadata:{fromCache:false,hasPendingWrites:false}
 });
 const api={
  doc:(_,...p)=>p.join('/'),
  getDocFromServer:async key=>{
   if(!r.online)throw netError();
   if(r.fallarLectura){r.fallarLectura=false;throw TypeError('Load failed');}
   if(r.espera&&key.split('/').length===2){const pausa=r.espera;r.espera=null;await pausa;}
   return snapshot(key);
  },
  writeBatch:()=>{
   const nuevos=[];
   return {set:(k,v)=>nuevos.push([k,clone(v)]),commit:async()=>{
    if(!r.online)throw netError();
    for(const [k,v] of nuevos)r.docs.set(k,v);
   }};
  },
  runTransaction:async(_db,fn)=>{
   if(!r.online||r.corte==='antes'){r.corte=null;r.online=false;throw netError();}
   if(r.corte==='denegado'){r.corte=null;throw Object.assign(Error('sin permiso'),{code:'permission-denied'});}
   const nuevos=[];
   const rev=await fn({get:async k=>snapshot(k),set:(k,v)=>nuevos.push([k,clone(v)])});
   for(const [k,v] of nuevos)r.docs.set(k,v);r.commits++;
   if(r.corte==='despues'){r.corte=null;r.online=false;throw netError();}
   return rev;
  }
 };
 return {r,auth,nube:crearSnapshotsUki({db:{},auth,api,codec,blocks})};
}
const pedido=(id,carta='')=>({id,suc,cliente:'Pedido ficticio '+id,cartaSolicitudRemotaId:carta,total:8700,
 estado:'Pendiente',pagado:false,fechaISO:'2026-12-10T12:00:00.000Z'});
async function entorno(){
 const {r,auth,nube}=red();
 let local={suc,pedidos:[],gastos:[],retiros:[],propinas:[],cierres:[],deliveriesManuales:[],
  incidencias:[],ajustesHistoricos:[],borradores:[],solicitudesWhatsApp:[],clientes:{},cajasDiarias:{},nextId:1};
 await nube.guardar({sucursal:suc,password:clave,revisionEsperada:0,estado:local});
 let copiaLocal=true,permiso=true;
 const avisos=[], timers=new Map();let t=0;
 const auto=crearAutoGuardadoOperativo({
  getEstado:()=>local,avisar:e=>avisos.push(e),
  guardar:x=>nube.guardar({...x,password:clave}),
  leerRemoto:s=>nube.inspeccionar(s),conexionDisponible:()=>r.online,
  puedeEnviar:()=>copiaLocal,permitirRecuperar:()=>permiso,
  scheduler:(fn,ms)=>{timers.set(++t,{fn,ms});return t;},cancel:id=>timers.delete(id),
 });
 auto.activar({suc,rev:1,estadoBase:local});
 const agregar=(id,carta)=>{local.pedidos.push(pedido(id,carta));local.nextId=id+1;auto.cambioLocal();};
 const remoto=()=>nube.cargar(suc,clave);
 return {r,auth,nube,auto,avisos,timers,agregar,remoto,
  copia:ok=>{copiaLocal=ok},permiso:ok=>{permiso=ok}};
}
for(const corte of ['antes','despues']){
 const x=await entorno();
 x.agregar(1,'carta-original');x.r.corte=corte;
 assert.equal(await x.auto.confirmar(suc,s=>s.pedidos.length===1),false);
 assert.equal(x.auto.resumen().recuperable,true);
 assert.equal(x.auto.resumen().bloqueado,true);
 assert.equal(await x.auto.recuperar(),false);
 const escritos=x.r.commits;
 x.r.online=true;
 const dos=await Promise.all([x.auto.recuperar(),x.auto.recuperar()]);
 assert.deepEqual(dos,[true,true]);
 assert.deepEqual((await x.remoto()).estado.pedidos.map(p=>p.id),[1]);
 assert.equal(x.r.commits-escritos,corte==='antes'?1:0);
 assert.equal(x.avisos.filter(a=>a.recuperado).length,1);
 assert.equal(x.auto.resumen().actualRespaldado,true);
}
{
 const x=await entorno();x.agregar(1,'copia-local');
 x.r.corte='antes';await x.auto.enviar();x.r.online=true;
 const otro=(await x.remoto()).estado;otro.pedidos.push(pedido(1,'otro-equipo'));
 await x.nube.guardar({sucursal:suc,password:clave,revisionEsperada:1,estado:otro});
 const guardados=x.r.commits;
 assert.equal(await x.auto.recuperar(),false);assert.equal(x.auto.resumen().estado,'conflicto');
 assert.equal(x.r.commits,guardados);
 assert.equal((await x.remoto()).estado.pedidos[0].cartaSolicitudRemotaId,'otro-equipo');
}
{
 const x=await entorno();x.agregar(1,'copia-local');
 x.r.corte='antes';await x.auto.enviar();x.r.online=true;
 x.copia(false);assert.equal(await x.auto.recuperar(),false);assert.equal(x.r.commits,1);
 x.copia(true);x.permiso(false);assert.equal(await x.auto.recuperar(),false);assert.equal(x.r.commits,1);
 x.permiso(true);assert.equal(await x.auto.recuperar(),true);assert.equal(x.r.commits,2);
}
{
 const x=await entorno();x.agregar(1,'copia-local');
 x.r.corte='antes';await x.auto.enviar();x.r.online=true;
 let liberar;x.r.espera=new Promise(r=>liberar=r);
 const leyendo=x.auto.recuperar();
 x.auto.desactivar();liberar();
 assert.equal(await leyendo,false);assert.equal(x.r.commits,1);
}
{
 const x=await entorno();x.agregar(1,'copia-local');
 x.r.corte='denegado';await x.auto.enviar();
 assert.equal(x.auto.resumen().recuperable,false);
 assert.equal(await x.auto.recuperar(),false);assert.equal(x.r.commits,1);
}
{
 const x=await entorno();x.agregar(1,'copia-local');
 // Safari puede informar que sigue en línea aunque falle una petición.
 x.r.fallarLectura=true;await x.auto.enviar();
 assert.equal(x.r.online,true);
 const timer=[...x.timers.values()].find(t=>t.ms===1500);
 assert.ok(timer);
 timer.fn();assert.equal(await x.auto.recuperar(),true);
 assert.equal(x.r.commits,2);
}
{
 const x=await entorno();x.agregar(1,'carta-original');
 x.r.corte='despues';await x.auto.enviar();
 x.agregar(2,'carta-posterior');x.r.online=true;
 assert.equal(await x.auto.recuperar(),false);
 await x.auto.enviar();
 assert.equal(x.auto.resumen().actualRespaldado,true);
 assert.deepEqual((await x.remoto()).estado.pedidos.map(p=>p.id),[1,2]);
 assert.equal(x.r.commits,3);assert.equal(x.avisos.filter(a=>a.recuperado).length,1);
}
console.log('Conexión antes/después del commit, reintentos simultáneos, copia local, cambio de sesión, permisos y revisión concurrente: OK.');
