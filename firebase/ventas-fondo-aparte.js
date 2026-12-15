(()=>{
 'use strict';
 const money=n=>'$'+Number(n).toLocaleString('es-CL');
 const day=d=>new Intl.DateTimeFormat('es-CL',{dateStyle:'full',timeZone:'UTC'}).format(new Date(d+'T12:00:00Z'));
 const stamp=d=>new Intl.DateTimeFormat('es-CL',{dateStyle:'short',timeStyle:'short',timeZone:'America/Santiago'}).format(new Date(d));
 const today=()=>new Intl.DateTimeFormat('sv-SE',{year:'numeric',month:'2-digit',day:'2-digit',timeZone:'America/Santiago'}).format(new Date());
 const presets=[['Handroll clásico',1500],['Handroll premium',1800]];
 function add(parent,tag,label,cls){
  const n=document.createElement(tag);if(label)n.textContent=label;if(cls)n.className=cls;parent.append(n);return n;
 }
 function button(parent,label,call){
  const n=add(parent,'button',label,'sm');n.type='button';n.onclick=call;return n;
 }
 function field(parent,label,type,props={}){
  const w=add(parent,'label',label,'fondo-field');const n=add(w,'input');n.type=type;Object.assign(n,props);return n;
 }
 const saldo=n=>Number(n)<0?'A favor '+money(-Number(n)):Number(n)===0?'Al día · $0':'Por pagar '+money(n);
 const fecha=d=>d.split('-').reverse().join('/');
 const inicioHistorial='2000-01-01'; // Primer año admitido por el fondo.
 const detallePartida=p=>p.cantidad+' × '+p.concepto+' · '+money(p.unitario)+' c/u = '+money(p.cantidad*p.unitario);
 function desgloseCompra(v){
  const fondo=Number(v.subtotal??v.cargo);
  const delivery=v.delivery===null||v.delivery===undefined||v.delivery===''?null:Number(v.delivery);
  const conocido=Number.isFinite(delivery);
  return {fondo,delivery:conocido?delivery:null,total:conocido?fondo+delivery:null};
 }
 const muestraMonto=n=>n===null?'No registrado':money(n);
 const totalPedido=n=>n===null?'No disponible sin delivery registrado':money(n);
 function detalle(v,sucursal,cliente){
  const montos=desgloseCompra(v);
  return ['DETALLE DE COMPRA','Local de salida · '+sucursal,
   ...(cliente?['Cliente · '+cliente]:[]),'Entrega · '+day(v.fecha_entrega)+(v.hora_entrega?' a las '+v.hora_entrega:''),
   'Recibe · '+v.recibe,'Responsable del envío · '+(v.responsable||'No registrado'),'',
   ...(Array.isArray(v.partidas)&&v.partidas.length?v.partidas.map(detallePartida):['Sin detalle de productos registrado']),
   '','Subtotal sin delivery (productos y adicionales) · '+money(montos.fondo),'Delivery · '+muestraMonto(montos.delivery),
   'TOTAL DE LA COMPRA CON DELIVERY · '+totalPedido(montos.total),
   v.pagado_en?'Pago registrado':v.cliente_id?'Compra agregada a la cuenta del cliente':'Por cobrar'];
 }
 const estadosHistorial={'':'Todas',por_cobrar:'Por cobrar',pagado:'Pagadas',en_cuenta:'En cuenta'};
 const periodoHistorial=({desde,hasta})=>desde&&hasta?'Del '+fecha(desde)+' al '+fecha(hasta):
  desde?'Desde '+fecha(desde):hasta?'Hasta '+fecha(hasta):'Todo el historial';
 function mesHistorialDe(d){
  const [y,m]=d.split('-').map(Number);
  return [d.slice(0,7)+'-01',new Date(Date.UTC(y,m,0)).toISOString().slice(0,10)];
 }
 function lineasHistorial(rows,sucursal,filtro,totales){
  const out=['HISTORIAL DEL FONDO APARTE','Local · '+sucursal,periodoHistorial(filtro),
   'Estado · '+estadosHistorial[filtro.estado],'Compras incluidas · '+rows.length];
  for(const venta of rows)out.push('','Compra · '+fecha(venta.fecha_entrega)+' · '+venta.hora_entrega,
   ...detalle(venta,sucursal,venta.cliente_nombre).slice(2));
  out.push('','Subtotal sin delivery (productos y adicionales) · '+money(totales.productos),'Delivery · '+money(totales.delivery),
   'TOTAL DE PEDIDOS CON DELIVERY · '+money(Number(totales.productos)+Number(totales.delivery)),
   'Para abonos y saldos de un cliente, usa Clientes.');
  return out;
 }
 function totalesPeriodo(c){
  const compras=c.movimientos.filter(m=>m.tipo==='compra').map(desgloseCompra);
  const delivery=compras.some(m=>m.delivery===null)?null:compras.reduce((sum,m)=>sum+m.delivery,0);
  return {delivery,total:delivery===null?null:Number(c.compras)+delivery};
 }
 const claveMovimiento=m=>m.tipo+':'+m.id;
 const cuentaConDelivery=c=>c.incluye_delivery_en_saldo===true;
 const sufijoSaldo=c=>cuentaConDelivery(c)?' con delivery':' del fondo (sin delivery)';
 const importeMovimiento=(m,c)=>Number(m.cargo??0)+
  (cuentaConDelivery(c)&&m.tipo==='compra'?Number(m.delivery??0):0)-Number(m.abono??0);
 function lineasAjustesSaldo(c){
  const anterior=Number(c.saldo_anterior);
  const saldoAnterior=anterior>0?' + Saldo anterior por pagar · '+money(anterior):
   anterior<0?' − Saldo anterior a favor · '+money(-anterior):'Saldo anterior · $0';
  return [
   ...(!cuentaConDelivery(c)?['Pedidos que se suman al saldo (sin delivery) · '+money(c.compras)]:[]),
   saldoAnterior.trim(),
   '− Abonos del periodo · '+money(c.pagado)
  ];
 }
 function lineasCuenta(c,sucursal,desde,hasta,omitidos=new Set()){
  const out=['CUENTA ACUMULADA','Cliente · '+c.cliente.nombre,'Local · '+sucursal,
   desde===inicioHistorial?'Historial completo hasta '+fecha(hasta):'Desde '+fecha(desde)+' hasta '+fecha(hasta),
   'Saldo anterior'+sufijoSaldo(c)+' · '+saldo(c.saldo_anterior)];
  let anterior='';
  const cuantos=c.movimientos.filter(m=>omitidos.has(claveMovimiento(m))).length;
  if(cuantos)out.push('Movimientos omitidos del detalle · '+cuantos+'. Los totales y el saldo corresponden a la cuenta completa.');
  for(const m of c.movimientos){
   if(omitidos.has(claveMovimiento(m)))continue;
   if(m.fecha!==anterior){out.push('',day(m.fecha));anterior=m.fecha;}
   if(m.tipo==='compra'){
    const montos=desgloseCompra(m);
    out.push('Compra'+(m.hora?' · '+m.hora:''),'Sale de '+sucursal+' · Recibe '+m.recibe,
     'Responsable del envío · '+(m.responsable||'No registrado'));
    out.push(...(Array.isArray(m.partidas)&&m.partidas.length?m.partidas.map(detallePartida):['Sin detalle de productos registrado']),
     'Subtotal sin delivery (productos y adicionales) · '+money(montos.fondo),
     'Delivery · '+muestraMonto(montos.delivery),
     'TOTAL DEL PEDIDO CON DELIVERY · '+totalPedido(montos.total));
   }else out.push('Abono recibido'+(m.hora?' · '+m.hora:'')+' · −'+money(m.abono)+(m.nota?' · '+m.nota:''));
  }
  const totales=totalesPeriodo(c);
  out.push('','Subtotal del periodo sin delivery · '+money(c.compras),'Delivery del periodo · '+muestraMonto(totales.delivery),
   'TOTAL DE PEDIDOS CON DELIVERY · '+totalPedido(totales.total),...lineasAjustesSaldo(c),
   'SALDO FINAL'+sufijoSaldo(c).toUpperCase()+' · '+saldo(c.saldo));
  return out;
 }
 function muestraCuenta(ledger,c,sucursal,opciones={}){
  add(ledger,'p','Saldo anterior'+sufijoSaldo(c)+' · '+saldo(c.saldo_anterior),'muted');
  const detalles=[];
  const expandir=c.movimientos.some(m=>m.tipo==='compra')?button(ledger,'Mostrar todos los detalles',()=>{
   const abrir=detalles.some(x=>!x.open);
   for(const item of detalles)item.open=abrir;
   expandir.textContent=abrir?'Plegar todos los detalles':'Mostrar todos los detalles';
  }):null;
  const movimientos=add(ledger,'div',null,'fondo-ledger');
  let running=Number(c.saldo_anterior);
  for(const m of c.movimientos){
   running+=importeMovimiento(m,c);
   const row=add(movimientos,'article',null,'fondo-movimiento');
   add(row,'b',fecha(m.fecha)+(m.hora?' · '+m.hora:''));
   if(m.tipo==='compra'){
    const montos=desgloseCompra(m);
    add(row,'p','Total del pedido con delivery · '+totalPedido(montos.total),'fondo-pedido-total');
    add(row,'p','Subtotal sin delivery '+money(montos.fondo)+' · Delivery '+muestraMonto(montos.delivery));
    const detail=add(row,'details');
    detalles.push(detail);
    add(detail,'summary','Ver detalle de la compra');
    add(detail,'p','Sale de '+sucursal+' · Recibe '+(m.recibe||'No registrado'));
    add(detail,'p','Responsable del envío · '+(m.responsable||'No registrado'));
    if(Array.isArray(m.partidas)&&m.partidas.length){
     const lista=add(detail,'ul');
     for(const p of m.partidas)add(lista,'li',detallePartida(p));
    }else add(detail,'p','Sin detalle de productos registrado.','muted');
   }else{
    add(row,'p','Abono recibido · '+money(m.abono),'fondo-pedido-total');
    if(m.nota)add(row,'p',m.nota);
   }
   add(row,'p','Saldo'+sufijoSaldo(c)+' después de este movimiento · '+saldo(running),'muted');
   opciones.acciones?.(row,m);
  }
  if(!c.movimientos.length)add(ledger,'p','Sin movimientos en este periodo.','muted');
  const totales=totalesPeriodo(c);
  add(ledger,'p','Subtotal sin delivery '+money(c.compras)+' · Delivery '+muestraMonto(totales.delivery));
  add(ledger,'p','Total de pedidos con delivery · '+totalPedido(totales.total));
  for(const linea of lineasAjustesSaldo(c))add(ledger,'p',linea);
  add(ledger,'p','Saldo final'+sufijoSaldo(c)+' · '+saldo(c.saldo),'fondo-total');
  if(c.correcciones?.length){
   const registro=add(ledger,'details');add(registro,'summary','Ver historial de cambios');
   for(const r of c.correcciones){
    const fechas=r.fecha_anterior===r.fecha_nueva?fecha(r.fecha_anterior):fecha(r.fecha_anterior)+' → '+fecha(r.fecha_nueva);
    add(registro,'p',(r.tipo==='compra'?'Compra':'Abono')+(r.accion==='anular'?' anulado':' editado')+' · '+fechas+
     ' · '+money(r.monto_anterior)+' antes del cambio · '+r.motivo);
   }
  }
 }
 const shareText=rows=>window.open('https://wa.me/?text='+encodeURIComponent(rows.join('\n')),'_blank','noopener,noreferrer');
 function documento(rows,filename,store){
  const canvas=document.createElement('canvas');canvas.width=800;const g=canvas.getContext('2d');
  const title=rows[0],accent=store==='romo:serena'?'#961c29':'#a74613';
  g.font='23px sans-serif';const lineBreaks=[];
  for(const row of rows.slice(1)){
   if(!row){lineBreaks.push('');continue;}
   let line='';
   for(const word of row.split(/\s+/)){
    if(line&&g.measureText(line+' '+word).width>690){lineBreaks.push(line);line='';}
    for(const char of (line?' '+word:word)){
     if(g.measureText(line+char).width>690){lineBreaks.push(line);line='';}
     line+=char;
    }
   }
   if(line)lineBreaks.push(line);
  }
  const height=132+lineBreaks.length*34+52;
  if(height>10500)return new File([rows.join('\n')],filename+'.txt',{type:'text/plain'});
  canvas.height=height;
  g.fillStyle='#fffaf4';g.fillRect(0,0,800,height);g.fillStyle=accent;g.fillRect(0,0,800,110);
  g.fillStyle='#fff';g.font='bold 32px sans-serif';g.fillText(title,46,67);
  let y=154;
  for(const row of lineBreaks){
   const bold=/^(TOTAL|SALDO FINAL|Compra|Abono recibido)/.test(row);
   g.font=(bold?'bold ':'')+'23px sans-serif';g.fillStyle=bold?accent:'#271f1a';g.fillText(row,46,y);y+=34;
  }
  const data=atob(canvas.toDataURL('image/png').split(',')[1]);
  return new File([Uint8Array.from(data,x=>x.charCodeAt(0))],filename+'.png',{type:'image/png'});
 }
 async function shareDocument(rows,name,store){
  const file=documento(rows,name,store);
  try{
   if(navigator.canShare?.({files:[file]})){await navigator.share({files:[file]});return;}
  }catch(e){if(e.name==='AbortError')return;}
  const url=URL.createObjectURL(file),a=document.createElement('a');
  a.href=url;a.download=file.name;document.body.append(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),60000);
 }
 function table(host,headers){
  const wrap=add(host,'div',null,'fondo-table-wrap'),t=add(wrap,'table',null,'fondo-table');
  const header=add(add(t,'thead'),'tr');for(const h of headers)add(header,'th',h).scope='col';
  return add(t,'tbody');
 }
 function open({store,sucursal,endpoint,isActive,token}){
  if(document.getElementById('ventasFondoDialog')?.open)return;
  const dialog=add(document.body,'dialog',null,'fondo-dialog');dialog.id='ventasFondoDialog';
  dialog.setAttribute('aria-labelledby','fondo-title');
  let busy=false,loading=0,pending=null,abonoPendiente=null,rows=[],limitado=false,clientes=[],clienteActivo=null,accountSeq=0;
  let historialFiltro=null,historialTotales=null,historialCursor=null,paginaOcupada=false,visiblesHistorial=0;
  const head=add(dialog,'div',null,'fondo-actions');
  const title=add(head,'h2','Ventas de fondo aparte');title.id='fondo-title';
  const canClose=()=>!busy&&(!(pending||abonoPendiente)||confirm('El guardado no está confirmado. Si cierras, revisa el historial antes de ingresar esta venta otra vez. ¿Cerrar?'));
  const close=button(head,'Cerrar',()=>{if(canClose())dialog.close();});
  const valid=()=>dialog.open&&isActive();
  dialog.addEventListener('cancel',e=>{if(!canClose())e.preventDefault();});
  dialog.addEventListener('close',()=>dialog.remove(),{once:true});
  add(dialog,'p',sucursal+' · No suma a ventas, caja ni cierre. El delivery se detalla por separado y se incluye en el total del cliente.','muted');
  const nav=add(dialog,'div',null,'fondo-actions');
  const form=add(dialog,'form');form.autocomplete='off';
  const hist=add(dialog,'section');hist.hidden=true;
  const accounts=add(dialog,'section');accounts.hidden=true;
  const tabs={};
  function tab(name){
   if(busy)return;
   form.hidden=name!=='venta';hist.hidden=name!=='historial';accounts.hidden=name!=='clientes';
   for(const [k,v] of Object.entries(tabs))v.setAttribute('aria-pressed',String(k===name));
   if(name==='historial')void list();
   if(name==='clientes')void loadClientes(true);
   if(name==='venta')void loadClientes(false);
  }
  tabs.venta=button(nav,'Nueva venta',()=>tab('venta'));
  tabs.clientes=button(nav,'Clientes',()=>tab('clientes'));
  tabs.historial=button(nav,'Historial',()=>tab('historial'));
  for(const [k,v] of Object.entries(tabs))v.setAttribute('aria-pressed',String(k==='venta'));
  const main=add(form,'fieldset');main.className='fondo-no-border';
  const dates=add(main,'div',null,'fondo-grid');
  const date=field(dates,'Fecha de entrega','date',{required:true,value:today()});
  const time=field(dates,'Hora de entrega','time',{required:true});
  const recipient=field(main,'Nombre de quien recibe','text',{required:true,minLength:2,maxLength:100});
  const responsable=field(main,'Responsable del envío','text',{required:true,minLength:2,maxLength:100});
  const clientField=add(main,'label','Cliente de la cuenta (opcional)','fondo-field');
  const customer=add(clientField,'select');customer.add(new Option('Sin cuenta · venta individual',''));
  add(main,'p','Crea un cliente en la pestaña Clientes si quieres acumularle compras.','muted');
  const shortcut=add(main,'div',null,'fondo-actions');
  const lines=add(main,'div');
  const delivery=field(main,'Delivery para el cliente ($)','number',{inputMode:'numeric',min:0,max:1000000,step:1,value:'0'});
  const total=add(main,'p',null,'fondo-total');total.setAttribute('aria-live','polite');
  const status=add(form,'p','','muted');status.setAttribute('role','status');
  const actions=add(form,'div',null,'fondo-actions');
  const save=add(actions,'button','Guardar por cobrar','big');save.type='submit';
  const subtotal=()=>Array.from(lines.children).reduce((s,l)=>s+Number(l.cantidad.value||0)*Number(l.unitario.value||0),0);
  const calc=()=>{const sub=subtotal(),env=Number(delivery.value||0);total.textContent='Subtotal sin delivery '+money(sub)+' · Delivery '+money(env)+' · Total con delivery '+money(sub+env);};
  function line(concepto='',precio=''){
   if(lines.children.length>=30)return;
   const row=add(lines,'div',null,'fondo-item');
   const f=field(row,'Concepto','text',{required:true,maxLength:100,value:concepto});
   const grid=add(row,'div',null,'fondo-grid');
   row.cantidad=field(grid,'Cantidad','number',{required:true,inputMode:'numeric',min:1,max:10000,step:1,value:'1'});
   row.unitario=field(grid,'Precio unitario ($)','number',{required:true,inputMode:'numeric',min:1,max:10000000,step:1,value:String(precio)});
   row.concepto=f;
   button(grid,'Quitar',()=>{if(pending)return;row.remove();calc();});calc();
  }
  presets.forEach(([name,price])=>button(shortcut,'＋ '+name+' '+money(price),()=>{
   const blank=[...lines.children].find(l=>!l.concepto.value&&!l.unitario.value);
   if(blank){blank.concepto.value=name;blank.unitario.value=String(price);calc();}
   else line(name,price);
  }));
  button(shortcut,'＋ Otro concepto',()=>line());
  form.addEventListener('input',calc);line();
  const porRango=store==='uki:arica'||store==='uki:serena';
  const historyControls=add(hist,'div',null,porRango?'fondo-grid fondo-rango-historial':'fondo-grid');
  const [inicioMes,finMes]=mesHistorialDe(today());
  const month=porRango?null:field(historyControls,'Mes de entrega','month',{value:date.value.slice(0,7)});
  const histDesde=porRango?field(historyControls,'Desde','date',{value:inicioMes}):null;
  const histHasta=porRango?field(historyControls,'Hasta','date',{value:finMes}):null;
  const stateLabel=add(historyControls,'label','Estado','fondo-field');const state=add(stateLabel,'select');
  for(const [v,name] of Object.entries(estadosHistorial))state.add(new Option(name,v));
  const historyActions=add(hist,'div',null,'fondo-actions');
  button(historyActions,porRango?'Ver rango':'Actualizar',()=>void list());
  if(porRango){
   button(historyActions,'Todo el historial',()=>{if(!busy){histDesde.value='';histHasta.value='';void list();}});
   button(historyActions,'Este mes',()=>{if(!busy){[histDesde.value,histHasta.value]=mesHistorialDe(today());void list();}});
  }
  const summary=add(hist,'p','','fondo-total');summary.setAttribute('role','status');
  const histInfo=add(hist,'p','','muted');histInfo.setAttribute('role','status');
  const shareHistory=button(hist,'Compartir historial completo',()=>void compartirHistorial());
  shareHistory.hidden=true;
  const cards=add(hist,'div');
  const nextHistory=button(hist,'Ver más compras',()=>void cargarHistorial(false));
  nextHistory.hidden=true;
  const clientTop=add(accounts,'div',null,'fondo-grid');
  const clientName=field(clientTop,'Nombre del nuevo cliente','text',{maxLength:100});
  const clientStatus=add(accounts,'p',null,'muted');clientStatus.setAttribute('role','status');
  const clientList=add(accounts,'div');
  const accountBox=add(accounts,'section',null,'fondo-account');
  const accountTitle=add(accountBox,'h3');
  const range=add(accountBox,'div',null,'fondo-grid');
  const start=field(range,'Desde','date',{value:today().slice(0,7)+'-01'});
  const end=field(range,'Hasta','date',{value:today()});
  const accountStatus=add(accountBox,'p',null,'muted');accountStatus.setAttribute('role','status');
  const ledger=add(accountBox,'div');
  const payments=add(accountBox,'div',null,'fondo-grid');
  const payDate=field(payments,'Fecha del abono','date',{value:today(),max:today()});
  const payAmount=field(payments,'Monto del abono ($)','number',{min:1,max:100000000,step:1,inputMode:'numeric'});
  const payNote=field(payments,'Nota visible en la cuenta (opcional)','text',{maxLength:100});
  accountBox.hidden=true;
  button(range,'Ver cuenta',()=>void loadCuenta());
  button(range,'Ver todo el historial',()=>{
   if(!clienteActivo||busy)return;
   start.value='';end.value=today();void loadCuenta();
  });
  const clientCreate=button(clientTop,'＋ Crear cliente',async()=>{
   if(busy||clientName.value.trim().length<2){clientStatus.textContent='Escribe el nombre del cliente.';return;}
   const nombre=clientName.value.trim(),id=crypto.randomUUID();lock(true);clientStatus.textContent='Creando cliente…';
   try{
    const d=await request({action:'crear_cliente',id,nombre});
    if(d.cliente?.id!==id)throw Error('No se confirmó el cliente.');
    clientName.value='';await loadClientes(true);customer.value=id;clientStatus.textContent='Cliente creado.';
   }catch(e){clientStatus.textContent=e.message;}
   finally{lock(false);}
  });
  const payButton=button(payments,'Registrar abono',async()=>{
   if(busy||!clienteActivo)return;
   if(!abonoPendiente){
    const monto=Number(payAmount.value);
    if(!payDate.value||payDate.value>today()||!Number.isSafeInteger(monto)||monto<1||monto>100000000){
     accountStatus.textContent='Revisa la fecha y el monto del abono.';return;
    }
    if(!confirm('¿Registrar '+money(monto)+' recibido de '+clienteActivo.nombre+'? No mueve caja ni cierre.'))return;
    abonoPendiente={action:'abonar',cliente_id:clienteActivo.id,id:crypto.randomUUID(),monto,fecha:payDate.value,nota:payNote.value};
   }
   lock(true);accountStatus.textContent='Confirmando abono…';
   try{
    const d=await request(abonoPendiente);
    if(d.abono?.id!==abonoPendiente.id)throw Error('No se pudo confirmar el abono.');
    if(abonoPendiente.fecha<start.value)start.value=abonoPendiente.fecha;
    if(abonoPendiente.fecha>end.value)end.value=abonoPendiente.fecha;
    abonoPendiente=null;payAmount.value='';payNote.value='';
    await loadClientes(true);await loadCuenta('Abono guardado.');
   }catch(e){
    if([400,403,404,409].includes(e.status))abonoPendiente=null;
    accountStatus.textContent=e.message+(abonoPendiente?' Si reintentas, se conserva la misma referencia.':'');
   }finally{lock(false);payButton.textContent=abonoPendiente?'Volver a confirmar abono':'Registrar abono';}
  });
  function fillClients(select,label){
   const val=select.value;select.replaceChildren(new Option(label,''));
   for(const c of clientes)select.add(new Option(c.nombre,c.id));
   if(clientes.some(c=>c.id===val))select.value=val;
  }
  async function loadClientes(render){
   try{
    const d=await request({action:'clientes'});
    if(!Array.isArray(d.clientes))throw Error('No se pudo consultar la lista de clientes.');
    if(porRango&&!cuentaConDelivery(d))throw Error('Actualiza el panel para consultar los saldos con delivery.');
    clientes=d.clientes;fillClients(customer,'Sin cuenta · venta individual');
    if(render){
     clientList.replaceChildren();
     if(!clientes.length){add(clientList,'p','Todavía no hay clientes guardados para este local.','muted');return;}
     const body=table(clientList,['Cliente',cuentaConDelivery(d)?'Total compras con delivery':'Compras sin delivery','Abonos',cuentaConDelivery(d)?'Saldo con delivery':'Saldo sin delivery']);
     for(const c of clientes){
      const row=add(body,'tr'),cell=add(row,'th');cell.scope='row';
      button(cell,c.nombre,()=>{
       if(busy||abonoPendiente)return;
       clienteActivo=c;accountTitle.textContent=c.nombre;
       accountBox.hidden=false;void loadCuenta();accountBox.scrollIntoView({block:'start'});
      });
      add(row,'td',money(c.compras_total??c.compras),'fondo-money');add(row,'td',money(c.pagado),'fondo-money');
      add(row,'td',Number(c.saldo)<0?'A favor '+money(-Number(c.saldo)):money(c.saldo),'fondo-money');
     }
    }
   }catch(e){if(render)clientStatus.textContent=e.message;}
  }
  function editorMovimiento(row,m,clienteId,anular,trigger){
   if(busy||clienteActivo?.id!==clienteId)return;
   const anterior=row.querySelector('.fondo-editar');
   if(anterior){const mismo=anterior.dataset.accion===String(anular);anterior.remove();if(mismo)return;}
   const editor=add(row,'form',null,'fondo-editar');editor.dataset.accion=String(anular);
   const esCompra=m.tipo==='compra',nombre=esCompra?'compra':'abono';
   add(editor,'h4',anular?'Anular '+nombre:'Editar '+nombre);
   if(anular)add(editor,'p','Se quitará del saldo, pero quedará en el historial de cambios. No devuelve ni cobra dinero.','muted');
   if(anular&&esCompra)add(editor,'p','Si la compra tenía un pago total asociado, ambos salen de la cuenta. Los abonos ingresados por separado se conservan.','muted');
   const campos={};
   const items=add(editor,'div');
   if(!anular){
    const grid=add(editor,'div',null,'fondo-grid');
    campos.fecha=field(grid,esCompra?'Fecha de entrega':'Fecha del abono','date',{required:true,value:m.fecha});
    if(!esCompra){
     campos.fecha.max=today();
     campos.monto=field(grid,'Monto del abono ($)','number',{value:m.abono,required:true,min:1,max:100000000,step:1,inputMode:'numeric'});
     campos.nota=field(editor,'Nota visible en la cuenta','text',{value:m.nota||'',maxLength:100});
    }else{
     campos.hora=field(grid,'Hora de entrega','time',{value:m.hora||'',required:true});
     campos.recibe=field(grid,'Quién recibe','text',{value:m.recibe||'',required:true,minLength:2,maxLength:100});
     campos.responsable=field(grid,'Responsable del envío','text',{value:m.responsable||'',required:true,minLength:2,maxLength:100});
     campos.delivery=field(grid,'Delivery ($)','number',{value:m.delivery??'',required:true,min:0,max:1000000,step:1,inputMode:'numeric'});
     function partida(p={}){
      if(items.children.length>=30)return;
      const x=add(items,'div',null,'fondo-item');
      x.concepto=field(x,'Producto o adicional','text',{value:p.concepto||'',required:true,maxLength:100});
      const precios=add(x,'div',null,'fondo-grid');
      x.cantidad=field(precios,'Cantidad','number',{value:p.cantidad??1,required:true,min:1,max:10000,step:1,inputMode:'numeric'});
      x.unitario=field(precios,'Precio unitario ($)','number',{value:p.unitario??'',required:true,min:1,max:10000000,step:1,inputMode:'numeric'});
      button(precios,'Quitar línea',()=>{if(!busy)x.remove();});
     }
     for(const p of m.partidas||[])partida(p);
     button(editor,'＋ Agregar producto o adicional',()=>{if(!busy)partida();});
    }
   }
   const motivo=field(editor,'Motivo del cambio','text',{required:true,minLength:3,maxLength:200});
   const msg=add(editor,'p',null,'muted');msg.setAttribute('role','status');
   const controls=add(editor,'div',null,'fondo-actions');
   const guardar=add(controls,'button',anular?'Confirmar anulación':'Guardar cambios','sm');
   guardar.type='submit';
   button(controls,'Cancelar',()=>{if(!busy){editor.remove();trigger.focus();}});
   let pendiente=null;
   editor.onsubmit=async e=>{
    e.preventDefault();if(busy||clienteActivo?.id!==clienteId)return;
    if(!anular&&esCompra&&!items.children.length){msg.textContent='Agrega por lo menos un producto.';return;}
    const body={action:anular?'anular_movimiento':'editar_movimiento',tipo:m.tipo,id:m.id,cliente_id:clienteId,
     revision_fondo:Number(m.revision_fondo),motivo:motivo.value.trim()};
    if(body.motivo.length<3){msg.textContent='Indica el motivo del cambio.';return;}
    if(!anular){
     for(const [k,input] of Object.entries(campos))body[k]=input.type==='number'?Number(input.value):input.value.trim();
     if(esCompra)body.partidas=[...items.children].map(x=>({concepto:x.concepto.value.trim(),cantidad:Number(x.cantidad.value),unitario:Number(x.unitario.value)}));
    }
    const firma=JSON.stringify(body);
    if(pendiente&&pendiente.firma!==firma){
     msg.textContent='Primero verifica en el historial si se guardó el intento anterior.';return;
    }
    const operacion=pendiente?.id||crypto.randomUUID();pendiente={id:operacion,firma};
    lock(true);guardar.disabled=true;msg.textContent='Guardando…';
    try{
     const result=await request({...body,operacion_id:operacion});
     if(result.correccion?.id!==operacion)throw Error('No se confirmó el cambio. Revisa el historial antes de repetir.');
     pendiente=null;
     if(body.fecha&&start.value&&body.fecha<start.value)start.value=body.fecha;
     if(body.fecha&&body.fecha>end.value)end.value=body.fecha;
     await loadClientes(true);await loadCuenta(anular?'Movimiento anulado.':'Cambios guardados.');
    }catch(error){
     if([400,403,404,409].includes(error.status))pendiente=null;
     msg.textContent=error.message;
    }finally{guardar.disabled=false;lock(false);}
   };
   editor.scrollIntoView({block:'nearest'});
  }
  async function loadCuenta(note=''){
   if(!clienteActivo)return;
   const seq=++accountSeq,desde=start.value||inicioHistorial,hasta=end.value;
   ledger.replaceChildren();accountStatus.textContent='Consultando cuenta…';
   try{
    const c=await request({action:'cuenta',cliente_id:clienteActivo.id,desde,hasta});
    if(seq!==accountSeq)return;
    if(!Array.isArray(c.movimientos))throw Error('No se pudo confirmar el detalle de la cuenta.');
    if(porRango&&!cuentaConDelivery(c))throw Error('Actualiza el panel para consultar el saldo con delivery.');
    accountStatus.textContent=[note,desde===inicioHistorial?'Historial completo hasta '+fecha(hasta):''].filter(Boolean).join(' ');
    const omitidos=new Set();
    const seleccion=add(ledger,'p','No hay movimientos omitidos del documento.','muted');
    const actualizarTexto=()=>{
     if(!texto)return;
     texto.hidden=lineasCuenta(c,sucursal,desde,hasta,omitidos).join('\n').length>=3200;
    };
    let texto=null;
    muestraCuenta(ledger,c,sucursal,{acciones:(row,m)=>{
     const grupo=add(row,'div',null,'fondo-actions');
     const omitir=button(grupo,'Omitir del documento',()=>{
      const id=claveMovimiento(m);
      if(omitidos.has(id))omitidos.delete(id);else omitidos.add(id);
      omitir.setAttribute('aria-pressed',String(omitidos.has(id)));
      omitir.textContent=omitidos.has(id)?'Volver a incluir':'Omitir del documento';
      seleccion.textContent=omitidos.size?omitidos.size+' movimiento(s) omitidos del documento. El saldo no cambia.':'No hay movimientos omitidos del documento.';
      actualizarTexto();
     });omitir.setAttribute('aria-pressed','false');
     if(m.revision_fondo!=null&&!m.automatico){
      const editar=button(grupo,'Editar',()=>editorMovimiento(row,m,c.cliente.id,false,editar));
      const anular=button(grupo,'Eliminar (anular)',()=>editorMovimiento(row,m,c.cliente.id,true,anular));
     }
    }});
    button(ledger,'Compartir cuenta acumulada',()=>{if(valid()&&!busy)void shareDocument(lineasCuenta(c,sucursal,desde,hasta,omitidos),'cuenta-acumulada',store).catch(e=>accountStatus.textContent=e.message);});
    texto=button(ledger,'Enviar como texto',()=>{if(valid()&&!busy)shareText(lineasCuenta(c,sucursal,desde,hasta,omitidos));});
    actualizarTexto();
   }catch(e){if(seq===accountSeq)accountStatus.textContent=e.message;}
  }
  start.onchange=end.onchange=()=>void loadCuenta();
  async function request(body){
   if(!valid())throw Error('Vuelve a abrir el fondo desde la sucursal correspondiente.');
   const jwt=await token();
   if(!jwt)throw Error('Entra con tu cuenta Google autorizada para guardar y consultar el fondo.');
   if(!valid())throw Error('La sesión o sucursal cambió.');
   const r=await fetch(endpoint,{method:'POST',headers:{Authorization:'Bearer '+jwt,'Content-Type':'application/json'},
    body:JSON.stringify({...body,store}),cache:'no-store',signal:AbortSignal.timeout(15000)});
   const data=await r.json().catch(()=>null);
   if(!valid())throw Error('La sesión o sucursal cambió.');
   if(!r.ok||data?.ok!==true||data.store!==store){
    const e=Error(data?.error||'No se pudo confirmar la operación.');e.status=r.status;throw e;
   }
   return data;
  }
  function lock(value){
   busy=value;close.disabled=value;Object.values(tabs).forEach(b=>b.disabled=value);save.disabled=value;main.disabled=value||!!pending;
   clientCreate.disabled=value;payButton.disabled=value;
   for(const input of [payDate,payNote,payAmount])input.disabled=value||!!abonoPendiente;
  }
  function shareVenta(root,v,customerName){
   const docs=detalle(v,sucursal,customerName||clientes.find(c=>c.id===v.cliente_id)?.nombre);
   button(root,'Compartir detalle de compra',()=>{if(valid())void shareDocument(docs,'detalle-de-compra',store).catch(e=>histInfo.textContent=e.message);});
   button(root,'Enviar texto por WhatsApp',()=>{if(valid())shareText(docs);});
  }
  function draw(){
   cards.replaceChildren();
   const selected=porRango?rows.slice(0,visiblesHistorial):rows.filter(v=>!state.value||(state.value==='en_cuenta'?!!v.cliente_id:!v.cliente_id&&(state.value==='pagado')===!!v.pagado_en));
   if(!selected.length){add(cards,'p',limitado?'No hay coincidencias entre las ventas visibles.':'No hay ventas para este filtro.','muted');return;}
   const tbody=table(cards,['Fecha','Cliente / recibe','Total con delivery','Estado']);
   for(const v of selected){
    const row=add(tbody,'tr');add(row,'td',fecha(v.fecha_entrega));
    const holder=add(row,'td'),box=add(holder,'details');
    const c=clientes.find(x=>x.id===v.cliente_id);
    const montos=desgloseCompra(v);
    add(box,'summary',v.cliente_nombre||c?.nombre||v.recibe);
    add(box,'p','Entrega '+day(v.fecha_entrega)+' · '+v.hora_entrega+(c?' · Recibe '+v.recibe:''));
    add(row,'td',totalPedido(montos.total),'fondo-pedido-total');add(row,'td',v.cliente_id?'En cuenta':v.pagado_en?'Pagado':'Por cobrar');
    for(const p of v.partidas)add(box,'p',p.cantidad+' × '+p.concepto+' a '+money(p.unitario)+' = '+money(p.cantidad*p.unitario));
    add(box,'p','Subtotal sin delivery '+money(montos.fondo)+' · Delivery '+muestraMonto(montos.delivery));
    add(box,'p','Total con delivery · '+totalPedido(montos.total),'fondo-pedido-total');
    add(box,'p','Guardado el '+stamp(v.creado_en)+(v.pagado_en?' · Pago confirmado el '+stamp(v.pagado_en):''),'muted');
    if(v.responsable)add(box,'p','Responsable del envío · '+v.responsable,'muted');
    shareVenta(box,v,v.cliente_nombre);
    if(!v.cliente_id){
     const link=add(box,'details');add(link,'summary','Vincular a una cuenta');
     const label=add(link,'label','Cliente','fondo-field'),select=add(label,'select');
     fillClients(select,'Selecciona un cliente');
     const person=field(link,'Responsable del envío (si se conoce)','text',{maxLength:100});
     button(link,'Vincular compra',async()=>{
      if(busy||!select.value){histInfo.textContent='Selecciona un cliente. Si no aparece, créalo en Clientes.';return;}
      if(!confirm('¿Vincular esta compra sin duplicarla?'))return;
      lock(true);
      try{
       await request({action:'vincular',id:v.id,cliente_id:select.value,responsable:person.value});await list('Compra vinculada.');
      }catch(e){histInfo.textContent=e.message;}
      finally{lock(false);}
     });
    }
    if(!v.pagado_en&&!v.cliente_id){
     const pay=button(box,'Marcar pagado',async()=>{
      if(busy||pay.disabled||!confirm('¿Ya recibiste el total con delivery de esta venta ('+totalPedido(montos.total)+')? No se modificará la caja.'))return;
      pay.disabled=true;lock(true);histInfo.textContent='Confirmando pago…';
      try{
       const result=await request({action:'pagar',id:v.id});
       if(result.venta?.id!==v.id||!result.venta.pagado_en)throw Error('No se confirmó el pago.');
       await list('Pago confirmado.');
      }catch(e){histInfo.textContent=e.message+' Actualiza el historial antes de repetir.';}
      finally{pay.disabled=false;lock(false);}
     });
    }
   }
  }
  function controlesHistorial(){
   shareHistory.hidden=!porRango||!rows.length;
   shareHistory.disabled=paginaOcupada;
   nextHistory.hidden=!porRango||(!historialCursor&&visiblesHistorial>=rows.length);
   nextHistory.disabled=paginaOcupada;
  }
  async function cargarHistorial(completo){
   if(!historialFiltro||paginaOcupada||busy||!valid())return false;
   const seq=loading;
   if(!completo&&visiblesHistorial<rows.length){
    visiblesHistorial=Math.min(rows.length,visiblesHistorial+120);draw();
    histInfo.textContent='Mostrando '+visiblesHistorial+' de '+historialTotales.cantidad+' compras.';
    controlesHistorial();return true;
   }
   paginaOcupada=true;controlesHistorial();
   histInfo.textContent=completo?'Preparando todo el historial…':'Cargando más compras…';
   try{
    const ids=new Set(rows.map(x=>x.id));
    do{
     const cursor=historialCursor;
     if(!cursor)break;
     const d=await request({action:'historial_rango',...historialFiltro,cursor});
     if(seq!==loading||hist.hidden)return false;
     if(!Array.isArray(d.rows)||!d.rows.length||JSON.stringify(d.siguiente)===JSON.stringify(cursor)||
        d.rows.some(x=>!x.id||ids.has(x.id))||new Set(d.rows.map(x=>x.id)).size!==d.rows.length||
        rows.length+d.rows.length>Number(historialTotales.cantidad)||
        (!d.siguiente&&rows.length+d.rows.length!==Number(historialTotales.cantidad)))
      throw Error('El historial cambió durante la consulta. Actualiza el rango para compartirlo completo.');
     for(const x of d.rows){ids.add(x.id);rows.push(x);}
     historialCursor=d.siguiente;
    }while(completo&&historialCursor);
    if(completo)histInfo.textContent='Historial preparado. Toca «Compartir historial completo» para enviarlo.';
    else{
     visiblesHistorial=rows.length;draw();
     histInfo.textContent='Mostrando '+visiblesHistorial+' de '+historialTotales.cantidad+' compras.';
    }
    return true;
   }catch(e){if(seq===loading)histInfo.textContent=e.message;return false;}
   finally{if(seq===loading){paginaOcupada=false;controlesHistorial();}}
  }
  async function compartirHistorial(){
   if(!valid()||busy||paginaOcupada||!historialFiltro||!rows.length)return;
   if(historialCursor){await cargarHistorial(true);return;}
   if(rows.length!==Number(historialTotales.cantidad)){
    histInfo.textContent='No se pudo comprobar el historial completo. Actualiza el rango.';return;
   }
   const lineas=lineasHistorial(rows,sucursal,historialFiltro,historialTotales);
   try{await shareDocument(lineas,'historial-fondo-aparte',store);}
   catch(e){histInfo.textContent=e.message;}
  }
  async function list(note=''){
   const seq=++loading;histInfo.textContent='Consultando el fondo…';cards.replaceChildren();summary.textContent='';
   rows=[];limitado=false;
   historialFiltro=null;historialTotales=null;historialCursor=null;paginaOcupada=false;visiblesHistorial=0;controlesHistorial();
   try{
    const filtro=porRango?{desde:histDesde.value,hasta:histHasta.value,estado:state.value}:null;
    const [d]=await Promise.all([request(porRango?{action:'historial_rango',...filtro}:{action:'listar',mes:month.value}),loadClientes(false)]);
    if(seq!==loading)return;
    if(!Array.isArray(d.rows)||!d.totales)throw Error('No se pudo confirmar el historial.');
    if(porRango){
     const count=Number(d.totales.cantidad);
     if(!Number.isSafeInteger(count)||count<0||d.rows.length>count||(!d.siguiente&&d.rows.length!==count))
      throw Error('El historial cambió durante la consulta. Actualiza el rango.');
     rows=d.rows;visiblesHistorial=rows.length;historialFiltro=filtro;historialTotales=d.totales;historialCursor=d.siguiente;
     const t=d.totales;
     summary.textContent=periodoHistorial(filtro)+' · '+count+' compra(s) · Total con delivery '+money(Number(t.productos)+Number(t.delivery));
     histInfo.textContent=[note,t.por_cobrar_total==null?'':'Con delivery: por cobrar sin cuenta '+money(t.por_cobrar_total)+' · pagado sin cuenta '+money(t.pagado_total)+' · compras en cuentas '+money(t.en_cuenta_total)+'.',
      historialCursor?'Mostrando '+visiblesHistorial+' de '+count+' compras.':''].filter(Boolean).join(' ');
     draw();controlesHistorial();return;
    }
    rows=d.rows;limitado=d.limitado===true;
    summary.textContent='Ventas sin cuenta del mes (subtotales sin delivery) · Por cobrar '+money(d.totales.por_cobrar)+' · Pagado '+money(d.totales.pagado)+'. Para ver saldos acumulados, entra a Clientes.';
    histInfo.textContent=[note,limitado?'Mostrando 200 de '+d.totales.cantidad+' ventas. Los totales incluyen todo el mes.':''].filter(Boolean).join(' ');
    draw();
   }catch(e){if(seq===loading)histInfo.textContent=e.message;}
  }
  if(month){month.onchange=()=>void list();state.onchange=draw;}
  else{
   state.onchange=()=>void list();
   const rangoCambio=()=>{++loading;rows=[];historialFiltro=null;historialCursor=null;visiblesHistorial=0;paginaOcupada=false;
    cards.replaceChildren();summary.textContent='';histInfo.textContent='Toca «Ver rango» para consultar las fechas seleccionadas.';controlesHistorial();};
   histDesde.onchange=histHasta.onchange=rangoCambio;
  }
  form.onsubmit=async ev=>{
   ev.preventDefault();if(busy||!valid())return;
   if(!pending){
    if(!lines.children.length){status.textContent='Agrega al menos un producto.';return;}
    pending={action:'guardar',id:crypto.randomUUID(),fecha:date.value,hora:time.value,recibe:recipient.value,responsable:responsable.value,cliente_id:customer.value||null,delivery:Number(delivery.value||0),
     partidas:[...lines.children].map(x=>({concepto:x.concepto.value,cantidad:Number(x.cantidad.value),unitario:Number(x.unitario.value)}))};
   }
   lock(true);status.textContent='Guardando en el fondo…';
   try{
    const d=await request(pending),v=d.venta;
    if(v?.id!==pending.id)throw Error('No se confirmó esta venta.');
    if(month)month.value=v.fecha_entrega.slice(0,7);pending=null;
    const selected=v.cliente_id||'';form.reset();customer.value=selected;date.value=today();lines.replaceChildren();line();
    status.textContent=v.cliente_id?'Compra guardada en la cuenta del cliente.':'Venta guardada por cobrar.';
    actions.querySelector('.fondo-share-last')?.remove();
    const last=add(actions,'div',null,'fondo-share-last');shareVenta(last,v);
   }catch(e){
    if([400,403,404,415].includes(e.status))pending=null;
    status.textContent=e.message+(pending?' Si reintentas, se usará la misma referencia para evitar duplicados.':'');
   }finally{lock(false);labelSave();}
  };
  function labelSave(){save.textContent=pending?'Volver a confirmar guardado':customer.value?'Guardar en la cuenta':'Guardar por cobrar';}
  customer.onchange=labelSave;
  dialog.showModal();void loadClientes(false);
 }
 window.VentasFondoAparte={open};
})();
