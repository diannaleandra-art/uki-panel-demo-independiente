'use strict';
const {readFileSync}=require('node:fs'),{join}=require('node:path'),assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto'),vm=require('node:vm'),test=require('node:test');
const code=f=>readFileSync(join(__dirname,'../public/romo-panel-qa',f),'utf8');
const host='https://romos-sushi-panel.vercel.app',uki='https://diannaleandra-art.github.io';
const today='2026-11-29',old='2026-11-20';
const at=(d,time)=>Date.parse(d+'T'+time+':00-03:00');
const now=at(today,'15:15'),past=at(old,'11:54');
const row=(id,ts,extra={})=>({id,tipo:'pedido',estado:'entregar',folio:'2',ts,
 cliente:'Cliente de prueba',total:14400,modalidad:'Retiro',...extra});
function setup(){
 const els={},events={},doc={},sent=[],opened=[],modal=[];
 function n(tag='div'){
  const cls=new Set();
  return {tag,hidden:false,disabled:false,dataset:{},style:{},children:[],textContent:'',value:'',
   ev:{},isConnected:true,
   classList:{toggle:(k,on)=>on?cls.add(k):cls.delete(k),contains:k=>cls.has(k)},
   addEventListener(k,cb){this.ev[k]=cb},setAttribute(){},
   append(...items){for(const x of items)this.insertBefore(x,null)},
   insertBefore(x,anchor){const i=this.children.indexOf(anchor);this.children.splice(i<0?this.children.length:i,0,x);x.parent=this;},
   querySelectorAll(s){const key=s==='[data-ls-insertado]'?'lsInsertado':'lsRomoPedido';
    return this.children.filter(x=>x.dataset[key]);},
   remove(){this.parent.children.splice(this.parent.children.indexOf(this),1);}
  };
 }
 const el=id=>els[id]??=n();
 const list=el('lsPedidosUnicos');
 const romo=n('details');romo.dataset={lsRomoPedido:'1',lsTs:String(now-1000)};list.append(romo);
 const frame=el('laSerenaUkiFrame');frame.contentWindow={postMessage(data,origin){sent.push({data,origin});}};
 let config={dia:today,hoy:true,filtro:'todos',buscar:''},active=true;
 const ctx={window:{RomoBandejaLaSerena:{visible:()=>active,consulta:()=>config,
   leer:async()=>({state:'ok',cartasOk:true,rows:[]}),abrir:async(...args)=>(opened.push(args),true)},
   LaSerenaUkiVista:{preparar:()=>true,mostrar:x=>(modal.push(x),true)},
   addEventListener:(event,fn)=>events[event]=fn},
  document:{getElementById:el,createElement:n,addEventListener:(event,fn)=>doc[event]=fn},
  location:{origin:host},crypto:{randomUUID},setTimeout:()=>1,clearTimeout(){},setInterval(){}};
 vm.createContext(ctx);
 for(const f of ['la-serena-pedidos-datos.js','la-serena-pedidos-tarjetas.js'])vm.runInContext(code(f),ctx);
 return {el,list,romo,sent,opened,modal,events,doc,
  set(c){config={...config,...c};events['ls-romo-vista']();},
  responder(rows,origin=uki){
   const read=sent.findLast(m=>m.data.type==='ls-v3:leer');
   events.message({origin,source:frame.contentWindow,
    data:{type:'ls-v3:estado',request:read.data.request,state:'ok',rows,cartasOk:true}});
  }};
}
test('Las fichas Uki se intercalan con las nativas de Romo, sin la segunda lista',()=>{
 const c=setup();
 assert.equal(c.sent[0].data.dia,today);
 assert.equal(c.el('laSerenaUkiAbrir').hidden,true);
 c.responder([row('2',now),row('3',past)],'https://ajeno.test');
 assert.equal(c.list.children.length,1);
 c.responder([row('2',now),row('3',past)]);
 assert.equal(c.list.children.length,2);
 const [ficha,original]=c.list.children;
 assert.equal(original,c.romo);
 assert.equal(ficha.children[0].textContent,'Uki La Serena');
 assert.match(ficha.children[1].children[0].children[0].textContent,/Cliente de prueba/);
 assert.match(ficha.children[1].children[1].children[1].textContent,/por entregar/);
 ficha.children[2].ev.click();
 assert.equal(c.modal[0],true);
 assert.equal(c.sent.at(-1).data.id,'2');
 assert.equal(c.sent.at(-1).data.type,'ls-v2:revisar');
 assert.match(code('index.html'),/id="lsPedidosUnicos"/);
 assert.doesNotMatch(code('index.html'),/id="lsBandejaFilas"/);
});
test('Pedidos antiguos se ven solo al elegir su fecha y el filtro por marca no cambia los originales',()=>{
 const c=setup();
 c.responder([row('2',now),row('3',past)]);
 c.doc.change({target:{id:'lsMarcaPedido',value:'uki'}});
 assert.equal(c.romo.classList.contains('ls-oculto'),true);
 c.set({dia:old,hoy:false});
 assert.equal(c.sent.at(-1).data.dia,old);
 c.responder([row('2',now),row('3',past)]);
 assert.equal(c.list.children.filter(x=>x.dataset.lsInsertado).length,1);
 assert.equal(c.list.children.at(-1).dataset.lsTs,past);
});
