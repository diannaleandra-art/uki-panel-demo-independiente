(function(root){
 'use strict';
 const PREFIJO='uki-impresion-cocina-v1:';
 const LOCK='uki-impresion-cocina-v1';
 const sucursales=new Set(['Uki La Serena','Uki Regimiento Arica']);
 const titulos=Object.freeze({cocina:'COMANDA DE COCINA',cuenta:'CUENTA DEL CLIENTE',repartidor:'COMANDA DEL REPARTIDOR'});
 const marca=p=>p.marcaCarta==='romo'?'romo':'uki';
 function clavePedido(p){
  const remoto=String(p.cartaSolicitudRemotaId||'');
  if(/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(remoto))return 'carta:'+remoto.toLowerCase();
  const fecha=Number(p.registradoEn);
  return Number.isSafeInteger(p.id)&&p.id>0&&Number.isSafeInteger(fecha)&&fecha>0?
   marca(p)+':'+p.id+':'+fecha:'';
 }
 function trabajos(pedidos,sucursal,elegible,documentos){
  if(!sucursales.has(sucursal)||!Array.isArray(pedidos))return [];
  const todos=new Map();
  for(const p of pedidos){
   if(!p||p.suc!==sucursal)continue;
   const clave=clavePedido(p);
   if(!clave)continue;
   todos.set(clave,todos.has(clave)?null:p);
  }
  return Array.from(todos).flatMap(([clave,pedido])=>{
   if(!pedido)return [];
   const tipos=documentos?documentos(pedido):elegible(pedido)?['cocina']:[];
   return [...new Set(tipos)].filter(tipo=>Object.hasOwn(titulos,tipo)).map(tipo=>({
    // La clave de Cocina no cambia con esta actualización ni con la impresión del cobro.
    clave:tipo==='cocina'?clave:tipo+'|'+clave,pedido,tipo
   }));
  })
   .sort((a,b)=>Number(a.pedido.registradoEn)-Number(b.pedido.registradoEn));
 }
 function cola(pedidos,{sucursal,elegible,documentos,registro}){
  if(!registro?.activo)return [];
  const vistos=new Set(registro.vistos);
  return trabajos(pedidos,sucursal,elegible,documentos).filter(x=>!vistos.has(x.clave));
 }
 function registroNuevo(pedidos,sucursal,elegible,documentos){
  return {version:1,activo:true,documentos:!!documentos,
   vistos:trabajos(pedidos,sucursal,elegible,documentos).map(x=>x.clave),ultima:''};
 }
 function crearControl(deps){
  let ocupado=false,pruebaOk='',problema='',pendientesDatos=0;
  const leer=s=>{
   const valor=deps.almacen.getItem(PREFIJO+s);
   if(valor===null)return null;
   const r=JSON.parse(valor);
   if(r?.version!==1||typeof r.activo!=='boolean'||!Array.isArray(r.vistos)||
     !r.vistos.every(v=>typeof v==='string')||typeof r.ultima!=='string')throw Error('No se pudo leer el registro de esta impresora.');
   return r;
  };
  const guardar=(s,r)=>deps.almacen.setItem(PREFIJO+s,JSON.stringify(r));
  const contexto=s=>sucursales.has(s)&&deps.sucursal()===s&&deps.estacion()&&
   (!!deps.documentos||deps.enCocina());
  const notificar=()=>deps.mostrar();
  function estado(){
   const s=deps.sucursal(),estacion=contexto(s);
   let registrado=null;
   if(estacion)try{registrado=leer(s);}catch{problema='No se pudo leer el registro. Usa Imprimir manualmente.';}
   const disponible=estacion&&deps.listo();
   return {estacion,disponible,ocupado,activo:registrado?.activo===true,prueba:pruebaOk===s,problema,pendientesDatos,ultima:registrado?.ultima||''};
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
    if(!deps.enCocina()||!deps.listo()||leer(s)?.activo)return;
    problema='';pruebaOk='';
    const ok=await deps.imprimir('PRUEBA DE IMPRESIÓN','Cocina · '+s+'\nSi este papel salió sin tocar Imprimir, confirma la prueba en el panel.');
    if(ok&&contexto(s))pruebaOk=s;
    else problema='No se pudo confirmar la prueba en el navegador. Abre de nuevo el acceso de Cocina.';
   });
  }
  function activar(){
   return conTurno(s=>{
    if(pruebaOk!==s||!deps.enCocina()||!deps.listo()||leer(s)?.activo)return;
    guardar(s,registroNuevo(deps.pedidos(),s,deps.elegible,deps.documentos));
    pruebaOk='';problema='';pendientesDatos=0;
   });
  }
  function pausar(){
   return conTurno(s=>{
    const r=leer(s);
    if(r?.activo)guardar(s,{...r,activo:false});
    pruebaOk='';problema='';pendientesDatos=0;
   });
  }
  function avanzar(){
   const s=deps.sucursal();
   if(!contexto(s)||ocupado||!deps.listo())return Promise.resolve();
   const trabajosPendientes=r=>cola(deps.pedidos(),{sucursal:s,elegible:deps.elegible,documentos:deps.documentos,registro:r});
   const requiereIniciar=r=>!!deps.documentos&&!!r?.activo&&r.documentos!==true;
   // No encolar cerraduras en cada sondeo cuando no hay nada por despachar.
   try{
    const r=leer(s);
    if(!requiereIniciar(r)&&!trabajosPendientes(r).length){
     if(pendientesDatos){pendientesDatos=0;notificar();}
     return Promise.resolve();
    }
   }catch{problema='No se pudo leer el registro. Usa Imprimir manualmente.';notificar();return Promise.resolve();}
   return conTurno(async sucursal=>{
    if(sucursal!==s||!deps.listo())return;
    let registro=leer(sucursal);
    if(requiereIniciar(registro)){
     // Conservar Cocina y omitir cuentas y entregas históricas en la estación ya activada.
     const anteriores=trabajosPendientes(registro).filter(x=>x.tipo!=='cocina').map(x=>x.clave);
     registro={...registro,documentos:true,vistos:[...registro.vistos,...anteriores]};
     guardar(sucursal,registro);
    }
    let candidato,texto;
    pendientesDatos=0;
    for(const x of trabajosPendientes(registro)){
     let contenido;
     try{contenido=x.tipo==='cocina'?deps.comanda(x.pedido):deps.textoDocumento?.(x.tipo,x.pedido);}catch{}
     if(typeof contenido!=='string'||!contenido.trim()){pendientesDatos++;continue;}
     candidato=x;texto=contenido;break;
    }
    if(!candidato||!contexto(sucursal))return;
    // Anotar antes de enviar para que una recarga o pestaña duplicada no lo repita.
    // El navegador no confirma si la impresora llegó a sacar el papel.
    const titulo=titulos[candidato.tipo];
    const nuevo={...registro,vistos:[...registro.vistos,candidato.clave],ultima:titulo+' · '+deps.referencia(candidato.pedido)};
    guardar(sucursal,nuevo);
    let confirmo=false;
    try{confirmo=await deps.imprimir(titulo,texto);}catch{}
    if(!confirmo){
     guardar(sucursal,{...nuevo,activo:false});
     problema='Impresión pausada. Revisa la impresora y, si no salió el último documento, imprímelo manualmente.';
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
    (s.ultima?'<p class="muted">Último documento enviado al navegador: '+deps.esc(s.ultima)+'</p>':'')+
    (s.activo&&s.pendientesDatos?'<p class="muted">Hay documentos sin datos suficientes para imprimir. Revisa el pedido.</p>':'')+
    (s.activo?boton('pausar','Pausar',s.ocupado):
     boton('probar','Imprimir prueba',bloqueado)+(s.prueba?boton('activar','Salió sola · Activar',bloqueado):''))+
    '<small class="muted">Usa un solo computador por sucursal. Los documentos anteriores a la activación no se imprimen solos. Puedes imprimirlos desde Pedidos.</small>';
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
