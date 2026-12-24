import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {huellaOperativa} from '../firebase/uki-sushi-autoguardado.js';
const html=fs.readFileSync(new URL('../firebase/uki-sushi-local.html',import.meta.url),'utf8');
const source=html.slice(html.indexOf('let mpRecuperacionLimpiaEnCurso='),html.indexOf('function vigilarRevisiones(sucursal)'));
const sample={suc:'Uki La Serena',pedidos:[{id:1,total:1000}],clientes:{},vista:'nuevo'};
function make({changed=false,consult=false,fail=false}={}){
 let local=structuredClone(sample),calls=[],reads=0,attempts=0;
 if(changed)local.pedidos[0].total=1500;
 const c={mpNativeEnabled:()=>true,mpNativeRunning:false,ocupado:false,recargaRemotaEnCurso:false,navigator:{onLine:true},auth:{currentUser:{uid:'test'}},ukiCierrePendiente:false,ukiRegistrandoIntentoCierre:false,
  window:{ukiPuedeRecibirMP:()=>true,ukiPuedeRecargarRemoto:()=>consult,ukiQAGet:()=>({suc:sample.suc,estado:local})},
  auto:{resumen:()=>({activo:true,bloqueado:true,estado:'conflicto',revision:41,sucursal:sample.suc}),baseConfirmada:()=>structuredClone(sample)},
  huellaOperativa,cloud:{inspeccionar:async()=>{reads++;if(fail&&reads===1)throw Error('sin red');return {revision:42,generacion:'a'.repeat(32)}}},mpConPlazo:p=>p,
  recargarRemotoLimpio:async(...x)=>{calls.push(x);attempts++},Date:{now:()=>100000+attempts*20000}};
 vm.createContext(c);vm.runInContext(source+'\nthis.retry=mpReintentarConflictoLimpio;',c);
 return {c,calls,reads:()=>reads};
}
test('reintenta revisión limpia desde formulario, solo cambios MP',async()=>{const e=make();await e.c.retry();assert.equal(e.calls.length,1);assert.equal(e.calls[0][5],true);assert.equal(e.calls[0][1],42)});
test('reintenta desde vista de consulta sin perder otros cambios confirmados',async()=>{const e=make({consult:true});await e.c.retry();assert.equal(e.calls[0][5],false)});
test('nunca sustituye edición local pendiente',async()=>{const e=make({changed:true});await e.c.retry();assert.equal(e.reads(),0);assert.equal(e.calls.length,0)});
test('red fallida no elimina barrera ni inventa una revisión',async()=>{const e=make({fail:true});await e.c.retry();assert.equal(e.calls.length,0);await e.c.retry();assert.equal(e.reads(),1)});
test('consultas durante commit: no sale del formulario ni habilita botones de cobro',()=>{const src=html.slice(html.indexOf('function mpNavegacionConsulta('),html.indexOf('const mpBorradorSeguro='));
 const c={S:{vista:'pedidos'},window:{ukiPuedeRecargarRemoto:()=>true}};vm.createContext(c);vm.runInContext(src,c);
 const click=k=>({target:{closest:()=>({dataset:{ukiNav:k}})}});
 assert.equal(c.mpNavegacionConsulta(click('inicio')),true);assert.equal(c.mpNavegacionConsulta(click('caja')),false);c.S.vista='nuevo';assert.equal(c.mpNavegacionConsulta(click('pedidos')),false);
});
