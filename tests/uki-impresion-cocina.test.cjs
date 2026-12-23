'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {crearControl,clavePedido,cola}=require('../firebase/uki-impresion-cocina.js');
const {vista,CAMPO,documentosParaImpresion}=require('../firebase/uki-cocina-delivery.js');
const suc='Uki La Serena',reg='Uki Regimiento Arica';
const fecha=Date.UTC(2026,11,7,18);
const p=(id,extra={})=>({id,suc,registradoEn:fecha+id,estado:'Pendiente',modalidad:'Retiro',productos:[{nombre:'Roll'}],...extra});
function entorno(inicial=[],documentos=false){
 const d={suc,pedidos:inicial,estacion:true,cocina:true,disponible:true,imprime:true};
 const impresiones=[],almacen=new Map(),locks=new Set();
 const candado=async(k,f)=>{
  if(locks.has(k))return;
  locks.add(k);
  try{return await f();}finally{locks.delete(k);}
 };
 const contexto=()=>({sucursal:d.suc,periodo:q=>!q.anterior,esRomo:q=>q.marcaCarta==='romo',esTransferencia:q=>q.transferencia===true});
 const deps={
  sucursal:()=>d.suc,pedidos:()=>d.pedidos,estacion:()=>d.estacion,enCocina:()=>d.cocina,
  listo:()=>d.disponible,elegible:pedido=>vista(pedido,contexto())==='cocina'&&!pedido.bloqueada,
  almacen:{getItem:k=>almacen.get(k)??null,setItem:(k,v)=>almacen.set(k,v)},candado,
  imprimir:async(t,txt)=>{impresiones.push([t,txt]);return d.imprime;},
  referencia:q=>'Turno #'+q.id,comanda:q=>'COCINA · Turno #'+q.id,mostrar:()=>{}
 };
 const x={d,impresiones,almacen,deps};
 if(documentos)usarDocumentos(x);else x.ctrl=crearControl(deps);
 return x;
}
function usarDocumentos(x){
 x.deps={...x.deps,
  documentos:q=>documentosParaImpresion(q,{sucursal:x.d.suc,periodo:r=>!r.anterior,esRomo:r=>r.marcaCarta==='romo',esTransferencia:r=>r.transferencia===true},r=>r.bloqueada),
  textoDocumento:(tipo,q)=>tipo==='repartidor'&&q.sinDireccion?'':tipo+' · Turno #'+q.id
 };
 x.ctrl=crearControl(x.deps);
}
async function armar(x){
 await x.ctrl.probar();assert.equal(x.ctrl.estado().prueba,true);
 await x.ctrl.activar();assert.equal(x.ctrl.estado().activo,true);
}
const num=x=>x.impresiones.filter(([t])=>t==='COMANDA DE COCINA').map(([,texto])=>Number(texto.match(/#(\d+)/)[1]));
const docs=x=>x.impresiones.slice(1);
const delivery=(id,estado='listo',repartidor='',extra={})=>p(id,{modalidad:'Delivery',[CAMPO]:{estado,modalidad:'Delivery',repartidor},...extra});

test('la cuenta espera el pago y el delivery espera la asignación, incluso fuera de la vista Cocina',async()=>{
 const x=entorno([],true);await armar(x);x.d.cocina=false;
 const retiro=p(1,{pagado:false}),envio=delivery(2);
 x.d.pedidos.push(retiro,envio);
 await x.ctrl.avanzar();await x.ctrl.avanzar();assert.deepEqual(num(x),[1]);assert.equal(docs(x).length,1);
 retiro.pagado=true;envio[CAMPO].estado='asignado';
 await x.ctrl.avanzar();await x.ctrl.avanzar();assert.deepEqual(docs(x).slice(1),[['CUENTA DEL CLIENTE','cuenta · Turno #1']]);
 envio[CAMPO].repartidor='Ana';await x.ctrl.avanzar();
 envio[CAMPO].estado='en_camino';envio[CAMPO].repartidor='Mario';retiro.pagado=false;
 await x.ctrl.avanzar();retiro.pagado=true;await x.ctrl.avanzar();
 assert.deepEqual(docs(x).slice(1),[['CUENTA DEL CLIENTE','cuenta · Turno #1'],['COMANDA DEL REPARTIDOR','repartidor · Turno #2']]);
});

test('actualizar una estación activa omite papeles previos sin perder su registro de Cocina',async()=>{
 const x=entorno();await armar(x);x.d.pedidos.push(p(3));await x.ctrl.avanzar();
 x.d.pedidos[0].pagado=true;
 x.d.pedidos.push(delivery(4,'asignado','Ana'));
 usarDocumentos(x);
 await x.ctrl.avanzar();await x.ctrl.avanzar();assert.deepEqual(num(x),[3]);assert.equal(docs(x).length,1);
 x.d.pedidos.push(p(5,{pagado:true,estado:'Entregado'}));await x.ctrl.avanzar();
 assert.deepEqual(docs(x).slice(1),[['CUENTA DEL CLIENTE','cuenta · Turno #5']]);
});

test('un delivery incompleto no bloquea la cuenta de otro pedido ni vuelve a imprimir al corregirse',async()=>{
 const x=entorno([],true);await armar(x);
 const envio=delivery(1,'asignado','Ana',{sinDireccion:true});
 x.d.pedidos.push(envio,p(2,{pagado:true,estado:'Entregado'}),p(3,{estado:'Cancelado',pagado:true}),
  delivery(4,'asignado','Ana',{transferencia:true,pagado:false}),p(5,{bloqueada:true,pagado:true}),p(6,{anterior:true,pagado:true}));
 await x.ctrl.avanzar();await x.ctrl.avanzar();assert.equal(x.ctrl.estado().pendientesDatos,1);
 assert.deepEqual(docs(x),[['CUENTA DEL CLIENTE','cuenta · Turno #2']]);
 envio.sinDireccion=false;await x.ctrl.avanzar();await x.ctrl.avanzar();assert.equal(x.ctrl.estado().pendientesDatos,0);
 assert.deepEqual(docs(x).slice(1),[['COMANDA DEL REPARTIDOR','repartidor · Turno #1']]);
});

test('la prueba física es necesaria; no saca comandas anteriores al activar',async()=>{
 const x=entorno([p(1),p(2)]);
 await x.ctrl.activar();await x.ctrl.avanzar();assert.equal(x.impresiones.length,0);
 await armar(x);assert.equal(x.impresiones[0][0],'PRUEBA DE IMPRESIÓN');
 x.d.pedidos.push(p(3,{marcaCarta:'romo'}),p(4,{suc:reg}));
 await x.ctrl.avanzar();await x.ctrl.avanzar();assert.deepEqual(num(x),[3]);
 const otraPestana=crearControl(x.deps);await otraPestana.avanzar();assert.deepEqual(num(x),[3]);
});

test('una transferencia pendiente y un pedido con respaldo dudoso no salen hasta estar habilitados',async()=>{
 const pendientes=[p(10,{transferencia:true,pagado:false}),p(11,{bloqueada:true}),p(19,{estado:'Cancelado'}),p(20,{esPremio:true})];
 const x=entorno(pendientes);await armar(x);
 await x.ctrl.avanzar();assert.deepEqual(num(x),[]);
 pendientes[0].pagado=true;pendientes[1].bloqueada=false;
 await x.ctrl.avanzar();await x.ctrl.avanzar();assert.deepEqual(num(x),[10,11]);
});

test('dos pestañas del mismo perfil no despachan la misma comanda; las correcciones no reimprimen',async()=>{
 const x=entorno();await armar(x);
 x.d.pedidos.push(p(9));
 const otraPestana=crearControl(x.deps);
 await Promise.all([x.ctrl.avanzar(),otraPestana.avanzar()]);
 x.d.pedidos[0].productos.push({nombre:'Extra'});
 await otraPestana.avanzar();assert.deepEqual(num(x),[9]);
});

test('no despacha sin nube ni fuera de Cocina; respeta la pausa de una sucursal',async()=>{
 const x=entorno();await armar(x);x.d.pedidos.push(p(5));x.d.disponible=false;
 await x.ctrl.avanzar();x.d.disponible=true;x.d.cocina=false;
 await x.ctrl.avanzar();assert.deepEqual(num(x),[]);
 x.d.cocina=true;await x.ctrl.pausar();await x.ctrl.avanzar();assert.deepEqual(num(x),[]);
});

test('si no vuelve afterprint, se pausa sin reintentos ni duplicados',async()=>{
 const x=entorno();await armar(x);x.d.pedidos.push(p(7),p(8));x.d.imprime=false;
 await x.ctrl.avanzar();assert.equal(x.ctrl.estado().activo,false);await x.ctrl.avanzar();
 assert.deepEqual(num(x),[7]);assert.match(x.ctrl.estado().problema,/pausada/);
});

test('la referencia remota es estable y las identidades ambiguas no se imprimen',()=>{
 const uuid='9a466c0d-cffa-4c44-a1c5-d64031f9cedc';
 assert.equal(clavePedido(p(1,{cartaSolicitudRemotaId:uuid})),clavePedido(p(10,{cartaSolicitudRemotaId:uuid})));
 assert.equal(cola([p(1,{cartaSolicitudRemotaId:uuid}),p(2,{cartaSolicitudRemotaId:uuid})],
  {sucursal:suc,elegible:()=>true,registro:{activo:true,vistos:[]}}).length,0);
});

test('el control del navegador queda desactivado sin acceso de Cocina y usa el recibo existente con afterprint',async()=>{
 const {readFileSync}=require('node:fs');
 const {runInNewContext}=require('node:vm');
 const codigo=readFileSync(require.resolve('../firebase/uki-impresion-cocina.js'),'utf8');
 const eventos=new EventTarget(),env=entorno(),ventana={};
 let sondeo;
 Object.assign(ventana,{
  navigator:{userAgent:'Mozilla/5.0 (Windows NT 10.0) Chrome/141.0.0.0',onLine:true,
   locks:{request:(k,_opts,f)=>env.deps.candado(k,()=>f({name:k}))}},
  location:{search:''},document:{visibilityState:'visible',getElementById:()=>null},
  localStorage:env.deps.almacen,addEventListener:eventos.addEventListener.bind(eventos),
  removeEventListener:eventos.removeEventListener.bind(eventos),setTimeout,clearTimeout,
  setInterval:f=>{sondeo=f;}
 });
 runInNewContext(codigo,{window:ventana,URLSearchParams});
 const imprimir=(t,txt)=>{
  env.impresiones.push([t,txt]);
  eventos.dispatchEvent(new Event('afterprint'));
 };
 const deps={...env.deps,esc:x=>String(x),sincronizado:()=>true,ocupado:()=>false,imprimir};
 const normal=ventana.ukiCrearImpresionCocina(deps);
 assert.equal(sondeo,undefined);assert.match(normal.html(),/descargar/);
 ventana.location.search='?impresora=cocina';
 const estacion=ventana.ukiCrearImpresionCocina(deps);
 assert.equal(typeof sondeo,'function');assert.match(estacion.html(),/Imprimir prueba/);
 const boton=accion=>({target:{closest:()=>({dataset:{accion}})}});
 const esperar=()=>new Promise(resolve=>setImmediate(resolve));
 estacion.accion(boton('probar'));await esperar();
 assert.match(estacion.html(),/Salió sola/);
 estacion.accion(boton('activar'));await esperar();
 env.d.pedidos.push(p(42));sondeo();await esperar();
 assert.deepEqual(num(env),[42]);assert.match(estacion.html(),/Turno #42/);
});

test('el recibo de cocina aumenta la letra tanto a mano como en automático, sin cambiar los otros documentos',()=>{
 const {readFileSync}=require('node:fs');
 const {runInNewContext}=require('node:vm');
 const html=readFileSync(require.resolve('../firebase/uki-sushi-local.html'),'utf8');
 const inicio=html.indexOf('function ukiImprimirDocumentoPedido(');
 const fin=html.indexOf('function ukiImprimirComandaCocina(',inicio);
 const elements=new Map(),copias=[];
 const document={
  getElementById:id=>elements.get(id),
  createElement:tag=>({tag,dataset:{},setAttribute(){},replaceChildren(...parts){this.parts=parts;}}),
  body:{appendChild:el=>elements.set(el.id,el)}
 };
 const window={print:()=>{
  const el=elements.get('ukiReciboImpresion');
  copias.push([el.dataset.formato,...el.parts.map(x=>x.textContent)]);
 }};
 const imprimir=runInNewContext(html.slice(inicio,fin)+'\nukiImprimirDocumentoPedido',{document,window});
 const cuerpo='MODALIDAD: RETIRO\nCódigo de carta: #959\nCódigo del cliente: 1319\n2 × Handroll';
 const conFolio=cuerpo.replace('RETIRO\n','RETIRO\nPedido del panel: #02\n');
 for(const titulo of ['COMANDA DE COCINA','CUENTA DEL CLIENTE','COMANDA DEL REPARTIDOR'])imprimir(titulo,conFolio);
 imprimir('COMANDA DE COCINA',cuerpo);
 const nota='MODALIDAD: RETIRO\n────────────────\nPedido del panel: #99\n2 × Handroll';
 imprimir('COMANDA DE COCINA',nota);
 assert.deepEqual(copias,[['cocina','Pedido #02','COMANDA DE COCINA',cuerpo],['normal','CUENTA DEL CLIENTE',conFolio],
  ['normal','COMANDA DEL REPARTIDOR',conFolio],['cocina','COMANDA DE COCINA',cuerpo],['cocina','COMANDA DE COCINA',nota]]);
 assert.match(html,/#ukiReciboImpresion\[data-formato="cocina"\]\{max-width:44mm;[^}]+font:700 15px/);
 assert.match(html,/#ukiReciboImpresion\[data-formato="cocina"\] h1\{font:800 17px/);
 assert.match(html,/\.uki-recibo-folio\{[^}]+font:800 24px/);
 assert.match(html,/ukiImprimirDocumentoPedido\('COMANDA DE COCINA',texto\)/);
 assert.match(html,/imprimir:ukiImprimirDocumentoPedido/);
});


test('Retiro rápido imprime cuenta preliminar de las tres marcas sin guardar ni confirmar pago',()=>{
 const fs=require('node:fs'),vm=require('node:vm'),html=fs.readFileSync('firebase/uki-sushi-local.html','utf8');
 const start=html.indexOf('function ukiCuentaRetiroBorradorTexto('),end=html.indexOf('function ukiRetiroRapidoUI(',start);
 assert.ok(start>=0&&end>start);
 const outputs=[],errors=[],ctx={S:{suc:'Uki Regimiento Arica'},window:{},ukiRetiroModo:()=>true,ukiRetiroBorradorActivo:()=>ctx.d,ukiRomoRetiroActivo:()=>ctx.romo,ukiMarcaPedidoRomo:()=>false,ukiRetiroSeleccionSalsas:()=>[{cantidad:1}],ukiRetiroCupoSalsas:()=>2,fmt:n=>'$'+n,ukiRetiroError:x=>errors.push(x),ukiImprimirDocumentoPedido:(title,text)=>outputs.push({title,text})};
 vm.createContext(ctx);vm.runInContext(html.slice(start,end),ctx);
 for(const [suc,romo,brand] of [['Uki Regimiento Arica',false,'UKI SUSHI'],['Uki La Serena',false,'UKI SUSHI'],['Uki La Serena',true,'ROMO’S SUSHI']]){
  ctx.S.suc=suc;ctx.romo=romo;ctx.d={modalidad:'Retiro',cliente:'Prueba',pagado:true,rrNota:'Pedido',rrRevisada:'Pedido',rrSalsas:{Soya:1},items:[{nombre:'Roll',cant:2,precio:3000,det:'Sin queso'},{nombre:'Jugo',cant:1,precio:2500}]};
  const before=JSON.stringify(ctx.d);ctx.ukiImprimirCuentaRetiroBorrador();assert.equal(JSON.stringify(ctx.d),before);
  const out=outputs.at(-1);assert.equal(out.title,'CUENTA DEL CLIENTE');assert.ok(out.text.includes(brand));assert.match(out.text,/TOTAL: \$8500/);assert.match(out.text,/Pendiente de guardar y confirmar pago/);assert.match(out.text,/Sin queso/);assert.doesNotMatch(out.text,/ESTADO: Pagado/);
 }
 ctx.d.rrRevisada=null;ctx.ukiImprimirCuentaRetiroBorrador();assert.equal(outputs.length,3);assert.equal(errors.length,1);
 assert.match(html,/onclick="ukiImprimirCuentaRetiroBorrador\(\)">🖨️ Imprimir cuenta del cliente/);
});
