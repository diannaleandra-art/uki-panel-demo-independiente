import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const codigo=readFileSync(new URL('../public/romo-firebase/cierre-compartido.mjs',import.meta.url),'utf8').replace(/^import .*;$/gm,'');
const O_UKI='https://diannaleandra-art.github.io',id='00000000-0000-4000-8000-000000000002',canal='00000000-0000-4000-8000-000000000003';
function escenario({rol='duena',observaciones='',contado=2000}={}){
 const elems=new Map(),elemento=()=>({events:{},dataset:{},style:{},children:[],classList:{add(){}},focus(){},append(){},
  replaceChildren(...v){this.children=v;},addEventListener(t,f){this.events[t]=f;}});
 const $=k=>{if(!elems.has(k))elems.set(k,elemento());return elems.get(k);};
 const msgs=[],cerrados=[],parent={postMessage:(data,origin)=>msgs.push({data,origin})};
 const window={parent,addEventListener:(tipo,f)=>window[tipo]=f};
 let entrar;
 const turno={marca:'romo',local:'serena',estado:'abierto',id,version:7,fecha:'2026-12-03',base:0,ajustes:0,emitidos:2,porCobrar:1,porEntregar:0,totales:{Efectivo:2000},
  repartoPlan:{responsable:'Encargada',observaciones}};
 runInNewContext(codigo,{URLSearchParams,location:{origin:'https://romos-sushi-panel.vercel.app',search:'?vista=confirmar'},
  window,document:{getElementById:$,documentElement:elemento(),createElement:elemento},initializeApp(){},getAuth(){},getFirestore(){},doc:(_,p)=>p,
  getDocFromServer:async path=>({exists:()=>true,data:()=>path.endsWith('/personal/d')?{activo:true,rol}:path.endsWith('/turnos/actual')?turno:{}}),
  onAuthStateChanged:(_,fn)=>{entrar=()=>fn({uid:'d'});},MEDIOS:['Efectivo'],saldoMedioRomo:(v,k)=>v[k],
  totalesMediosRomoValidos:()=>true,totalesComplementosRomo:()=>({}),totalesMovimientosRomo:()=>({}),extrasMovimientosRomo:()=>({apps:{},chicaInicial:null}),
  crearOperacionRomo:()=>({cerrar:async data=>{cerrados.push(data);return {cierre:{...turno,estado:'cerrado'},acumulacion:'acreditado'};}}),estadoAbonoRomo:()=> 'acreditable',
  ACUM_CUENTA:'acumulado/cuenta',crypto:{randomUUID:()=>id},setTimeout,clearTimeout});
 const recibir=(d,origin=O_UKI,source=parent)=>window.message({origin,source,data:{storeId:'romo:serena',canal,...d}});
 const preparar=(origin=O_UKI,source=parent)=>recibir({type:'romo-cierre-preparado',turnoId:id,version:7,contado},origin,source);
 return {$,msgs,cerrados,recibir,preparar,entrar};
}
test('revisión integrada no repite el conteo y espera casilla, botón y verificación nueva antes de cerrar',async()=>{
 const s=escenario();
 assert.equal(s.msgs[0].data.type,'romo-confirmacion-lista');
 s.preparar('https://example.test');s.preparar(O_UKI,{});
 await s.entrar();
 assert.equal(s.$('confirmacion').hidden,true);
 s.preparar();
 assert.equal(s.$('borrador').hidden,true);assert.equal(s.$('confirmacion').hidden,false);
 assert.equal(s.$('contado').value,'2000');
 await s.$('confirmar').events.click();
 assert.equal(s.cerrados.length,0);
 s.$('confirmo-romocierre').checked=true;
 const p=s.$('confirmar').events.click();
 assert.equal(s.msgs.at(-1).data.type,'romo-verificar-cierre');assert.equal(s.cerrados.length,0);
 s.recibir({type:'romo-cierre-verificado',intento:id,error:'Hay solicitudes pendientes de Romo.'});await p;
 assert.equal(s.cerrados.length,0);
 const p2=s.$('confirmar').events.click();
 s.recibir({type:'romo-cierre-verificado',intento:id,error:''});await p2;
 assert.equal(s.cerrados.length,1);assert.equal(s.cerrados[0].contado,2000);
 assert.equal(s.msgs.at(-1).data.type,'romo-caja-cerrada');assert.equal(s.msgs.at(-1).data.turnoId,id);
});
test('sin cuenta de dueña o sin motivo del descuadre no se habilita la confirmación',async()=>{
 const ocupacion=escenario({rol:'personal'});ocupacion.preparar();await ocupacion.entrar();
 assert.equal(ocupacion.$('confirmacion').hidden,true);assert.equal(ocupacion.cerrados.length,0);
 const descuadre=escenario({contado:0});descuadre.preparar();await descuadre.entrar();
 assert.equal(descuadre.$('confirmacion').hidden,true);assert.match(descuadre.$('estado').textContent,/motivo de la diferencia/);
});
