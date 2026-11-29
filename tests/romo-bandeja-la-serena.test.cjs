'use strict';
const {readFileSync}=require('node:fs');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const test=require('node:test');
const vm=require('node:vm');
const sources={romo:readFileSync(require('node:path').join(__dirname,'../public/romo-panel-qa/la-serena-bandeja.js'),'utf8')};
const ids=['00000000-0000-4000-8000-000000000071','00000000-0000-4000-8000-000000000072'];
const romo='https://romos-sushi-panel.vercel.app',uki='https://diannaleandra-art.github.io';
const reply=()=>new Promise(resolve=>setImmediate(resolve));
function initParent(){
 const els={},events={},sent=[],opened=[],popups=[];
 const make=()=>({hidden:false,disabled:false,events:{},children:[],dataset:{},isConnected:true,
  addEventListener(k,fn){this.events[k]=fn;},setAttribute(){},append(...a){this.children.push(...a);},
  replaceChildren(...a){this.children=a;},focus(){},textContent:''});
 const el=id=>els[id]??=make();
 const host=el('laSerenaUkiFrame');
 host.contentWindow={postMessage:(data,origin)=>sent.push({data,origin})};
 const args={window:{RomoBandejaLaSerena:{visible:()=>true,leer:async()=>({state:'ok',rows:[{id:ids[1],folio:'72',ts:2000}]}),abrir:async id=>(opened.push(id),true)},
   LaSerenaUkiVista:{preparar:()=>true,mostrar:()=>{popups.push('Uki');return true;},aviso(){}},
   addEventListener:(type,func)=>events[type]=func},
  document:{getElementById:el,createElement:make,visibilityState:'visible'},location:{origin:romo},
  crypto:{randomUUID},setInterval(){},setTimeout(){return 1;},clearTimeout(){}};
 vm.runInNewContext(sources.romo,args);
 return {args,els,sent,opened,popups,message:(data,opts={})=>events.message({origin:uki,source:host.contentWindow,data,...opts})};
}
test('ambas marcas se ordenan juntas, el botón de cada fila dirige al formulario correcto',async()=>{
 const p=initParent();await reply();
 const q=p.sent.find(s=>s.data.type==='ls-v1:leer');
 assert.equal(q.origin,uki);
 const response={type:'ls-v1:estado',request:q.data.request,state:'ok',rows:[{id:ids[0],folio:'71',ts:1000}]};
 p.message(response,{source:{}});
 assert.equal(p.els.lsBandejaFilas.children.length,1);
 p.message(response);
 const rows=p.els.lsBandejaFilas.children;
 assert.equal(rows.length,2);
 assert.equal(rows[0].children[0].children[0].textContent,'Uki');
 assert.equal(rows[1].children[0].children[0].textContent,'Romo');
 rows[0].children[1].events.click();
 rows[1].children[1].events.click();
 await reply();
 assert.deepEqual(p.popups,['Uki']);
 assert.deepEqual(p.opened,[ids[1]]);
 assert.equal(p.sent.at(-1).data.id,ids[0]);
 assert.equal(p.sent.at(-1).data.type,'ls-v1:revisar');
});
