import test from 'node:test';
import assert from 'node:assert/strict';
import {leerEstadoCifradoRomoQA,leerRevisionCifradaRomoQA} from '../lib/romo-estado-cifrado-persistencia-qa.mjs';
import {crearPuenteRomoOperativoQA} from '../public/romo-panel-qa/uki-romo-operativo-qa.mjs';
import {crearSesionPanelUnicoRomoQA,ROMO_UI_SUCURSAL_QA as suc} from '../public/romo-panel-qa/romo-panel-unico-sesion-qa.mjs';

const storeId='romo:serena';
const sessionToken='token-sintetico-de-prueba-sin-informacion-real';
const identity={userId:'owner-fixture',brand:'romo',role:'duenos',branches:['serena']};
const snapshot={formato:'uki-v813-browser',version:1,sucursal:suc,
 salt:Buffer.alloc(16).toString('base64'),iv:Buffer.alloc(12).toString('base64'),
 cifrado:Buffer.alloc(882_300).toString('base64')};
const make=()=>({suc,pedidos:[],gastos:[],retiros:[],propinas:[],cierres:[],deliveriesManuales:[],incidencias:[]});
const deferred=()=>{let resolve;const promise=new Promise(fn=>{resolve=fn;});return {promise,resolve};};

test('La versión ligera usa la misma tienda y autorización, sin seleccionar el sobre',async()=>{
 const calls=[];
 let rows=[{revision:'7'}];
 const db={query:async(...args)=>{calls.push(args);return rows;}};
 assert.deepEqual(await leerRevisionCifradaRomoQA({db,identity}),{ok:true,storeId,revision:7});
 assert.deepEqual(calls,[['SELECT revision FROM public.romo_estado_operativo_v1 WHERE store_id=$1',[storeId]]]);
 for(const forbidden of [undefined,{...identity,brand:'uki'},{...identity,role:'inventario'}]){
  await assert.rejects(leerRevisionCifradaRomoQA({db,identity:forbidden}));
 }
 assert.equal(calls.length,1);
 rows=[];
 assert.deepEqual(await leerRevisionCifradaRomoQA({db,identity}),{ok:true,storeId,revision:0});
 assert.deepEqual(await leerEstadoCifradoRomoQA({db,identity}),{ok:true,storeId,revision:0,snapshot:null});
 rows=[{revision:'invalid'}];
 await assert.rejects(leerRevisionCifradaRomoQA({db,identity}),/Revisión cifrada inválida/);
});

async function setup(){
 const requests=[],sqlReads=[];
 const remote={revision:1,write:true,healthy:true,oldServer:false,onMeta:null,onFull:null,onDecrypt:null};
 const fetchFn=async(url,options)=>{
  assert.equal(options.headers.Authorization,'Bearer '+sessionToken);
  assert.equal(options.method,'GET','La recarga nunca escribe');
  assert.equal(options.cache,'no-store');
  const path=new URL(url,'https://romo.test');
  assert.equal(path.pathname,'/api/romo-estado-cifrado-panel-qa');
  const lite=path.searchParams.get('soloRevision')==='1';
  requests.push({lite,bytes:0});
  const request=requests.at(-1);
  await (lite?remote.onMeta:remote.onFull)?.();
  if(!remote.healthy)return new Response(null,{status:503});
  const db={query:async(sql,args)=>{
   assert.deepEqual(args,[storeId]);
   const full=sql.startsWith('SELECT revision,snapshot ');
   assert.equal(full,!lite||remote.oldServer);
   sqlReads.push(full?'sobre':'revision');
   return [{revision:remote.revision,...(full?{snapshot}:{})}];
  }};
  const data=await (lite&&!remote.oldServer?leerRevisionCifradaRomoQA:leerEstadoCifradoRomoQA)({db,identity});
  const body=JSON.stringify({...data,escrituraHabilitada:remote.write});
  request.bytes=Buffer.byteLength(body);
  return new Response(body);
 };
 const vault=crearPuenteRomoOperativoQA({getGoogleToken:async()=>sessionToken,fetchFn,
  cifrar:async()=>snapshot,descifrar:async()=>make(),validarEstado:d=>d.suc===suc});
 let local=make(),edita=false,aplicados=0,descifrados=0;
 const session=crearSesionPanelUnicoRomoQA({vault,validarEstado:d=>d.suc===suc,
  prepararEstadoInicial:async()=>assert.fail('No se inicializa la base'),
  desbloquearSobre:async()=>({estado:make(),cifrar:()=>assert.fail('No se cifra al leer'),
   abrirSiguiente:async()=>{descifrados++;await remote.onDecrypt?.();return {...make(),pedidos:[{suc,id:25}]};}
  })});
 await session.abrir({googleVerificado:true,claveUkiVerificada:true});
 requests.length=0;
 sqlReads.length=0;
 const tick=()=>session.refrescarSiLimpio({getEstado:()=>local,puedeAplicar:()=>!edita,
  aplicar:state=>{local=state;aplicados++;return true;}});
 return {remote,session,vault,tick,requests,sqlReads,
  local:()=>local,edita:()=>{edita=true;},aplicados:()=>aplicados,descifrados:()=>descifrados};
}

