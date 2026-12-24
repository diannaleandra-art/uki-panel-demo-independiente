(function(root){
 'use strict';
 const SUCURSAL='Uki La Serena';
 const REGIMIENTO='Uki Regimiento Arica';
 const habilitada=sucursal=>sucursal===SUCURSAL||sucursal===REGIMIENTO;
 const esMarcaRomo=(p,esRomo)=>p?.marcaCarta==='romo'||esRomo(p);
 const CAMPO='operacionCocinaDeliveryV1';
 const estado=p=>p?.[CAMPO]?.modalidad===p?.modalidad?p?.[CAMPO]?.estado||'nuevo':'nuevo';
 const bloqueaPago=(p,esTransferencia)=>{
  if(!p||p.mpAceptacionPendienteV1===true)return true;
  const nativo=p.mpIngresoPendienteV1===true||!!p.mpReference||!!p.mercadoPago?.reference;
  if(nativo){
   const registros=p.nav24CobrosV1,recibo=registros?.[0],mp=p.mercadoPago;
   const tienda=p.marcaCarta==='romo'?'romo:serena':p.suc===REGIMIENTO?'uki:arica':'uki:serena';
   return !(p.pagado===true&&Array.isArray(registros)&&registros.length===1&&recibo?.source==='mp-server-confirmed'&&
    recibo.method==='Mercado Pago'&&recibo.kind==='completo'&&recibo.store===tienda&&
    !!p.mpReference&&recibo.reference===p.mpReference&&mp?.reference===p.mpReference&&
    !!recibo.providerId&&mp.providerId===recibo.providerId&&Number.isSafeInteger(p.total)&&p.total>0&&
    recibo.amount===p.total&&mp.amount===p.total&&mp.approvedAt===recibo.verifiedAt);
  }
  return (p.medio==='Mercado Pago'||esTransferencia(p))&&p.pagado!==true;
 };
 function puedeOperar(p,{sucursal,periodo,esRomo}){
  return Boolean(p&&habilitada(sucursal)&&p.suc===sucursal&&p.estado==='Pendiente'&&
   !p.esPremio&&(sucursal===SUCURSAL||!esMarcaRomo(p,esRomo))&&periodo(p)&&Number.isSafeInteger(p.id)&&p.id>0&&
   Array.isArray(p.productos)&&p.productos.some(x=>x?.nombre));
 }
 function vista(p,ctx){
  if(!puedeOperar(p,ctx)||bloqueaPago(p,ctx.esTransferencia))return null;
  const e=estado(p);
  if(['nuevo','preparando'].includes(e))return 'cocina';
  if(e==='listo'&&p.modalidad!=='Delivery')return 'retiro';
  if(['listo','asignado','en_camino'].includes(e)&&p.modalidad==='Delivery')return 'delivery';
  return null;
 }
 function documentosParaImpresion(p,ctx,bloqueado){
  if(!p||!habilitada(ctx.sucursal)||p.suc!==ctx.sucursal||!['Pendiente','Entregado'].includes(p.estado)||p.esPremio||
     (ctx.sucursal!==SUCURSAL&&esMarcaRomo(p,ctx.esRomo))||!ctx.periodo(p)||bloqueado?.(p)||bloqueaPago(p,ctx.esTransferencia)||
     !Array.isArray(p.productos)||!p.productos.some(x=>x?.nombre))return [];
  const documentos=[];
  const carril=vista(p,ctx);
  const precomandaConfirmada=!!p.mpReference&&p.mpPrecomandaConfirmadaV1===p.mpReference&&!!p.mpAceptadoEnV1;
  if(carril==='cocina'&&!precomandaConfirmada)documentos.push('cocina');
  if(p.pagado===true)documentos.push('cuenta');
  if(carril==='delivery'&&['asignado','en_camino'].includes(estado(p))&&String(p[CAMPO]?.repartidor||'').trim())
   documentos.push('repartidor');
  return documentos;
 }
 function siguiente(p,accion,ctx,{repartidor='',responsable='',ahora=()=>new Date()}={}){
  const carril=vista(p,ctx),e=estado(p);
  const nombre=String(repartidor||'').replace(/[\u0000-\u001f\u007f]/g,' ').trim().slice(0,60);
  const permitida=(accion==='preparando'&&carril==='cocina'&&e==='nuevo')||
   (accion==='listo'&&carril==='cocina'&&e==='preparando')||
   (accion==='asignado'&&carril==='delivery'&&['listo','asignado'].includes(e)&&nombre.length>=2)||
   (accion==='en_camino'&&carril==='delivery'&&e==='asignado'&&Boolean(p[CAMPO]?.repartidor));
  if(!permitida)return null;
  const n={...(p[CAMPO]?.modalidad===p.modalidad?p[CAMPO]:{}),estado:accion,modalidad:p.modalidad,actualizadoEn:ahora().toISOString(),responsable:String(responsable||'').slice(0,80)};
  if(accion==='asignado')n.repartidor=nombre;
  return n;
 }
 const etiquetas={nuevo:'Por preparar',preparando:'En preparación',listo:'Listo',asignado:'Asignado',en_camino:'En camino'};
 if(typeof module==='object'&&module.exports){module.exports={CAMPO,SUCURSAL,estado,vista,siguiente,documentosParaImpresion};return;}
 root.ukiCrearCocinaDelivery=function(deps){
  let tipo='',guardando=false;
  const escapar=deps.esc;
  const hab=()=>habilitada(deps.sucursal())&&!root.UkiContextoSerena?.enabled;
  const contexto=()=>({sucursal:deps.sucursal(),periodo:deps.periodo,esRomo:deps.esRomo,esTransferencia:deps.esTransferencia});
  const impresora=root.ukiCrearImpresionCocina?.({...deps,
   enCocina:()=>hab()&&tipo==='cocina',
   ocupado:()=>!hab()||guardando||deps.ocupado(),
   documentos:p=>documentosParaImpresion(p,contexto(),deps.comandaBloqueada)
  });
  const azul=(label,action,id)=>'<button type="button" class="sm ok" '+(guardando?'disabled ':'')+'onclick="window.ukiCocinaDelivery.actuar('+id+',\''+action+'\')">'+label+'</button>';
  function pestanas(){
   if(!hab())return '';
   return '<div class="chips" role="group" aria-label="Vistas del pedido · '+escapar(deps.sucursal())+'">'+
    [['','Pedidos'],['cocina','🍣 Cocina'],['delivery','🛵 Delivery']].map(([id,n])=>
     '<button type="button" class="chip'+(tipo===id?' on':'')+'" aria-pressed="'+(tipo===id)+'" onclick="window.ukiCocinaDelivery.abrir(\''+id+'\')">'+n+'</button>').join('')+'</div>';
  }
  function tarjeta(p,lane){
   const id=p.id,e=estado(p),repartidor=p[CAMPO]?.repartidor;
   const detalle=deps.comanda(p);
   const salida=lane==='delivery'?deps.entrega(p):null;
   let botones='';
   if(lane==='cocina')botones=e==='nuevo'?azul('Empezar preparación','preparando',id):azul('Marcar listo','listo',id);
   if(lane==='retiro')botones=azul('Confirmar entrega','entregar',id);
   if(lane==='delivery'){
    if(e==='listo'||e==='asignado')botones+=azul(repartidor?'Cambiar repartidor':'Asignar repartidor','asignado',id);
    if(e==='asignado')botones+=azul('Marcar en camino','en_camino',id);
    if(e==='en_camino')botones+=azul('Confirmar entrega','entregar',id);
   }
   const romo=esMarcaRomo(p,deps.esRomo);
   const marca=romo?'Romo’s Sushi':'Uki Sushi';
   return '<article class="card order-card"><h3><span class="uki-operacion-marca'+(romo?' uki-operacion-romo':'')+'">'+escapar(marca)+'</span> · '+escapar(deps.referencia(p))+' · '+escapar(p.modalidad)+'</h3>'+
    '<p><b>'+escapar(etiquetas[e]||'Pendiente')+'</b>'+(repartidor?' · '+escapar(repartidor):'')+' · '+(p.pagado?'Pagado':'Por cobrar')+'</p>'+
    (lane==='delivery'?'<p><b>Cliente:</b> '+escapar(p.cliente||'No indicado')+'<br><b>Dirección:</b> '+escapar(salida?.direccion||'No registrada')+
      (salida?.gps?' · <a target="_blank" rel="noopener noreferrer" href="'+escapar(salida.gps)+'">Abrir mapa</a>':'')+'</p>':
      '<pre style="white-space:pre-wrap;overflow-wrap:anywhere">'+escapar(detalle||'Sin comanda')+'</pre>')+
    '<div class="chips">'+botones+'</div>'+
    (lane==='delivery'?deps.compartir(p):'<button type="button" class="sm" onclick="ukiCopiarComandaCocina('+id+')">Copiar comanda</button>')+'</article>';
  }
  function render(){
   if(!hab()||!tipo)return '';
   const ctx=contexto(),lista=deps.pedidos().filter(p=>vista(p,ctx)===(tipo==='cocina'?'cocina':'delivery'));
   const listos=tipo==='cocina'?deps.pedidos().filter(p=>vista(p,ctx)==='retiro'):[];
   const pendientes=deps.pedidos().filter(p=>puedeOperar(p,ctx)&&bloqueaPago(p,ctx.esTransferencia)).length;
   return pestanas()+'<div class="section-head"><h2>'+(tipo==='cocina'?'Cocina':'Delivery')+' · '+escapar(ctx.sucursal)+'</h2><p>'+(ctx.sucursal===SUCURSAL?'Uki y Romo · Caja compartida':'Pedidos de esta sucursal')+'</p></div>'+
    (tipo==='cocina'&&impresora?impresora.html():'')+
    (!deps.sincronizado()?'<p class="card" role="status">Esperando la sincronización. No cambies el estado hasta que vuelva la conexión.</p>':'')+
    (tipo==='cocina'&&pendientes?'<p class="muted">'+pendientes+' pedido(s) con pago en verificación. Aún no pasan a cocina; no volver a cobrar Mercado Pago.</p>':'')+
    (lista.map(p=>tarjeta(p,tipo)).join('')||'<p class="card">No hay pedidos en esta vista.</p>')+
    (listos.length?'<h3>Listos para retirar o servir</h3>'+listos.map(p=>tarjeta(p,'retiro')).join(''):'');
  }
  function abrir(x){if(!hab()||!['','cocina','delivery'].includes(x))return;tipo=x;deps.render();}
  async function actuar(id,accion){
   if(!hab()||!tipo||guardando||deps.ocupado())return;
   const ctx=contexto();
   const uno=()=>{
    const coincidencias=deps.pedidos().filter(p=>p.id===id&&p.suc===ctx.sucursal);
    return coincidencias.length===1?coincidencias[0]:null;
   };
   const p=uno(),lane=vista(p,ctx);
   if((tipo==='cocina'&&!['cocina','retiro'].includes(lane))||(tipo==='delivery'&&lane!=='delivery'))return;
   const enRevision=()=>deps.sincronizado()&&hab()&&deps.sucursal()===ctx.sucursal&&!deps.ocupado()&&uno()===p;
   if(!enRevision()){deps.aviso('El pedido cambió o todavía se está sincronizando. Revisa el panel.');return;}
   if(accion==='entregar'){
    if((lane==='retiro'&&estado(p)==='listo')||(lane==='delivery'&&estado(p)==='en_camino')){
     guardando=true;try{await deps.entregar(id);}finally{guardando=false;deps.render();}
    }return;
   }
   const nombre=accion==='asignado'?root.prompt('Nombre del repartidor',p[CAMPO]?.repartidor||''):'';
   if(nombre===null)return;
   const n=siguiente(p,accion,ctx,{repartidor:nombre,responsable:deps.responsable()});
   if(!n||!enRevision()){deps.aviso('No se pudo cambiar ese estado. Revisa el pedido y el nombre del repartidor.');return;}
   guardando=true;
   const anterior=p[CAMPO];
   p[CAMPO]=n;
   try{
    const ok=await deps.guardar();
    if(!ok){if(p[CAMPO]===n){if(anterior)p[CAMPO]=anterior;else delete p[CAMPO];}return;}
   }finally{guardando=false;deps.render();}
  }
  return {pestanas,render,abrir,actuar,accionImpresora:event=>impresora?.accion(event),reiniciar:()=>{tipo='';}};
 };
})(typeof window!=='undefined'?window:globalThis);

