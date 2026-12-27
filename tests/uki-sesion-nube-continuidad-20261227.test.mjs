import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const html=fs.readFileSync('firebase/uki-sushi-local.html','utf8');
const chunk=(a,b)=>{const i=html.indexOf(a),j=html.indexOf(b,i+a.length);assert.ok(i>=0&&j>i,a);return html.slice(i,j)};
function uiFixture(suc){
 const nodes=new Map(),classes=new Map();
 const el=id=>{if(!nodes.has(id))nodes.set(id,{value:'',textContent:'',hidden:false,setAttribute(){}});return nodes.get(id)};
 el('ukiCloudPass').value='clave-ficticia-para-prueba';
 el('ukiNubeEstado').textContent='Atención: no se pudo conectar anteriormente';
 el('ukiLimpiezaPruebasReg').hidden=true;
 const state={activo:true,sucursal:suc,bloqueado:false,estado:'sincronizado',recuperable:false};
 const c=vm.createContext({el,auto:{resumen:()=>state},window:{ukiQAGet:()=>({suc}),ukiEnLiquidacion:()=>false},auth:{currentUser:{uid:'trabajador-ficticio'}},sucursalCargada:suc,revision:9,recargaRemotaEnCurso:false,nubeConfigAbiertaPorUsuario:false,ukiMostrarRespaldoAntesDeNube(){},document:{body:{classList:{toggle:(k,v)=>classes.set(k,v)}}}});
 vm.runInContext(chunk('function actualizarPresentacionNube(){','el("ukiMostrarConfig").addEventListener'),c);
 return {el,c,state,classes,update:()=>c.actualizarPresentacionNube()};
}
for(const suc of ['Uki Regimiento Arica','Uki La Serena']){
 test(suc+' mantiene clave y configuración oculta al perder conexión temporalmente',()=>{
  const x=uiFixture(suc);x.update();assert.equal(x.el('ukiNubeSeccion').hidden,true);
  Object.assign(x.state,{bloqueado:true,estado:'error',recuperable:true});x.update();
  assert.equal(x.el('ukiNubeSeccion').hidden,true);assert.equal(x.el('ukiRevisarConflictoPanel').hidden,false);
  assert.equal(x.el('ukiRevisarConflicto').textContent,'Reintentar conexión');assert.equal(x.classes.get('uki-nube-reconectando'),true);
  assert.equal(x.el('ukiCloudPass').value,'clave-ficticia-para-prueba');
  Object.assign(x.state,{bloqueado:false,estado:'sincronizado',recuperable:false});x.update();
  assert.equal(x.el('ukiNubeSeccion').hidden,true);assert.equal(x.el('ukiRevisarConflictoPanel').hidden,true);
 });
 test(suc+' conflicto real conserva pantalla y permite revisión explícita; pérdida real de credenciales solicita acceso',()=>{
  const x=uiFixture(suc);Object.assign(x.state,{bloqueado:true,estado:'conflicto'});x.update();
  assert.equal(x.el('ukiNubeSeccion').hidden,true);assert.equal(x.el('ukiRevisarConflictoPanel').hidden,false);
  assert.equal(x.classes.get('uki-nube-reconectando'),false);
  x.c.nubeConfigAbiertaPorUsuario=true;x.update();assert.equal(x.el('ukiNubeSeccion').hidden,false);
  x.c.nubeConfigAbiertaPorUsuario=false;x.c.auth.currentUser=null;x.update();assert.equal(x.el('ukiNubeSeccion').hidden,false);
 });
}
test('mismo UID no desactiva autoguardado, una identidad distinta sí',()=>{
 let callback,desactivado=0,retomado=0;
 const c=vm.createContext({auth:{},onAuthStateChanged:(_,fn)=>{callback=fn},revision:12,sucursalCargada:'Uki La Serena',auto:{desactivar(){desactivado++}},dejarDeVigilar(){},el:()=>({checked:true}),msg(){},actualizarBloqueo(){},retomarCajaTrasConexion:async()=>{retomado++}});
 vm.runInContext(chunk('let ukiUltimoUidNube;','el("ukiLoginQA").addEventListener'),c);
 callback({uid:'a'});c.revision=15;c.sucursalCargada='Uki La Serena';
 callback({uid:'a'});assert.equal(desactivado,1);assert.equal(c.revision,15);assert.equal(retomado,1);
 callback({uid:'b'});assert.equal(desactivado,2);assert.equal(c.revision,null);
});
test('retomar caja desde primer plano no depende de Mercado Pago',async()=>{
 let tarea,retomado=0,mp=0;
 const c=vm.createContext({mpVigenciaConexion(){},mpResumeTimer:null,clearTimeout(){},setTimeout(fn){tarea=fn;return 1},navigator:{onLine:true},mpNativeEnabled:()=>false,window:{ukiProcesarMPNative(){mp++}},retomarCajaTrasConexion:async()=>{retomado++}});
 vm.runInContext(chunk('function mpRetomarRecepcion(){','setInterval(()=>{if(mpNativeEnabled())'),c);
 c.mpRetomarRecepcion();await tarea();assert.equal(retomado,1);assert.equal(mp,0);
});
test('el bloqueo financiero no queda eliminado por el cambio visual',()=>{
 assert.match(html,/uki-operativo-bloqueado.*Espera la sincronización para guardar/);
 assert.match(html,/estado\.actualRespaldado===true&&estado\.estado==="sincronizado"/);
 const main=[...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)].map(x=>x[1]).find(x=>x.includes('function vNuevo(){'));
 assert.doesNotThrow(()=>new vm.Script(main));
});
