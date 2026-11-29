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
 function message(v){
  return ['*Detalle de tu pedido*','Entrega: '+day(v.fecha_entrega)+' a las '+v.hora_entrega,'Recibe: '+v.recibe,'',
   ...v.partidas.map(p=>p.cantidad+' × '+p.concepto+' · '+money(p.unitario)+' c/u = '+money(p.cantidad*p.unitario)),
   'Productos: '+money(v.subtotal),'Delivery: '+money(v.delivery),'*Total: '+money(Number(v.subtotal)+Number(v.delivery))+'*',
   v.pagado_en?'Pago registrado':'Por cobrar'].join('\n');
 }
 const share=v=>window.open('https://wa.me/?text='+encodeURIComponent(message(v)),'_blank','noopener,noreferrer');
 function open({store,sucursal,endpoint,isActive,token}){
  if(document.getElementById('ventasFondoDialog')?.open)return;
  const dialog=add(document.body,'dialog',null,'fondo-dialog');dialog.id='ventasFondoDialog';
  dialog.setAttribute('aria-labelledby','fondo-title');
  let busy=false,loading=0,pending=null,rows=[],limitado=false;
  const head=add(dialog,'div',null,'fondo-actions');
  const title=add(head,'h2','Ventas de fondo aparte');title.id='fondo-title';
  const canClose=()=>!busy&&(!pending||confirm('El guardado no está confirmado. Si cierras, revisa el historial antes de ingresar esta venta otra vez. ¿Cerrar?'));
  const close=button(head,'Cerrar',()=>{if(canClose())dialog.close();});
  const valid=()=>dialog.open&&isActive();
  dialog.addEventListener('cancel',e=>{if(!canClose())e.preventDefault();});
  dialog.addEventListener('close',()=>dialog.remove(),{once:true});
  add(dialog,'p',sucursal+' · No suma a ventas, caja ni cierre. El delivery se registra aparte, de forma manual.','muted');
  const nav=add(dialog,'div',null,'fondo-actions');
  const form=add(dialog,'form');form.autocomplete='off';
  const hist=add(dialog,'section');hist.hidden=true;
  let showForm,showHist;
  function tab(history){if(busy)return;form.hidden=history;hist.hidden=!history;showForm.setAttribute('aria-pressed',String(!history));showHist.setAttribute('aria-pressed',String(history));if(history)void list();}
  showForm=button(nav,'Nueva venta',()=>tab(false));showHist=button(nav,'Historial',()=>tab(true));
  showForm.setAttribute('aria-pressed','true');showHist.setAttribute('aria-pressed','false');
  const main=add(form,'fieldset');main.className='fondo-no-border';
  const dates=add(main,'div',null,'fondo-grid');
  const date=field(dates,'Fecha de entrega','date',{required:true,value:today()});
  const time=field(dates,'Hora de entrega','time',{required:true});
  const recipient=field(main,'Nombre de quien recibe','text',{required:true,minLength:2,maxLength:100});
  const shortcut=add(main,'div',null,'fondo-actions');
  const lines=add(main,'div');
  const delivery=field(main,'Delivery para el cliente ($)','number',{inputMode:'numeric',min:0,max:1000000,step:1,value:'0'});
  const total=add(main,'p',null,'fondo-total');total.setAttribute('aria-live','polite');
  const status=add(form,'p','','muted');status.setAttribute('role','status');
  const actions=add(form,'div',null,'fondo-actions');
  const save=add(actions,'button','Guardar por cobrar','big');save.type='submit';
  const subtotal=()=>Array.from(lines.children).reduce((s,l)=>s+Number(l.cantidad.value||0)*Number(l.unitario.value||0),0);
  const calc=()=>{const sub=subtotal(),env=Number(delivery.value||0);total.textContent='Fondo '+money(sub)+' · Delivery '+money(env)+' · Total cliente '+money(sub+env);};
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
  const historyControls=add(hist,'div',null,'fondo-grid');
  const month=field(historyControls,'Mes de entrega','month',{value:date.value.slice(0,7)});
  const stateLabel=add(historyControls,'label','Estado','fondo-field');const state=add(stateLabel,'select');
  for(const [name,v] of [['Todas',''],['Por cobrar','por_cobrar'],['Pagadas','pagado']])state.add(new Option(name,v));
  button(historyControls,'Actualizar',()=>void list());
  const summary=add(hist,'p','','fondo-total');summary.setAttribute('role','status');
  const histInfo=add(hist,'p','','muted');histInfo.setAttribute('role','status');
  const cards=add(hist,'div');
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
  function lock(value){busy=value;close.disabled=value;showForm.disabled=value;showHist.disabled=value;save.disabled=value;main.disabled=value||!!pending;}
  function draw(){
   cards.replaceChildren();
   const selected=rows.filter(v=>!state.value||(state.value==='pagado')===!!v.pagado_en);
   if(!selected.length)add(cards,'p',limitado?'No hay coincidencias entre las ventas visibles.':'No hay ventas para este filtro.','muted');
   for(const v of selected){
    const box=add(cards,'details',null,'fondo-item');
    add(box,'summary',v.recibe+' · '+day(v.fecha_entrega)+' '+v.hora_entrega+' · '+money(v.subtotal)+' · '+(v.pagado_en?'Pagado':'Por cobrar'));
    for(const p of v.partidas)add(box,'p',p.cantidad+' × '+p.concepto+' a '+money(p.unitario)+' = '+money(p.cantidad*p.unitario));
    add(box,'p','Delivery '+money(v.delivery)+' · Total cliente '+money(Number(v.subtotal)+Number(v.delivery)));
    add(box,'p','Guardado el '+stamp(v.creado_en)+(v.pagado_en?' · Pago confirmado el '+stamp(v.pagado_en):''),'muted');
    button(box,'Abrir WhatsApp',()=>{if(valid())share(v);});
    if(!v.pagado_en){
     const pay=button(box,'Marcar pagado',async()=>{
      if(busy||pay.disabled||!confirm('¿Ya recibiste el pago de esta venta? No se modificará la caja.'))return;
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
  async function list(note=''){
   const seq=++loading;histInfo.textContent='Consultando el fondo…';cards.replaceChildren();summary.textContent='';
   rows=[];limitado=false;
   try{
    const d=await request({action:'listar',mes:month.value});
    if(seq!==loading)return;
    if(!Array.isArray(d.rows)||!d.totales)throw Error('No se pudo confirmar el historial.');
    rows=d.rows;limitado=d.limitado===true;
    summary.textContent='Por cobrar '+money(d.totales.por_cobrar)+' · Pagado '+money(d.totales.pagado)+' · Solo productos del mes';
    histInfo.textContent=[note,limitado?'Mostrando 200 de '+d.totales.cantidad+' ventas. Los totales incluyen todo el mes.':''].filter(Boolean).join(' ');
    draw();
   }catch(e){if(seq===loading)histInfo.textContent=e.message;}
  }
  month.onchange=()=>void list();state.onchange=draw;
  form.onsubmit=async ev=>{
   ev.preventDefault();if(busy||!valid())return;
   if(!pending){
    if(!lines.children.length){status.textContent='Agrega al menos un producto.';return;}
    pending={action:'guardar',id:crypto.randomUUID(),fecha:date.value,hora:time.value,recibe:recipient.value,delivery:Number(delivery.value||0),
     partidas:[...lines.children].map(x=>({concepto:x.concepto.value,cantidad:Number(x.cantidad.value),unitario:Number(x.unitario.value)}))};
   }
   lock(true);status.textContent='Guardando en el fondo…';
   try{
    const d=await request(pending),v=d.venta;
    if(v?.id!==pending.id)throw Error('No se confirmó esta venta.');
    month.value=v.fecha_entrega.slice(0,7);pending=null;
    form.reset();date.value=today();lines.replaceChildren();line();
    status.textContent='Venta guardada por cobrar.';
    for(const b of actions.querySelectorAll('button[data-whatsapp]'))b.remove();
    button(actions,'Abrir WhatsApp de esta venta',()=>{if(valid())share(v);}).dataset.whatsapp='1';
   }catch(e){
    if([400,403,415].includes(e.status))pending=null;
    status.textContent=e.message+(pending?' Si reintentas, se usará la misma referencia para evitar duplicados.':'');
   }finally{lock(false);save.textContent=pending?'Volver a confirmar guardado':'Guardar por cobrar';}
  };
  dialog.showModal();
 }
 window.VentasFondoAparte={open};
})();
