import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {planRegimiento,prepararRetiroRegimiento,mismaHuellaRegimiento,diagnosticarRetiroRegimiento,SUCURSAL,PEDIDOS} from '../firebase/uki-limpieza-regimiento-v1.mjs';
import {dividirEstado,reunirEstado} from '../firebase/uki-particion-local.js';
import {huellaOperativa} from '../firebase/uki-sushi-autoguardado.js';
import {crearSnapshotsUki} from '../firebase/uki-sushi-nube.js';

const clone=x=>JSON.parse(JSON.stringify(x));
const stamp='2026-11-25T11:30:00-03:00';
const codes=['413','977','980','156','515','516','517','518','519'];
function estado(){
 return {suc:SUCURSAL,nextId:665,pedidos:[
  ...PEDIDOS.map((id,i)=>({id,suc:SUCURSAL,codigoCarta:codes[i],cartaSolicitudRemotaId:'00000000-0000-4000-8000-00000000000'+(i+1),
   numeroTurno:i+1,turnoClave:'2026-11-25@0',fechaISO:stamp,canceladoEn:stamp,estado:'Cancelado',total:9000,pagado:false})),
  {id:664,suc:SUCURSAL,estado:'Pendiente',codigoCarta:'413',pagado:false}],
  cierres:[{id:55,suc:SUCURSAL,efectivo:8000}],gastos:[],retiros:[],propinas:[{pedidoId:664,monto:1200}],
  clientes:{a:{movimientos:[{tipo:'venta',pedidoId:664}]}},cajasDiarias:{arica:{ventas:8000}},};
}
function remoto(s=estado()){
 return s.pedidos.slice(0,9).map(p=>({orderId:p.cartaSolicitudRemotaId,storeId:'uki:arica',pedidoInterno:p.id,
  codigoCarta:p.codigoCarta,total:9000,estadoPedido:'cancelada',estadoPago:'sin_transferencia',montoTransferencia:0,pagoRegistrado:false}));
}
function retirar(s=estado(),r=remoto(),extras={}){
 return prepararRetiroRegimiento({estado:s,consultas:r,revision:1732,identidad:'dueño simulado',fecha:stamp,...extras});
}
test('Elimina únicamente 655–663 de la copia operativa y mantiene caja, folios, timbres y otro pedido',()=>{
 const s=estado(),original=clone(s),{estado:candidato,filas}=retirar(s);
 assert.deepEqual(s,original);
 assert.deepEqual(filas.map(p=>p.id),PEDIDOS);
 assert.deepEqual(candidato.pedidos,[s.pedidos.at(-1)]);
 assert.deepEqual(candidato.pedidosPruebaRetirados.map(m=>m.numeroTurno),[1,2,3,4,5,6,7,8,9]);
 assert.ok(candidato.pedidosPruebaRetirados.every(m=>!Object.hasOwn(m,'total')));
 for(const k of ['nextId','clientes','cierres','gastos','retiros','propinas','cajasDiarias'])assert.deepEqual(candidato[k],s[k]);
 assert.equal(planRegimiento(candidato).hecho,true);
 assert.equal(retirar(candidato,[]).hecho,true);
});
test('Bloquea todo el lote si hay una identidad errónea, falta un folio o hay otro estado',()=>{
 for(const alter of [
  s=>{s.pedidos.splice(0,1);},s=>{s.suc='Uki La Serena';},s=>{s.pedidos[3].codigoCarta='923';},
  s=>{s.pedidos[0].estado='Entregado';},s=>{s.pedidos[0].pagado=true;},
  s=>{s.pedidos[0].timbreEnviadoEn=stamp;},s=>{s.pedidos[0].pagoConfirmadoEn=stamp;},
  s=>{s.propinas.push({pedidoId:655});},s=>{s.clientes.a.movimientos.push({tipo:'venta',pedidoId:655});},
  s=>{s.cajasDiarias.arica.otro={pedidoInterno:659};},s=>{s.pedidos[1].cartaSolicitudRemotaId=s.pedidos[0].cartaSolicitudRemotaId;}
 ]){
  const s=estado();alter(s);const original=clone(s);
  assert.throws(()=>retirar(s),undefined);
  assert.deepEqual(s,original);
 }
 assert.throws(()=>retirar(estado(),remoto(),{revisarCierre:p=>p.id===655}),/cierre/);
});
test('La carta también debe confirmar cancelación sin pago ni abono',()=>{
 for(const patch of [{estadoPago:'confirmada'},{estadoPago:'pendiente'},{pagoRegistrado:true},{montoTransferencia:2000},
  {pedidoInterno:654},{estadoPedido:'aceptada'},{storeId:'uki:serena'},{total:8999},{codigoCarta:'123'}]){
  const r=remoto();r[2]={...r[2],...patch};
  assert.throws(()=>retirar(estado(),r),/La carta no confirma/);
 }
});
test('El diagnóstico diferencia un aviso de timbre de una marca de pago, sin retirar pedidos',()=>{
 const s=estado();
 s.pedidos[0].timbreEnviadoEn=stamp;
 s.pedidos[1].pagoConfirmadoEn=stamp;
 s.pedidos[2].ajusteCobroPendiente={estado:'pendiente'};
 const original=clone(s);
 assert.deepEqual(diagnosticarRetiroRegimiento(s,p=>p.id===658),[
  'Pedido 655: timbre marcado como enviado','Pedido 656: marca de pago confirmado',
  'Pedido 657: registro de ajuste de cobro','Pedido 658: asociado a un cierre']);
 assert.throws(()=>retirar(s),/655: timbre marcado como enviado/);
 assert.deepEqual(s,original);
});
function pruebaConTimbre(p){
 p.timbreEnviadoEn=stamp;
 p.correccionesTurno=[
  {antes:{pagado:true},despues:{pagado:false},saldoPendiente:p.total,conciliacionQRManual:false,cobroRecibidoQR:null},
  {accion:'pago_erroneo_no_cobrado',importe:p.total,recibidoRegistrado:{Efectivo:p.total},saldoPendiente:0,
   fechaISO:stamp,responsable:'Operadora de QA',antes:{pagado:false,estado:'Pendiente'},despues:{pagado:false,estado:'Cancelado'}}
 ];
}
test('Los seis timbres de prueba no bloquean si quedó registrado que nadie recibió dinero',()=>{
 const s=estado(),ids=[655,656,659,660,662,663];
 s.pedidos.filter(p=>ids.includes(p.id)).forEach(pruebaConTimbre);
 const original=clone(s);
 assert.deepEqual(diagnosticarRetiroRegimiento(s),[]);
 const {estado:resultado}=retirar(s,remoto(s));
 assert.deepEqual(s,original);
 assert.deepEqual(resultado.pedidos,[s.pedidos.at(-1)]);
 const constancias=resultado.pedidosPruebaRetirados.filter(p=>p.aclaracionSinCobro);
 assert.deepEqual(constancias.map(p=>p.id),ids);
 assert.ok(constancias.every(p=>p.aclaracionSinCobro.accion==='pago_erroneo_no_cobrado'&&p.aclaracionSinCobro.importeMarcadoPorError===9000));
 const seguimiento=remoto(s);seguimiento[0].pagoRegistrado=true;
 assert.throws(()=>retirar(s,seguimiento),/La carta no confirma/);
});
test('No se omiten devoluciones, dinero recibido, cambios sin aclarar ni otros pedidos con timbre',()=>{
 for(const cambiar of [
  p=>{p.correccionesTurno.pop();},
  p=>{p.correccionesTurno[1].accion='devolucion_cancelacion_confirmada';},
  p=>{p.correccionesTurno[0].accion='diferencia_regularizada';},
  p=>{p.correccionesTurno[1].saldoPendiente=100;},
  p=>{p.correccionesTurno[0].cobroRecibidoQR={medio:'Efectivo',monto:9000};},
  p=>{p.correccionesTurno[1].recibidoRegistrado.Efectivo=0;},
  p=>{p.pagoConfirmadoEn=stamp;}
 ]){
  const s=estado();pruebaConTimbre(s.pedidos[0]);cambiar(s.pedidos[0]);
  assert.throws(()=>retirar(s),/Pedido 655/);
 }
 const s=estado();pruebaConTimbre(s.pedidos[2]);
 assert.throws(()=>retirar(s),/Pedido 657/);
});
test('La revisión 1740 no se confunde con un cambio si la nube solo reordenó claves',()=>{
 const local={...estado(),borradores:[],solicitudesWhatsApp:[],incidencias:[],deliveriesManuales:[],ajustesHistoricos:[],
  propinas:[{suc:SUCURSAL,pedidoId:664,monto:1200}],
  vista:'inicio',filtro:'turno actual',clientes:{a:{nombre:'A'},b:{nombre:'B'},c:{nombre:'C'}}};
 const datosNube=reunirEstado(dividirEstado(local,SUCURSAL),SUCURSAL);
 datosNube.vista='pedidos';datosNube.filtro='últimos';
 const base=huellaOperativa(local),remota=huellaOperativa(datosNube);
 assert.notEqual(base,remota);
 assert.equal(mismaHuellaRegimiento(base,remota),true);
 const variantes=[s=>{s.nextId++;},s=>{s.pedidos[0].pagado=true;},s=>{s.pedidos.reverse();},
  s=>{s.clientes.a.nombre='cambio';},s=>{delete s.cajasDiarias.arica;}];
 for(const cambiar of variantes){
  const copia=clone(datosNube);cambiar(copia);
  assert.equal(mismaHuellaRegimiento(base,huellaOperativa(copia)),false);
 }
});
test('La ruta pide el PIN de dueños y solo escribe después de validar la copia de Regimiento',()=>{
 const html=readFileSync(new URL('../firebase/uki-sushi-local.html',import.meta.url),'utf8');
 const route=html.slice(html.indexOf("if(UKI_OPERACION_HABILITADA&&new URLSearchParams(location.search).get('limpieza-pruebas')"),html.indexOf('window.ukiOperativoActualizar=actualizarBloqueo;'));
 for(const s of ["'regimiento'","action:'ingresar_pin'","window.ukiCancelacionNubeLista","carta-solicitudes-live","seguimiento-personal-live","revisionEsperada:actual.revision","mod.planRegimiento(final.estado).hecho"])assert.ok(route.includes(s));
 assert.ok(route.indexOf('prepararRetiroRegimiento')<route.indexOf('cloud.guardar'));
 assert.ok(route.indexOf('actual.revision!==base.revision||!vigente()')<route.indexOf('mismaHuellaRegimiento'));
 assert.ok(route.indexOf('mismaHuellaRegimiento')<route.indexOf('cloud.guardar'));
 assert.match(route,/revisionEsperada:actual.revision/);
 const diagnostico=route.slice(route.indexOf("ver.addEventListener('click'"),route.indexOf("form.addEventListener('submit'"));
 assert.match(diagnostico,/diagnosticarRetiroRegimiento/);
 assert.doesNotMatch(diagnostico,/cloud\.guardar|ukiQASet|fetch\(/);
 assert.match(html,/pedidosSuc\(\),\.\.\.retirados/);
 const carta=readFileSync(new URL('../firebase/uki-carta-remotas-panel.js',import.meta.url),'utf8');
 assert.match(carta,/ukiSolicitudPruebaRetirada\?\.\(r.id,r.codigo_pedido\)/);
});
function abrirListado({sucursal=SUCURSAL,pedidos=estado().pedidos,busqueda='',archivo=''}={}){
 const html=readFileSync(new URL('../firebase/uki-sushi-local.html',import.meta.url),'utf8');
 const proyeccion=html.slice(html.indexOf('function ukiPruebasRegimientoApartadas'),html.indexOf('  const grupos=new Map();',html.indexOf('function ukiPruebasRegimientoApartadas')));
 return runInNewContext(proyeccion+'\nreturn todos;\n}\nvPedidos();',{
  S:{suc:sucursal},filtroCodigoCarta:busqueda,filtroDiaPedidos:'',pedidosArchivoDia:archivo,
  pedidosSuc:()=>pedidos,fechaOperativaActual:()=>stamp.slice(0,10),esDelPeriodo:()=>true,
  fechaTurnoRegistro:()=>stamp.slice(0,10),ukiPedidoCoincideBusqueda:(p,t)=>p.codigoCarta===t,
  ukiCodigoClienteVisible:p=>(String(p.telefono||'').slice(-4)||String(p.codigoCliente||'')),
 });
}
test('El turno de Regimiento aparta exactamente los nueve y conserva búsquedas, archivo y datos originales',()=>{
 const s=estado();s.pedidos[4].codigoCarta='347';
 const antes=clone(s),seleccion=pedidos=>Array.from(pedidos,p=>p.id);
 assert.deepEqual(seleccion(abrirListado({pedidos:s.pedidos})),[664]);
 assert.deepEqual(seleccion(abrirListado({pedidos:s.pedidos,busqueda:'347'})),[659]);
 assert.equal(abrirListado({pedidos:s.pedidos,archivo:'2026-11-25'}).length,10);
 assert.equal(abrirListado({sucursal:'Uki La Serena',pedidos:s.pedidos}).length,10);
 assert.deepEqual(s,antes);
 for(const cambio of [ps=>{ps[0].pagado=true;},ps=>{ps[0].suc='Uki La Serena';},ps=>{ps[0].id=656;},
  ps=>{ps[0].codigoCarta='111';},ps=>{ps[0].cartaSolicitudRemotaId=ps[1].cartaSolicitudRemotaId;}]){
  const pedidos=clone(s.pedidos);cambio(pedidos);
  assert.equal(abrirListado({pedidos}).length,10);
 }
});
test('Solo se aparta Carta #665 si es la ficha cancelada y coincide su sucursal, hora, importe y cliente',()=>{
 const p={id:654,suc:SUCURSAL,codigoCarta:'665',fechaISO:'2026-11-25T05:40:28Z',estado:'Cancelado',
  total:2500,codigoCliente:'7362',modalidad:'Retiro',pagado:false};
 assert.equal(abrirListado({pedidos:[p]}).length,0);
 assert.equal(abrirListado({pedidos:[p],busqueda:'665'}).length,1);
 assert.equal(abrirListado({pedidos:[p],archivo:'2026-11-25'}).length,1);
 assert.equal(abrirListado({pedidos:[p,{...p,id:665}]}).length,2);
 for(const datos of [{codigoCarta:'664',id:665},{fechaISO:'2026-11-24T05:40:28Z'},{codigoCliente:'1000'},
  {total:2600},{suc:'Uki La Serena'},{estado:'Entregado'},{pagado:true}]){
  assert.equal(abrirListado({pedidos:[{...p,...datos}]}).length,1);
 }
});

function probarCarga({leer,clave='clave-simulada',suc=SUCURSAL,limpieza=true,plazo=25000}={}){
 const html=readFileSync(new URL('../firebase/uki-sushi-local.html',import.meta.url),'utf8');
 const accion=html.slice(html.indexOf('el("ukiLoadQA").addEventListener'),html.indexOf('el("ukiSaveQA").addEventListener'));
 const elements=new Map(), mensajes=[], llamadas=[];
 const el=id=>{
  if(!elements.has(id))elements.set(id,{hidden:true,addEventListener(_,fn){this.click=fn;}});
  return elements.get(id);
 };
 const estado={pedidos:[]},auth={currentUser:{uid:'simulado'}};
 el('ukiLimpiezaPruebasReg').hidden=!limpieza;el('ukiCloudPass').value=clave;
 const env={el,accion:fn=>fn(),contexto:()=>({suc,clave,estado}),huellaOperativa:JSON.stringify,auth,
  msg:s=>mensajes.push(s),window:{ukiQAGet:()=>({suc,estado}),ukiQASet:async data=>llamadas.push(['local',data])},
  setTimeout:(fn,ms)=>setTimeout(fn,Math.min(ms,plazo)),clearTimeout,Error,AbortController,
  cloud:{cargar:leer??(async()=>({revision:1732,estado}))},auto:{desactivar:()=>llamadas.push('off'),activar:()=>llamadas.push('on')},
  dejarDeVigilar:()=>{},vigilarRevisiones:()=>{},confirm:()=>{llamadas.push('aviso-nativo');return true;},
  revision:null,sucursalCargada:null,ukiDesdeRomoLaSerena:false};
 runInNewContext(accion,env);
 return {el,mensajes,llamadas,auth,click:()=>el('ukiLoadQA').click()};
}
test('Regimiento confirma dentro de la página y solo aplica la copia al tocar Usar respaldo',async()=>{
 const f=probarCarga();
 const done=f.click();
 assert.match(f.mensajes[0],/Conectando/);
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(f.el('ukiConfirmarNubeLimpieza').hidden,false);
 assert.deepEqual(f.llamadas,[]);
 f.el('ukiAplicarNubeLimpieza').onclick();
 await done;
 assert.equal(f.el('ukiConfirmarNubeLimpieza').hidden,true);
 assert.deepEqual(f.llamadas,['off',['local',{pedidos:[]}],'on']);
});
test('Una lectura que no responde, una cancelación o un cambio de sesión no aplica datos',async()=>{
 const tarde=probarCarga({leer:()=>new Promise(()=>{}),plazo:2});
 await assert.rejects(tarde.click(),/no respondió a tiempo/);
 assert.deepEqual(tarde.llamadas,[]);
 for(const cancelar of [true,false]){
  const f=probarCarga(),done=f.click();
  await new Promise(resolve=>setImmediate(resolve));
  if(cancelar){f.el('ukiCancelarNubeLimpieza').onclick();await done;}
  else{f.auth.currentUser=null;f.el('ukiAplicarNubeLimpieza').onclick();await assert.rejects(done,/Cambió la sesión/);}
  assert.deepEqual(f.llamadas,[]);
 }
});
test('El panel habitual y La Serena conservan la confirmación normal',async()=>{
 for(const opts of [{limpieza:false},{suc:'Uki La Serena'}]){
  const f=probarCarga(opts);
  await f.click();
  assert.ok(f.llamadas.includes('aviso-nativo'));
  assert.equal(f.el('ukiConfirmarNubeLimpieza').hidden,true);
 }
});
test('Regimiento habitual muestra progreso y permite cancelar sin tocar la copia local',async()=>{
 let completar,signal;
 const f=probarCarga({limpieza:false,leer:async(_,__,opts)=>{
  signal=opts.signal;assert.equal(opts.reutilizarBloques,true);
  opts.informa(2,9);
  return new Promise(resolve=>{completar=resolve;});
 }});
 const p=f.click();
 assert.match(f.mensajes[0],/Conectando/);
 assert.match(f.el('ukiNubeEstado').textContent,/2 de 9 partes/);
 assert.equal(f.el('ukiLoadQA').textContent,'Cargando…');
 assert.equal(f.el('ukiDetenerCargaReg').hidden,false);
 f.el('ukiDetenerCargaReg').onclick();
 await p;
 completar({revision:1732,estado:{pedidos:[]}});
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(signal.aborted,true);
 assert.equal(f.el('ukiDetenerCargaReg').hidden,true);
 assert.equal(f.el('ukiLoadQA').textContent,'Cargar nube');
 assert.match(f.mensajes.at(-1),/No se modificaron/);
 assert.deepEqual(f.llamadas,[]);
});
test('Regimiento habitual libera la carga sin aplicar nada cuando no hay progreso',async()=>{
 const f=probarCarga({limpieza:false,leer:()=>new Promise(()=>{}),plazo:3});
 await assert.rejects(f.click(),/no respondió a tiempo/);
 assert.equal(f.el('ukiDetenerCargaReg').hidden,true);
 assert.deepEqual(f.llamadas,[]);
});
function nubeDePrueba({demorar=false}={}){
 const gen='f'.repeat(32),rama='regimiento',bloques=7,consultas=[],pendientes=[];
 const fake=crearSnapshotsUki({db:{},auth:{currentUser:{uid:'solo-lectura'}},
  api:{doc:(_, ...ruta)=>ruta,getDocFromServer:async ruta=>{
   if(ruta.length===2)return {exists:()=>true,data:()=>({branch:rama,schemaVersion:2,rev:1740,generacion:gen,salt:'a'.repeat(22),totalBloques:bloques})};
   const [,,,id]=ruta,indice=Number(id.split('_')[1]);
   consultas.push(indice);
   if(demorar)await new Promise(resolve=>pendientes.push(resolve));
   return {exists:()=>true,data:()=>({branch:rama,generacion:gen,indice,formato:'uki-cloud-chunk-v1',paquete:JSON.stringify(indice)})};
  },writeBatch:()=>{throw Error('No debe escribir');},runTransaction:()=>{throw Error('No debe escribir');}},
  blocks:{dividirEstado:()=>{},reunirEstado:(partes,suc)=>({suc,partes})},
  codec:{nuevaSal:()=>{},nuevaGeneracion:()=>{},cifrarBloque:()=>{},derivarClave:async()=>{},descifrarBloque:async({registro})=>registro}});
 return {fake,consultas,pendientes};
}
test('La lectura informa progreso real y conserva el orden de las partes',async()=>{
 const {fake}=nubeDePrueba(),pasos=[];
 const datos=await fake.cargar(SUCURSAL,'clave-simulada',{informa:(n,total)=>pasos.push([n,total])});
 assert.deepEqual(pasos,Array.from({length:8},(_,i)=>[i,7]));
 assert.deepEqual(datos.estado.partes,[0,1,2,3,4,5,6]);
});
test('Una lectura cancelada no inicia más consultas ni reconstruye una copia parcial',async()=>{
 const {fake,consultas,pendientes}=nubeDePrueba({demorar:true}),control=new AbortController(),pasos=[];
 const lectura=fake.cargar(SUCURSAL,'clave-simulada',{signal:control.signal,informa:n=>pasos.push(n)});
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(consultas.length,6);
 control.abort();
 pendientes.forEach(resolver=>resolver());
 await assert.rejects(lectura,e=>e.code==='CARGA_CANCELADA');
 assert.equal(consultas.length,6);
 assert.deepEqual(pasos,[0]);
});

