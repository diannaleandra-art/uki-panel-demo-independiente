import test from 'node:test';
import assert from 'node:assert/strict';
import {crearAutoGuardadoOperativo} from '../firebase/uki-sushi-autoguardado.js';

const a='Uki Regimiento Arica', b='Uki La Serena';
function fixture() {
 let state={suc:a,pedidos:[]};
 const writes=[],timers=new Map();let seq=0,release;
 const auto=crearAutoGuardadoOperativo({
  getEstado:()=>structuredClone(state),avisar(){},
  guardar:async({sucursal,revisionEsperada,estado})=>{
   writes.push({sucursal,revisionEsperada,estado});
   if(sucursal===a)await new Promise(r=>release=r);
   return {revision:revisionEsperada+1};
  },
  scheduler:(fn)=>{timers.set(++seq,fn);return seq},cancel:id=>timers.delete(id)
 });
 function set(suc,rev){state={suc,pedidos:[]};auto.activar({suc,rev,estadoBase:state});}
 function add(id,marcaCarta){state.pedidos.push({id,marcaCarta});auto.cambioLocal();}
 return {auto,writes,set,add,runTimer(){const [k,fn]=[...timers].at(-1);timers.delete(k);return fn()},release:()=>release()};
}
test('al cambiar de caja mientras guarda, se conserva y sincroniza la nueva edición (incluido Romo)',async()=>{
 const f=fixture();f.set(a,10);f.add(7,'uki');
 const first=f.auto.enviar();await Promise.resolve();await Promise.resolve();
 assert.equal(f.writes.length,1);
 f.set(b,30);f.add(8,'romo');
 const second=f.runTimer();
 f.release();await first;await second;
 assert.deepEqual(f.writes.map(w=>[w.sucursal,w.revisionEsperada,w.estado.pedidos[0].id]),[[a,10,7],[b,30,8]]);
 assert.equal(f.auto.resumen().actualRespaldado,true);
 assert.equal(f.auto.resumen().revision,31);
});
test('otra revisión de la nueva caja durante el guardado anterior bloquea sin sobrescribir',async()=>{
 const f=fixture();f.set(a,10);f.add(7,'uki');
 const first=f.auto.enviar();await Promise.resolve();await Promise.resolve();
 f.set(b,30);f.add(8,'romo');
 f.auto.revisionRemota(31);
 const queued=f.auto.enviar();f.release();await first;await queued;
 assert.equal(f.writes.length,1);
 assert.equal(f.auto.resumen().estado,'conflicto');
 assert.equal(f.auto.resumen().sucursal,b);
 assert.equal(f.auto.resumen().revision,30);
});
test('si se activa otra caja antes del primer envío, no reutiliza el intento anterior',async()=>{
 const f=fixture();f.set(a,10);f.add(7,'uki');
 const first=f.auto.enviar();
 f.set(b,30);f.add(8,'romo');
 const second=f.auto.enviar();
 await first;await second;
 assert.deepEqual(f.writes.map(w=>[w.sucursal,w.revisionEsperada]),[[b,30]]);
 assert.equal(f.auto.resumen().actualRespaldado,true);
});
