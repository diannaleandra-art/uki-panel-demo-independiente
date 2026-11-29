'use strict';
const {readFileSync}=require('node:fs');
const assert=require('node:assert/strict');
const {test}=require('node:test');
const vm=require('node:vm');
const read=f=>readFileSync(require('node:path').join(__dirname,'../firebase',f),'utf8');
const core=read('la-serena-pedidos-datos.js'),child=read('uki-la-serena-bandeja.js');
const ids=['00000000-0000-4000-8000-000000000071','00000000-0000-4000-8000-000000000072'];
const romo='https://romos-sushi-panel.vercel.app';
const suc='Uki La Serena';
const clone=x=>JSON.parse(JSON.stringify(x));
function init(){
 const events={},sent=[],calls=[],card={open:false,scrollIntoView(){calls.push('scroll')}};
 const S={suc,vista:'inicio',pedidos:[
  {id:5,suc,estado:'Pendiente',pagado:true,ts:Date.now()-1000,cartaSolicitudRemotaId:ids[1],cliente:'No compartir',total:6000},
  {id:8,suc:'Uki Regimiento Arica',estado:'Pendiente',pagado:true,ts:Date.now()-2000}]},D={};
 const parent={postMessage:(data,origin)=>sent.push({data:clone(data),origin})};
 const sandbox={S,D,window:{UkiContextoSerena:{enabled:true},parent,ukiCancelacionNubeLista:()=>true,
  addEventListener:(type,fn)=>events[type]=fn},document:{querySelector:s=>s==='[data-uki-pedido-id="5"]'?card:null},
  ukiCartaRemotas:{branch:'serena',used:true,busy:false,status:'lista'},
  ukiCartaRemotasActualizar:async(_,opts)=>calls.push(clone(opts)),
  ukiCartaRemotasSucursal:()=>ids.map(id=>({id,branch:'serena',estado:'pendiente',codigo_pedido:'71',telefono:'123'})),
  ukiCartaSolicitudYaRegistrada:()=>false,ukiBorradoresSucursal:()=>[],
  ukiWhatsAppSolicitudesSucursal:()=>[],fechaRegistroMs:p=>p.ts,fechaTurnoRegistro:()=>'',esDelPeriodo:()=>true,
  filtroCodigoCarta:'previo',filtroDiaPedidos:'',filtroCategoriaPedidos:'cancelados',pedidosArchivoDia:'',
  ukiSolicitudWhatsAppActiva:null,ukiBorradorActivo:null,modoNuevo:'',
  ukiBorradorTieneContenido:()=>false,nuevoDraft:()=>calls.push('nuevoDraft'),
  ir:v=>{S.vista=v;calls.push(v)},aviso:()=>calls.push('aviso'),
  ukiCartaRemotaAbrir:id=>{calls.push(id);S.vista='nuevo';D.cartaSolicitudRemotaId=id;}};
 vm.createContext(sandbox);vm.runInContext(core,sandbox);vm.runInContext(child,sandbox);
 return {S,D,sandbox,card,calls,sent,receive:(type,payload={},over={})=>events.message({source:parent,origin:romo,
  data:{type,request:'r1',...payload},...over})};
}
test('Uki devuelve el pedido original pagado y el pendiente sin duplicarlos ni compartir datos privados',async()=>{
 const c=init();
 await c.receive('ls-v2:leer',{}, {origin:'https://otro.test'});
 await c.receive('ls-v2:leer',{}, {source:{}});
 assert.equal(c.sent.length,0);
 await c.receive('ls-v2:leer');
 const o=c.sent[0];
 assert.equal(o.origin,romo);
 assert.deepEqual(o.data.rows.map(x=>[x.tipo,x.id,x.estado]),[['pedido','5','entregar'],['carta',ids[0],'confirmar']]);
 assert.doesNotMatch(JSON.stringify(o),/No compartir|6000|telefono|cliente/);
 assert.deepEqual(c.calls,[{soloLectura:true}]);
 c.sandbox.window.ukiCancelacionNubeLista=()=>false;
 await c.receive('ls-v2:leer');
 assert.equal(c.sent[1].data.state,'conectar');
 assert.equal(c.sent[1].data.rows,undefined);
});
test('El puente abre el pedido original y no cambia el pago, la entrega ni el turno',async()=>{
 const c=init(),original=clone(c.S.pedidos);
 await c.receive('ls-v2:entregar',{tipo:'pedido',id:'5'});
 assert.equal(c.sent.length,0);
 await c.receive('ls-v2:revisar',{tipo:'pedido',id:'8'});
 assert.equal(c.sent[0].data.ok,false);
 await c.receive('ls-v2:revisar',{tipo:'pedido',id:'5'});
 assert.equal(c.card.open,true);
 assert.deepEqual(c.S.pedidos,original);
 assert.equal(c.sent[1].data.ok,true);
 await c.receive('ls-v2:revisar',{tipo:'carta',id:ids[0]});
 await c.receive('ls-v2:nuevo');
 assert.equal(c.sent.at(-1).data.ok,false);
 assert.equal(c.D.cartaSolicitudRemotaId,ids[0]);
});
test('Los pedidos manuales nuevos solo navegan al formulario Uki sin registrar nada',async()=>{
 const c=init(),original=clone(c.S.pedidos);
 await c.receive('ls-v2:nuevo');
 assert.deepEqual(c.calls,['nuevoDraft','nuevo']);
 assert.equal(c.sent[0].data.ok,true);
 assert.deepEqual(c.S.pedidos,original);
});
test('Las tarjetas autorizadas comparten solo el resumen visible de Uki para la fecha elegida',async()=>{
 const c=init(),d=c.sandbox.window.LaSerenaPedidosDatos.fecha(Date.now());
 c.S.pedidos[0].modalidad='Retiro';
 c.S.pedidos[0].telefono='No compartir teléfono';
 c.S.pedidos[0].textoOriginal='No compartir el mensaje';
 c.S.pedidos.push({id:93,suc,estado:'Pendiente',pagado:true,ts:Date.parse('2026-11-12T18:00:00Z')});
 await c.receive('ls-v3:leer',{dia:d});
 const {data}=c.sent[0],r=data.rows[0];
 assert.equal(data.type,'ls-v3:estado');
 assert.equal(data.rows.length,1);
 assert.equal(r.id,'5');assert.equal(r.total,6000);assert.equal(r.modalidad,'Retiro');
 assert.equal(r.cliente,'No compartir');
 assert.equal(r.telefono,undefined);assert.equal(r.textoOriginal,undefined);
});
test('Las pestañas con la bandeja anterior siguen viendo y abriendo los pendientes de carta',async()=>{
 const c=init();
 await c.receive('ls-v1:leer');
 assert.equal(c.sent[0].data.type,'ls-v1:estado');
 assert.deepEqual(c.sent[0].data.rows.map(r=>r.id),[ids[0]]);
 await c.receive('ls-v1:revisar',{id:ids[0]});
 assert.equal(c.sent[1].data.type,'ls-v1:revisado');assert.equal(c.sent[1].data.ok,true);
});
test('La vista por fecha incluye el historial sin meter cierres de otra marca',()=>{
 const c=init();
 const crear=c.sandbox.window.LaSerenaPedidosDatos.crearFilas;
 const ahora=Date.parse('2026-11-29T19:00:00Z'),anterior=Date.parse('2026-11-28T20:15:00Z');
 const base={sucursal:suc,ahora,ms:x=>x.ts,pedidos:[
  {id:11,suc,estado:'Entregado',pagado:true,ts:anterior},
  {id:14,suc,estado:'Pendiente',pagado:false,ts:anterior},
  {id:15,suc:'Romo La Serena',estado:'Pendiente',pagado:false,ts:anterior},
  {id:16,suc,estado:'Cancelado',pagado:true,ts:ahora}]};
 assert.deepEqual(clone(crear(base)).map(x=>[x.id,x.estado]),[['14','cobrar'],['16','cancelado']]);
 assert.deepEqual(clone(crear({...base,dia:'2026-11-28'})).map(x=>[x.id,x.estado]),[['11','entregado'],['14','cobrar']]);
});
test('En el panel integrado la entrega exige confirmación y conserva pago y caja',async()=>{
 const html=read('uki-sushi-local.html');
 const handler=html.slice(html.indexOf('async function ukiMarcarPedidoEntregado('),html.indexOf('function ukiCoincideCategoriaPedido('));
 for(const escenario of ['cancelar','vigente','conflicto']){
  const original={id:5,suc,estado:'Pendiente',pagado:true,total:6000};
  const S={suc,pedidos:[original],cajasDiarias:{saldo:6000}};
  let listas=true,guarda=0;
  const scope={S,window:{UkiContextoSerena:{enabled:true},ukiCancelacionNubeLista:()=>listas,
   ukiConfirmarEntregaDesdeRomo:async()=>{if(escenario==='conflicto')listas=false;return escenario!=='cancelar';},
   confirm(){throw Error('Diálogo nativo de otro origen');}},
   aviso(){},ukiTimbreResponsableActual:()=> 'Equipo',guardarEnLocalStorage:()=>guarda++,render(){}};
  vm.createContext(scope);vm.runInContext(handler,scope);
  await scope.ukiMarcarPedidoEntregado(5);
  assert.equal(original.estado,escenario==='vigente'?'Entregado':'Pendiente');
  assert.equal(original.pagado,true);assert.equal(original.total,6000);assert.equal(S.cajasDiarias.saldo,6000);
  assert.equal(guarda,escenario==='vigente'?1:0);
 }
});
