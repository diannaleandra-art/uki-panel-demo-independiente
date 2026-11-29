'use strict';
const {readFileSync}=require('node:fs');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const test=require('node:test');
const vm=require('node:vm');
const sources={uki:readFileSync(require('node:path').join(__dirname,'../firebase/uki-la-serena-bandeja.js'),'utf8')};
const ids=['00000000-0000-4000-8000-000000000071','00000000-0000-4000-8000-000000000072'];
const romo='https://romos-sushi-panel.vercel.app',uki='https://diannaleandra-art.github.io';
const reply=()=>new Promise(resolve=>setImmediate(resolve));
function initChild(){
 const events={},sent=[],opened=[];
 const branch='Uki La Serena',S={suc:branch,vista:'pedidos'},D={};
 const parent={postMessage:(data,origin)=>sent.push({data,origin})};
 const args={S,D,ukiCartaRemotas:{branch:'serena',used:true,busy:false,status:'lista'},window:{
  UkiContextoSerena:{enabled:true},parent,ukiCancelacionNubeLista:()=>true,
  addEventListener:(type,fn)=>events[type]=fn
 },ukiCartaRemotasActualizar:async()=>{},ukiCartaRemotasSucursal:()=>[
  {id:ids[0],branch:'serena',estado:'pendiente',codigo_pedido:'71',cliente:'Cliente QA',telefono:'123'},
  {id:ids[1],branch:'arica',estado:'pendiente',codigo_pedido:'72'}
 ],ukiCartaSolicitudYaRegistrada:()=>false,
 ukiCartaRemotaAbrir:id=>{opened.push(id);S.vista='nuevo';D.cartaSolicitudRemotaId=id;},aviso:()=>{}};
 vm.runInNewContext(sources.uki,args);
 return {args,opened,sent,receive:async(type,opts={})=>events.message({source:parent,origin:romo,data:{type,request:'r1',id:ids[0]},...opts})};
}
test('Uki publica solo sus solicitudes de La Serena y no comparte datos personales',async()=>{
 const c=initChild();
 await c.receive('ls-v1:leer',{origin:'https://externo.test'});
 assert.equal(c.sent.length,0);
 await c.receive('ls-v1:leer');
 assert.equal(c.sent[0].origin,romo);
 assert.equal(c.sent[0].data.rows[0].id,ids[0]);
 assert.deepEqual(Object.keys(c.sent[0].data.rows[0]).sort(),['folio','id','reservado','ts']);
 assert.equal(c.sent[0].data.rows.length,1);
 c.args.window.ukiCancelacionNubeLista=()=>false;
 await c.receive('ls-v1:leer');
 assert.equal(c.sent[1].data.state,'conectar');
 assert.equal(c.sent[1].data.rows,undefined);
});
test('la solicitud de Uki abre el formulario de Uki y el puente no acepta pedidos por sí mismo',async()=>{
 const c=initChild();
 await c.receive('ls-v1:aceptar');
 assert.deepEqual(c.opened,[]);
 await c.receive('ls-v1:revisar');
 assert.deepEqual(c.opened,[ids[0]]);
 assert.equal(c.sent[0].data.ok,true);
 c.args.D.editando=123;
 await c.receive('ls-v1:revisar');
 assert.deepEqual(c.opened,[ids[0]]);
 assert.equal(c.sent[1].data.ok,false);
});