test('Una hora simulada sin cambios hace 120 lecturas ligeras, cero sobres y cero escrituras',async()=>{
 const f=await setup();
 for(let i=0;i<120;i++)assert.equal(await f.tick(),false);
 assert.deepEqual(f.sqlReads,Array(120).fill('revision'));
 assert.equal(f.descifrados(),0);
 assert.equal(f.aplicados(),0);
 assert.ok(f.requests.every(r=>r.lite&&r.bytes<100));
 assert.ok(f.requests.reduce((n,r)=>n+r.bytes,0)<12_000);
});

test('Un cambio descarga un solo sobre y comprueba la versión precisa antes de mostrarlo',async()=>{
 const f=await setup();
 f.remote.revision=2;
 // Si otra operación se confirma entre el aviso y el GET, se puede adoptar la versión más nueva.
 f.remote.onFull=()=>{f.remote.revision=3;};
 assert.equal(await f.tick(),true);
 assert.deepEqual(f.sqlReads,['revision','sobre','revision']);
 assert.equal(f.session.estado().revision,3);
 assert.deepEqual(f.local().pedidos,[{suc,id:25}]);
 assert.equal(await f.tick(),false);
 assert.equal(f.aplicados(),1);
});

test('Una edición abierta no consulta y una edición que empieza durante la consulta no se pisa',async()=>{
 const f=await setup();
 f.edita();
 assert.equal(await f.tick(),false);
 assert.deepEqual(f.sqlReads,[]);
 const g=await setup();
 g.remote.revision=2;
 g.remote.onMeta=()=>{g.local().pedidos.push({suc,id:99});};
 assert.equal(await g.tick(),false);
 assert.deepEqual(g.sqlReads,['revision']);
 assert.deepEqual(g.local().pedidos,[{suc,id:99}]);
 assert.equal(g.aplicados(),0);
});

test('Una versión que cambia durante el descifrado o retrocede en la lectura no se adopta',async()=>{
 const f=await setup();
 f.remote.revision=2;
 f.remote.onDecrypt=()=>{f.remote.revision++;};
 assert.equal(await f.tick(),false);
 assert.deepEqual(f.sqlReads,['revision','sobre','revision']);
 assert.equal(f.session.estado().revision,1);
 f.sqlReads.length=0;
 f.remote.onFull=()=>{f.remote.revision=2;};
 assert.equal(await f.tick(),false);
 assert.deepEqual(f.sqlReads,['revision','sobre']);
 assert.equal(f.aplicados(),0);
});

test('La consulta de fondo no bloquea guardado mientras espera, pero honra una denegación o falla',async()=>{
 const f=await setup(),waiting=deferred();
 f.remote.onMeta=()=>waiting.promise;
 const pending=f.tick();
 assert.equal(f.vault.escrituraHabilitada(),true);
 f.remote.write=false;
 waiting.resolve();
 assert.equal(await pending,false);
 assert.equal(f.vault.escrituraHabilitada(),false);
 f.remote.write=true;
 assert.equal(await f.tick(),false);
 assert.equal(f.vault.escrituraHabilitada(),true);
 f.remote.healthy=false;
 await assert.rejects(f.tick(),/No se confirmó/);
 assert.equal(f.vault.escrituraHabilitada(),false);
});

test('Si se restaura temporalmente la API anterior, el navegador mantiene la sincronización',async()=>{
 const f=await setup();
 f.remote.oldServer=true;
 f.remote.revision=2;
 assert.equal(await f.tick(),true);
 assert.equal(f.session.estado().revision,2);
 assert.equal(f.aplicados(),1);
});
