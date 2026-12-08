'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {runInNewContext}=require('node:vm');
const code=readFileSync(require.resolve('../firebase/uki-carta-remotas-panel.js'),'utf8');
const readCode=code.slice(code.indexOf('function ukiCartaBandejaCombinarV1('),code.indexOf('async function ukiCartaRemotasActualizar('));
const ids=[0,1,2,3].map(n=>'00000000-0000-4000-8000-00000000000'+n);
const hash=n=>String(n).repeat(32);
const pedido=(n,extras={})=>({id:ids[n],branch:'serena',estado:'pendiente',...extras});
const datos=(version,pairs,cambios)=>({ok:true,branch:'serena',bandejaV1:{revision:hash(version),indice:pairs.map(([id,rev])=>[ids[id],hash(rev)]),cambios}});
function escenario(respuestas){
 const calls=[];
 const consultar=runInNewContext(readCode+'\nukiCartaBandejaLeerV1',{
  UKI_CARTA_REMOTAS_API:'https://example.invalid/api/carta-solicitudes-live',URL,AbortSignal,
  fetch:async(url,opt)=>{
   calls.push({url:new URL(url),opt});
   assert.ok(respuestas.length,'No se esperaba otro GET');
   const value=respuestas.shift();
   return {ok:value.ok===true,json:async()=>value};
  }
 });
 return {calls,leer:(previa,op={})=>consultar({branch:'serena',soloUki:true,automatico:true,token:'falso',previa,...op})};
}

test('recompone la bandeja en orden, aísla las ediciones locales y sigue enviando los filtros',async()=>{
 const romo=pedido(2,{marca_carta:'romo'});
 const x=escenario([datos(3,[[1,1],[2,2]],[pedido(1),romo]),
  {ok:true,branch:'serena',bandejaV1:{revision:hash(3),sinCambios:true}},
  datos(4,[[3,7],[2,2],[1,5]],[pedido(3),pedido(1,{estado:'aceptada'})]),datos(6,[[3,7],[2,2]],[])]);
 const init=await x.leer(null);
 assert.equal(init.orders.length,2);
 init.orders[0].estado='aceptada';
 const igual=await x.leer(init.revision);
 assert.equal(igual.orders[0].estado,'pendiente');
 const cambio=await x.leer(igual.revision);
 assert.equal(JSON.stringify(cambio.orders.map(p=>[p.id,p.estado,p.marca_carta])),
  JSON.stringify([[ids[3],'pendiente',undefined],[ids[2],'pendiente','romo'],[ids[1],'aceptada',undefined]]));
 const baja=await x.leer(cambio.revision);
 assert.equal(JSON.stringify(baja.orders.map(p=>p.id)),JSON.stringify([ids[3],ids[2]]));
 assert.equal(x.calls[0].url.searchParams.get('modo'),'solo-uki');
 assert.equal(x.calls[0].url.searchParams.get('actualizarBandeja'),'v1');
 assert.equal(x.calls[1].url.searchParams.get('conocidas'),hash(1)+','+hash(2));
 assert.equal(x.calls[1].opt.headers.Authorization,'Bearer falso');
 assert.equal(x.calls[1].opt.cache,'no-store');
});

test('lista parcial incompleta o de otra sucursal vuelve a la lectura íntegra sin mostrar un vacío',async()=>{
 const res0={ok:true,branch:'serena',orders:[pedido(1)],ahoraServidor:'ahora',regalosCuentaDisponible:true};
 for(const invalida of [datos(3,[[2,2]],[]),{...datos(3,[[1,1]],[pedido(1)]),branch:'arica'}]){
  const x=escenario([invalida,res0]);
  const r=await x.leer(null);
  assert.equal(r.orders[0].id,ids[1]);assert.equal(r.revision,null);assert.equal(r.data, res0);
  assert.equal(x.calls.length,2);assert.equal(x.calls[1].url.searchParams.has('actualizarBandeja'),false);
 }
});

test('las versiones antiguas funcionan, la actualización manual no usa deltas y los errores no se ocultan',async()=>{
 const res0={ok:true,branch:'arica',orders:[pedido(1,{branch:'arica'})]};
 const x=escenario([res0,res0,{ok:false,error:'Recepción no disponible'}]);
 assert.equal((await x.leer(null,{branch:'arica'})).orders.length,1);
 assert.equal((await x.leer(null,{branch:'arica',automatico:false})).orders.length,1);
 assert.equal(x.calls[1].url.searchParams.has('actualizarBandeja'),false);
 await assert.rejects(x.leer(null,{branch:'arica'}),/Recepción no disponible/);
 assert.equal(x.calls.length,3);
});

test('la revisión se aisla por sucursal, sesión y credencial y no se usa al cerrar caja',()=>{
 assert.match(code,/ukiCartaCursorBandeja\?\.branch===branch&&ukiCartaCursorBandeja\?\.sesionRomo===sesionRomo&&\s+ukiCartaCursorBandeja\?\.token===token/);
 assert.match(code,/function ukiRomoCerrarSesionSerena\(\)\{[\s\S]{0,130}ukiCartaCursorBandeja=null/);
 const cierre=code.slice(code.indexOf('async function ukiCartaRemotasVerificarCierre('),code.indexOf('async function ukiCartaRemotasVerificarCierre(')+1500);
 assert.match(cierre,/const r=await fetch\(UKI_CARTA_REMOTAS_API/);
 assert.doesNotMatch(cierre,/actualizarBandeja|ukiCartaBandejaLeerV1/);
 assert.match(code,/\},30000\);/);
});
