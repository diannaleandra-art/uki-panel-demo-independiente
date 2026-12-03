import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {compartirObservacionRomo} from '../lib/romo-bandeja-eventos.mjs';
import cred from '../lib/romo-eventos-credencial.cjs';
import atender from '../api/romo-bandeja-eventos.js';

const clave='x'.repeat(64);
const tick=()=>new Promise(r=>setTimeout(r,20));
const env={VERCEL_ENV:'production',ROMO_EN_UKI_CAJA_FIREBASE_AUTORITATIVA:'true',ROMO_EN_UKI_CLAVE:clave};
function response(){
 const r=new EventEmitter();
 return Object.assign(r,{out:'',headers:{},setHeader(k,v){this.headers[k]=v;},status(n){this.statusCode=n;return this;},
  json(x){this.jsonData=x;this.end();return this;},write(x){this.out+=x;return true;},end(){this.writableEnded=true;}});
}

test('el permiso es temporal, solo para el panel y no se cruza con otras firmas',()=>{
 const now=1796339900000,t=cred.emitir('usuario-simulado',clave,now);
 assert.equal(cred.verificar('Bearer '+t,cred.ORIGEN,clave,now),true);
 assert.equal(cred.verificar('Bearer '+t,cred.ORIGEN,clave,now+90000),false);
 assert.equal(cred.verificar('Bearer '+t,'https://otra-carta.invalid',clave,now),false);
 assert.equal(cred.verificar('Bearer '+t,cred.ORIGEN,'z'.repeat(64),now),false);
});

test('un solo par de escuchas confirma cambios del turno y de pedidos para varios equipos',async()=>{
 let cambiar,fallo,conexiones=0,cierres=0;
 const escuchar=compartirObservacionRomo((c,f)=>{
  conexiones++;cambiar=c;fallo=f;return ()=>{cierres++;};
 },{espera:1});
 const eventosA=[],eventosB=[];
 const a=escuchar(v=>eventosA.push(v),()=>assert.fail());
 cambiar(0,'a');await tick();assert.equal(eventosA.length,0);
 cambiar(1,'b');await tick();assert.equal(eventosA.length,1);
 let errores=0;
 const b=escuchar(v=>eventosB.push(v),()=>{errores++;});
 assert.deepEqual(eventosB,eventosA);
 assert.equal(conexiones,1);
 cambiar(0,'a');cambiar(1,'b');await tick();assert.equal(eventosB.length,1);
 cambiar(0,'c');await tick();assert.equal(eventosB.length,2);
 cambiar(1,'d');await tick();assert.equal(eventosB.length,3);
 a();assert.equal(cierres,0);
 fallo();assert.equal(cierres,1);assert.equal(errores,1);b();
});

test('la ruta no abre una escucha para visitantes y no transmite datos de pedidos',async()=>{
 const sin=response();
 await atender({method:'GET',headers:{origin:cred.ORIGEN}},sin,{env,observar:()=>assert.fail()});
 assert.equal(sin.statusCode,403);
 const con=response();
 let cancelar=0,emit,fallo;
 const prom=atender({method:'GET',headers:{origin:cred.ORIGEN,authorization:'Bearer '+cred.emitir('equipo',clave)}},
  con,{env,observar:(e,f)=>{emit=e;fallo=f;return ()=>{cancelar++;};}});
 emit('a'.repeat(64));
 assert.equal(con.headers['Content-Type'],'text/event-stream; charset=utf-8');
 assert.match(con.out,/event: cambio\ndata: a{64}\n\n/);
 fallo();
 await prom;
 assert.equal(cancelar,1);
 assert.equal(con.writableEnded,true);
 assert.match(con.out,/event: no-disponible/);
});
