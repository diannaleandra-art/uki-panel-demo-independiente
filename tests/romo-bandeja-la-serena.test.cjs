'use strict';
const {readFileSync}=require('node:fs');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const test=require('node:test');
const vm=require('node:vm');
const read=f=>readFileSync(require('node:path').join(__dirname,'../public/romo-panel-qa',f),'utf8');
const romo='https://romos-sushi-panel.vercel.app',uki='https://diannaleandra-art.github.io';
const ids=['00000000-0000-4000-8000-000000000071','00000000-0000-4000-8000-000000000072'];
const row=(id,tipo,estado,ts)=>({id,tipo,estado,ts,folio:'15'});
const reply=()=>new Promise(resolve=>setImmediate(resolve));
function initParent(){
 const els={},events={},sent=[],opened=[],popups=[];
 const make=()=>({hidden:false,disabled:false,events:{},children:[],dataset:{},isConnected:true,value:'',
  addEventListener(k,fn){this.events[k]=fn;},setAttribute(){},append(...a){this.children.push(...a);},
  replaceChildren(...a){this.children=a;},focus(){},textContent:''});
 const el=id=>els[id]??=make();
 const host=el('laSerenaUkiFrame');
 host.contentWindow={postMessage:(data,origin)=>sent.push({data,origin})};
 const args={window:{RomoBandejaLaSerena:{visible:()=>true,
   leer:async()=>({state:'ok',cartasOk:true,rows:[row(ids[1],'carta','confirmar',2000),row('15','pedido','cobrar',5000)]}),
   abrir:async (...v)=>(opened.push(v),true),nuevo:()=>(opened.push('nuevo'),true)},
   LaSerenaUkiVista:{preparar:()=>true,mostrar:()=>{popups.push('Uki');return true;},aviso(){}},
   addEventListener:(type,func)=>events[type]=func},
  document:{getElementById:el,createElement:make,visibilityState:'visible'},location:{origin:romo},
  crypto:{randomUUID},setInterval(){},setTimeout(){return 1;},clearTimeout(){}};
 vm.createContext(args);vm.runInContext(read('la-serena-pedidos-datos.js'),args);vm.runInContext(read('la-serena-bandeja.js'),args);
 return {els,sent,opened,popups,message:(data,opts={})=>events.message({origin:uki,source:host.contentWindow,data,...opts})};
}
test('Ambas marcas muestran el mismo folio sin mezclar pagos, y los botones abren cada origen',async()=>{
 const p=initParent();await reply();
 const q=p.sent.find(s=>s.data.type==='ls-v2:leer');
 assert.equal(q.origin,uki);
 const response={type:'ls-v2:estado',request:q.data.request,state:'ok',cartasOk:true,
  rows:[row(ids[0],'carta','confirmar',1000),row('15','pedido','entregar',4000)]};
 p.message(response,{source:{}});
 assert.equal(p.els.lsBandejaFilas.children.length,2);
 p.message(response);
 const rows=p.els.lsBandejaFilas.children;
 assert.equal(rows.length,4);
 assert.deepEqual(rows.map(x=>x.children[0].children[0].textContent),
  ['Uki La Serena','Romo La Serena','Romo La Serena','Uki La Serena']);
 assert.equal(rows[3].children[0].children[2].textContent,'Pagado · por entregar');
 rows[3].children[1].events.click();rows[2].children[1].events.click();await reply();
 assert.deepEqual(p.opened,[['15','pedido']]);
 assert.equal(p.sent.at(-1).data.id,'15');assert.equal(p.sent.at(-1).data.tipo,'pedido');
 p.els.lsBandejaMarca.value='uki';p.els.lsBandejaMarca.events.change();
 assert.equal(p.els.lsBandejaFilas.children.length,2);
 p.els.lsBandejaNuevoRomo.events.click();p.els.lsBandejaNuevoUki.events.click();
 assert.equal(p.opened.at(-1),'nuevo');
 assert.equal(p.sent.at(-1).data.type,'ls-v2:nuevo');
});
test('Una respuesta de una fecha anterior no reemplaza los pedidos del día elegido',async()=>{
 const p=initParent();await reply();
 const primero=p.sent[0].data.request;
 p.els.lsBandejaFecha.value='2026-11-28';p.els.lsBandejaFecha.events.change();
 const segundo=p.sent.at(-1).data;
 assert.equal(segundo.dia,'2026-11-28');
 p.message({type:'ls-v2:estado',request:primero,state:'ok',cartasOk:true,rows:[row(ids[0],'carta','confirmar',1000)]});
 await reply();
 assert.equal(p.els.lsBandejaFilas.children.filter(x=>x.children[0]?.children[0]?.textContent==='Uki La Serena').length,0);
});
