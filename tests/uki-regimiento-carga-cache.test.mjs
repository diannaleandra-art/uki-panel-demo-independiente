import test from 'node:test';
import assert from 'node:assert/strict';
import {crearSnapshotsUki} from '../firebase/uki-sushi-nube.js';
const suc='Uki Regimiento Arica',rama='regimiento';
const gen='a'.repeat(32);
const anterior='b'.repeat(32);
const snapshot=(data,metadata={hasPendingWrites:false,fromCache:false})=>({exists:()=>!!data,data:()=>data,metadata});
const chunk=(indice,generacion=gen,paquete=JSON.stringify(indice))=>
 ({branch:rama,generacion,indice,formato:'uki-cloud-chunk-v1',paquete});
function preparar({cache=[],sinRed=false,manifiesto={}}={}){
 const visitas=[],auth={currentUser:{uid:'simulado'}};
 const fake=crearSnapshotsUki({db:{},auth,
  api:{doc:(_, ...ruta)=>ruta,getDocFromServer:async ref=>{
   if(ref.length===2){
    visitas.push('revisión del servidor');
    if(sinRed)throw Error('Sin red');
    return snapshot({branch:rama,schemaVersion:2,rev:17,generacion:gen,salt:'a'.repeat(24),totalBloques:4},manifiesto);
   }
   const i=Number(ref.at(-1).split('_')[1]);visitas.push('servidor '+i);return snapshot(chunk(i));
  },getDocFromCache:async ref=>{
   const i=Number(ref.at(-1).split('_')[1]);
   assert.ok(ref.at(-1).startsWith(gen+'_'));
   visitas.push('copia '+i);return cache[i]??snapshot(null);
  },writeBatch(){assert.fail('No escribe');},runTransaction(){assert.fail('No escribe');}},
  blocks:{dividirEstado(){},reunirEstado:(partes,suc)=>({suc,partes})},
  codec:{nuevaSal(){},nuevaGeneracion(){},cifrarBloque(){},derivarClave:async()=>{},
   descifrarBloque:async({registro})=>{
    if(registro==='inválido')throw Error('El bloque no pasó la comprobación criptográfica');
    return registro;
   }
  }
 });
 return {fake,visitas};
}
test('Primero verifica la revisión remota y reutiliza únicamente el bloque vigente y válido',async()=>{
 const a=preparar({cache:[snapshot(chunk(0)),snapshot(chunk(1,anterior)),
  snapshot(chunk(2),{hasPendingWrites:true}),snapshot(chunk(3,gen,'"inválido"'))]});
 const leido=await a.fake.cargar(suc,'clave-simulada',{reutilizarBloques:true});
 assert.deepEqual(leido,{revision:17,estado:{suc,partes:[0,1,2,3]}});
 assert.equal(a.visitas[0],'revisión del servidor');
 assert.deepEqual(a.visitas.filter(x=>x.startsWith('servidor')).sort(),['servidor 1','servidor 2','servidor 3']);
});
test('Una segunda lectura caliente no vuelve a descargar los bloques, pero exige servidor',async()=>{
 const cache=[0,1,2,3].map(x=>snapshot(chunk(x)));
 const a=preparar({cache});
 const opts={reutilizarBloques:true};
 await a.fake.cargar(suc,'clave-simulada',opts);
 assert.deepEqual(a.visitas,['revisión del servidor','copia 0','copia 1','copia 2','copia 3']);
 const offline=preparar({cache,sinRed:true});
 await assert.rejects(offline.fake.cargar(suc,'clave-simulada',opts),/Sin red/);
 const pendientes=preparar({cache,manifiesto:{hasPendingWrites:true}});
 await assert.rejects(pendientes.fake.cargar(suc,'clave-simulada',opts),/No se confirmó la revisión vigente/);
 assert.deepEqual(offline.visitas,['revisión del servidor']);
 assert.deepEqual(pendientes.visitas,['revisión del servidor']);
});
