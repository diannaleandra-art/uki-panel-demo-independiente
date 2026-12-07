'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {crearControl,clavePedido,cola}=require('../firebase/uki-impresion-cocina.js');
const {vista}=require('../firebase/uki-cocina-delivery.js');
const suc='Uki La Serena',reg='Uki Regimiento Arica';
const fecha=Date.UTC(2026,11,7,18);
const p=(id,extra={})=>({id,suc,registradoEn:fecha+id,estado:'Pendiente',modalidad:'Retiro',productos:[{nombre:'Roll'}],...extra});
function entorno(inicial=[]){
 const d={suc,pedidos:inicial,estacion:true,cocina:true,disponible:true,imprime:true};
 const impresiones=[],almacen=new Map(),locks=new Set();
 const candado=async(k,f)=>{
  if(locks.has(k))return;
  locks.add(k);
  try{return await f();}finally{locks.delete(k);}
 };
 const deps={
  sucursal:()=>d.suc,pedidos:()=>d.pedidos,estacion:()=>d.estacion,enCocina:()=>d.cocina,
  listo:()=>d.disponible,elegible:pedido=>vista(pedido,{sucursal:d.suc,periodo:()=>true,esRomo:q=>q.marcaCarta==='romo',esTransferencia:q=>q.transferencia===true})==='cocina'&&!pedido.bloqueada,
  almacen:{getItem:k=>almacen.get(k)??null,setItem:(k,v)=>almacen.set(k,v)},candado,
  imprimir:async(t,txt)=>{impresiones.push([t,txt]);return d.imprime;},
  referencia:q=>'Turno #'+q.id,comanda:q=>'COCINA · Turno #'+q.id,mostrar:()=>{}
 };
 return {d,impresiones,almacen,deps,ctrl:crearControl(deps)};
}
async function armar(x){
 await x.ctrl.probar();assert.equal(x.ctrl.estado().prueba,true);
 await x.ctrl.activar();assert.equal(x.ctrl.estado().activo,true);
}
const num=x=>x.impresiones.filter(([t])=>t==='COMANDA DE COCINA').map(([,texto])=>Number(texto.match(/#(\d+)/)[1]));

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
