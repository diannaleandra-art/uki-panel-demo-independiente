import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {crearAutoGuardadoOperativo,huellaOperativa} from '../firebase/uki-sushi-autoguardado.js';
const html=fs.readFileSync('firebase/uki-sushi-local.html','utf8');
const codigo=html.slice(html.indexOf('function ukiEdicionCompatible('),html.indexOf('let mpRecuperacionLimpiaEnCurso='));
for(const suc of ['Uki Regimiento Arica','Uki La Serena']){
 for(const caso of ['otro','mismo','pago del mismo','cierre','local','nueva revision']){
 test(suc+' editando con cambio '+caso,async()=>{
 const estado={suc,nextId:3,pedidos:[{suc,id:1},{suc,id:2}],cierres:[]};
 const remoto=structuredClone(estado),d={editando:1,cliente:'borrador'};
 remoto.pedidos[caso.includes('mismo')?0:1].listo=true;
 if(caso==='cierre')remoto.cierres.push(1);
 let aplicado=0,revision=5,reintento;
 const window={ukiQAGet:()=>({suc,estado}),ukiPuedeRecibirMP:()=>true,ukiPuedeRecargarRemoto:()=>false,ukiAplicarRemotoLimpio:async(data,ok)=>{assert.ok(ok());aplicado++;return true}};
 const c=vm.createContext({window,mpSoloCambiosRecepcion:()=>caso==='pago del mismo',D:d,S:{vista:'nuevo'},huellaOperativa,ukiGuardadoSolicitudEnCurso:false,ukiCartaReservaEnCurso:false,ukiCartaRemotaActiva:false,ukiSolicitudWhatsAppActiva:false,recargaRemotaEnCurso:false,ocupado:false,auth:{currentUser:{uid:'a'}},auto:{resumen:()=>({activo:true,bloqueado:true,estado:'conflicto',revision,sucursal:suc}),activar:({rev})=>revision=rev},document:{body:{classList:{add(){},remove(){}}}},actualizarPresentacionNube(){},actualizarBloqueo(){},el:()=>({}),mpConPlazo:p=>p,cloud:{cargar:async()=>{if(caso==='local')estado.pedidos[0].pagado=true;return {estado:remoto,revision:reintento?7:6}}},claveNube(){},db:{},doc(){},getDocFromServer:async()=>({exists:()=>true,data:()=>({rev:caso==='nueva revision'?7:6})}),setTimeout:fn=>reintento=fn,msg(){},revision,sucursalCargada:suc,vigilarRevisiones(){},ukiMesaBranch:()=>suc,mpRefrescoPendiente:new Set(),mpAvisosPendientes:new Set(),mpPresentarNuevos(){},mpRefrescarSiSeguro(){}});
 vm.runInContext(codigo,c);
 await c.recargarRemotoLimpio(suc,6,5,'a',huellaOperativa(estado),true);
 if(caso==='nueva revision'){assert.equal(aplicado,0);reintento();await new Promise(r=>setImmediate(r));}
 assert.equal(aplicado,['otro','nueva revision'].includes(caso)?1:0);
 assert.equal(revision,caso==='nueva revision'?7:caso==='otro'?6:5);
 assert.equal(d.cliente,'borrador');
 });
 }
}

test('buscar durante la sincronización conserva texto, fecha y cursor',()=>{
 const campos=()=>({codigoFiltro:{focus(){this.activo=true},setSelectionRange(a,b){this.seleccion=[a,b]}},diaPedidoFiltro:{}});
 let dom=campos();
 Object.assign(dom.codigoFiltro,{value:'Ana 3456',selectionStart:4,selectionEnd:5});
 dom.diaPedidoFiltro.value='2027-01-02';
 const c={window:{},document:{activeElement:dom.codigoFiltro},S:{vista:'pedidos'},$:id=>dom[id],render(){dom=campos()}};
 vm.runInNewContext(html.slice(html.indexOf('window.ukiRenderRemotoLimpio='),html.indexOf('window.ukiQASet=')),c);
 c.window.ukiRenderRemotoLimpio();
 assert.equal(dom.codigoFiltro.value,'Ana 3456');
 assert.equal(dom.codigoFiltro.activo,true);
 assert.deepEqual(dom.codigoFiltro.seleccion,[4,5]);
 assert.equal(dom.diaPedidoFiltro.value,'2027-01-02');
});
for(const suc of ['Uki Regimiento Arica','Uki La Serena']){
 test(suc+' dos sesiones con revisión compartida impiden sobrescribir o cobrar dos veces',async()=>{
  let revision=8,nube={suc,nextId:3,pedidos:[{suc,id:1},{suc,id:2}],cierres:[]};
  function sesion(){
   const estado=structuredClone(nube);
   const auto=crearAutoGuardadoOperativo({getEstado:()=>estado,avisar(){},guardar:async({revisionEsperada,estado})=>{
    assert.equal(revisionEsperada,revision);
    nube=structuredClone(estado);return {revision:++revision};
   }});
   auto.activar({suc,rev:revision,estadoBase:estado});
   return {estado,auto};
  }
  const a=sesion(),b=sesion();
  a.estado.pedidos[0].pagado=true;
  await a.auto.enviar();
  b.auto.revisionRemota(revision);
  b.estado.pedidos[0].medio='Transferencia';
  await b.auto.enviar();
  assert.equal(b.auto.resumen().bloqueado,true);
  assert.equal(revision,9);assert.equal(nube.pedidos[0].pagado,true);
  assert.equal(nube.pedidos[0].medio,undefined);
  assert.equal(nube.pedidos.length,2);
 });
}
