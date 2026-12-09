import test from 'node:test';
import assert from 'node:assert/strict';
import {idCierre,confirmarCierre,validarBandejaCierre,esConflictoCierre} from '../firebase/uki-cierre-nube-v1.mjs';

for(const suc of ['Uki Regimiento Arica','Uki La Serena']){
 const id=idCierre(suc,'2026-12-09',10);
 const cierre={operacionCierreId:id,fechaMs:50,venta:12500,...(suc==='Uki La Serena'?{ventasPorMarca:{uki:7000,romo:5500}}:{})};
 const intento={id,fechaMs:50,revision:1,propuesta:{suc,cierres:[cierre]}};
 test(suc+' lee el cierre confirmado después de una respuesta perdida sin insertar otro',async()=>{
  let publicaciones=0,remoto={revision:1,estado:{suc,cierres:[]}};
  const args={intento,leer:async()=>remoto,vigente:()=>true,revisar:async()=>{},guardar:async(revision,estado)=>{
   assert.equal(revision,1);publicaciones++;remoto={revision:2,estado};throw Error('Confirmación perdida por corte de red');
  }};
  await assert.rejects(confirmarCierre(args),/Confirmación perdida/);
  assert.equal((await confirmarCierre(args)).cierre.venta,12500);
  assert.equal(remoto.estado.cierres.length,1);
  assert.equal(publicaciones,1);
 });
 test(suc+' no sobrescribe una caja que otro equipo cambió',async()=>{
  let publicadas=0;
  await assert.rejects(confirmarCierre({intento,leer:async()=>({revision:2,estado:{suc,cierres:[]}}),
   vigente:()=>true,revisar:async()=>{},guardar:async()=>{publicadas++;}}),esConflictoCierre);
  assert.equal(publicadas,0);
 });
 test(suc+' reconoce el cierre del mismo turno confirmado en otro dispositivo',async()=>{
  const r=await confirmarCierre({intento,leer:async()=>({revision:2,estado:{suc,cierres:[{...cierre,fechaMs:52}]}}),
   vigente:()=>true,revisar:async()=>{},guardar:async()=>assert.fail('duplicado')});
  assert.equal(r.otroEquipo,true);
 });
}
test('Un turno nuevo tiene otro identificador y ninguna sucursal comparte identificadores',()=>{
 assert.notEqual(idCierre('A','2026-12-09',10),idCierre('B','2026-12-09',10));
 assert.notEqual(idCierre('A','2026-12-09',10),idCierre('A','2026-12-09',50));
});
test('No cierra en segundo plano si aparecieron nuevas solicitudes sin resolver',()=>{
 assert.doesNotThrow(()=>validarBandejaCierre([],[]));
 assert.throws(()=>validarBandejaCierre([{id:'nuevo'}],[]),esConflictoCierre);
 assert.doesNotThrow(()=>validarBandejaCierre([{id:'anterior',pedidoRespaldado:{pedidoId:5,estado:'Aceptado'}}],
  [{solicitudId:'anterior',pedidoId:5,estado:'Aceptado'}]));
});
