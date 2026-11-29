'use strict';
const {readFileSync}=require('node:fs');
const vm=require('node:vm');
const assert=require('node:assert/strict');
const test=require('node:test');
const romo=readFileSync(require('node:path').join(__dirname,'../public/romo-panel-qa/la-serena-contexto.js'),'utf8');
const html=readFileSync(require('node:path').join(__dirname,'../public/romo-panel-qa/index.html'),'utf8');
const romoOrigin='https://romos-sushi-panel.vercel.app';
test('Romo alterna el modo sin recargar sus ventas y no acepta mensajes de otros marcos',()=>{
 const els={},events={};let loads=0;
 const el=id=>els[id]??={hidden:true,open:false,events:{},contentWindow:{},
  addEventListener(name,fn){this.events[name]=fn;},focus(){this.focused=true;},
  showModal(){this.open=true;},close(){this.open=false;this.events.close?.();},
  set src(u){this.url=u;loads++;}
 };
 vm.runInNewContext(romo,{URL,location:{origin:romoOrigin},document:{getElementById:id=>id==='lsActualizarPedidos'?(els[id]||null):el(id)},
  window:{addEventListener:(n,f)=>events[n]=f},setTimeout:()=>10,clearTimeout:()=>{}});
 const open=el('laSerenaUkiAbrir'),frame=el('laSerenaUkiFrame'),dlg=el('laSerenaUkiVista');
 const status=el('laSerenaUkiEstado'),close=el('laSerenaUkiVolver');
 assert.equal(open.hidden,false);
 open.events.click();
 assert.equal(dlg.open,true);
 const u=new URL(frame.url);
 assert.equal(u.origin,'https://diannaleandra-art.github.io');
 assert.equal(u.searchParams.get('sucursal'),'la-serena');
 assert.equal(u.searchParams.get('modo'),'romo-la-serena');
 assert.equal(u.searchParams.get('v'),'20261129-tarjetas5');
 assert.match(html,/\.\/la-serena-contexto\.js\?v=20261129-tarjetas5/);
 const fallback=new URL(el('laSerenaUkiAlternativa').href);
 assert.equal(fallback.searchParams.get('v'),null,'El acceso habitual de Uki no cambia');
 const m={origin:u.origin,source:frame.contentWindow,data:{type:'uki-serena-vista',estado:'lista'}};
 events.message({...m,source:{}});
 assert.equal(status.hidden,false);
 events.message(m);
 assert.equal(status.hidden,true);
 close.events.click();
 assert.equal(dlg.open,false);assert.equal(open.focused,true);
 open.events.click();
 assert.equal(loads,1,'El borrador de Uki se conserva mientras se cambia de vista');
 const actualizar=el('lsActualizarPedidos');
 close.events.click();
 assert.equal(actualizar.focused,true);
});
