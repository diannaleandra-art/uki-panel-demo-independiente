(function(root){
 'use strict';
 const SEDE='Uki La Serena';
 const CAMPO='operacionCocinaDeliveryV1';
 const URL_API='https://uki-sushi-pedidos.vercel.app/api/repartidores-serena-v1';
 const UUID=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
 const estados={asignado:'Por aceptar',aceptado:'Aceptado',rechazado:'No aceptado',en_camino:'En camino',entregado:'Entregado por el repartidor',retirado:'Asignación retirada'};
 function candidato(p,sede,periodo,transferencia){
  return Boolean(p&&sede===SEDE&&p.suc===SEDE&&p.modalidad==='Delivery'&&p.estado==='Pendiente'&&!p.esPremio&&
   periodo(p)&&(!transferencia(p)||p.pagado===true)&&p[CAMPO]?.modalidad==='Delivery'&&
   ['listo','asignado','en_camino'].includes(p[CAMPO]?.estado));
 }
 async function pedidoKey(p,crypto=root.crypto){
  const remoto=p.cartaSolicitudRemotaId||p.seguimientoSolicitudId;
  if(UUID.test(remoto||''))return remoto.toLowerCase();
  const id=Number(p.id),ts=Date.parse(p.fechaISO);
  if(!Number.isSafeInteger(id)||id<1||!Number.isFinite(ts))throw Error('No se pudo identificar el pedido para reparto.');
  const bytes=new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(['uki-reparto-v1',p.suc,id,ts]))));
  const x=Array.from(bytes.slice(0,16),n=>n.toString(16).padStart(2,'0')).join('');
  return [x.slice(0,8),x.slice(8,12),x.slice(12,16),x.slice(16,20),x.slice(20,32)].join('-');
 }
 function motivoRetiro(p,reparto,transferencia,saldo){
  if(!p||p.suc!==SEDE||!reparto||!['asignado','aceptado','rechazado','en_camino'].includes(reparto.estado))return '';
  if(p.estado==='Cancelado')return 'cancelado';
  if(p.modalidad==='Retiro'||p.modalidad==='Consumo en local')return 'retiro';
  if(p.modalidad!=='Delivery'||p.estado!=='Pendiente')return '';
  if(transferencia(p)&&p.pagado!==true)return 'pendiente_pago';
  const monto=saldo(p);
  return Number.isSafeInteger(monto)&&monto>=0&&monto!==reparto.cobrar?'saldo':'';
 }
 function detalle(p,datos,rom,folio,saldo){
  const tel=String(datos.telefono||'').replace(/\D/g,'');
  if(!datos.direccion||!/^\d{8,15}$/.test(tel)||!Number.isSafeInteger(saldo)||saldo<0)
   throw Error('Completa la dirección, el teléfono y el saldo en el pedido antes de asignarlo.');
  return {marca:rom?'romo':'uki',folio,cliente:String(p.cliente||'Cliente'),direccion:datos.direccion,telefono:tel,cobrar:saldo,mapa:datos.gps||''};
 }
 if(typeof module==='object'&&module.exports){module.exports={candidato,pedidoKey,detalle,motivoRetiro};return;}
 root.ukiCrearBandejaRepartidor=function(deps){
  const $=tag=>document.createElement(tag);
  const el=(tag,txt)=>{const n=$(tag);if(txt)n.textContent=txt;return n;};
  const vigente=()=>deps.sucursal()===SEDE&&!root.UkiContextoSerena?.enabled&&deps.sincronizado();
  let dialog=null,notificacion=null,cuerpo=null;
  function boton(txt,fn){
   const b=el('button',txt);b.type='button';b.className='sm';b.addEventListener('click',fn);return b;
  }
  async function api(body,coincide=()=>true){
   if(!vigente()||!coincide())throw Error('Primero conecta el panel de La Serena a la nube.');
   const t=await deps.token();
   if(!t||!vigente()||!coincide())throw Error('Este equipo no tiene permiso para repartir desde La Serena.');
   const r=await fetch(URL_API,{method:'POST',cache:'no-store',redirect:'error',
    headers:{'Content-Type':'application/json',Authorization:'Bearer '+t},body:JSON.stringify(body),signal:AbortSignal.timeout(12000)});
   const x=await r.json().catch(()=>({}));
   if(!r.ok||!x.ok)throw Error(x.error||'No se pudo actualizar el reparto.');
   return x;
  }
  function abrir(titulo){
   if(dialog?.open)dialog.close();
   dialog?.remove();
   dialog=$('dialog');dialog.className='fondo-dialog';dialog.setAttribute('aria-label',titulo);
   const cab=el('div');cab.className='fondo-actions';
   cab.append(el('h2',titulo),boton('Cerrar',()=>dialog.close()));
   notificacion=el('p');notificacion.setAttribute('role','status');
   cuerpo=el('div');dialog.append(cab,notificacion,cuerpo);document.body.append(dialog);dialog.showModal();
   return {modal:dialog,note:notificacion,body:cuerpo};
  }
  function despacio(p,ui,accion){
   return async e=>{
    const b=e.currentTarget;b.disabled=true;ui.note.textContent='Guardando…';
    try{await accion();}catch(error){ui.note.textContent=error.message;}
    finally{b.disabled=false;}
   };
  }
  async function gestionar(){
   const ui=abrir('Enlaces de repartidores');
   const input=$('input');input.placeholder='Nombre del repartidor';input.maxLength=60;input.setAttribute('aria-label','Nombre del repartidor');
   const lista=el('div');
   async function pintar(){
    const x=await api({action:'panel'});
    lista.replaceChildren(...x.repartidores.map(persona=>{
     const row=el('p',persona.nombre+' ');
     row.append(boton('Desactivar enlace',despacio(null,ui,async()=>{
      if(!root.confirm('¿Desactivar el acceso de '+persona.nombre+'? Revisa sus repartos pendientes antes de reasignarlos.')){ui.note.textContent='';return;}
      await api({action:'revocar',repartidorId:persona.id});ui.note.textContent='Enlace desactivado.';await pintar();
     })));
     return row;
    }));
   }
   ui.body.append(input,boton('Crear enlace fijo',despacio(null,ui,async()=>{
    const nombre=input.value.trim();if(nombre.length<2)throw Error('Escribe el nombre del repartidor.');
    const r=await api({action:'crear',nombre});
    const link=$('input');link.readOnly=true;link.value=r.enlace;link.setAttribute('aria-label','Enlace privado del repartidor');
    ui.body.prepend(link,boton('Copiar enlace',async()=>{try{await navigator.clipboard.writeText(r.enlace);ui.note.textContent='Enlace copiado.';}catch{link.select();ui.note.textContent='Selecciona el enlace y cópialo.';}}));
    input.value='';ui.note.textContent='Comparte este enlace solo con '+r.nombre+'.';await pintar();
   })),lista);
   try{await pintar();}catch(e){ui.note.textContent=e.message;}
  }
  function find(id){
   const xs=deps.pedidos().filter(p=>p.suc===SEDE&&p.id===id);
   return xs.length===1&&candidato(xs[0],deps.sucursal(),deps.periodo,deps.transferencia)?xs[0]:null;
  }
  async function asignar(id){
   const p=find(id);if(!p||!vigente()){deps.aviso('El delivery todavía no está listo o el panel no está sincronizado.');return;}
   const ui=abrir('Asignar · '+deps.folio(p));
   try{
    const key=await pedidoKey(p);
    async function pintar(){
     const datos=await api({action:'panel'});
     const reparto=datos.repartos.find(x=>x.pedido_key===key);
     const sel=$('select');sel.setAttribute('aria-label','Repartidor');
     sel.append(el('option','Elige al repartidor'));sel.options[0].value='';
     for(const q of datos.repartidores){const opt=el('option',q.nombre);opt.value=q.id;sel.append(opt);}
     const lock=['aceptado','en_camino','entregado'].includes(reparto?.estado);
     const label=el('p',reparto?estados[reparto.estado]||'Asignado':'Sin asignación');
     const b=boton('Asignar',despacio(p,ui,async()=>{
      if(!sel.value)throw Error('Elige un repartidor.');
      const actual=find(id),revision=deps.revision();
      if(!actual||!vigente()||!Number.isSafeInteger(revision)||await pedidoKey(actual)!==key)throw Error('El pedido cambió. Vuelve a abrirlo.');
      const sigue=()=>find(id)===actual&&deps.revision()===revision;
      await api({action:'asignar',pedidoKey:key,repartidorId:sel.value,
       detalle:detalle(actual,deps.datos(actual),deps.esRomo(actual),deps.folio(actual),deps.saldo(actual))},sigue);
      ui.note.textContent='El pedido ya aparece en la bandeja del repartidor.';await pintar();
     }));
     b.disabled=lock;
     ui.body.replaceChildren(label,sel,b,boton('Actualizar estado',despacio(p,ui,async()=>{await pintar();ui.note.textContent='';})));
     if(reparto&&!['retirado','entregado'].includes(reparto.estado)){
      ui.body.append(boton('Retirar asignación',despacio(p,ui,async()=>{
       if(!root.confirm('¿Retirar este pedido de la bandeja del repartidor?')){ui.note.textContent='';return;}
       await api({action:'retirar',pedidoKey:key});ui.note.textContent='Asignación retirada.';await pintar();
      })));
     }
    }
    await pintar();
   }catch(e){ui.note.textContent=e.message;}
  }
  let conciliando=false,ultimaRevision=0;
  async function conciliar(revision){
   if(conciliando||!vigente()||!Number.isSafeInteger(revision)||revision===ultimaRevision||deps.revision()!==revision)return;
   const actual=()=>vigente()&&deps.revision()===revision;
   conciliando=true;
   try{
    const {repartos}=await api({action:'panel'},actual);
    if(!actual())return;
    const activos=new Map(repartos.filter(x=>['asignado','aceptado','rechazado','en_camino'].includes(x.estado)).map(x=>[x.pedido_key,x]));
    if(!activos.size){ultimaRevision=revision;return;}
    const conocidos=new Map(),duplicados=new Set();
    for(const p of deps.pedidos()){
     if(p.suc!==SEDE)continue;
     try{
      const key=await pedidoKey(p);
      if(!activos.has(key))continue;
      if(conocidos.has(key))duplicados.add(key);
      else conocidos.set(key,p);
     }catch{}
    }
    const cambios=[];
    for(const [key,p] of conocidos){
     if(duplicados.has(key))continue;
     const fila=activos.get(key),motivo=motivoRetiro(p,fila,deps.transferencia,deps.saldo);
     if(motivo)cambios.push({key,version:fila.version,motivo,...(motivo==='saldo'?{cobrar:deps.saldo(p)}:{})});
    }
    let total=0;
    for(let i=0;i<cambios.length;i+=12){
     if(!actual())return;
     const lote=cambios.slice(i,i+12);
     const {retirados}=await api({action:'conciliar',cambios:lote},actual);
     total+=retirados.length;
     // Una versión distinta significa que el repartidor actuó entre lectura y conciliación.
     // Volver a comparar con la misma revisión de nube en el siguiente intento.
     if(retirados.length!==lote.length)return;
    }
    ultimaRevision=revision;
    if(total)deps.aviso(total===1?'Se retiró un pedido de la bandeja del repartidor.':'Se retiraron '+total+' pedidos de la bandeja de repartidores.');
   }catch{}finally{conciliando=false;}
  }
  return {gestionar,asignar,conciliar,candidato:p=>candidato(p,deps.sucursal(),deps.periodo,deps.transferencia)};
 };
})(typeof window!=='undefined'?window:globalThis);
