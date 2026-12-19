(function(){'use strict';
async function resizePhoto(file){
 if(!file||file.size>15*1024*1024)throw Error('Elige una foto de hasta 15 MB.');
 const url=URL.createObjectURL(file);
 try{
  const pic=new Image();await new Promise((r,j)=>{pic.onload=r;pic.onerror=()=>j(Error('Imagen no válida.'));pic.src=url;});
  const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');if(!ctx)throw Error('No se pudo preparar la imagen.');
  for(const side of [1100,900,720,600,480]){
   const ratio=Math.min(1,side/Math.max(pic.naturalWidth,pic.naturalHeight));canvas.width=Math.max(1,Math.round(pic.naturalWidth*ratio));canvas.height=Math.max(1,Math.round(pic.naturalHeight*ratio));
   ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(pic,0,0,canvas.width,canvas.height);
   for(const q of [.8,.65,.5,.35]){
    const data=canvas.toDataURL('image/jpeg',q).split(',')[1]||'';if(data.length&&data.length<=340000)return {mime:'image/jpeg',data_base64:data};
   }
  }throw Error('No se pudo reducir la foto.');
 }finally{URL.revokeObjectURL(url);}
}

window.ukiMontarConfigCartaV1=function({container,options,isCurrent=()=>true,id='ukiCartaConfigLocal',categoryImageSource=null}={}){
 if(!container||!Array.isArray(options)||!options.length)return;
 let box=container.querySelector('#'+id);if(box)return;
 box=document.createElement('details');box.id=id;box.className='card';box.style.cssText='margin:10px 0;padding:14px';
 const title=document.createElement('summary');title.textContent='Configuración de la carta digital';title.style.fontWeight='700';box.append(title);
 const body=document.createElement('div');box.append(body);container.prepend(box);
 const el=(tag,text)=>{const n=document.createElement(tag);if(text)n.textContent=text;return n;};
 const btn=(text,fn)=>{const b=el('button',text);b.type='button';b.className='sm';b.onclick=fn;return b;};
 const API_CONFIG='https://uki-sushi-inventario.vercel.app/api/uki-carta-config-v1';
 const select=el('select'),message=el('p');message.setAttribute('role','status');
 for(const [v,label] of options){const o=el('option',label);o.value=v;select.append(o);}
 const form=el('div');body.append(el('label','Carta a administrar'),select,message,form);
 let serial=0,current=null,busy=false,dirty=false,bannerDirty=false,giftDirty=false,giftBusy=false,photoBusy=false,previousStore=select.value;
 const selectedCategoryByStore=new Map();
 const endpoint=store=>API_CONFIG+'?manage=1&store='+encodeURIComponent(store);
 // Un guardado no debe descartar datos que se escribieron mientras esperaba el servidor.
 function lockForm(){
  const locked=busy||giftBusy||photoBusy;
  select.disabled=locked;form.inert=locked;form.setAttribute('aria-busy',String(locked));
 }
 async function prepareImage(file,store,seq){
  if(busy||giftBusy||photoBusy||!isCurrent()||current?.store!==store||seq!==serial||!box.isConnected)throw Error('Abre nuevamente esta carta.');
  photoBusy=true;lockForm();
  try{
   const image=await resizePhoto(file);
   if(!isCurrent()||current?.store!==store||seq!==serial||!box.isConnected)throw Error('Cambiaste de carta antes de preparar la foto.');
   return image;
  }finally{photoBusy=false;lockForm();}
 }
 async function read(){
  const seq=++serial,store=select.value;dirty=false;bannerDirty=false;giftDirty=false;previousStore=store;form.replaceChildren();message.textContent='Consultando configuración…';current=null;
  try{const r=await fetch(endpoint(store),{cache:'no-store',signal:AbortSignal.timeout(10000)}),data=await r.json();
   if(seq!==serial||!box.isConnected||!isCurrent())return;
   if(!r.ok||!data.ok||data.store!==store)throw Error(data.error||'No disponible');
   current=data;render();message.textContent='';
  }catch(e){if(seq===serial){message.textContent='No se pudo consultar. '+e.message;form.append(btn('Reintentar',read));}}
 }
 async function write(fields,expectedStore=current?.store){
  if(!current||expectedStore!==current.store)return false;
  if(busy||giftBusy||photoBusy||!current||!isCurrent()||select.value!==current.store)return false;
  if(giftDirty){message.textContent='Guarda primero las reglas de regalos o vuelve a consultarlas para descartar los cambios.';return false;}
  if(fields.action!=='banner'&&bannerDirty&&!confirm('Hay cambios del banner sin guardar. ¿Continuar y descartarlos?'))return false;
  if(fields.action!=='config'&&dirty){message.textContent='Guarda primero los cambios de horarios y combinaciones.';return false;}
  busy=true;const store=current.store;lockForm();message.textContent='Guardando…';
  try{
   const token=await window.ukiInventarioToken?.();if(!token)throw Error('Inicia sesión con Google como administradora.');if(!isCurrent()||select.value!==store||!box.isConnected)throw Error('Cambiaste de carta antes de guardar.');
   const r=await fetch(API_CONFIG,{method:'POST',cache:'no-store',credentials:'omit',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify({store,...fields})});
   const d=await r.json();if(!r.ok||!d.ok)throw Error(d.error||'No se pudo guardar');
   if(!isCurrent()||!box.isConnected||select.value!==store)return true;
   await read();if(current?.store===store)message.textContent='✓ Configuración guardada.';else if(isCurrent()&&box.isConnected)message.textContent='✓ Guardado confirmado; no se pudo actualizar la vista. Pulsa Reintentar antes de volver a guardar.';return true;
  }catch(e){message.textContent=e.message;return false;}
  finally{busy=false;lockForm();}
 }
 function field(parent,label,type,value){const l=el('label',label),i=el('input');i.type=type;if(type==='checkbox')i.checked=value;else i.value=value;l.append(i);parent.append(l);return i;}
 function render(){
  form.replaceChildren();const c=JSON.parse(JSON.stringify(current.config));
  {
   const store=current.store,seq=serial,group=el('details'),status=el('p','Consulta sin modificar pedidos ni premios.');
   group.className='card';group.append(el('summary','Regalos sorpresa'),status);
   status.setAttribute('role','status');
   const consultar=btn('Consultar estado',async()=>{
    if(!isCurrent()||current?.store!==store||seq!==serial||!group.isConnected)return;
    consultar.disabled=true;status.textContent='Consultando…';
    try{
     const res=await fetch('https://uki-sushi-pedidos.vercel.app/api/carta-solicitudes-live?modo=regalos-estado-panel&store='+encodeURIComponent(store),{cache:'no-store',credentials:'omit',signal:AbortSignal.timeout(8000)});
     const d=await res.json();
     if(seq!==serial||current?.store!==store||!isCurrent()||!group.isConnected)return;
     if(!res.ok||d.ok!==true||d.store!==store||typeof d.carta!=='boolean'||typeof d.manual!=='boolean')throw Error('Sin confirmación');
     status.textContent='Carta digital: '+(d.carta?'servicio habilitado':'servicio no habilitado')+' · Pedidos manuales: '+(d.manual?'servicio habilitado':typeof d.mesaCarta==='boolean'?'excluidos del sorteo':'servicio no habilitado')+(d.mesaCarta?' · Carta QR: compras verificadas':'')+'. El sorteo puede estar pausado en las reglas; esto no confirma un premio.';
    }catch{if(seq===serial&&group.isConnected)status.textContent='No se pudo comprobar el estado. Los pedidos no cambian.';}
    finally{consultar.disabled=false;}
   });
   group.append(consultar);form.append(group);
   const edit=el('div'),editStatus=el('p');editStatus.setAttribute('role','status');
   const fieldsInfo=[['12','12 piezas gratis',30001,3],['2','2 korokes gratis',20000,5],['5','Descuento sorpresa (sin promos del mes)',18001,5],['1','1 koroke gratis',11001,5]];
   const original={chance:20,discount:5,min12:30001,min2:20000,min5:18001,min1:11001,cap12:3,cap2:5,cap5:5,cap1:5};
   const stillHere=()=>seq===serial&&current?.store===store&&isCurrent()&&group.isConnected;
   let loadedRules=null;
   const requestRules=async(method,body)=>{
    const token=await window.ukiInventarioToken?.();if(!token)throw Error('Inicia sesión con Google como administradora.');
    if(!stillHere())throw Error('Cambiaste de carta.');
    const url=method==='GET'?endpoint(store)+'&regalos=1':API_CONFIG;
    const res=await fetch(url,{method,cache:'no-store',credentials:'omit',signal:AbortSignal.timeout(12000),
     headers:{Authorization:'Bearer '+token,...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});
    const d=await res.json();
    if(!res.ok||d.ok!==true||d.store!==store||!Number.isSafeInteger(d.version)||!d.rules)throw Error(d.error||'No se pudieron comprobar las reglas');
    return d;
   };
   function validDraft(r,advancedFlag=loadedRules?.advanced===true){
    return r&&Number.isInteger(r.chance)&&r.chance>=0&&r.chance<=100&&Number.isInteger(r.discount)&&r.discount>=1&&r.discount<=50&&fieldsInfo.every(([k,label,min])=>
     Number.isInteger(r['min'+k])&&r['min'+k]>=(advancedFlag?100:min)&&r['min'+k]<=3000000&&Number.isInteger(r['cap'+k])&&r['cap'+k]>=0&&r['cap'+k]<=1000);
   }
   function drawRules(draft,productDraft=loadedRules?.products){
    edit.replaceChildren();
    edit.append(el('p','Los cambios se aplican a sorteos nuevos. No anulan los premios reservados ni cambian cuentas ya confirmadas.'));
    const markDirty=()=>{giftDirty=true;editStatus.textContent='Cambios de regalos sin guardar.';};
    const num=(parent,label,val,min,max)=>{
     const l=el('label',label),i=el('input');i.type='number';i.inputMode='numeric';i.min=String(min);i.max=String(max);i.step='1';i.value=String(val);
     i.addEventListener('input',markDirty);l.append(i);parent.append(l);return i;
    };
    const chance=num(edit,'Probabilidad de ganar (%) · 0 pausa todos los sorteos',draft.chance,0,100);
    const discount=num(edit,'Porcentaje del descuento sorpresa (%)',draft.discount,1,50);discount.disabled=loadedRules?.advanced!==true;
    const controls=[];
    for(const [k,label,min,defaultCap] of fieldsInfo){
     const card=el('fieldset'),title=el('legend',label);card.style.cssText='border:1px solid #e4d6c8;border-radius:12px;margin:10px 0;padding:10px';card.append(title);
     const active=field(card,'Participa en el sorteo','checkbox',draft['cap'+k]>0);
     const amount=num(card,'Desde ($, monto de productos)',draft['min'+k],loadedRules?.advanced===true?100:min,3000000);
     const cap=num(card,'Máximo de regalos al día',draft['cap'+k]||defaultCap,1,1000);cap.disabled=!active.checked;
     active.addEventListener('change',()=>{cap.disabled=!active.checked;markDirty();});
     card.append(el('small',k==='5'?'El mínimo se calcula sin promociones del mes.':'No incluye el costo del delivery.'));
     controls.push({k,active,amount,cap});edit.append(card);
    }
    const value=i=>i.value.trim()===''?NaN:Number(i.value);
    let productRows=null,productControls=[];
    if(Array.isArray(productDraft)&&loadedRules?.productOptions){
     productRows=productDraft.map(x=>({...x}));
     const options=loadedRules.productOptions,section=el('section'),list=el('div');
     section.append(el('h3','Crear otros regalos'),el('p','Elige una entrada de preparación fija. Los productos agotados o sin disponibilidad confirmada en Romo no participan en nuevos sorteos. Mantén el regalo pausado si faltan insumos.'),list);
     const values=()=>productControls.map(({sku,qty,min,cap,active})=>({sku:sku.value,quantity:value(qty),min:value(min),cap:active.checked?value(cap):0}));
     function paint(){
      list.replaceChildren();productControls=[];
      for(const [index,item] of productRows.entries()){
       const card=el('fieldset');card.append(el('legend','Regalo de producto'));
       const l=el('label','Producto'),sku=el('select');for(const [key,name] of Object.entries(options)){const o=el('option',name);o.value=key;sku.append(o);}sku.value=item.sku;l.append(sku);card.append(l);sku.addEventListener('change',markDirty);
       const qty=num(card,'Cantidad de porciones de regalo',item.quantity,1,5),min=num(card,'Desde ($, productos sin delivery)',item.min,100,3000000);
       const active=field(card,'Participa en el sorteo','checkbox',item.cap>0),cap=num(card,'Máximo de pedidos premiados por día',item.cap||5,1,1000);
       cap.disabled=!active.checked;active.addEventListener('change',()=>{cap.disabled=!active.checked;markDirty();});
       productControls.push({sku,qty,min,active,cap});
       card.append(btn('Eliminar regalo',()=>{if(giftBusy||busy||photoBusy||!stillHere()||!confirm('¿Quitar este regalo de futuros sorteos? Los premios ya ganados se mantienen.'))return;productRows=values();productRows.splice(index,1);paint();markDirty();}));
       list.append(card);
      }
     }
     const add=btn('Crear regalo de producto',()=>{
      if(giftBusy||busy||photoBusy||!stillHere())return;
      productRows=values();const sku=Object.keys(options).find(k=>!productRows.some(x=>x.sku===k));
      if(!sku){editStatus.textContent='Ya están todos los productos disponibles.';return;}
      productRows.push({sku,quantity:1,min:15000,cap:0});paint();markDirty();
     });
     section.append(add);edit.append(section);paint();
    }
    function draftProducts(){
     if(!productRows)return undefined;
     return productControls.map(({sku,qty,min,cap,active})=>({sku:sku.value,quantity:value(qty),min:value(min),cap:active.checked?value(cap):0}));
    }
    function validProductDraft(rows){
     if(rows===undefined)return true;
     const seen=new Set();
     return Array.isArray(rows)&&rows.length<=Object.keys(loadedRules.productOptions||{}).length&&rows.every(x=>{
      if(!Object.hasOwn(loadedRules.productOptions||{},x.sku)||seen.has(x.sku))return false;seen.add(x.sku);
      return Number.isInteger(x.quantity)&&x.quantity>=1&&x.quantity<=5&&Number.isInteger(x.min)&&x.min>=100&&x.min<=3000000&&Number.isInteger(x.cap)&&x.cap>=0&&x.cap<=1000;
     });
    }
    const getDraft=()=>{const r={chance:value(chance),discount:value(discount)};for(const {k,active,amount,cap} of controls){r['min'+k]=value(amount);r['cap'+k]=active.checked?value(cap):0;}return r;};
    const save=btn('Guardar reglas de regalos',async()=>{
     if(busy||giftBusy||photoBusy||!stillHere()||!loadedRules)return;
     const rules=getDraft(),products=draftProducts();if(!validDraft(rules)||!validProductDraft(products)){editStatus.textContent='Revisa los montos, la probabilidad, las cantidades y los cupos. No repitas el mismo producto.';return;}
     if(!confirm('¿Guardar estas reglas solo para '+select.options[select.selectedIndex].textContent+'? Se respetan los premios ya decididos.'))return;
     giftBusy=true;lockForm();save.disabled=true;loadRules.disabled=true;
     try{
      editStatus.textContent='Guardando reglas…';
      const d=await requestRules('POST',{store,action:'giftRules',expected_version:loadedRules.version,rules,...(products===undefined?{}:{products})});
      if(!stillHere())return;
      if(d.auditado!==true||d.version!==loadedRules.version+1||!validDraft(d.rules)||(products!==undefined&&(!validProductDraft(d.products)||JSON.stringify(d.products)!==JSON.stringify(products))))throw Error('No se confirmó el guardado. Consulta nuevamente.');
      loadedRules={...loadedRules,...d};giftDirty=false;drawRules(d.rules);editStatus.textContent='✓ Reglas guardadas para este local.'+(d.rules.chance===0||(fieldsInfo.every(([k])=>d.rules['cap'+k]===0)&&!(d.products||[]).some(x=>x.cap>0))?' Sorteo pausado.':'');
     }catch(e){if(stillHere())editStatus.textContent=e.message;}
     finally{giftBusy=false;lockForm();save.disabled=false;loadRules.disabled=false;}
    });save.className='sm ok';edit.append(save);
    edit.append(btn('Restaurar condiciones originales',()=>{
     if(giftBusy||busy||photoBusy||!stillHere()||!confirm('¿Preparar las reglas originales? Se aplicarán únicamente al guardar.'))return;
     drawRules(original,draftProducts()?.map(x=>({...x,cap:0})));markDirty();
    }));
   }
   const loadRules=btn('Consultar y editar reglas',async()=>{
    if(giftBusy||busy||photoBusy||!stillHere()||(giftDirty&&!confirm('¿Descartar los cambios de regalos sin guardar?')))return;
    giftBusy=true;loadRules.disabled=true;lockForm();editStatus.textContent='Consultando reglas guardadas…';
    try{
     const d=await requestRules('GET');
     if(!stillHere())return;
     if(d.editorVersion!==1||!validDraft(d.rules,d.advanced===true)||((d.products!==undefined||d.productOptions!==undefined)&&(!Array.isArray(d.products)||!d.productOptions)))throw Error('No se pudo validar la configuración de regalos.');
     loadedRules=d;giftDirty=false;drawRules(d.rules);editStatus.textContent='Reglas actuales de este local.';
    }catch(e){if(stillHere())editStatus.textContent=e.message;}
    finally{giftBusy=false;loadRules.disabled=false;lockForm();}
   });
   group.append(loadRules,editStatus,edit);
  }
  if(current.categoryEditorVersion===1){
   const store=current.store,seq=serial,version=current.version;
   const group=el('details'),summary=el('summary','Fotos de categorías');group.className='card';group.append(summary,el('p','Elige la categoría de esta sucursal. Solo cambia su foto, no sus productos ni precios.'));
   const labels=[['armados','Sushis armados'],['classic','Arma tu sushi'],['handroll','Handrolls'],['gohan','Gohan'],['pizza','Pizzas'],['premium','Sushi premium'],['burger','Sushi Burger'],['entradas','Entradas'],['fusion','Sushi Fusión']].filter(([key])=>key!=='pizza'||store==='uki:arica');
   const category=el('select'),selector=el('label','Categoría');category.setAttribute('aria-label','Categoría de la foto');
   for(const [key,label] of labels){const opt=el('option',label);opt.value=key;category.append(opt)}category.value=selectedCategoryByStore.get(store)||labels[0][0];selector.append(category);group.append(selector);
   const img=el('img');img.style.cssText='display:block;width:150px;height:150px;object-fit:cover;border-radius:12px;margin:10px 0';img.alt='Foto actual de la categoría';
   const caption=el('p'),file=el('input');file.type='file';file.accept='image/*';file.setAttribute('aria-label','Subir foto de categoría');const fileLabel=el('label','Elegir foto nueva');fileLabel.append(file);
   const defaultPhoto=(key)=>{if(categoryImageSource)return categoryImageSource(store,key,0);const brand=store==='romo:serena'?'romo':'uki';const root=brand==='romo'?'https://romos-sushi-serena.vercel.app':'https://uki-sushi-pedidos.vercel.app';return root+'/candidata/assets/'+brand+'-ref-real-v43-'+key+'.webp';};
   const stillHere=()=>current?.store===store&&seq===serial&&isCurrent()&&group.isConnected;
   const reset=btn('Restaurar foto original',async()=>{if(!stillHere()||!confirm('¿Restaurar la foto original de esta categoría?'))return;await write({action:'resetCategoryPhoto',categoryKey:category.value,expected_version:version},store);});
   const refresh=()=>{const key=category.value,v=current.categoryPhotoVersions?.[key];file.value='';img.hidden=false;const original=defaultPhoto(key);
    img.onerror=()=>{if(img.getAttribute('src')!==original)img.src=original;else img.hidden=true;};
    img.src=Number.isSafeInteger(v)&&v>0?(categoryImageSource?categoryImageSource(store,key,v):endpoint(store)+'&categoryPhoto='+encodeURIComponent(key)+'&v='+v):original;
    caption.textContent=v?'Foto personalizada':'Foto de referencia original';reset.hidden=!v;};
   category.onchange=()=>{selectedCategoryByStore.set(store,category.value);refresh();};
   const save=btn('Guardar foto',async()=>{if(!stillHere())return;const key=category.value,selected=file.files?.[0];selectedCategoryByStore.set(store,key);if(!selected){message.textContent='Elige primero una fotografía.';return;}try{const pic=await prepareImage(selected,store,seq);if(!stillHere()||category.value!==key)return;await write({action:'categoryPhoto',categoryKey:key,expected_version:version,...pic},store);}catch(err){message.textContent=err.message;}});
   save.className='sm ok';group.append(img,caption,fileLabel,save,reset);form.append(group);refresh();
  }
  if(current.bannerEditorVersion===1){
   const targetStore=current.store,version=current.version,renderSerial=serial;
   const banner={...(current.banner||{visible:true,eyebrow:targetStore==='romo:serena'?'Diciembre en Romo':'Diciembre en Uki',title:'Navidad para compartir',subtitle:'Que no falte algo rico en tu mesa.',imageMode:'original'})};
   const group=el('details'),heading=el('summary','Banner de portada · '+(banner.visible?'Visible':'Oculto'));group.className='card';group.append(heading);form.append(group);
   group.append(el('p','Edita el anuncio de bienvenida de esta carta. No modifica las promociones ni los precios.'));
   const visible=field(group,'Mostrar banner','checkbox',banner.visible);
   const eyebrow=field(group,'Texto superior (opcional)','text',banner.eyebrow);eyebrow.maxLength=48;
   const title=field(group,'Título','text',banner.title);title.maxLength=90;
   const subtitle=field(group,'Descripción (opcional)','text',banner.subtitle);subtitle.maxLength=155;
   const label=el('label','Imagen'),mode=el('select');
   for(const [value,text] of [['original','Ilustración original de Navidad'],['none','Sin imagen'],['custom','Mi fotografía']]){const o=el('option',text);o.value=value;mode.append(o);}
   mode.value=banner.imageMode;label.append(mode);group.append(label);
   const imageArea=el('div');group.append(imageArea);
   if(current.banner?.photoVersion){const img=el('img');img.alt='Fotografía actual del banner';img.src=endpoint(targetStore)+'&bannerPhoto=1&v='+current.banner.photoVersion;img.style.cssText='display:block;width:140px;max-height:100px;object-fit:contain;border-radius:8px';imageArea.append(img);}
   const file=el('input');file.type='file';file.accept='image/*';file.setAttribute('aria-label','Fotografía de portada');imageArea.append(file);imageArea.hidden=mode.value!=='custom';mode.onchange=()=>{imageArea.hidden=mode.value!=='custom';bannerDirty=true;};
   for(const input of [visible,eyebrow,title,subtitle,file])input.addEventListener('input',()=>{bannerDirty=true;});
   let preparing=false;
   const saveBanner=btn('Guardar banner',async()=>{
    if(preparing||busy||giftBusy||photoBusy||!current||current.store!==targetStore||current.version!==version||renderSerial!==serial||!isCurrent())return;
    if(title.value.trim().length<2){message.textContent='Escribe un título para el banner.';return;}
    if(dirty){message.textContent='Guarda primero los cambios de horarios y combinaciones.';return;}
    preparing=true;saveBanner.disabled=true;
    try{
     const next={visible:visible.checked,eyebrow:eyebrow.value.trim(),title:title.value.trim(),subtitle:subtitle.value.trim(),imageMode:mode.value};
     let photo=null;
     if(next.imageMode==='custom'&&file.files?.length)photo=await prepareImage(file.files[0],targetStore,renderSerial);
     else if(next.imageMode==='custom'&&!current.banner?.photoVersion){message.textContent='Selecciona una fotografía.';return;}
     if(!current||current.store!==targetStore||current.version!==version||renderSerial!==serial||!isCurrent())return;
     await write({action:'banner',expected_version:version,banner:next,...(photo?{photo}:{})},targetStore);
    }catch(e){message.textContent=e.message;}
    finally{preparing=false;saveBanner.disabled=false;}
   });saveBanner.className='sm ok';group.append(saveBanner);
   if(current.banner)group.append(btn('Restaurar banner original',()=>{if(confirm('¿Restaurar el texto y la imagen originales de la portada?'))void write({action:'banner',expected_version:version,banner:null},targetStore);}));
  }
  form.append(el('h3','Horario de atención'),el('p','Solo informativo. No bloquea los pedidos.'));
  for(const [k,label] of [['weekdayOpen','Domingo a jueves · abre'],['weekdayClose','Domingo a jueves · cierra'],['weekendOpen','Viernes y sábado · abre'],['weekendClose','Viernes y sábado · cierra']]){
   const i=field(form,label,'time',c.hours[k]);i.onchange=()=>{c.hours[k]=i.value;dirty=true;};
  }
  const summer=field(form,'Mostrar aviso de horario extendido en verano','checkbox',c.hours.summer);summer.onchange=()=>{c.hours.summer=summer.checked;dirty=true;};
  form.append(el('h3','Sushis armados'),el('p','Las combinaciones usan los precios y recargos vigentes de la carta.'));
  for(const size of [24,36,60]){
   const group=el('details');group.className='card';group.append(el('summary',size+' piezas'));form.append(group);
   const entry=c.armados[size],enabled=field(group,'Disponible','checkbox',entry.enabled);enabled.onchange=()=>{entry.enabled=enabled.checked;dirty=true;};
   for(let i=0;i<entry.rolls.length;i++){
    group.append(el('strong','Roll '+(i+1)));
    for(const [j,choices,label] of [[0,['Pollo','Kanicama'],'Proteína'],[1,['Palta','Pepino','Cebollín'],'Vegetal'],[2,['Panko','Tempura'],'Envoltura']]){
     const l=el('label',label),s=el('select');for(const x of choices){const o=el('option',x);o.value=x;s.append(o);}s.value=entry.rolls[i][j];s.onchange=()=>{entry.rolls[i][j]=s.value;dirty=true;};l.append(s);group.append(l);
    }
   }
   const v=Number(current.photoVersions?.[size]||0),visible=!!current.photos[size],targetStore=current.store,renderSerial=serial;
   if(visible){const img=el('img');img.alt='Foto actual';img.src=endpoint(current.store)+'&photo='+size+'&v='+v;img.style.cssText='width:132px;height:88px;object-fit:cover;border-radius:8px;display:block';group.append(img);}
   const file=el('input');file.type='file';file.accept='image/*';file.setAttribute('aria-label','Foto de '+size+' piezas');group.append(file);
   group.append(btn(visible?'Cambiar foto':'Subir foto',async()=>{if(!file.files?.length){message.textContent='Selecciona una foto.';return;}try{const pic=await prepareImage(file.files[0],targetStore,renderSerial);await write({action:'photo',size,expected_version:v,...pic},targetStore);}catch(e){message.textContent=e.message;}}));
   if(visible)group.append(btn('Restaurar foto original',()=>{if(confirm('¿Restaurar la foto original de '+size+' piezas?'))void write({action:'resetPhoto',size,expected_version:v},targetStore);}));
  }
  // Nuevas fichas sin tocar los tres armados históricos.
  if(current.customEditorVersion===1&&Array.isArray(current.customSizes)&&Array.isArray(current.customOptions)){
   c.customArmados=Array.isArray(c.customArmados)?c.customArmados:[];
   const section=el('section');section.append(el('h3','Más sushis armados'),el('p','Crea tus propias combinaciones de sushi clásico. El precio se calcula con los valores y beneficios vigentes de esta carta.'));
   const list=el('div'),creation=el('div'),count=el('select');
   const sizes=current.customSizes,choices=current.customOptions;
   const targetStore=current.store,renderSerial=serial;
   for(const n of sizes){const o=el('option',n+' piezas');o.value=String(n);count.append(o);}
   if(sizes.includes(24))count.value='24';
   const label=el('label','Cantidad de piezas');label.append(count);creation.append(label);
   const defaultRoll=i=>[['Pollo','Palta','Panko'],['Kanicama','Pepino','Tempura'],['Pollo','Cebollín','Panko']][i%3].slice();
   const add=btn('＋ Crear combinación',()=>{
    if(busy||!isCurrent()||c.customArmados.length>=20)return;
    const size=Number(count.value);if(!sizes.includes(size))return;
    const id='a'+crypto.randomUUID().replaceAll('-','');
    c.customArmados.push({id,name:'Sushi armado',size,enabled:false,rolls:Array.from({length:size/12},(_,i)=>defaultRoll(i))});
    dirty=true;drawExtras(id);message.textContent='Nueva combinación en borrador. Edita y guarda; activa Disponible cuando esté lista.';
   });creation.append(add);section.append(creation,list);form.append(section);
   function drawExtras(openId){
    list.replaceChildren();add.disabled=c.customArmados.length>=20;
    if(!c.customArmados.length)list.append(el('p','Todavía no hay combinaciones adicionales.'));
    for(const entry of c.customArmados){
     const group=el('details'),heading=el('summary',(entry.enabled?'Disponible · ':'Oculta · ')+entry.name+' · '+entry.size+' piezas');group.className='card';group.open=entry.id===openId;group.append(heading);list.append(group);
     const updateHeading=()=>{heading.textContent=(entry.enabled?'Disponible · ':'Oculta · ')+entry.name+' · '+entry.size+' piezas';};
     const name=field(group,'Nombre','text',entry.name);name.maxLength=70;name.oninput=()=>{entry.name=name.value;dirty=true;updateHeading();};
     const enabled=field(group,'Disponible en la carta','checkbox',entry.enabled);enabled.onchange=()=>{entry.enabled=enabled.checked;dirty=true;updateHeading();};
     const sizeLabel=el('label','Cantidad de piezas'),sizeField=el('select');
     for(const n of sizes){const o=el('option',n+' piezas');o.value=String(n);sizeField.append(o);}sizeField.value=String(entry.size);sizeLabel.append(sizeField);group.append(sizeLabel);
     sizeField.onchange=()=>{
      const size=Number(sizeField.value);if(!sizes.includes(size))return;
      if(size<entry.size&&!confirm('¿Reducir piezas? Se quitarán los últimos rolls de esta combinación.')){sizeField.value=String(entry.size);return;}
      entry.rolls=Array.from({length:size/12},(_,i)=>entry.rolls[i]||defaultRoll(i));entry.size=size;dirty=true;drawExtras(entry.id);
     };
     for(let i=0;i<entry.rolls.length;i++){
      group.append(el('strong','Roll '+(i+1)));
      for(const [j,fieldLabel] of ['Proteína','Vegetal','Envoltura'].entries()){
       const l=el('label',fieldLabel),select=el('select');
       for(const x of choices[j]){const o=el('option',x);o.value=x;select.append(o);}select.value=entry.rolls[i][j];select.onchange=()=>{entry.rolls[i][j]=select.value;dirty=true;};l.append(select);group.append(l);
      }
     }
     const saved=(current.config.customArmados||[]).some(x=>x.id===entry.id),version=Number(current.customPhotoVersions?.[entry.id]||0),visible=!!current.customPhotos?.[entry.id];
     if(visible){const img=el('img');img.alt='Foto actual';img.src=endpoint(targetStore)+'&preset='+encodeURIComponent(entry.id)+'&v='+version;img.style.cssText='width:132px;height:88px;object-fit:cover;border-radius:8px;display:block';group.append(img);}
     if(saved){
      const file=el('input');file.type='file';file.accept='image/*';file.setAttribute('aria-label','Foto de '+entry.name);group.append(file);
      group.append(btn(visible?'Cambiar foto':'Subir foto',async()=>{
       if(!file.files?.length){message.textContent='Selecciona una foto.';return;}
       try{const pic=await prepareImage(file.files[0],targetStore,renderSerial);await write({action:'customPhoto',presetId:entry.id,expected_version:version,...pic},targetStore);}catch(e){message.textContent=e.message;}
      }));
      if(visible)group.append(btn('Quitar foto',()=>{if(confirm('¿Quitar esta foto? La combinación se conserva.'))void write({action:'resetCustomPhoto',presetId:entry.id,expected_version:version},targetStore);}));
     }else group.append(el('p','Guarda la combinación para poder subir su foto.'));
     group.append(btn('Eliminar combinación',()=>{
      if(!confirm('¿Eliminar «'+entry.name+'»? Los pedidos anteriores no se modifican. El cambio se aplica al guardar.'))return;
      c.customArmados=c.customArmados.filter(x=>x.id!==entry.id);dirty=true;drawExtras();message.textContent='Combinación retirada del borrador. Guarda para aplicar.';
     }));
    }
   }
   drawExtras();
  }
  const save=btn('Guardar cambios de la carta',()=>{
   const config={...c};
   // El catálogo original se puede administrar aunque las fichas adicionales estén temporalmente en pausa.
   if(current.customEditorVersion!==1)delete config.customArmados;
   if((config.customArmados||[]).some(x=>x.name.trim().length<2||x.name.length>70)){message.textContent='Escribe un nombre válido en cada combinación.';return;}
   void write({action:'config',expected_version:current.version,config});
  });save.className='sm ok';form.append(save);
 }
 select.onchange=()=>{if(giftBusy||busy||photoBusy){select.value=previousStore;return;}if((dirty||bannerDirty||giftDirty)&&!confirm('¿Cambiar de carta sin guardar estos cambios?')){select.value=previousStore;return;}void read();};box.addEventListener('toggle',()=>{if(box.open&&!current&&!busy)void read();});
};
})();
