'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const src=readFileSync(require('node:path').join(__dirname,'../firebase/uki-carta-remotas-panel.js'),'utf8');
const a=src.indexOf('function ukiCartaReservaVencidaQA(r){');
const b=src.indexOf('// Consulta el permiso usando la MISMA sesión autenticada del personal de Pedidos.',a);
assert.ok(a>0&&b>a);
const expired=new Function('setInterval','ukiCartaReservaAhoraQA',src.slice(a,b)+';return ukiCartaReservaVencidaQA;')(()=>{},Date.now);
test('el botón solo corresponde a solicitudes pendientes reservadas y vencidas',()=>{
 const now=Date.now();
 const old=new Date(now-60*1000).toISOString();
 const future=new Date(now+60*1000).toISOString();
 assert.equal(expired({estado:'pendiente',en_reserva:true,reserva_hasta:old}),true);
 assert.equal(expired({estado:'pendiente',en_reserva:true,reserva_hasta:future}),false);
 assert.equal(expired({estado:'aceptada',en_reserva:true,reserva_hasta:old}),false);
 assert.equal(expired({estado:'pendiente',en_reserva:false,reserva_hasta:old}),false);
 assert.equal(expired({estado:'pendiente',en_reserva:true,reserva_hasta:null}),false);
});
test('solo se muestra Recuperar cuando el servidor habilita el acceso del panel normal',()=>{
 assert.match(src,/ukiCartaReservaVencidaQA\(r\)&&ukiCartaRecuperacionPuedeQA/);
 assert.match(src,/try\{token=await ukiCartaApiSesion\(\)\}/);
 assert.match(src,/data\.puedeRecuperar===true/);
 assert.match(src,/modo=recuperacion/);
 assert.match(src,/🔓 Recuperar solicitud/);
});
test('debe actualizar la bandeja y comprobar pedido antes de liberar',()=>{
 const a=src.indexOf('async function ukiCartaRecuperarReservaQA(id){');
 const b=src.indexOf('async function ukiCartaRemotaRechazar(id){',a);
 const func=src.slice(a,b);
 assert.ok(a>=0&&b>a);
 assert.match(func,/await ukiCartaRemotasVerificarCierre\(\)/);
 assert.match(func,/ukiCartaSolicitudYaRegistrada\(r\)/);
 assert.match(func,/ukiCartaPedidoAceptadoEnCaja\(r\)/);
 assert.match(func,/ukiCancelacionNubeLista\?\.\(\)/);
 assert.doesNotMatch(func,/window\.(?:prompt|confirm)\(/);
 assert.match(func,/document\.createElement\('dialog'\)/);
 assert.match(func,/form\.elements\.revisado\.checked/);
 assert.match(func,/r\.reserva_hasta!==inicial\.reserva_hasta/);
 assert.match(func,/if\(!validarSesion\(\)\)/);
 assert.match(func,/estado\.textContent=String\(error\.message\|\|error\)/);
 assert.match(func,/confirmoSinPedido:true/);
 assert.match(func,/estado:'recuperar'/);
 assert.match(func,/const token=await ukiCartaApiSesion\(\)/);
 assert.match(func,/nombreResponsable/);
 assert.doesNotMatch(func,/S\.pedidos\.push|S\.caja\s*=|ukiCartaReservarRegistro\(/);
});
test('solicitudes normales, rechazo y registro de pedidos siguen intactos',()=>{
 for(const expected of [
  'async function ukiCartaRemotasActualizar(',
  'async function ukiCartaApiCambio(',
  'async function ukiCartaRemotaRechazar(',
  'function ukiCartaRemotaAbrir(',
  'async function ukiCartaConfirmarRespaldados()',
  'function ukiCartaSolicitudYaRegistrada('
 ]) assert.ok(src.includes(expected),expected);
});

test('el acceso desde cierre compartido muestra las solicitudes de ambas marcas',()=>{
 const panel=readFileSync(require('node:path').join(__dirname,'../firebase/uki-sushi-local.html'),'utf8');
 const cierre=panel.slice(panel.indexOf('function vCierre(){'),panel.indexOf('// Fechas independientes'));
 assert.match(cierre,/ukiRomoCajaUnicaActiva\?'todas':'uki'/);
 assert.match(cierre,/pendientesSolicitudes\.length\?'disabled title=/);
 assert.match(panel,/uki-carta-remotas-panel\.js\?v=20261204-cierre-pedido-respaldado-v1/);
});

test('la recuperación en el panel no libera sin revisión y no duplica un pedido registrado',async()=>{
 const bloque=src.slice(src.indexOf('async function ukiCartaRecuperarReservaQA(id){'),src.indexOf('async function ukiCartaRemotaRechazar(id){'));
 const r={id:'pedido-original',branch:'serena',codigo_pedido:'RS-MOCK',reserva_hasta:'2026-12-03T02:00:00Z'};
 const estado={textContent:''},boton={addEventListener(){}},avisos=[],peticiones=[];
 let submit,registrado=false,eliminado=false,consultas=0;
 const form={elements:{responsable:{value:'Prueba de panel'},motivo:{value:'Reserva vencida'},revisado:{checked:false}},
  querySelector:()=>boton,addEventListener:(event,fn)=>{if(event==='submit')submit=fn;}};
 const d={querySelector:k=>k==='form'?form:k.includes('estado')?estado:k==='h2'?{focus(){}}:boton,
  setAttribute(){},showModal(){d.open=true;},close(){d.open=false;},remove(){eliminado=true;},addEventListener(){}};
 const ctx={
  S:{suc:'Uki La Serena'},ukiMesaBranch:()=>r.branch,ukiCartaRecuperacionPuedeQA:true,
  window:{ukiCancelacionNubeLista:()=>true},esc:String,aviso:x=>avisos.push(x),
  document:{getElementById:()=>null,createElement:()=>d,body:{appendChild(){}}},
  ukiCartaRemotasSucursal:()=>[r],ukiCartaReservaVencidaQA:()=>true,
  ukiCartaRemotasVerificarCierre:async()=>{consultas++;},
  ukiCartaSolicitudYaRegistrada:()=>registrado,ukiCartaPedidoAceptadoEnCaja:()=>false,
  ukiCartaApiSesion:async()=> 'token-de-prueba',ukiCartaRemotasActualizar:async()=>{},
  UKI_CARTA_REMOTAS_API:'/api/test',AbortSignal,
  fetch:async(_url,options)=>{peticiones.push(JSON.parse(options.body));
   return {ok:true,json:async()=>({ok:true,id:r.id,branch:r.branch,estado:'pendiente',reservaLiberada:true})};}
 };
 const vm=require('node:vm');
 vm.createContext(ctx);vm.runInContext(bloque,ctx);
 await ctx.ukiCartaRecuperarReservaQA(r.id);
 assert.equal(d.open,true);assert.equal(peticiones.length,0);
 const event={preventDefault(){}};
 await submit(event);
 assert.equal(peticiones.length,0);assert.equal(consultas,0);
 form.elements.revisado.checked=true;registrado=true;
 await submit(event);
 assert.match(estado.textContent,/ya aparece registrado/);assert.equal(peticiones.length,0);
 registrado=false;
 await submit(event);
 assert.equal(eliminado,true);assert.equal(peticiones.length,1);
 assert.deepEqual(peticiones[0],{branch:'serena',id:r.id,estado:'recuperar',nombreResponsable:'Prueba de panel',motivo:'Reserva vencida',confirmoSinPedido:true});
 assert.match(avisos[0],/puedes aceptar o rechazar/);
});

test('vincula el pedido guardado usando la reserva original y nunca crea otra venta',async()=>{
 const bloque=src.slice(src.indexOf('function ukiCartaPedidoVinculable(r){'),src.indexOf('async function ukiCartaConfirmarRespaldados(){'));
 const pedido={id:19,numeroTurno:17,suc:'Uki La Serena',estado:'Entregado',pagado:true,total:27300,
  cartaSolicitudRemotaId:'original',cartaReservaToken:'ca95ae28-5fda-4496-9aa0-c80a0fa8095a'};
 const r={id:'original',branch:'serena',marca_carta:'romo',estado:'pendiente',en_reserva:true};
 const llamadas=[],avisos=[];
 const ctx={S:{pedidos:[pedido],suc:pedido.suc},ukiMesaBranch:()=>r.branch,window:{ukiCancelacionNubeLista:()=>true},
  ukiCartaRemotasVerificarCierre:async()=>{},ukiCartaRemotasSucursal:()=>[r],aviso:v=>avisos.push(v),
  ukiCartaApiCambio:async(...args)=>{llamadas.push(JSON.parse(JSON.stringify(args)));return {id:r.id,estado:'aceptada',pedido_interno:'19'};}};
 const vm=require('node:vm');vm.createContext(ctx);vm.runInContext(bloque,ctx);
 ctx.S.pedidos.push({...pedido,id:20});await ctx.ukiCartaVincularPedidoRegistrado(r.id);
 assert.equal(llamadas.length,0);
 ctx.S.pedidos.pop();
 pedido.estado='Cancelado';assert.equal(ctx.ukiCartaPedidoVinculable(r),null);pedido.estado='Entregado';
 assert.equal(ctx.ukiCartaPedidoVinculable({...r,branch:'arica'}),null);
 await ctx.ukiCartaVincularPedidoRegistrado(r.id);
 assert.deepEqual(llamadas,[[r.id,'aceptada','',{claimToken:pedido.cartaReservaToken,pedidoId:'19'}]]);
 assert.match(avisos.at(-1),/pedido #17 ya guardado/);
 assert.equal(ctx.S.pedidos.length,1);assert.equal(pedido.pagado,true);assert.equal(pedido.total,27300);
 assert.equal(r.estado,'aceptada');
});
