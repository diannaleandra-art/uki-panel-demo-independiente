(function(root){
 'use strict';
 const PREFIJO='uki-impresion-cocina-v1:';
 const LOCK='uki-impresion-cocina-v1';
 const sucursales=new Set(['Uki La Serena','Uki Regimiento Arica']);
 const marca=p=>p.marcaCarta==='romo'?'romo':'uki';
 function clavePedido(p){
  const remoto=String(p.cartaSolicitudRemotaId||'');
  if(/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(remoto))return 'carta:'+remoto.toLowerCase();
  const fecha=Number(p.registradoEn);
  return Number.isSafeInteger(p.id)&&p.id>0&&Number.isSafeInteger(fecha)&&fecha>0?
   marca(p)+':'+p.id+':'+fecha:'';
 }
 function cola(pedidos,{sucursal,elegible,registro}){
  if(!sucursales.has(sucursal)||!registro?.activo||!Array.isArray(pedidos))return [];
  const todos=new Map();
  for(const p of pedidos){
   if(!p||p.suc!==sucursal)continue;
   const clave=clavePedido(p);
   if(!clave)continue;
   todos.set(clave,todos.has(clave)?null:p);
  }
  const vistos=new Set(registro.vistos);
  return Array.from(todos,([clave,pedido])=>({clave,pedido})).filter(x=>x.pedido&&
   !vistos.has(x.clave)&&elegible(x.pedido))
   .sort((a,b)=>Number(a.pedido.registradoEn)-Number(b.pedido.registradoEn));
 }
 function registroNuevo(pedidos,sucursal,elegible){
  const vistos=new Set();
  for(const p of pedidos){
   const key=p&&p.suc===sucursal&&elegible(p)?clavePedido(p):'';
   if(key)vistos.add(key);
  }
  return {version:1,activo:true,vistos:[...vistos],ultima:''};
 }
 function crearControl(deps){
  let ocupado=false,pruebaOk='',problema='';
  const leer=s=>{
   const valor=deps.almacen.getItem(PREFIJO+s);
   if(valor===null)return null;
   const r=JSON.parse(valor);
   if(r?.version!==1||typeof r.activo!=='boolean'||!Array.isArray(r.vistos)||
     !r.vistos.every(v=>typeof v==='string')||typeof r.ultima!=='string')throw Error('No se pudo leer el registro de esta impresora.');
   return r;
  };
  const guardar=(s,r)=>deps.almacen.setItem(PREFIJO+s,JSON.stringify(r));
  const contexto=s=>sucursales.has(s)&&deps.sucursal()===s&&deps.estacion()&&deps.enCocina();
  const notificar=()=>deps.mostrar();
  function estado(){
   const s=deps.sucursal(),estacion=contexto(s);
   let registrado=null;
   if(estacion)try{registrado=leer(s);}catch{problema='No se pudo leer el registro. Usa Imprimir manualmente.';}
   const disponible=estacion&&deps.listo();
   return {estacion,disponible,ocupado,activo:registrado?.activo===true,prueba:pruebaOk===s,problema,ultima:registrado?.ultima||''};
  }
  async function conTurno(accion){
   const s=deps.sucursal();
   if(!contexto(s)||ocupado)return;
   ocupado=true;notificar();
   try{await deps.candado(LOCK,()=>contexto(s)?accion(s):undefined);}
   catch(e){problema=e?.message||'La impresión no se pudo iniciar.';}
   finally{ocupado=false;notificar();}
  }
  function probar(){
   return conTurno(async s=>{
    if(!deps.listo()||leer(s)?.activo)return;
    problema='';pruebaOk='';
    const ok=await deps.imprimir('PRUEBA DE IMPRESIÓN','Cocina · '+s+'\nSi este papel salió sin tocar Imprimir, confirma la prueba en el panel.');
    if(ok&&contexto(s))pruebaOk=s;
    else problema='No se pudo confirmar la prueba en el navegador. Abre de nuevo el acceso de Cocina.';
   });
  }
  function activar(){
   return conTurno(s=>{
    if(pruebaOk!==s||!deps.listo()||leer(s)?.activo)return;
    guardar(s,registroNuevo(deps.pedidos(),s,deps.elegible));
    pruebaOk='';problema='';
   });
  }
  function pausar(){
   return conTurno(s=>{
    const r=leer(s);
    if(r?.activo)guardar(s,{...r,activo:false});
    pruebaOk='';problema='';
   });
  }
  function avanzar(){
   const s=deps.sucursal();
   if(!contexto(s)||ocupado||!deps.listo())return Promise.resolve();
   // No encolar cerraduras en cada sondeo cuando no hay nada por despachar.
   try{
    if(!cola(deps.pedidos(),{sucursal:s,elegible:deps.elegible,registro:leer(s)}).length)return Promise.resolve();
   }catch{problema='No se pudo leer el registro. Usa Imprimir manualmente.';notificar();return Promise.resolve();}
   return conTurno(async sucursal=>{
    if(sucursal!==s||!deps.listo())return;
    const registro=leer(sucursal);
    const candidato=cola(deps.pedidos(),{sucursal,elegible:deps.elegible,registro})[0];
    if(!candidato||!contexto(sucursal))return;
    const texto=deps.comanda(candidato.pedido);
    if(typeof texto!=='string'||!texto.trim()){
     guardar(sucursal,{...registro,activo:false});
     problema='La comanda no está disponible. Revisa el pedido y usa Imprimir manualmente.';
     return;
    }
    // Anotar antes de enviar para que una recarga o pestaña duplicada no lo repita.
    // El navegador no confirma si la impresora llegó a sacar el papel.
    const nuevo={...registro,vistos:[...registro.vistos,candidato.clave],ultima:deps.referencia(candidato.pedido)};
    guardar(sucursal,nuevo);
    let confirmo=false;
    try{confirmo=await deps.imprimir('COMANDA DE COCINA',texto);}catch{}
    if(!confirmo){
     guardar(sucursal,{...nuevo,activo:false});
     problema='Impresión pausada. Revisa la impresora y, si no salió la última comanda, imprímela manualmente.';
    }
   });
  }
  return {estado,probar,activar,pausar,avanzar};
 }
 if(typeof module==='object'&&module.exports){module.exports={crearControl,clavePedido,cola,registroNuevo};return;}
 root.ukiCrearImpresionCocina=function(deps){
  const estacion=()=>{
   const ua=root.navigator.userAgent;
   return new URLSearchParams(root.location.search).get('impresora')==='cocina'&&
    /Windows NT/.test(ua)&&/\bChrome\//.test(ua)&&!/(?:Edg|OPR)\//.test(ua)&&Boolean(root.navigator.locks);
  };
  const listo=()=>root.document.visibilityState==='visible'&&root.navigator.onLine&&deps.sincronizado()&&!deps.ocupado();
  const boton=(accion,etiqueta,inhabilitado)=>'<button type="button" class="sm'+(accion==='activar'?' ok':'')+'" data-accion="'+accion+'"'+(inhabilitado?' disabled':'')+'>'+etiqueta+'</button>';
  function contenido(){
   const s=ctrl.estado();
   if(!s.estacion)return '<p class="muted">Abre el acceso de Cocina en el computador de la impresora para habilitar el envío automático.</p>'+
    '<a href="./Abrir-Cocina-UKI.cmd" download>Abrir Cocina en Windows (descargar)</a>';
   const bloqueado=s.ocupado||!s.disponible;
   const estado=s.problema||(!s.disponible?'Esperando una conexión sincronizada y la ventana de Cocina abierta.':
    s.activo?'Activa en este computador. Deja esta ventana abierta.':
    s.prueba?'Confirma la activación solo si la prueba salió sola en la térmica.':'Haz una prueba antes de activar.');
   return '<p role="status">'+deps.esc(estado)+'</p>'+
    (s.ultima?'<p class="muted">Última comanda enviada al navegador: '+deps.esc(s.ultima)+'</p>':'')+
    (s.activo?boton('pausar','Pausar',s.ocupado):
     boton('probar','Imprimir prueba',bloqueado)+(s.prueba?boton('activar','Salió sola · Activar',bloqueado):''))+
    '<small class="muted">Usa un solo computador por sucursal. Los pedidos que ya estaban en Cocina al activar no se imprimen solos. Puedes imprimirlos desde Pedidos.</small>';
  }
  let ultimaVista='',ultimoElemento=null;
  function mostrar(){
   const el=root.document.getElementById('ukiImpresionAutoControles');
   if(!el)return;
   const html=contenido();
   if(el===ultimoElemento&&html===ultimaVista)return;
   ultimoElemento=el;ultimaVista=html;el.innerHTML=html;
  }
  function imprimir(titulo,texto){
   return new Promise(resolve=>{
    let timer,terminado=false;
    const fin=ok=>{if(terminado)return;terminado=true;root.clearTimeout(timer);root.removeEventListener('afterprint',despues);resolve(ok);};
    const despues=()=>fin(true);
    root.addEventListener('afterprint',despues,{once:true});
    timer=root.setTimeout(()=>fin(false),18000);
    try{deps.imprimir(titulo,texto);}catch{fin(false);}
   });
  }
  // Posponer el acceso a localStorage hasta usar la estación.
  const almacen={getItem:k=>root.localStorage.getItem(k),setItem:(k,v)=>root.localStorage.setItem(k,v)};
  const ctrl=crearControl({...deps,estacion,listo,almacen,mostrar,imprimir,candado:(nombre,f)=>root.navigator.locks.request(nombre,{mode:'exclusive',ifAvailable:true},lock=>lock?f():undefined)});
  if(estacion())root.setInterval(()=>{mostrar();void ctrl.avanzar();},1200);
  return {
   html:()=>'<section class="card" aria-label="Impresión automática"><h3>🖨️ Impresión automática</h3>'+
    '<div id="ukiImpresionAutoControles" onclick="window.ukiCocinaDelivery.accionImpresora(event)">'+contenido()+'</div></section>',
   accion:event=>{
    const accion=event.target.closest?.('button')?.dataset.accion;
    if(['probar','activar','pausar'].includes(accion))void ctrl[accion]();
   }
  };
 };
})(typeof window!=='undefined'?window:globalThis);
