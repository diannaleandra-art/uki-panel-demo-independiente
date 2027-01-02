import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {huellaOperativa} from '../firebase/uki-sushi-autoguardado.js';
const html=fs.readFileSync('firebase/uki-sushi-local.html','utf8');
const codigo=html.slice(html.indexOf('function ukiEdicionCompatible('),html.indexOf('let mpRecuperacionLimpiaEnCurso='));
for(const suc of ['Uki Regimiento Arica','Uki La Serena']){
 for(const caso of ['otro','mismo','cierre','local','nueva revision']){
 test(suc+' editando con cambio '+caso,async()=>{
 const estado={suc,nextId:3,pedidos:[{suc,id:1},{suc,id:2}],cierres:[]};
 const remoto=structuredClone(estado),d={editando:1,cliente:'borrador'};
 remoto.pedidos[caso==='mismo'?0:1].listo=true;
 if(caso==='cierre')remoto.cierres.push(1);
 let aplicado=0,revision=5,reintento;
 const window={ukiQAGet:()=>({suc,estado}),ukiPuedeRecibirMP:()=>true,ukiPuedeRecargarRemoto:()=>false,ukiAplicarRemotoLimpio:async(data,ok)=>{assert.ok(ok());aplicado++;return true}};
 const c=vm.createContext({window,mpSoloCambiosRecepcion:()=>false,D:d,S:{vista:'nuevo'},huellaOperativa,ukiGuardadoSolicitudEnCurso:false,ukiCartaReservaEnCurso:false,ukiCartaRemotaActiva:false,ukiSolicitudWhatsAppActiva:false,recargaRemotaEnCurso:false,ocupado:false,auth:{currentUser:{uid:'a'}},auto:{resumen:()=>({activo:true,bloqueado:true,estado:'conflicto',revision,sucursal:suc}),activar:({rev})=>revision=rev},document:{body:{classList:{add(){},remove(){}}}},actualizarPresentacionNube(){},actualizarBloqueo(){},el:()=>({}),mpConPlazo:p=>p,cloud:{cargar:async()=>{if(caso==='local')estado.pedidos[0].pagado=true;return {estado:remoto,revision:reintento?7:6}}},claveNube(){},db:{},doc(){},getDocFromServer:async()=>({exists:()=>true,data:()=>({rev:caso==='nueva revision'?7:6})}),setTimeout:fn=>reintento=fn,msg(){},revision,sucursalCargada:suc,vigilarRevisiones(){},ukiMesaBranch:()=>suc,mpRefrescoPendiente:new Set(),mpAvisosPendientes:new Set(),mpPresentarNuevos(){},mpRefrescarSiSeguro(){}});
 vm.runInContext(codigo,c);
 await c.recargarRemotoLimpio(suc,6,5,'a',huellaOperativa(estado),true);
 if(caso==='nueva revision'){assert.equal(aplicado,0);reintento();await new Promise(r=>setImmediate(r));}
 assert.equal(aplicado,['otro','nueva revision'].includes(caso)?1:0);
 assert.equal(revision,caso==='nueva revision'?7:caso==='otro'?6:5);
 assert.equal(d.cliente,'borrador');
 });
 }
}
