/* Romo QA: gestión de carta en Neon propio, SIN publicar borradores ni usar Uki. */
(function(){
 'use strict';
 const API='/api/romo-carta-administracion-qa',STORE='romo:serena';
 // SKU histórico exclusivo de Uki: no debe figurar en la gestión comercial de Romo.
 const SKU_UKI_PROMO='dish:sushi-burger-promo';
 const state={root:null,base:null,admin:null,busy:false,requestId:0,limit:16,ingredientSearch:'',ingredientKind:''};
 const E=(tag,text)=>{const x=document.createElement(tag);if(text!==undefined)x.textContent=text;return x;};
 const money=x=>'$'+Number(x||0).toLocaleString('es-CL');
 const norm=x=>String(x||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('es-CL');
 const clear=x=>x&&x.replaceChildren();
 const add=(parent,...children)=>{parent.append(...children);return parent;};
 const css=(x,s)=>{x.style.cssText=s;return x;};
 const info=x=>css(E('p',x),'font-size:13px;color:#62555a;line-height:1.5;margin:7px 0');
 const field=(label,value='',type='text')=>{
  const wrap=css(E('label',label),'display:grid;gap:5px;font-size:13px;font-weight:650;min-width:0');
  const input=E('input');input.type=type;
  if(type==='checkbox')input.checked=Boolean(value);
  else input.value=String(value??'');
  if(type==='number'){input.min='0';input.max='1000000';input.step='1';input.inputMode='numeric';}
  css(input,'box-sizing:border-box;width:100%;min-height:42px;border-radius:10px;border:1px solid #d6c8cc;padding:10px;background:white;color:#241e21;font-size:16px');
  wrap.append(input);return {wrap,input};
 };
 const select=(label,options,value='')=>{
  const wrap=css(E('label',label),'display:grid;gap:5px;font-size:13px;font-weight:650');
  const input=css(E('select'),'width:100%;min-height:42px;border-radius:10px;border:1px solid #d6c8cc;background:#fff;color:#241e21;font-size:16px;padding:8px');
  for(const [v,t] of options)input.add(new Option(t,v));
  input.value=String(value??'');wrap.append(input);return {wrap,input};
 };
 const button=(label,handler,secondary=false)=>{
  const b=css(E('button',label),'border-radius:11px;padding:11px 13px;min-height:42px;font-size:14px;font-weight:750;border:1px solid '+(secondary?'#9e1a32':'#a00e28')+';background:'+(secondary?'white':'#a00e28')+';color:'+(secondary?'#a00e28':'white')+';cursor:pointer;max-width:100%');
  b.type='button';b.disabled=!canWrite();b.onclick=handler;return b;
 };
 const panel=(title)=>{const d=css(E('details'),'border:1px solid #ead8de;border-radius:13px;padding:12px;margin:10px 0;background:#fff');const h=css(E('summary',title),'font-weight:800;cursor:pointer;color:#281e22;font-size:15px');d.append(h);return d;};
 const stack=()=>css(E('div'),'display:grid;gap:10px;margin:13px 0;min-width:0');
 const sectionCard=()=>css(E('section'),'border:1.5px solid #e4c8cd;border-radius:14px;padding:13px;background:#fff;margin:0 0 15px;min-width:0');
 function itemCard(name,price,original,availability,publication,collapsible=true){
  const card=css(E(collapsible?'details':'article'),'margin:10px 0;border:1.5px solid #e1c4ca;border-left:5px solid #a00e28;background:#fff!important;border-radius:14px;padding:12px;min-width:0;overflow-wrap:anywhere;box-shadow:0 2px 7px #2513190d');
  // No usar <header>: el CSS global del panel pinta todos los header con degradado oscuro.
  const head=css(E(collapsible?'summary':'div'),'display:block;cursor:'+(collapsible?'pointer':'default')+';background:#fff!important;color:#241e21!important;padding:5px 2px 10px;border-bottom:1px solid #efdee2;list-style:none');
  head.append(css(E('strong',name),'display:block;font-size:17px;line-height:1.35;color:#231b1e'));
  const line=row();line.style.margin='7px 0 0';
  if(original>price)line.append(css(E('del',money(original)),'font-size:14px;color:#776b6d'));
  line.append(css(E('strong',money(price)),'font-weight:800;font-size:20px;color:#9e1027'));
  if(availability)line.append(css(E('span',availability),'font-size:12px;color:'+(availability==='Agotado'?'#9e1027':'#494345')));
  if(publication)line.append(css(E('span',publication),'padding:4px 8px;border-radius:8px;font-size:12px;font-weight:750;background:#f4edef;color:#4b343b'));
  head.append(line);
  if(collapsible)head.append(css(E('span','▸ Ver detalles / editar'),'display:block;margin-top:8px;font-weight:700;color:#9e1027;font-size:13px'));
  card.append(head);return card;
 }
 const row=()=>css(E('div'),'display:flex;gap:9px;align-items:center;flex-wrap:wrap;margin:9px 0');
 const canWrite=()=>state.admin?.edicionHabilitada===true;
 const statuses=()=>state.root?Array.from(state.root.querySelectorAll('[data-romo-admin-status]')):[];
 function status(message){for(const e of statuses())e.textContent=message;}
 function categories(){
  const data=state.admin?.data||{},base=state.base||{};
  const list=[...(base.categories||[]),...(data.categories||[])];
  return list.filter(c=>!(base.archivedCategories||[]).includes(c.slug)&&((base.categories||[]).some(b=>b.slug===c.slug)||!(data.categoryHidden||[]).includes(c.slug)))
   .map(c=>({slug:c.slug,nombre:(base.categories||[]).some(b=>b.slug===c.slug)?c.nombre:(data.categoryNames?.[c.slug]||c.nombre),original:(base.categories||[]).some(b=>b.slug===c.slug)}));
 }
 function categoryOptions(){return [['','Sin categoría'],...categories().map(c=>[c.slug,c.nombre])];}
 function products(){
  const data=state.admin?.data||{},cats=categories(),validCats=new Set(cats.map(c=>c.slug));
  const base=(state.base?.products||[]).map(p=>({
   ...p,
   categoriaSlug:p.categoriaSlug,
   _base:true,_original:p
  }));
  const created=(data.products||[]).map(p=>({
   ...p,categoriaSlug:validCats.has(data.assignments?.[p.sku]??p.categoriaSlug)?(data.assignments?.[p.sku]??p.categoriaSlug):'',_base:false,_original:null
  }));
  return [...base,...created].filter(p=>p.sku!==SKU_UKI_PROMO&&!(state.base?.archivedProducts||[]).includes(p.sku));
 }
 function ingredients(){
  const data=state.admin?.data||{};
  const base=(state.base?.ingredients||[]).map(i=>({
   ...i,...(data.ingredientOverrides?.[i.sku]||{}),
   contexts:{...(i.contexts||{}),...((data.ingredientOverrides||{})[i.sku]?.contexts||{})},
   _base:true
  }));
  const more=(data.ingredients||[]).map(i=>({...i,_base:false}));
  return [...base,...more].filter(i=>!(data.archivedIngredients||[]).includes(i.sku));
 }
 function promos(){
  const data=state.admin?.data||{};
  const originals=products().filter(p=>p._base&&
    ((p.kind==='monthly'&&p.sourceId!=='handroll-individual')||
     (p.categoriaSlug==='mensual'&&p.kind!=='monthly'))).map(p=>({...p,_base:true}));
  return [...originals,...(data.promotions||[]).map(p=>({...p,_base:false}))];
 }
 async function request(method,payload){
  const token=await window.ukiInventarioToken?.();
  if(!token)throw Error('Ingresa con Google como dueña de Romo');
  const res=await fetch(API,{method,cache:'no-store',credentials:'same-origin',
   headers:{Authorization:'Bearer '+token,Accept:'application/json',
    ...(method==='POST'?{'Content-Type':'application/json'}:{})},
   ...(method==='POST'?{body:JSON.stringify(payload)}:{}),
   signal:AbortSignal.timeout(15000)
  });
  const value=await res.json().catch(()=>null);
  if(!res.ok||value?.ok!==true||value.storeId!==STORE)
   throw Error(value?.error||'El servidor no confirmó la operación');
  return value;
 }
 async function commercialRequest(method,payload){
  const token=await window.ukiInventarioToken?.();if(!token)throw Error('Ingresa como dueño de Romo');
  const res=await fetch('/api/romo-carta-ediciones-seguras-qa',{method,cache:'no-store',credentials:'same-origin',headers:{Authorization:'Bearer '+token,Accept:'application/json',...(method==='POST'?{'Content-Type':'application/json'}:{})},...(method==='POST'?{body:JSON.stringify(payload)}:{}),signal:AbortSignal.timeout(15000)});
  const x=await res.json().catch(()=>null);if(!res.ok||x?.ok!==true||x.storeId!==STORE)throw Error(x?.error||'Carta no confirmada');return x;
 }
 async function saveBasePromo(p,patch,percent){
  if(state.busy||!canWrite())return;
  state.busy=true;let saved=false;
  try{
   const fresh=await commercialRequest('GET');
   if(fresh.edicionHabilitada!==true||fresh.revision!==state.admin.revisionComercial)throw Error('La carta cambió; actualiza antes de guardar');
   const current=fresh.products.find(x=>x.sku===p.sku);if(!current)throw Error('Producto no encontrado');
   if(percent!==null){if(!Number.isSafeInteger(percent)||percent<0||percent>99)throw Error('Descuento entre 0 y 99%');const original=current.originalPrice||current.price;patch={price:Math.max(1,Math.round(original*(100-percent)/100)),originalPrice:percent?original:null};}
   else if(current.originalPrice&&patch.price>=current.originalPrice)patch.originalPrice=null;
   if(!Number.isSafeInteger(patch.price)||patch.price<1)throw Error('Precio inválido');
   const result=await commercialRequest('POST',{sku:p.sku,patch,expectedRevision:fresh.revision,baseSha256:fresh.baseSha256,motivo:'Editar producto vigente de Romo'});
   if(result.guardado!==true||result.auditado!==true)throw Error('Cambio comercial no confirmado');
   saved=true;state.base=await commercialRequest('GET');if(state.base.revision!==result.revision)throw Error('La revisión consultada no coincide con la guardada.');if(!await refrescarRomoGuardado(()=>state.admin?.revisionComercial===result.revision))return;status('✓ Producto vigente actualizado en la carta.');
  }catch(e){status((saved?'Cambio confirmado por el servidor, pero no se pudo actualizar la lista. No repitas el guardado; vuelve a cargar. ':'No se confirmó el cambio comercial. Actualiza antes de repetir. ')+String(e.message||e));}
  finally{state.busy=false;}
 }
 async function saveCommercial(action,fields,description,confirmation){
  if(state.busy||!canWrite()||(confirmation&&!window.confirm(confirmation)))return;
  state.busy=true;let saved=false;
  try{
   const fresh=await commercialRequest('GET');
   if(!fresh.edicionHabilitada||fresh.revision!==state.admin.revisionComercial||fresh.revision<1)throw Error('Actualiza la carta antes de guardar');
   const result=await commercialRequest('POST',{action,fields,expectedRevision:fresh.revision,baseSha256:fresh.baseSha256,motivo:description});
   if(!result.guardado||!result.auditado||result.revision!==fresh.revision+1)throw Error('Guardado no confirmado');
   saved=true;state.base=await commercialRequest('GET');if(state.base.revision!==result.revision)throw Error('La revisión consultada no coincide con la guardada.');if(!await refrescarRomoGuardado(()=>state.admin?.revisionComercial===result.revision))return;status('✓ '+description+' · Guardado en carta de Romo.');
  }catch(e){status((saved?'Cambio confirmado por el servidor, pero no se pudo actualizar la lista. No repitas el guardado; vuelve a cargar. ':'No se confirmó el cambio. Actualiza antes de repetir. ')+String(e.message||e));}finally{state.busy=false;}
 }
 const commercialCategoryOptions=()=> (state.base?.categories||[]).filter(c=>!(state.base?.archivedCategories||[]).includes(c.slug)&&(c.slug==='entradas'||c.slug.startsWith('romoq-'))).map(c=>[c.slug,c.nombre]);
 async function load(){
  if(!state.root||!state.root.isConnected)return;
  const id=++state.requestId;
  try{
   const data=await request('GET');
   if(id!==state.requestId||!state.root?.isConnected)return;
   if(data.draftOnly!==true||data.readOnly!==true||
      !data.data||!Number.isSafeInteger(data.revision))
    throw Error('No se confirmó el aislamiento de Romo');
   state.admin=data;render();
   status(canWrite()?'Puedes guardar cambios en Romo. Cada operación confirma si se publicó en la carta o quedó en administración.':'Gestión disponible para consultar. El permiso de guardado de administración de Romo está desactivado en el servidor.');
   return true;
  }catch(e){
   if(id!==state.requestId)return;
   state.admin=null;
   legacy(true);
   for(const area of ['productos','categorias','ingredientes','promociones']){const target=host(area);if(target){clear(target);const card=cardNote();card.append(info('No se logró verificar la gestión de Romo: '+String(e.message||e)));const retry=button('Volver a cargar',()=>void load(),true);retry.disabled=false;card.append(retry);target.append(card);}}
   status('La gestión avanzada no está disponible: '+String(e.message||e));
  }
 }
 // El servidor ya confirmó la escritura; la consulta posterior es otra operación.
 async function refrescarRomoGuardado(verificar=()=>true){
  const root=state.root;
  if(!root?.isConnected)return false;
  const refreshed=await load();
  if(root!==state.root||!root.isConnected)return false;
  if(refreshed!==true||!verificar()){
   status('El servidor confirmó el cambio, pero no se pudo actualizar la lista. Vuelve a cargar antes de repetirlo.');
   return false;
  }
  return true;
 }
 async function publicarPromocion(sku,retirar=false,expectedAdmin=null){
  const current=await request('GET');
  if(expectedAdmin!==null&&current.revision!==expectedAdmin)throw Error('La gestión cambió; revisa el borrador antes de publicar');
  if(!current.publicacionHabilitada||!Number.isSafeInteger(current.revisionComercial))throw Error('Publicación comercial no disponible');
  const done=await request('POST',{action:retirar?'promotion-withdraw':'promotion-publish',expectedRevision:current.revision,fields:{id:sku,commercialRevision:current.revisionComercial},motivo:(retirar?'Retirar':'Publicar')+' promoción Romo'});
  if((!(done.guardado===true&&done.auditado===true)&&done.sinCambios!==true)||done.publicada!==!retirar)throw Error('No se confirmó la publicación');
  return done;
 }
 async function publicarIngredientes(expectedAdmin){
   const current=await request('GET');
   if(current.revision!==expectedAdmin)throw Error('La gestión cambió; actualiza antes de sincronizar los ingredientes');
   if(!current.ingredientesPublicacionHabilitada||!Number.isSafeInteger(current.revisionComercial)||current.revisionComercial<1)throw Error('Sincronización comercial no habilitada');
   const result=await request('POST',{action:'ingredients-publish',expectedRevision:expectedAdmin,fields:{commercialRevision:current.revisionComercial},motivo:'Publicar ingredientes y disponibilidad Romo'});
   if(result.ingredientesPublicados!==true||(!(result.guardado===true&&result.auditado===true)&&result.sinCambios!==true))throw Error('Publicación de ingredientes no confirmada');
   return result;
  }
  async function save(action,fields,description,confirmText){
  if(state.busy||!canWrite())return;
  if(confirmText&&!window.confirm(confirmText))return;
  const rev=state.admin.revision;
  const wasPublished=(state.admin.publishedPromotions||[]).some(p=>p.sku==='monthly:romoq-'+String(fields.id||'').slice(6));
  const previousPromo=(state.admin.data.promotions||[]).find(p=>p.sku===fields.id);
  const reactivate=action==='promotion-edit'&&previousPromo?.available===false&&fields.item?.available===true;
  const syncPromo=(wasPublished&&['promotion-edit','discount-set'].includes(action))||reactivate;
  const syncIngredient=['ingredient-create','ingredient-edit','ingredient-delete','ingredient-base-edit','ingredient-availability','ingredient-base-archive','ingredient-base-restore'].includes(action)&&state.admin.ingredientesPublicacionHabilitada===true;
   let savedDraft=false;
  state.busy=true;status('Guardando cambios en Romo…');
  try{
   const done=await request('POST',{
    action,expectedRevision:rev,fields,motivo:'Gestión manual QA Romo: '+description
   });
   if(done.guardado!==true||done.auditado!==true||done.draftOnly!==true||
      done.revision!==rev+1)throw Error('El servidor no confirmó la auditoría');
   savedDraft=true;
   if(syncPromo)await publicarPromocion(fields.id,action==='promotion-edit'&&fields.item.available===false,done.revision);
    if(syncIngredient&&done.ingredientesPublicados!==true)await publicarIngredientes(done.revision);
   state.busy=false;if(!await refrescarRomoGuardado())return;
   status('✓ '+description+((syncPromo||syncIngredient)?'. Cambio publicado en la carta de Romo.':'. Guardado en administración; no se modificó la carta pública.'));
  }catch(e){
   if(savedDraft){state.busy=false;await load();}
   status((savedDraft?'Guardado en administración, pero no se confirmó su publicación. ':'No se confirmó el guardado. No repitas la acción sin actualizar. ')+String(e.message||e));
  }finally{state.busy=false;}
 }
 function host(name){
  const area=state.root?.querySelector('[data-romo-area="'+name+'"]');
  if(!area)return null;
  let target=area.querySelector('[data-romo-admin="'+name+'"]');
  if(!target){target=E('div');target.dataset.romoAdmin=name;area.append(target);}
  return target;
 }
 function cardNote(){
  const b=css(E('div'),'background:#f7f2f3;border:1px solid #e8dadd;border-radius:11px;padding:11px;margin:10px 0');
  b.append(info('Gestiona la carta de Romo. Los cambios comerciales confirmados se publican; los borradores anteriores se conservan y no afectan a Uki.'));
  if(!canWrite())b.append(info('Puedes consultar los registros y formularios. Guardar requiere el permiso de escritura de administración en Romo; mientras esté desactivado no se modificará ningún dato.'));
  const m=E('p');m.dataset.romoAdminStatus='1';m.setAttribute('role','status');
  m.style.fontSize='13px';b.append(m);return b;
 }
 async function jpegBase64(file){
  if(!file||file.size>15000000)throw Error('El archivo es demasiado grande');
  return new Promise((resolve,reject)=>{
   const src=URL.createObjectURL(file),img=new Image();
   const clean=()=>URL.revokeObjectURL(src);
   img.onload=()=>{
    try{
     const ratio=Math.min(1,1100/Math.max(img.naturalWidth,img.naturalHeight));
     if(!Number.isFinite(ratio)||ratio<=0)throw Error('Imagen inválida');
     let w=Math.max(1,Math.round(img.naturalWidth*ratio));
     let h=Math.max(1,Math.round(img.naturalHeight*ratio));
     const canvas=document.createElement('canvas'),context=canvas.getContext('2d');
     if(!context)throw Error('No se pudo procesar la imagen');
     let base64='';
     for(let tries=0;tries<7;tries++){
      canvas.width=w;canvas.height=h;context.drawImage(img,0,0,w,h);
      const url=canvas.toDataURL('image/jpeg',Math.max(.35,.76-tries*.07));
      base64=url.split(',')[1]||'';
      if(base64.length>1400&&base64.length<400000)break;
      w=Math.round(w*.84);h=Math.round(h*.84);
     }
     if(base64.length<1400||base64.length>400000||!base64.startsWith('/9j/'))
      throw Error('La fotografía no se pudo reducir lo suficiente');
     clean();resolve(base64);
    }catch(error){clean();reject(error);}
   };
   img.onerror=()=>{clean();reject(Error('No se pudo leer la foto. Prueba una imagen JPEG.'));};
   img.src=src;
  });
 }
 async function photoRequest(method,payload,sku){
  const token=await window.ukiInventarioToken?.();
  if(!token)throw Error('Debes iniciar sesión como dueña de Romo');
  const url='/api/romo-carta-fotos-qa'+(method==='GET'?'?sku='+encodeURIComponent(sku):'');
  const r=await fetch(url,{method,credentials:'same-origin',cache:'no-store',
   headers:{Authorization:'Bearer '+token,Accept:'application/json',
    ...(method==='POST'?{'Content-Type':'application/json'}:{})},
   ...(method==='POST'?{body:JSON.stringify(payload)}:{}),
   signal:AbortSignal.timeout(20000)
  });
  const data=await r.json().catch(()=>null);
  if(!r.ok||data?.ok!==true||data.storeId!==STORE)throw Error(data?.error||'La foto no se confirmó');
  return data;
 }
 // Publica únicamente la elección explícita de la dueña; no convierte fotos privadas en públicas.
 function photoProductPanel(sku){
  const detail=panel('📷 Foto visible en la carta'),box=stack(),preview=E('div'),msg=info('Abre para consultar la foto visible por los clientes.');
  const file=E('input');file.type='file';file.accept='image/*';let version=0,loaded=false,hasPhoto=false;
  async function requestPublic(method,payload){
   const token=await window.ukiInventarioToken?.();if(!token)throw Error('Ingresa como dueña de Romo.');
   const response=await fetch('/api/romo-fotos-productos-live'+(method==='GET'?'?manage=1&sku='+encodeURIComponent(sku):''),{method,cache:'no-store',credentials:'same-origin',signal:AbortSignal.timeout(20000),
    headers:{Authorization:'Bearer '+token,Accept:'application/json',...(payload?{'Content-Type':'application/json'}:{})},...(payload?{body:JSON.stringify(payload)}:{})});
   const d=await response.json().catch(()=>null);if(!response.ok||d?.ok!==true||d.storeId!==STORE||d.sku!==sku)throw Error(d?.error||'Foto no confirmada');return d;
  }
  async function refresh(){
   const x=await requestPublic('GET');version=x.version;hasPhoto=!!x.image;clear(preview);
   if(hasPhoto){const img=E('img');img.src=x.image;img.alt='Foto publicada';css(img,'display:block;width:100%;max-width:230px;border-radius:10px');preview.append(img);}
   else preview.append(info('Se conserva la foto original de la carta, si existe.'));
   remove.disabled=!hasPhoto||!canWrite();save.disabled=!canWrite();previous.disabled=!canWrite();msg.textContent=hasPhoto?'Foto publicada.':'Sin fotografía personalizada publicada.';
  }
  async function publish(base64){
   const result=await requestPublic('POST',{action:'save',sku,expectedVersion:version,base64});
   if(result.guardado!==true||result.auditado!==true)throw Error('No se confirmó la publicación');await refresh();
  }
  const save=button('Guardar foto en la carta',async()=>{
   if(state.busy||!loaded||!canWrite())return;
   if(!file.files?.length){msg.textContent='Selecciona primero una fotografía.';return;}
   state.busy=true;save.disabled=true;try{const jpeg=await jpegBase64(file.files[0]);if(!detail.isConnected||!canWrite())throw Error('Abre nuevamente el producto.');await publish(jpeg);msg.textContent='✓ Foto actualizada en la carta.';}catch(e){msg.textContent=e.message;}finally{state.busy=false;save.disabled=!canWrite();}
  });
  const previous=button('Usar foto privada anterior',async()=>{
   if(state.busy||!loaded||!window.confirm('¿Publicar ahora la foto que estaba guardada como borrador?'))return;
   state.busy=true;previous.disabled=true;try{const old=await photoRequest('GET',null,sku);if(!old.image||!old.image.startsWith('data:image/jpeg;base64,'))throw Error('No hay foto privada guardada');await publish(old.image.slice('data:image/jpeg;base64,'.length));msg.textContent='✓ Foto anterior publicada.';}catch(e){msg.textContent=e.message;}finally{state.busy=false;previous.disabled=!canWrite();}
  },true);
  const remove=button('Quitar foto personalizada',async()=>{
   if(state.busy||!loaded||!hasPhoto||!window.confirm('¿Quitar la foto visible? El producto y sus ventas se conservan.'))return;
   state.busy=true;remove.disabled=true;try{const d=await requestPublic('POST',{action:'remove',sku,expectedVersion:version});if(!d.guardado||!d.auditado)throw Error('Retiro no confirmado');await refresh();}catch(e){msg.textContent=e.message;}finally{state.busy=false;remove.disabled=!hasPhoto||!canWrite();}
  },true);
  save.disabled=previous.disabled=remove.disabled=true;
  detail.addEventListener('toggle',async()=>{if(!detail.open||loaded)return;try{await refresh();loaded=true;}catch(e){msg.textContent=e.message;}});
  box.append(preview,msg,file,save,remove,previous);detail.append(box);return detail;
 }
 function fotoProductoOPrivada(p){
  const productoVigente=p._base&&!/^monthly:romoq-/.test(p.sku)&&!/^(promo:)/.test(p.sku);
  if(productoVigente&&state.base?.fotosProductosHabilitadas===true)return photoProductPanel(p.sku);
  // No presentar el borrador privado como si ya pudiera actualizar la carta.
  return photoPanel(p.sku,!!productoVigente);
 }
 function photoPanel(sku,soloBorrador=false){
  const details=panel(soloBorrador?'📷 Foto privada · Borrador':'📷 Fotografía · Ver o cambiar');
  const activePromo=(state.admin?.publishedPromotions||[]).some(p=>p.sku==='monthly:romoq-'+sku.slice(6))&&sku.startsWith('promo:');
  const box=stack(),preview=E('div'),statusP=info(soloBorrador?'La foto visible para clientes no cambia hasta habilitar su publicación.':'Abre esta sección para consultar la fotografía.');
  const file=E('input');file.type='file';
  file.accept='image/jpeg,image/png,image/webp,image/heic,image/heif,image/*';
  const upload=button(soloBorrador?'Guardar foto como borrador':'Guardar fotografía',async()=>{
   if(state.busy||!file.files?.length){statusP.textContent='Selecciona primero una fotografía';return;}
   state.busy=true;upload.disabled=true;statusP.textContent='Preparando fotografía…';
   try{
    const base64=await jpegBase64(file.files[0]);
    const result=await photoRequest('POST',{action:activePromo?'replace-published':'save',sku,base64,expectedVersion:version,...(activePromo?{expectedCommercialRevision:state.admin.revisionComercial}:{})},sku);
    if(result.guardado!==true||result.auditado!==true||(activePromo?result.publicada!==true:result.draftOnly!==true))
     throw Error('No se confirmó auditoría de fotografía');
    if(activePromo){if(await refrescarRomoGuardado())status('✓ Fotografía actualizada en la promoción publicada.');}
    else{await loadPhoto();statusP.textContent='✓ Fotografía guardada; pendiente de publicación.';}
   }catch(e){statusP.textContent='No se confirmó la foto. '+String(e.message||e);}
   finally{state.busy=false;upload.disabled=!canWrite();}
  });
  const remove=button('Quitar fotografía',async()=>{
   if(state.busy||version<1||!window.confirm('¿Quitar esta foto de prueba en Romo?'))return;
   state.busy=true;remove.disabled=true;
   try{
    const result=await photoRequest('POST',{action:'remove',sku,expectedVersion:version},sku);
    if(result.guardado!==true||result.auditado!==true)throw Error('No se confirmó el retiro');
    await loadPhoto();statusP.textContent='✓ Foto quitada del borrador Romo.';
   }catch(e){statusP.textContent='No se confirmó el retiro. '+String(e.message||e);}
   finally{state.busy=false;remove.disabled=!canWrite()||version<1;}
  },true);
  let version=0,loaded=false;
  const loadPhoto=async()=>{
   try{
    const result=await photoRequest('GET',null,sku);
    version=result.version||0;clear(preview);
    if(result.image){
     const img=E('img');img.src=result.image;img.alt='Fotografía privada de Romo';
     css(img,'display:block;max-width:230px;width:100%;height:auto;border-radius:10px');
     preview.append(img);
    }else preview.append(info('Este producto todavía no tiene fotografía guardada en Romo QA.'));
    statusP.textContent=soloBorrador?'Foto privada. No modifica la carta del cliente.':'Fotografía consultada en Romo · versión '+version+'.';
    remove.disabled=!canWrite()||version<1||activePromo;
    upload.disabled=!canWrite()||(activePromo&&(!state.admin.publicacionHabilitada||version<1));
   }catch(e){statusP.textContent='No se pudo consultar la foto: '+String(e.message||e);}
  };
  details.addEventListener('toggle',()=>{
   if(details.open&&!loaded){loaded=true;void loadPhoto();}
  });
  if(activePromo){upload.disabled=true;remove.disabled=true;box.append(info('Elige una fotografía nueva y guárdala. La promoción conserva su precio, armado y disponibilidad; no hace falta retirarla.'));}
  box.append(preview,statusP,file,upload,remove);details.append(box);return details;
 }
 function previewPanel(){
  const container=panel('🔎 Carta y carrito de prueba antes de publicar');
  container.append(info('Vista exclusiva de dueños. Los productos, categorías y descuentos se toman de Neon Romo QA. El carrito calcula solo importes base; no registra ni envía pedidos.'));
  const content=E('div'),message=info('Pulsa «Comprobar vista previa» para cargar la carta.');
  let projection=null,requestSerial=0;
  const selected=new Map(),configuredPromos=new Map();
  const paymentSelect=select('Medio de pago de prueba',
   [['efectivo','Efectivo'],['transferencia','Transferencia'],['debito','Débito'],
    ['credito','Crédito'],['edenred','Edenred'],['junaeb','Junaeb']],'efectivo');
  const cartBox=css(E('div'),'border:1px solid #ddc9d0;border-radius:12px;padding:12px;margin:12px 0;background:#fff');
  const cartTitle=E('h3','🛒 Carrito privado de pruebas');
  css(cartTitle,'font-size:16px;margin:0 0 6px');
  const cartLines=E('div'),cartStatus=info('Carrito QA vacío. No admite envíos, cobros ni pedidos reales.');
  cartStatus.setAttribute('role','status');
  cartBox.append(cartTitle,info('Los precios mixtos se recalculan en Neon Romo. Nunca se cobran ni generan pedidos.'),paymentSelect.wrap,cartLines,cartStatus);
  paymentSelect.input.onchange=()=>{void quoteCart();};
  async function quoteCart(){
   const requestNumber=++requestSerial;
   if(!projection||(selected.size===0&&configuredPromos.size===0)){
    cartStatus.textContent='Carrito QA vacío. No existe ninguna solicitud comercial.';
    return;
   }
   cartStatus.textContent='Comprobando precios y disponibilidad en el servidor de Romo…';
   try{
    const token=await window.ukiInventarioToken?.();
    if(!token)throw Error('Ingresa con tu sesión Google de dueños');
    const body={action:'simularMixto',
     revisionComercial:projection.revisionComercial,
     revisionAdministracion:projection.revisionAdministracion,
     payment:paymentSelect.input.value,
     items:[...selected].map(([sku,qty])=>({sku,qty})).concat(
      [...configuredPromos.values()].map(p=>({sku:p.sku,qty:p.qty,config:p.config}))
     )
    };
    const res=await fetch('/api/romo-carta-vista-previa-admin-qa',{
     method:'POST',cache:'no-store',credentials:'same-origin',
     headers:{Authorization:'Bearer '+token,Accept:'application/json','Content-Type':'application/json'},
     body:JSON.stringify(body),signal:AbortSignal.timeout(15000)
    });
    const result=await res.json().catch(()=>null);
    if(requestNumber!==requestSerial)return;
    if(!res.ok||result?.ok!==true||result.storeId!==STORE||
       result.simulacion!==true||result.canSendOrder!==false||
       result.countsAsSale!==false||
       result.revisionComercial!==projection.revisionComercial||
       result.revisionAdministracion!==projection.revisionAdministracion)
     throw Error(result?.error||'El carrito no se pudo comprobar');
    cartStatus.textContent='✓ Subtotal de prueba: '+money(result.subtotalProductos)+
      ' · '+result.qtyTotal+' unidades · revisión '+result.revisionAdministracion+
      '. No incluye armado, adicionales ni delivery. No se puede enviar o cobrar.';
   }catch(error){
    if(requestNumber!==requestSerial)return;
    cartStatus.textContent='No se confirmó la simulación: '+String(error.message||error)+
     '. Actualiza la vista previa antes de reintentar.';
   }
  }
  function drawCart(){
   clear(cartLines);
   if(!projection||(selected.size===0&&configuredPromos.size===0)){
    cartLines.append(info('Selecciona productos de la lista para comprobar el subtotal.'));
   }else{
    const bySku=new Map(projection.products.map(p=>[p.sku,p]));
    for(const [sku,qty] of selected){
     const product=bySku.get(sku);
     if(!product)continue;
     const line=css(E('div'),'display:flex;align-items:center;gap:8px;flex-wrap:wrap;border-bottom:1px solid #f0e1e5;padding:8px 0');
     const detail=css(E('span',product.name+' · '+qty+' × '+money(product.precioFinal)),'flex:1;min-width:150px;font-size:13px');
     const minus=button('−',()=>{
      if(qty<=1)selected.delete(sku);else selected.set(sku,qty-1);
      drawCart();
     },true);
     const plus=button('+',()=>{
      if(qty>=20)return;
      selected.set(sku,qty+1);drawCart();
     },true);
     minus.disabled=false;plus.disabled=qty>=20;
     line.append(detail,minus,plus);cartLines.append(line);
    }
    for(const [sku,p] of configuredPromos){
     const product=bySku.get(sku);
     if(!product)continue;
     const line=css(E('div'),'display:flex;gap:8px;flex-wrap:wrap;align-items:center;border-bottom:1px solid #f0e1e5;padding:8px 0');
     const desc=css(E('span',product.name+' · '+p.qty+' × '+money(product.precioFinal)+
      ' · '+(product.promoType==='sushi'?'armado configurado':'oferta fija sin armado')),
      'flex:1;min-width:180px;font-size:13px');
     const del=button('Quitar promoción',()=>{
      configuredPromos.delete(sku);drawCart();
     },true);
     del.disabled=false;line.append(desc,del);cartLines.append(line);
    }
    const clearButton=button('Vaciar carrito de prueba',()=>{
     selected.clear();configuredPromos.clear();drawCart();
    },true);
    clearButton.disabled=false;cartLines.append(clearButton);
   }
   void quoteCart();
  }
  function cartaClienteQA(){
   const frameOrigin='https://romos-sushi-carta-qa-git-release-romo-357bb1-diannaleandra-7046.vercel.app';
   const card=panel('🍣 Ver carta original de Romo como cliente · solo QA');
   card.append(info('Misma presentación y carrito de Romo. Los precios, promociones y categorías se cargan desde esta sesión de dueños. No envía WhatsApp, cobra ni registra pedidos.'));
   const statusText=info('Abre la carta privada para revisar el menú como lo vería un cliente.');
   const stage=E('div');stage.style.cssText='width:100%;overflow:hidden;margin-top:9px';
   // Safari iPhone restringe cookies de Vercel SSO dentro de iframes de otro proyecto.
   // Una pestaña propia mantiene Vercel Authentication y la sesión de dueños aisladas.
   const buttonTab=button('Abrir carta privada en otra pestaña (iPhone)',()=>{
    if(!projection){statusText.textContent='Primero comprueba la vista previa de Romo.';return;}
    const tab=window.open(frameOrigin+'/api/romo-vista-cliente-privada-qa','_blank');
    if(!tab){statusText.textContent='Safari bloqueó la pestaña. Permite ventanas emergentes para este panel.';return;}
    buttonTab.disabled=true;
    statusText.textContent='Carta privada abierta. Si Vercel solicita acceso, identifícate en esa pestaña.';
    async function messengerTab(ev){
     if(ev.source!==tab||ev.origin!==frameOrigin||ev.data?.storeId!==STORE)return;
     if(ev.data.type==='romo-qa-owner-ready'){
      try{
       if(!projection)throw Error('La revisión privada caducó');
       const photos={};
       const wanted=projection.products.filter(p=>p.photoVersion>0);
       for(let start=0;start<Math.min(wanted.length,40);start+=4){
        const chunk=wanted.slice(start,start+4);
        const done=await Promise.allSettled(chunk.map(async p=>{
         const photo=await photoRequest('GET',null,p.sku);
         if(photo.sku===p.sku&&photo.version===p.photoVersion&&photo.draftOnly===true&&
            typeof photo.image==='string'&&/^data:image\/jpeg;base64,/.test(photo.image)&&
            photo.image.length<1400000)photos[p.sku]=photo.image;
        }));
        if(done.some(x=>x.status==='rejected'))
         statusText.textContent='Se omitió una fotografía de prueba no disponible.';
       }
       if(tab.closed)return;
       tab.postMessage({type:'romo-qa-owner-data',storeId:STORE,projection,photos},frameOrigin);
      }catch(err){
       statusText.textContent='No se pudo conectar la pestaña: '+String(err.message||err);
       buttonTab.disabled=false;window.removeEventListener('message',messengerTab);
      }
     }else if(ev.data.type==='romo-qa-owner-loaded'){
      statusText.textContent='✓ Carta privada de Romo cargada · '+ev.data.products+
       ' productos · sin pedidos, cobros ni ventas.';
      buttonTab.disabled=false;window.removeEventListener('message',messengerTab);
     }else if(ev.data.type==='romo-qa-owner-error'){
      statusText.textContent='La pestaña no pudo validar la carta. No se habilitó ningún pedido.';
      buttonTab.disabled=false;window.removeEventListener('message',messengerTab);
     }
    }
    window.addEventListener('message',messengerTab);
   },true);
   buttonTab.disabled=false;
   const buttonView=button('Mostrar carta real de prueba',()=>{
    if(!projection){statusText.textContent='Primero comprueba la vista previa de Romo.';return;}
    clear(stage);
    buttonView.disabled=true;
    statusText.textContent='Conectando la carta original con la revisión privada de Romo…';
    const frame=E('iframe');
    frame.title='Romo Sushi · Carta visual de pruebas sin pedidos';
    frame.src=frameOrigin+'/api/romo-vista-cliente-privada-qa';
    frame.setAttribute('sandbox','allow-scripts allow-forms allow-same-origin');
    frame.setAttribute('loading','eager');
    css(frame,'display:block;width:100%;height:720px;border:1px solid #d4b3bd;border-radius:12px;background:#141114');
    async function messenger(ev){
     if(ev.source!==frame.contentWindow||ev.origin!==frameOrigin||
      ev.data?.storeId!==STORE)return;
     if(ev.data.type==='romo-qa-owner-ready'){
      try{
       if(!projection)throw Error('La revisión privada caducó');
       const photos={};
       const wanted=projection.products.filter(p=>p.photoVersion>0);
       // Fotos en la propia sesión autenticada: nunca enviar el token al iframe.
       for(let start=0;start<Math.min(wanted.length,40);start+=4){
        const chunk=wanted.slice(start,start+4);
        const done=await Promise.allSettled(chunk.map(async p=>{
         const image=await photoRequest('GET',null,p.sku);
         if(image.sku===p.sku&&image.version===p.photoVersion&&
            image.draftOnly===true&&typeof image.image==='string'&&
            /^data:image\/jpeg;base64,/.test(image.image)&&image.image.length<1400000)
          photos[p.sku]=image.image;
        }));
        if(done.some(x=>x.status==='rejected'))
         statusText.textContent='Se omitió una fotografía de prueba no disponible.';
       }
       if(!frame.isConnected)return;
       frame.contentWindow.postMessage({type:'romo-qa-owner-data',storeId:STORE,
        projection,photos},frameOrigin);
      }catch(err){
       statusText.textContent='No se pudo conectar la carta: '+String(err.message||err);
      }
     }else if(ev.data.type==='romo-qa-owner-loaded'){
      statusText.textContent='✓ Carta real cargada en modo pruebas · '+
       ev.data.products+' productos. Los pedidos están bloqueados.';
     }else if(ev.data.type==='romo-qa-owner-error'){
      statusText.textContent='No se pudo validar la carta real. No se ha habilitado ningún pedido.';
     }
    }
    window.addEventListener('message',messenger);
    const close=button('Cerrar carta de prueba',()=>{
     window.removeEventListener('message',messenger);
     frame.remove();clear(stage);buttonView.disabled=false;
     statusText.textContent='La carta de pruebas está cerrada. Puedes volver a abrirla.';
    },true);
    close.disabled=false;stage.append(close,frame);
   },true);
   buttonView.disabled=false;
   if(/iPhone|iPad|iPod/i.test(navigator.userAgent))buttonView.hidden=true;
   card.append(buttonTab,buttonView,statusText,stage);return card;
  }
  function publicationCheck(){
   const card=panel('📋 Comprobar compatibilidad con carta pública · sin publicar');
   card.append(info('Analiza categorías, precios, productos propios y promociones. Detecta funciones pendientes, pero no publica ni modifica la carta comercial.'));
   const result=info('La publicación requiere comprobación final de dueños.');
   const list=E('div');
   const buttonReview=button('Revisar diferencias y requisitos',async()=>{
    if(!projection)return;
    result.textContent='Comparando la carta aprobada con los borradores de Romo…';
    clear(list);
    try{
     const token=await window.ukiInventarioToken?.();
     if(!token)throw Error('Debes ingresar como dueña de Romo');
     const response=await fetch('/api/romo-carta-vista-previa-admin-qa',{
      method:'POST',cache:'no-store',credentials:'same-origin',
      headers:{Authorization:'Bearer '+token,Accept:'application/json',
       'Content-Type':'application/json'},
      body:JSON.stringify({action:'revisarPrepublicacion',
       revisionComercial:projection.revisionComercial,
       revisionAdministracion:projection.revisionAdministracion}),
      signal:AbortSignal.timeout(18000)
     });
     const json=await response.json().catch(()=>null);
     if(!response.ok||json?.ok!==true||json.storeId!==STORE||
       json.readOnly!==true||json.publishable!==false||
       !Array.isArray(json.items)||!Array.isArray(json.pendientes))
      throw Error(json?.error||'No se pudo confirmar la compatibilidad');
     result.textContent='✓ Revisión técnica realizada · '+json.summary.productos+
      ' productos · '+json.summary.nuevos+' propios nuevos · '+
      json.summary.categorias+' categorías. No se publicó nada.';
     for(const pending of json.pendientes){
      const line=info('• '+pending);
      list.append(line);
     }
    }catch(error){
     result.textContent='No se pudo confirmar la revisión: '+String(error.message||error);
    }
   },true);
   buttonReview.disabled=false;
   card.append(buttonReview,result,list);
   return card;
  }
  function gohanSimulator(){
   const card=panel('🍚 Gohan personalizado · simulación privada');
   const ids=['gohan-vegetariano','gohan-pollo','gohan-camaron','gohan-salmon'];
   const all=ids.map(id=>projection.products.find(p=>p.sku==='dish:'+id))
    .filter(p=>p&&p.available===true);
   if(!all.length){card.append(info('No hay gohan disponibles en esta revisión.'));return card;}
   const opts=(projection.ingredients||[]).filter(i=>
    ['Vegetales','vegetal'].includes(i.category)&&i.name!=='Palta'&&
    i.available!==false&&(i.draftOnly?i.surfaces?.includes('gohan'):
     Number.isSafeInteger(i.contexts?.clasicas)));
   const selected=select('Gohan',all.map(p=>[p.sku.slice(5),p.name]),all[0].sku.slice(5));
   const veg1=select('Vegetal',opts.map(i=>[i.name,i.name]),opts[0]?.name||'');
   const veg2=select('Segundo vegetal para vegetariano',
    opts.map(i=>[i.name,i.name]),opts[1]?.name||opts[0]?.name||'');
   const sauce=select('Salsa',[['Soya','Soya'],['Teriyaki','Teriyaki']],'Soya');
   const qty=field('Cantidad',1,'number');qty.input.min='1';qty.input.max='20';
   const statusText=info('El gohan se calcula usando el motor original de Romo y los ingredientes de Neon QA.');
   const toggle=()=>{veg2.wrap.hidden=selected.input.value!=='gohan-vegetariano';};
   selected.input.onchange=toggle;toggle();
   const validate=button('Calcular gohan de prueba',async()=>{
    statusText.textContent='Verificando preparación y precio del gohan…';
    try{
     const token=await window.ukiInventarioToken?.();
     if(!token)throw Error('Ingresa con tu cuenta de dueños');
     const item={kind:'dish',productId:selected.input.value,
      qty:Number(qty.input.value),vegetables:[veg1.input.value,
       ...(selected.input.value==='gohan-vegetariano'?[veg2.input.value]:[])],
      sauce:sauce.input.value};
     const r=await fetch('/api/romo-carta-vista-previa-admin-qa',{
      method:'POST',cache:'no-store',credentials:'same-origin',
      headers:{Authorization:'Bearer '+token,Accept:'application/json',
       'Content-Type':'application/json'},
      body:JSON.stringify({action:'simularArmado',item,
       revisionComercial:projection.revisionComercial,
       revisionAdministracion:projection.revisionAdministracion}),
      signal:AbortSignal.timeout(18000)
     });
     const x=await r.json().catch(()=>null);
     if(!r.ok||x?.ok!==true||x.storeId!==STORE||
       x.canSendOrder!==false||x.canPay!==false||
       x.countsAsSale!==false||x.totalComercial!==null)
      throw Error(x?.error||'No se confirmó el gohan');
     statusText.textContent='✓ '+x.name+' · precio base '+money(x.precioBaseConDescuento)+
      ' · recargos validados '+money(x.recargosArmado)+
      ' · subtotal de prueba '+money(x.subtotalProductos)+
      '. Sin cobro, delivery ni pedido.';
    }catch(e){statusText.textContent='Gohan no confirmado: '+String(e.message||e);}
   },true);validate.disabled=false;
   const inner=stack();inner.append(selected.wrap,veg1.wrap,veg2.wrap,sauce.wrap,
    qty.wrap,validate,statusText);card.append(inner);return card;
  }
  function modalidadSimulator(){
   const card=panel('🛵 Delivery, retiro y consumo · simulación');
   card.append(info('El delivery real exige una ruta por calles. Las distancias siguientes son escenarios para probar la tarifa, no recorridos ni direcciones reales.'));
   const mode=select('Modalidad',[['delivery','Delivery'],['retiro','Retiro en local'],
    ['consumo','Consumo en local']],'retiro');
   const km=select('Distancia hipotética para la prueba',[
    ['','Sin ruta verificada'],['1','1 km de prueba'],['2','2 km de prueba'],
    ['3','3 km de prueba'],['4.5','4,5 km de prueba'],['5','5 km de prueba'],
    ['6','6 km de prueba'],['8','8 km de prueba'],['9','9 km: consultar']
   ],'');
   const statusText=info('Añade al carrito un producto sencillo o una promoción configurada para probar la modalidad.');
   const toggle=()=>{km.wrap.hidden=mode.input.value!=='delivery';};
   mode.input.onchange=toggle;toggle();
   const run=button('Comprobar modalidad QA',async()=>{
    statusText.textContent='Verificando modalidad y pago en el servidor de Romo…';
    try{
     if(!projection||(!selected.size&&!configuredPromos.size))
      throw Error('Primero añade un producto al carrito de prueba');
     const token=await window.ukiInventarioToken?.();
     if(!token)throw Error('Ingresa con Google como dueña de Romo');
     const body={action:'simularModalidad',mode:mode.input.value,
      payment:paymentSelect.input.value,
      revisionComercial:projection.revisionComercial,
      revisionAdministracion:projection.revisionAdministracion,
      items:[...selected].map(([sku,qty])=>({sku,qty})).concat(
       [...configuredPromos.values()].map(x=>({sku:x.sku,qty:x.qty,config:x.config}))),
      ...(mode.input.value==='delivery'&&km.input.value
       ?{kmEscenario:Number(km.input.value)}:{})
     };
     const response=await fetch('/api/romo-carta-vista-previa-admin-qa',{
      method:'POST',cache:'no-store',credentials:'same-origin',
      headers:{Authorization:'Bearer '+token,Accept:'application/json',
       'Content-Type':'application/json'},
      body:JSON.stringify(body),signal:AbortSignal.timeout(18000)
     });
     const result=await response.json().catch(()=>null);
     if(!response.ok||result?.ok!==true||result.storeId!==STORE||
       result.canSendOrder!==false||result.countsAsSale!==false||
       result.totalComercial!==null||result.deliveryFee!==null)
      throw Error(result?.error||'No se confirmó la modalidad');
     statusText.textContent='✓ '+mode.input.value+
      ' · productos '+money(result.productos)+
      (result.tarifaEscenario===null?' · delivery pendiente de ruta real':
       ' · escenario de reparto '+money(result.tarifaEscenario))+
      (result.referenciaSinCobro===null?' · sin total confirmado':
       ' · referencia de prueba '+money(result.referenciaSinCobro))+
      '. No se registró ningún pedido ni cobro.';
    }catch(e){statusText.textContent='Modalidad no confirmada: '+String(e.message||e);}
   },true);run.disabled=false;
   const inner=stack();inner.append(mode.wrap,km.wrap,run,statusText);
   card.append(inner);return card;
  }
  function assembledExamples(){
   const card=panel('🍣 Simular armado original de Romo (solo prueba)');
   const options=[
    ['classic:24','24 piezas clásicas · 2 rolls'],
    ['classic:24:extra','24 piezas · envoltura palta y salsa extra'],
    ['monthly:handroll-individual','Handroll individual'],
    ['dish:papitas','Papitas fritas']
   ];
   const chooser=select('Ejemplo de armado a revisar',options);
   const result=info('Utiliza el motor original de Romo, pero no permite enviar pedidos.');
   const available=(category,context)=>{
    const all=(projection?.ingredients||[]).filter(item=>{
     const valid=category==='Proteínas'?['Proteínas','proteina'].includes(item.category):
      category==='Vegetales'?['Vegetales','vegetal'].includes(item.category):
      ['Envolturas','envoltura'].includes(item.category);
     return valid&&item.available!==false&&
      (item.draftOnly===true?item.surfaces?.includes('classic'):
       Number.isSafeInteger(item.contexts?.[context]));
    });
    return all.map(item=>[item.name,item.name+
     (item.draftOnly?' · nuevo':'')+
     (Number((item.draftOnly?item.surcharge:item.contexts?.[context])||0)>0
       ?' · +'+money(item.draftOnly?item.surcharge:item.contexts[context]):'')]);
   };
   const protein=select('Proteína del clásico',available('Proteínas','clasicas'),'Pollo');
   const vegetable=select('Vegetal del clásico',available('Vegetales','clasicas'),'Palta');
   const wrap=select('Envoltura del clásico',available('Envolturas','clasicas'),'Panko');
   const ingredientsBox=stack();
   ingredientsBox.append(info('Prueba ingredientes disponibles o recién creados en el panel. Los tres selectores se aplican al ejemplo «24 piezas clásicas».'),
      protein.wrap,vegetable.wrap,wrap.wrap);
   function sample(key){
    const roll=()=>({protein:'Pollo',vegetable:'Palta',wrap:'Panko',vegetariano:false});
    const selected=()=>({
     protein:protein.input.value||'Pollo',
     vegetable:vegetable.input.value||'Palta',
     wrap:wrap.input.value||'Panko',
     vegetariano:false
    });
    if(key==='dish:papitas')return {kind:'dish',productId:'papitas',qty:1};
    if(key==='monthly:handroll-individual')return {kind:'monthly',productId:'handroll-individual',
     qty:1,rolls:[roll()],sauces:['Soya'],toppings:[]};
    if(key==='classic:24:extra')return {kind:'classic',size:24,qty:1,
     rolls:[{...roll(),wrap:'Palta'},roll()],sauces:['Soya'],
     extraSauces:[{name:'Soya',qty:1}],toppings:[]};
    return {kind:'classic',size:24,qty:1,rolls:[selected(),selected()],
     sauces:['Soya'],extraSauces:[],toppings:[]};
   }
   const run=button('Comprobar armado completo QA',async()=>{
    if(!projection)return;
    result.textContent='Calculando el armado con el motor original de Romo…';
    try{
     const token=await window.ukiInventarioToken?.();
     if(!token)throw Error('Ingresa con Google como dueña de Romo');
     const item=sample(chooser.input.value);
     const res=await fetch('/api/romo-carta-vista-previa-admin-qa',{
      method:'POST',cache:'no-store',credentials:'same-origin',
      headers:{Authorization:'Bearer '+token,Accept:'application/json','Content-Type':'application/json'},
      body:JSON.stringify({action:'simularArmado',item,
       revisionComercial:projection.revisionComercial,
       revisionAdministracion:projection.revisionAdministracion}),
      signal:AbortSignal.timeout(18000)
     });
     const q=await res.json().catch(()=>null);
     if(!res.ok||q?.ok!==true||q.storeId!==STORE||
       q.simulacion!==true||q.countsAsSale!==false||
       q.canSendOrder!==false||q.totalComercial!==null)
      throw Error(q?.error||'El motor de Romo rechazó el armado');
     const diff=Number(q.variacionIngredientes||0);
     result.textContent='✓ '+q.name+' · base '+money(q.precioBaseConDescuento)+
       ' · recargos del armado '+money(q.recargosArmado)+
       (diff?' · diferencia por ingredientes '+(diff>0?'+':'−')+money(Math.abs(diff)):'')+
       ' · subtotal de prueba '+money(q.subtotalProductos)+
       '. No incluye delivery ni pagos. No es un pedido.';
    }catch(e){
     result.textContent='Armado no confirmado: '+String(e.message||e)+
      '. No se ha registrado ningún pedido.';
    }
   },true);
   run.disabled=false;
   const wrapper=stack();wrapper.append(chooser.wrap,ingredientsBox,run,result);card.append(wrapper);return card;
  }
  function promotionBuilder(){
   const card=panel('🎁 Configurar promoción nueva de Romo · solo QA');
   const promos=(projection?.products||[]).filter(p=>
     p.kind==='monthly'&&p.draftOnly===true&&
     ['sushi','combo','gohan'].includes(p.promoType)&&p.available===true);
   if(!promos.length){
    card.append(info('No hay promociones nuevas configurables. Las aprobadas conservan su armado original.'));
    return {card,open:()=>{card.open=true;}};
   }
   const choose=select('Promoción nueva',promos.map(p=>[p.sku,p.name+
     ' · '+(p.promoType==='sushi'?p.rollCount+' rolls':'oferta fija')+
     ' · '+money(p.precioFinal)]),promos[0].sku);
   const form=stack(),result=info('Completa rolls, salsas y medio de pago; el cálculo se realiza en Neon Romo QA.');
   card.append(info('Solo muestra un subtotal de referencia: no envía pedidos ni cobra.'),choose.wrap,form,result);
   const options=(category)=>{
    return (projection.ingredients||[]).filter(i=>{
     const is=category==='proteina'?['proteina','Proteínas'].includes(i.category):
      category==='vegetal'?['vegetal','Vegetales'].includes(i.category):
      ['envoltura','Envolturas'].includes(i.category);
     return is&&i.available!==false&&(i.draftOnly===true?
      i.surfaces?.includes('monthly'):
      category==='vegetal'?i.contexts?.clasicas!==undefined:
       i.contexts?.clasicas!==undefined||i.contexts?.mensual_extra!==undefined);
    }).map(i=>[i.name,i.name+(i.draftOnly?' · añadido':'')]);
   };
   const fill=()=>{
    clear(form);result.textContent='Configura la promoción de prueba sin modificar la carta comercial.';
    const p=promos.find(q=>q.sku===choose.input.value);
    if(!p)return;
    const qty=field('Cantidad de promociones',1,'number');qty.input.min='1';qty.input.max='20';
    form.append(qty.wrap);
    if(p.promoType!=='sushi'){
     form.append(info('Oferta fija '+p.promoType+': no tiene rolls. Si incluye una salsa, se elige aquí. No sustituye un gohan armado.'));
     const fixedPay=select('Medio de pago permitido',
      (p.payments||[]).map(x=>[x,x.charAt(0).toUpperCase()+x.slice(1)]),p.payments?.[0]||'');
     const fixedSauce=p.sauceCount===1?select('Salsa incluida',[['','Selecciona salsa'],...(projection.ingredients||[]).filter(i=>i.category==='Salsas'&&i.available!==false&&['Soya','Teriyaki'].includes(i.name)).map(i=>[i.name,i.name])],''):null;
     if(fixedSauce)form.append(fixedSauce.wrap);
     form.append(fixedPay.wrap);
     const addFixed=button('Incluir oferta fija en carrito QA',()=>{
      if(configuredPromos.size+selected.size>=35&&!configuredPromos.has(p.sku)){
       result.textContent='El carrito admite como máximo 35 productos.';return;
      }
      const q=Number(qty.input.value);
      if(!Number.isSafeInteger(q)||q<1||q>20){
       result.textContent='Cantidad fuera del rango de pruebas.';return;
      }
      if(fixedSauce&&!fixedSauce.input.value){result.textContent='Selecciona la salsa incluida.';return;}
      paymentSelect.input.value=fixedPay.input.value;
      configuredPromos.set(p.sku,{sku:p.sku,qty:q,config:fixedSauce?{sauces:[fixedSauce.input.value]}:{}});
      result.textContent='Oferta fija incorporada a la simulación, pendiente de validación por servidor.';
      drawCart();
     },true);
     addFixed.disabled=false;form.append(addFixed);
     return;
    }
    const rolls=[];
    for(let j=0;j<p.rollCount;j++){
     const panelRoll=panel('Roll '+(j+1)+' · '+p.piecesPerRoll+' piezas');
     const protein=select('Proteína',options('proteina'),'Pollo');
     const veg=select('Vegetal',options('vegetal'),'Palta');
     const veg2=select('Segundo vegetal (vegetariano)',options('vegetal'),'Cebollín');
     const wrap=select('Envoltura',options('envoltura'),'Panko');
     const vegetarian=field('Vegetariano · dos vegetales',false,'checkbox');
     const soloProteina=field('Solo proteína · sin vegetales',false,'checkbox');
     const sinNori=field('Sin nori',false,'checkbox');
     const sinQueso=field('Sin queso crema',false,'checkbox');
     const base=stack();base.append(vegetarian.wrap,soloProteina.wrap,protein.wrap,veg.wrap,veg2.wrap,
      wrap.wrap,sinNori.wrap,sinQueso.wrap);
     const toggle=()=>{
      veg2.wrap.hidden=!vegetarian.input.checked;
      protein.wrap.hidden=vegetarian.input.checked;
      veg.wrap.hidden=soloProteina.input.checked;
     };
     vegetarian.input.onchange=()=>{if(vegetarian.input.checked)soloProteina.input.checked=false;toggle();};
     soloProteina.input.onchange=()=>{if(soloProteina.input.checked)vegetarian.input.checked=false;toggle();};toggle();panelRoll.append(base);
     form.append(panelRoll);
     rolls.push({protein,veg,veg2,wrap,vegetarian,soloProteina,sinNori,sinQueso});
    }
    const sauces=[];
    for(let i=0;i<p.sauceCount;i++){
     const sauce=select('Salsa incluida '+(i+1),
       [['Soya','Soya'],['Teriyaki','Teriyaki']],'Soya');
     sauces.push(sauce);form.append(sauce.wrap);
    }
    const payment=select('Medio de pago permitido (solo simulación)',
     (p.payments||[]).map(x=>[x,x.charAt(0).toUpperCase()+x.slice(1)]),p.payments?.[0]||'');
    form.append(payment.wrap);
    const run=button('Calcular promoción configurada · QA',async()=>{
     result.textContent='Verificando armado y precio en el servidor de Romo…';
     try{
      const token=await window.ukiInventarioToken?.();
      if(!token)throw Error('Inicia sesión Google como dueña de Romo');
      const item=rolls.map(x=>({
       protein:x.vegetarian.input.checked?'':x.protein.input.value,
       vegetable:x.soloProteina.input.checked?'':x.veg.input.value,
       ...(x.vegetarian.input.checked?{vegetable2:x.veg2.input.value}:{}),
       wrap:x.wrap.input.value,
       vegetariano:x.vegetarian.input.checked,soloProteina:x.soloProteina.input.checked,
       sinNori:x.sinNori.input.checked,
       sinQueso:x.sinQueso.input.checked
      }));
      const response=await fetch('/api/romo-carta-vista-previa-admin-qa',{
       method:'POST',cache:'no-store',credentials:'same-origin',
       headers:{Authorization:'Bearer '+token,Accept:'application/json',
        'Content-Type':'application/json'},
       body:JSON.stringify({action:'simularPromocion',sku:p.sku,
        qty:Number(qty.input.value),rolls:item,sauces:sauces.map(x=>x.input.value),
        payment:payment.input.value,
        revisionComercial:projection.revisionComercial,
        revisionAdministracion:projection.revisionAdministracion}),
       signal:AbortSignal.timeout(18000)
      });
      const data=await response.json().catch(()=>null);
      if(!response.ok||data?.ok!==true||data.storeId!==STORE||
       data.simulacion!==true||data.canSendOrder!==false||
       data.countsAsSale!==false||data.totalComercial!==null||
       data.sku!==p.sku)throw Error(data?.error||'No se confirmó la promoción');
      result.textContent='✓ '+p.name+' · '+data.piezas+' piezas · '+
       p.korokes+' korokes · precio base '+money(data.baseConDescuento)+
       ' · recargos '+money(data.recargosArmado)+
       ' · subtotal de prueba '+money(data.subtotalProductos)+
       ' · pago permitido '+data.paymentValidated+
       '. Nada se envía a clientes.';
      if(configuredPromos.size+selected.size>=35&&!configuredPromos.has(p.sku)){
       result.textContent+=' No se agregó al carrito porque llegó a 35 productos.';
       return;
      }
      paymentSelect.input.value=payment.input.value;
      configuredPromos.set(p.sku,{sku:p.sku,qty:Number(qty.input.value),
       config:{rolls:item,sauces:sauces.map(x=>x.input.value)}});
      drawCart();
     }catch(error){result.textContent='Promoción no confirmada: '+String(error.message||error);}
    },true);
    run.disabled=false;form.append(run);
   };
   choose.input.onchange=fill;fill();
   return {card,open:sku=>{
    if(promos.some(p=>p.sku===sku)){choose.input.value=sku;fill();}
    card.open=true;
   }};
  }
  async function fetchPreview(){
   message.textContent='Comprobando proyección privada de Romo…';
   clear(content);projection=null;selected.clear();configuredPromos.clear();++requestSerial;
   try{
    const token=await window.ukiInventarioToken?.();
    if(!token)throw Error('Inicia sesión como dueña de Romo');
    const response=await fetch('/api/romo-carta-vista-previa-admin-qa',{
     method:'GET',cache:'no-store',credentials:'same-origin',
     headers:{Authorization:'Bearer '+token,Accept:'application/json'},
     signal:AbortSignal.timeout(15000)
    });
    const data=await response.json().catch(()=>null);
    if(!response.ok||data?.ok!==true||data.storeId!==STORE||
       data.draftOnly!==true||data.publishable!==false||
       !Array.isArray(data.products)||data.products.length<40)
     throw Error(data?.error||'La vista previa no está confirmada');
    projection=data;
    const p=data.summary;
    message.textContent='✓ Vista previa privada comprobada. Ningún pedido ni cambio está publicado para clientes.';
    const summary=css(E('div'),'background:#faf5f6;border-radius:10px;padding:11px;line-height:1.8;font-size:13px');
    summary.textContent='Revisión comercial '+data.revisionComercial+
     ' · revisión administrativa '+data.revisionAdministracion+
     ' · '+p.totalProducts+' productos ('+p.baseProducts+' originales, '+
     p.newProducts+' nuevos y '+p.newPromotions+' promociones nuevas) · '+
     p.ingredients+' ingredientes · '+p.categories+' categorías · '+
     p.discounts+' descuentos · '+p.photos+' fotografías.';
    const promoWidget=promotionBuilder();
    content.append(summary,cartaClienteQA(),publicationCheck(),assembledExamples(),gohanSimulator(),promoWidget.card,cartBox,modalidadSimulator());
    drawCart();
    const search=field('Buscar productos en la vista previa');
    search.input.type='search';search.input.placeholder='Producto o categoría';
    content.append(search.wrap);
    const list=E('div');content.append(list);
    const draw=()=>{
     clear(list);
     const filter=norm(search.input.value);
     const cats=new Map(data.categories.map(c=>[c.slug,c.nombre]));
     const found=data.products.filter(product=>product.sku!==SKU_UKI_PROMO&&norm(product.name+' '+(cats.get(product.categoriaSlug)||'')+' '+product.sku).includes(filter));
     list.append(info(found.length+' productos encontrados, con precios proyectados.'));
     for(const product of found.slice(0,90)){
      const item=css(E('div'),'padding:10px 0;border-bottom:1px solid #e9dce1;display:flex;gap:8px;align-items:center;flex-wrap:wrap');
      const details=css(E('div'),'flex:1;min-width:160px');
      const name=E('strong',product.name);name.style.cssText='display:block;font-size:13px';
      const extra=E('small',(cats.get(product.categoriaSlug)||'Sin categoría')+
       ' · '+money(product.precioOriginal)+
       (product.descuentoPorcentaje>0?' → '+money(product.precioFinal)+
        ' (-'+product.descuentoPorcentaje+'%)':'')+
       ' · '+(product.available?'Disponible':'Agotado')+
       (product.pendingChanges?' · cambio pendiente':'')+
       (product.photoVersion>0?' · foto v'+product.photoVersion:''));
      extra.style.cssText='display:block;color:#666;font-size:12px;line-height:1.45';
      details.append(name,extra);
      if(product.photoVersion>0){
       const photoButton=button('Ver foto privada QA',async()=>{
        photoButton.disabled=true;
        const note=info('Consultando fotografía de Romo…');details.append(note);
        try{
         const image=await photoRequest('GET',null,product.sku);
         if(!image.image||image.sku!==product.sku||
            image.version!==product.photoVersion||image.draftOnly!==true)
          throw Error('La fotografía cambió. Actualiza la carta de pruebas.');
         const img=E('img');img.src=image.image;img.alt='Fotografía de '+product.name;
         css(img,'max-width:150px;width:100%;height:auto;display:block;border-radius:10px;margin-top:7px');
         details.append(img);note.textContent='Fotografía privada, no publicada a clientes.';
        }catch(error){
         note.textContent='No se confirmó la fotografía: '+String(error.message||error);
         photoButton.disabled=false;
        }
       },true);
       photoButton.disabled=false;details.append(photoButton);
      }
      const promoCustom=product.kind==='monthly'&&product.draftOnly===true;
      const promoUnsupported=promoCustom&&!['sushi','combo','gohan'].includes(product.promoType);
      const originalArmado=!promoCustom&&(
       ['classic','premium','monthly'].includes(product.kind)||
       (product.kind==='dish'&&/^dish:(gohan-|sushi-burger)/.test(product.sku)));
      const addButton=button(promoUnsupported?'Pendiente: tipo de promoción':
       originalArmado?'Armado original separado':
       promoCustom?'Configurar promoción QA':'Añadir a prueba',()=>{
       if(promoUnsupported||originalArmado)return;
       if(promoCustom){promoWidget.open(product.sku);return;}
       const qty=selected.get(product.sku)||0;
       if(selected.size+configuredPromos.size>=35&&!selected.has(product.sku)){
        cartStatus.textContent='El carrito de pruebas admite como máximo 35 productos.';return;
       }
       if(qty>=20)return;
       selected.set(product.sku,qty+1);drawCart();
      },true);
      addButton.disabled=product.available!==true||promoUnsupported||originalArmado;
      item.append(details,addButton);list.append(item);
     }
     if(found.length>90)list.append(info('Usa el buscador para encontrar otros productos.'));
    };
    search.input.oninput=draw;draw();
   }catch(error){
    message.textContent='No se pudo verificar la vista previa. '+String(error.message||error);
    clear(content);
   }
  }
  const refresh=button('Comprobar carta y carrito QA',()=>void fetchPreview(),true);
  refresh.disabled=false;container.append(refresh,message,content);
  return container;
 }
 function renderProducts(){
  const target=host('productos');if(!target)return;clear(target);
  restaurarReferenciasOriginales(target,'product');
  target.append(cardNote());
  const newCard=panel('＋ Agregar producto a Romo');
  const type=select('Tipo de producto',[['dish','Entrada o plato fijo'],...(state.base?.adicionalesHabilitados?[['extra','Salsa o acompañamiento adicional'],['topping','Topping']]:[])],'dish');
  const name=field('Nombre'),price=field('Precio en pesos','', 'number'),description=field('Descripción'),
   cat=select('Categoría',commercialCategoryOptions()), available=field('Disponible',true,'checkbox');
  const form=stack();add(form,type.wrap,name.wrap,price.wrap,description.wrap,cat.wrap,available.wrap);
  type.input.onchange=()=>{cat.wrap.hidden=type.input.value!=='dish';};
  form.append(button('Agregar producto',()=>{
   const n=Number(price.input.value);
   if(!name.input.value.trim()||!Number.isSafeInteger(n)||n<1){status('Ingresa nombre y precio válido');return;}
   void saveCommercial('product-create',{
    name:name.input.value.trim(),price:n,description:description.input.value.trim(),
    kind:type.input.value,categoriaSlug:type.input.value==='extra'?'salsas':type.input.value==='topping'?'fusion':cat.input.value,available:available.input.checked
   },'Crear producto '+name.input.value.trim());
  }));
  newCard.append(info('Selecciona una entrada, una salsa de pago o un topping. Para sushi personalizable utiliza Promociones.'),form);target.append(newCard);
  const search=field('Buscar producto');search.input.type='search';
  search.input.placeholder='Sushi, gohan, promoción…';const group=select('Categoría',[['','Todas las categorías'],...categoryOptions().filter(x=>x[0]),['__uncategorized','Sin categoría']]);
  const filters=stack();filters.style.cssText='display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px;align-items:end;margin:12px 0';filters.append(search.wrap,group.wrap);const reset=button('Limpiar filtros',()=>{search.input.value='';group.input.value='';state.limit=16;draw();},true);reset.disabled=false;filters.append(reset);target.append(filters);
  const container=E('div');target.append(container);
  const draw=()=>{
   clear(container);
   const items=products().filter(p=>norm(p.name+' '+p.sku).includes(norm(search.input.value))&&(!group.input.value||(group.input.value==='__uncategorized'?!p.categoriaSlug:(p.categoriaSlug===group.input.value||state.base?.originalCategoryAssignments?.[p.sku]===group.input.value))));
   container.append(info(items.length+' productos disponibles en administración ('+(state.base?.products?.length||0)+' aprobados).'));
   for(const p of items.slice(0,state.limit)){
    const percent=p._base?(p.originalPrice?Math.round(100*(1-p.price/p.originalPrice)):0):Number(state.admin.data.discounts?.[p.sku]||0);
    const finalPrice=p._base?p.price:percent?Math.max(1,Math.round(p.price*(100-percent)/100)):p.price;
    const item=itemCard(p.name,finalPrice,percent?(p.originalPrice||p.price):0,p.available===false?'Agotado':'Disponible',p._base?'Carta vigente':'Borrador',true);
    const form=stack();
    const n=field('Nombre',p.name),price=field('Precio',p.price,'number'),
     desc=field('Descripción',p.description||''),
     cat=select('Categoría',p._base&&p.custom?(['extra','topping'].includes(p.kind)?[[p.categoriaSlug,p.kind==='extra'?'Salsas y adicionales':'Sushi Fusión']]:commercialCategoryOptions()):categoryOptions(),p.categoriaSlug),
     av=field('Disponible',p.available!==false,'checkbox');
    if(p._base&&(!p.custom||['extra','topping'].includes(p.kind)))cat.input.disabled=true;
    if(p._base&&!p.custom&&['classic','premium','extra'].includes(p.kind))n.input.disabled=true;
    if(p._base&&!p.custom&&['classic','premium','topping','extra'].includes(p.kind))desc.input.disabled=true;
    form.append(n.wrap,price.wrap,desc.wrap,cat.wrap,av.wrap);
    const pct=field('Descuento (%)',percent,'number');
    pct.input.min='0';pct.input.max='99';form.append(pct.wrap);
    const actions=row();
    actions.append(button('Guardar producto',()=>{
     const amount=Number(price.input.value);
     if(!Number.isSafeInteger(amount)||amount<1){status('Precio inválido');return;}
     const baseFields={name:n.input.value.trim(),price:amount,description:desc.input.value.trim(),available:av.input.checked};
     if(p._base){if(p.custom)baseFields.categoriaSlug=cat.input.value;void saveBasePromo(p,baseFields,null);return;}
     const action='product-edit';
     const fields=p._base?{id:p.sku,item:baseFields}:
       {id:p.sku,item:{...baseFields,categoriaSlug:cat.input.value}};
     void save(action,fields,'Edición de '+p.name);
    }));
    if(!p._base)actions.append(button('Guardar categoría',()=>{
      void save('category-assign',{id:p.sku,category:cat.input.value},'Categoría de '+p.name);
    },true));
    if(!p._base||['classic','premium','monthly','dish','topping','extra'].includes(p.kind))actions.append(button('Aplicar descuento',()=>{
     const x=Number(pct.input.value);if(!Number.isSafeInteger(x)||x<0||x>99){status('Descuento entre 0 y 99%');return;}
     if(p._base){void saveBasePromo(p,null,x);return;}
     void save('discount-set',{id:p.sku,percent:x},'Descuento de '+p.name);
    },true));
    if(p._base&&p.custom)actions.append(button('Eliminar producto',()=>void saveCommercial('product-delete',{sku:p.sku},'Eliminar producto '+p.name,'¿Eliminar de la carta? Los pedidos anteriores se conservan.'),true));
    if(p._base&&!p.custom)actions.append(button('Eliminar producto',()=>void saveCommercial('original-product-archive',{sku:p.sku},'Retirar producto '+p.name,'¿Retirar '+p.name+' del catálogo activo de Romo? Se conserva el historial.'),true));
    if(!p._base)actions.append(button('Eliminar producto',()=>{
      void save('product-delete',{id:p.sku},'Eliminación de '+p.name,
       '¿Eliminar el producto de los borradores de Romo? No modifica ventas anteriores.');
    },true));
    form.append(actions);item.append(form,fotoProductoOPrivada(p));container.append(item);
   }
   if(items.length>state.limit){
    const more=button('Mostrar más ('+(items.length-state.limit)+')',()=>{state.limit+=16;draw();},true);
    more.disabled=false;container.append(more);
   }
  };
  search.input.oninput=group.input.onchange=()=>{state.limit=16;draw();};draw();target.append(previewPanel());
 }
 function renderCategories(){
  const target=host('categorias');if(!target)return;clear(target);
  target.append(cardNote(),info('Crea categorías, consulta sus productos y retira las categorías originales vacías. No se borran productos al eliminar una categoría.'));
  const retiradas=(state.base?.categories||[]).filter(c=>(state.base?.archivedCategories||[]).includes(c.slug));
  if(retiradas.length){
   const box=panel('Categorías retiradas · '+retiradas.length);
   for(const c of retiradas){const line=row();line.append(E('strong',c.nombre),button('Restaurar',()=>void saveCommercial('original-category-restore',{slug:c.slug},'Restaurar categoría '+c.nombre,'¿Restaurar esta categoría?'),true));box.append(line);}
   target.append(box);
  }
  const create=panel('＋ Crear categoría'),n=field('Nombre de la categoría'),f=stack();
  f.append(n.wrap,button('Guardar categoría',()=>void saveCommercial('category-create',{nombre:n.input.value.trim()},'Crear categoría '+n.input.value.trim())));
  create.append(f);
  const items=products(),cats=categories();
  const ownCategories=()=>[['','Conservar solo categoría original'],...cats.filter(c=>c.original&&c.slug.startsWith('romoq-')).map(c=>[c.slug,c.nombre])];
  const assigned=p=>p._base&&!p.custom?(state.base?.originalCategoryAssignments?.[p.sku]||p.categoriaSlug):p.categoriaSlug;
  const find=field('Buscar categoría o producto');find.input.type='search';target.append(find.wrap);
  const list=E('div');target.append(E('h4','Categorías guardadas ('+cats.length+')'),list,create);
  const draw=()=>{clear(list);
   const query=norm(find.input.value);
   for(const c of cats){
    const members=items.filter(p=>p.categoriaSlug===c.slug||assigned(p)===c.slug);
    if(query&&!norm(c.nombre).includes(query)&&!members.some(p=>norm(p.name).includes(query)))continue;
    const card=panel(c.nombre+' · '+members.length+' productos'+(c.original?'':' · Borrador')),area=stack();
    if(c.original&&c.slug.startsWith('romoq-')){
     const rename=field('Editar nombre',c.nombre);
     area.append(rename.wrap,button('Guardar nombre',()=>void saveCommercial('category-rename',{slug:c.slug,nombre:rename.input.value.trim()},'Renombrar categoría '+c.nombre)));
    }else if(!c.original){
     const rename=field('Editar nombre',c.nombre);
     area.append(rename.wrap,button('Guardar borrador',()=>void save('category-rename',{id:c.slug,name:rename.input.value.trim()},'Categoría renombrada '+c.nombre)));
    }
    area.append(info('Productos dentro de la categoría ('+members.length+'):'));
    for(const p of members){
     const entry=row(),label=css(E('span',p.name),'font-size:14px;flex:1;min-width:130px');
     entry.append(label);
     if(p._base&&p.custom&&!['extra','topping'].includes(p.kind)){
      const pick=select('Mover a',commercialCategoryOptions(),p.categoriaSlug);
      entry.append(pick.wrap,button('Guardar',()=>void saveBasePromo(p,{price:p.price,categoriaSlug:pick.input.value},null),true));
     }else if(p._base&&!p.custom){
      const pick=select('Categoría propia',ownCategories(),state.base?.originalCategoryAssignments?.[p.sku]||'');
      entry.append(pick.wrap,button('Guardar categoría',()=>void saveCommercial('original-category-assign',{sku:p.sku,slug:pick.input.value},'Organizar '+p.name),true));
     }else if(!p._base){
      const pick=select('Mover borrador a',categoryOptions(),p.categoriaSlug);
      entry.append(pick.wrap,button('Guardar borrador',()=>void save('category-assign',{id:p.sku,category:pick.input.value},'Mover '+p.name),true));
     }
     area.append(entry);
    }
    if(c.original&&c.slug.startsWith('romoq-'))area.append(button('Eliminar categoría',()=>void saveCommercial('category-delete',{slug:c.slug},'Eliminar categoría '+c.nombre,'¿Eliminar categoría? Los productos nuevos pasarán a Entradas y los originales conservarán su sección habitual.'),true));
    else if(!c.original)area.append(button('Eliminar borrador',()=>void save('category-delete',{id:c.slug},'Eliminar categoría '+c.nombre,'¿Eliminar esta categoría de administración?'),true));
    else if(c.original){const remove=button('Eliminar categoría',()=>void saveCommercial('original-category-archive',{slug:c.slug},'Retirar categoría '+c.nombre,'¿Retirar esta categoría vacía? No se borran productos ni ventas.'),true);const originMembers=items.filter(p=>p.categoriaSlug===c.slug);remove.disabled=!canWrite()||originMembers.length>0;area.append(remove);if(originMembers.length)area.append(info('Retira o mueve sus productos primero.'));}
    card.append(area);list.append(card);
   }
  };
  find.input.oninput=draw;draw();
 }
 function renderIngredients(){
  const target=host('ingredientes');if(!target)return;clear(target);
  restaurarReferenciasOriginales(target,'ingredient');
  target.append(cardNote(),info('Vegetales, proteínas, envolturas y salsas incluidas. Las salsas adicionales de pago se editan en Productos.'));
   const sync=button('Sincronizar cambios pendientes',async()=>{if(state.busy||!state.admin?.ingredientesPublicacionHabilitada)return;if(!window.confirm('¿Aplicar los ingredientes y recargos pendientes de Romo a la carta? No cambia pedidos antiguos.'))return;state.busy=true;try{const result=await publicarIngredientes(state.admin.revision);await load();status(result.sinCambios?'Los ingredientes ya están sincronizados.':'Ingredientes publicados en revisión '+result.revisionComercial+'.');}catch(e){status('No se confirmó la publicación: '+String(e.message||e));}finally{state.busy=false;}},true);
  sync.disabled=!state.admin?.ingredientesPublicacionHabilitada||state.admin?.revisionComercial<1;target.append(sync);
  if(sync.disabled)target.append(info('Sincronización comercial pendiente de habilitación. Los cambios se conservan como borrador.'));else target.append(info('Al guardar vegetales, proteínas, envolturas y salsas, se sincronizan con la carta de Romo. Usa el botón solo para recuperar cambios pendientes.'));
  const kinds=[['vegetal','Vegetal'],['proteina','Proteína'],['envoltura','Envoltura'],['salsa','Salsa incluida']];
  const allowed={vegetal:['classic','premium','monthly','handroll','burger','gohan','burgerExtraVegetal'],proteina:['classic','premium','monthly','handroll','burger','burgerExtraProtein'],envoltura:['classic','premium','monthly','handroll'],salsa:['sauces']};
  const updateSurfaces=(select,inputs)=>{for(const [k,input] of Object.entries(inputs)){input.disabled=!allowed[select.value]?.includes(k);if(input.disabled)input.checked=false;}};
  const surfaces=[['classic','Sushi clásico'],['premium','Premium'],['monthly','Promociones'],['handroll','Handroll'],['burger','Burger (ingrediente incluido y extra)'],['burgerExtraProtein','Burger: solo proteína extra'],['burgerExtraVegetal','Burger: solo vegetal extra'],['gohan','Gohan'],['sauces','Todos los armados con salsa incluida']];
  const bindExclusive=inputs=>{for(const key of ['burger','burgerExtraProtein','burgerExtraVegetal'])inputs[key].onchange=()=>{if(!inputs[key].checked)return;if(key==='burger'){inputs.burgerExtraProtein.checked=inputs.burgerExtraVegetal.checked=false;}else inputs.burger.checked=false;};};
  const create=panel('＋ Agregar ingrediente al armado'),form=stack();
  create.open=false;
  if(!canWrite())create.append(info('Agregar ingrediente está visible, pero no se puede guardar hasta habilitar la edición administrativa de Romo.'));
  const n=field('Nombre'),kind=select('Tipo',kinds),price=field('Recargo en pesos (0 = incluido)',0,'number'),
    available=field('Disponible',true,'checkbox');
  form.append(n.wrap,kind.wrap,price.wrap,available.wrap);
  const checks=E('fieldset');checks.append(E('legend','Aparece en'));
  const surfaceInputs={};
  for(const [key,label] of surfaces){
   const box=field(label,key==='classic','checkbox');
   box.wrap.style.display='flex';box.wrap.style.alignItems='center';box.input.style.width='auto';
   surfaceInputs[key]=box.input;checks.append(box.wrap);
  }
  bindExclusive(surfaceInputs);
  kind.input.onchange=()=>{updateSurfaces(kind.input,surfaceInputs);price.input.disabled=kind.input.value==='salsa';if(kind.input.value==='salsa'){price.input.value='0';surfaceInputs.sauces.checked=true;}};kind.input.onchange();
  form.append(checks,button('Agregar ingrediente',()=>{
   void save('ingredient-create',{item:{name:n.input.value.trim(),category:kind.input.value,
    surcharge:Number(price.input.value),
    available:available.input.checked,
    surfaces:Object.keys(surfaceInputs).filter(k=>surfaceInputs[k].checked)
   }},'Agregar ingrediente '+n.input.value.trim());
  }));
  create.append(form);target.append(create);
  const search=field('Buscar ingrediente',state.ingredientSearch);search.input.type='search';search.input.placeholder='Ej.: Frutilla, palta o camarón';
  const filterKind=select('Tipo de ingrediente',[['','Todos'],...kinds],state.ingredientKind);
  target.append(search.wrap,filterKind.wrap);
  const list=E('div');target.append(list);
  const draw=()=>{
   clear(list);
   const query=norm(search.input.value).trim();state.ingredientSearch=search.input.value;state.ingredientKind=filterKind.input.value;
   const kindOf=x=>({vegetales:'vegetal',proteinas:'proteina',envolturas:'envoltura',salsas:'salsa'})[norm(x)]||norm(x);
   const data=ingredients().filter(p=>norm(p.name+' '+p.category).includes(query)&&(!state.ingredientKind||kindOf(p.category)===state.ingredientKind)).sort((a,b)=>String(a.name).localeCompare(String(b.name),'es'));
   if(query)list.append(info('Si el ingrediente ya existe, edita el registro encontrado en lugar de crearlo nuevamente.'));
   list.append(info(data.length+' ingredientes encontrados. Incluye ingredientes agotados y los creados en Romo.'));
   for(const p of data){
    const item=panel(p.name+' · '+p.category+(p.available===false?' · Agotado':' · Disponible')+(p._base?' · Receta aprobada':' · Creado en Romo'));
    const f=stack();
    if(p._base){
      const contextInputs={};
      for(const [key,price] of Object.entries(p.contexts||{})){
       if(key==='burger_vegetal_extra')continue;
       const input=field('Recargo · '+key,price,'number');if(kindOf(p.category)==='salsa')input.input.disabled=true;f.append(input.wrap);contextInputs[key]=input.input;
      }
      let independent=null,extraPrice=null;
      if(kindOf(p.category)==='vegetal'&&Object.hasOwn(p.contexts||{},'clasicas')){
       independent=field('Precio independiente como vegetal extra de Burger',Object.hasOwn(p.contexts,'burger_vegetal_extra'),'checkbox');
       extraPrice=field('Precio por vegetal extra en Burger',p.contexts.burger_vegetal_extra??(500+p.contexts.clasicas),'number');
       const toggle=()=>{extraPrice.input.disabled=!independent.input.checked;if(!independent.input.checked)extraPrice.input.value=500+Number(contextInputs.clasicas.value);};
       independent.input.onchange=toggle;contextInputs.clasicas.addEventListener('input',toggle);toggle();
       f.append(independent.wrap,extraPrice.wrap);
      }
      const av=field('Disponible',p.available!==false,'checkbox');f.append(av.wrap);
      f.append(button('Guardar recargos',()=>{
       void save('ingredient-base-edit',{id:p.sku,available:av.input.checked,
        contexts:{...Object.fromEntries(Object.entries(contextInputs).map(([k,x])=>[k,Number(x.value)])),...(independent?.input.checked?{burger_vegetal_extra:Number(extraPrice.input.value)}:{})}
       },'Recargos de '+p.name);
      }));
    }else{
      const n=field('Nombre',p.name),cat=select('Tipo',kinds,p.category),
       cost=field('Recargo',p.surcharge,'number'),av=field('Disponible',p.available!==false,'checkbox');
      f.append(n.wrap,cat.wrap,cost.wrap,av.wrap);
      const checks=E('fieldset');checks.append(E('legend','Aparece en'));
      const enabled={};
      for(const [key,label] of surfaces){
       const x=field(label,p.surfaces?.includes(key)||false,'checkbox');
       x.wrap.style.display='flex';x.input.style.width='auto';enabled[key]=x.input;checks.append(x.wrap);
      }
      bindExclusive(enabled);
      cat.input.onchange=()=>{updateSurfaces(cat.input,enabled);cost.input.disabled=cat.input.value==='salsa';if(cat.input.value==='salsa'){cost.input.value='0';enabled.sauces.checked=true;}};cat.input.onchange();
      f.append(checks,button('Guardar ingrediente',()=>{
       void save('ingredient-edit',{id:p.sku,item:{
        name:n.input.value.trim(),category:cat.input.value,surcharge:Number(cost.input.value),
        surfaces:Object.keys(enabled).filter(k=>enabled[k].checked),available:av.input.checked
       }},'Editar ingrediente '+p.name);
      }));

      f.append(button(p.available!==false?'Marcar agotado':'Restaurar ingrediente',()=>{
       void save('ingredient-availability',{id:p.sku,available:p.available===false},
        'Disponibilidad de '+p.name);
      },true));
    }
    // Un solo desplegable por ingrediente, sin tarjetas anidadas que ocupen la pantalla.
    item.style.cssText='border:1px solid #ead8de;border-radius:12px;padding:11px;margin:9px 0;background:#fff;color:#241e21';
    const actions=row();
    if(!p._base){
     const remove=button('Eliminar',async()=>{
      if(state.busy||!canWrite())return;
      if(!window.confirm('¿Eliminar '+p.name+' del panel y de la carta de Romo? Los pedidos anteriores se conservan.'))return;
      remove.disabled=true;
      try{await save('ingredient-delete',{id:p.sku},'Eliminar ingrediente '+p.name);}
      finally{if(remove.isConnected)remove.disabled=!canWrite();}
     },true);
     remove.style.color='#a00e28';actions.append(remove);
    }else actions.append(button('Eliminar ingrediente',()=>void save('ingredient-base-archive',{id:p.sku},'Retirar ingrediente '+p.name,'¿Retirar '+p.name+' de las opciones activas de Romo? Los pedidos anteriores se conservan.'),true));
    item.append(f,actions);list.append(item);
   }
  };
  search.input.oninput=draw;filterKind.input.onchange=draw;draw();
 }
 // La cantidad del título debe coincidir con los rolls del armado real.
 function desajustePiezas(p){
  if(p?.promoType!=='sushi')return null;
  const match=String(p.name||'').match(/\b(\d{2,3})\s*(?:piezas|pzas)\b/i);
  if(!match)return null;
  const esperadas=Number(match[1]),porRoll=Number(p.piecesPerRoll),rolls=Number(p.rollCount);
  const actuales=porRoll*rolls;
  if(!Number.isSafeInteger(actuales)||actuales===esperadas)return null;
  const propuestos=esperadas/porRoll;
  return {esperadas,actuales,rolls,porRoll,
   rollsPropuestos:Number.isSafeInteger(propuestos)&&propuestos>=1&&propuestos<=20?propuestos:null};
 }
 function promoPublicada(p){
  return (state.admin?.publishedPromotions||[]).some(x=>
   x.sku==='monthly:romoq-'+String(p.sku||'').slice(6));
 }
 function datosPromoParaGuardar(p,rolls){
  return {name:p.name,price:p.price,description:p.description||'',
   promoType:p.promoType,rollCount:rolls??p.rollCount,
   piecesPerRoll:p.piecesPerRoll,sauceCount:p.sauceCount,
   korokes:p.korokes,payments:p.payments,available:p.available!==false};
 }
 // Un solo recorrido visible: verificar foto, corregir piezas autorizadas,
 // publicar en la carta y comprobar la respuesta del servidor.
 async function publicarEnUnPaso(p,retirar=false){
  if(state.busy||!canWrite())return;
  if(state.admin?.publicacionHabilitada!==true){
   status('La publicación de Romo no está habilitada. El borrador sigue guardado.');return;
  }
  if(!retirar&&p.available===false){
   status('Activa primero esta promoción en Editar promoción.');return;
  }
  const diferencia=retirar?null:desajustePiezas(p);
  if(diferencia&&!diferencia.rollsPropuestos){
   status('El nombre anuncia '+diferencia.esperadas+' piezas, pero la configuración suma '+
    diferencia.actuales+'. Corrige la cantidad de rolls en Editar promoción.');return;
  }
  const aviso=retirar?
   '¿Retirar esta promoción de la carta? Los pedidos anteriores quedan intactos.':
   diferencia?'La promoción dice '+diferencia.esperadas+' piezas, pero tiene '+
    diferencia.rolls+' rolls de '+diferencia.porRoll+' ('+diferencia.actuales+
    ' piezas). ¿Corregir a '+diferencia.rollsPropuestos+
    ' rolls y publicar? Se conservan precio, ingredientes y salsas.':
   '¿Publicar «'+p.name+'» con su fotografía y condiciones actuales en Romo?';
  if(!window.confirm(aviso))return;
  let corregido=false;
  state.busy=true;
  try{
   let revision=state.admin.revision;
   if(!retirar){
    status('Verificando fotografía y datos de la promoción…');
    const foto=await photoRequest('GET',null,p.sku);
    if(!Number.isSafeInteger(foto.version)||foto.version<1)
     throw Error('Falta la foto de esta promoción. Abre su ficha y agrega una fotografía.');
    if(diferencia){
     const fresh=await request('GET');
     if(fresh.revision!==revision)throw Error('La promoción cambió. Actualiza antes de publicar.');
     const result=await request('POST',{
      action:'promotion-edit',expectedRevision:revision,
      fields:{id:p.sku,item:datosPromoParaGuardar(p,diferencia.rollsPropuestos)},
      motivo:'Corregir '+diferencia.esperadas+' piezas antes de publicar promoción Romo'
     });
     if(result.guardado!==true||result.auditado!==true||result.draftOnly!==true||
       result.revision!==revision+1)throw Error('No se confirmó la corrección de rolls.');
     revision=result.revision;corregido=true;
    }
   }
   status('Confirmando publicación en la carta pública de Romo…');
   const done=await publicarPromocion(p.sku,retirar,revision);
   const final=await request('GET');
   const aparece=(final.publishedPromotions||[]).some(x=>
    x.sku==='monthly:romoq-'+p.sku.slice(6));
   if(aparece===retirar)throw Error('El servidor no confirmó el cambio en la carta pública.');
   state.busy=false;
   await load();
   status(retirar?'✓ Promoción retirada de la carta.':
    '✓ Promoción publicada en la carta de Romo'+(corregido?' con la cantidad corregida.':'.'));
  }catch(e){
   state.busy=false;await load();
   status((corregido?'La cantidad quedó corregida en administración, pero falta publicar. ':
    'El borrador se conserva; no se creó otra promoción. ')+String(e.message||e));
  }finally{state.busy=false;}
 }
 // Una acción visible, dos operaciones auditadas y confirmadas cuando
 // la promoción está publicada. Nunca borrar mientras siga en la carta.
 async function eliminarPromocionPropia(p){
  if(state.busy||!canWrite()||p?._base||!/^promo:[a-f0-9-]{36}$/.test(p?.sku||''))return;
  if(!window.confirm('¿Eliminar «'+p.name+'» de la carta, banner y listado? Los pedidos y ventas anteriores se conservan.'))return;
  const revisionInicial=state.admin.revision;
  const publicSku='monthly:romoq-'+p.sku.slice(6);
  let retirada=false;
  state.busy=true;
  try{
   const current=await request('GET');
   if(current.revision!==revisionInicial||!current.data?.promotions?.some(x=>x.sku===p.sku))
    throw Error('La gestión cambió. Actualiza la lista antes de eliminar.');
   if((current.publishedPromotions||[]).some(x=>x.sku===publicSku)){
    if(current.publicacionHabilitada!==true)throw Error('No está autorizada la retirada comercial.');
    status('Retirando promoción de la carta y el banner…');
    await publicarPromocion(p.sku,true,revisionInicial);
    retirada=true;
   }
   const fresh=await request('GET');
   if(fresh.revision!==revisionInicial||(fresh.publishedPromotions||[]).some(x=>x.sku===publicSku))
    throw Error('No se confirmó una revisión segura para eliminar.');
   const done=await request('POST',{action:'promotion-delete',expectedRevision:revisionInicial,
    fields:{id:p.sku},motivo:'Eliminar promoción '+p.name});
   if(done.guardado!==true||done.auditado!==true||done.revision!==revisionInicial+1)
    throw Error('No se confirmó la eliminación administrativa');
   const final=await request('GET');
   if(final.data?.promotions?.some(x=>x.sku===p.sku)||(final.publishedPromotions||[]).some(x=>x.sku===publicSku))
    throw Error('La eliminación todavía no se confirmó');
   state.busy=false;if(await refrescarRomoGuardado())status('✓ Promoción eliminada de la carta y administración.');
  }catch(e){
   state.busy=false;await load();
   status((retirada?'La promoción se retiró de la carta; revisa su ficha antes de completar la eliminación. ':'No se confirmó la eliminación; actualiza antes de repetir. ')+String(e.message||e));
  }finally{state.busy=false;}
 }
 function promotionForm(p,create=false){
  const box=stack(),name=field('Nombre',p?.name||''),price=field('Precio ($)',p?.price||'','number'),
   desc=field('Descripción de lo que incluye',p?.description||''),type=select('Tipo de promoción',
   [['sushi','Sushi · el cliente arma'],['gohan','Gohan · preparación definida'],['combo','Combo u otra · sin armado']],p?.promoType||'sushi'),
   rolls=field('Cantidad de rolls',p?.rollCount??2,'number'),
   pieces=select('Piezas por roll',[['12','12 piezas'],['10','10 piezas']],String(p?.piecesPerRoll||12)),
   sauces=field('Salsas incluidas',p?.sauceCount??1,'number'),
   korokes=field('Korokes incluidos',p?.korokes??0,'number'),
   available=field('Disponible',p?.available!==false,'checkbox');
  name.input.maxLength=100;desc.input.maxLength=500;rolls.input.min='1';rolls.input.max='20';korokes.input.max='30';price.input.min='1';
  const pieceSummary=info(''),typeNote=info('');
  box.append(name.wrap,type.wrap,typeNote,desc.wrap,price.wrap,rolls.wrap,pieces.wrap,pieceSummary,sauces.wrap,korokes.wrap,available.wrap);
  const config=()=>{
   const fixed=type.input.value!=='sushi';
   rolls.wrap.hidden=fixed;pieces.wrap.hidden=fixed;korokes.wrap.hidden=fixed;pieceSummary.hidden=fixed;
   rolls.input.disabled=fixed;pieces.input.disabled=fixed;korokes.input.disabled=fixed;
   sauces.input.max=fixed?'1':'20';
   if(fixed&&Number(sauces.input.value)>1)sauces.input.value='1';
   const n=Number(rolls.input.value),v=Number(pieces.input.value);
   pieceSummary.textContent=Number.isSafeInteger(n)&&n>=1&&n<=20?n+' rolls × '+v+' piezas = '+(n*v)+' piezas':'Indica entre 1 y 20 rolls.';
   typeNote.textContent=fixed?'Describe los productos incluidos. Puedes incluir 0 o 1 salsa a elección.':'El cliente podrá personalizar cada roll; se conserva la configuración de piezas y salsas.';
  };
  if(p?._base)type.input.disabled=true;
  type.input.onchange=config;rolls.input.oninput=config;pieces.input.onchange=config;config();
  const pays=E('fieldset');pays.append(E('legend','Medios de pago permitidos'));
  const payments={},payOpts=[['efectivo','Efectivo'],['transferencia','Transferencia'],['debito','Débito'],['edenred','Edenred'],['junaeb','Junaeb']];
  const preset=select('Restricción de pago',[['personalizado','Elegir medios'],['normal','Efectivo y transferencia'],['edenred','Solo Edenred'],['junaeb','Solo Junaeb'],['todos','Todos los medios']],'personalizado');pays.append(preset.wrap);
  for(const [key,label] of payOpts){
   const checked=p?.payments?p.payments.includes(key):['efectivo','transferencia'].includes(key);
   const entry=field(label,checked,'checkbox');entry.wrap.style.display='flex';entry.input.style.width='auto';payments[key]=entry.input;pays.append(entry.wrap);
   entry.input.onchange=()=>{preset.input.value='personalizado';};
  }
  preset.input.onchange=()=>{const v=preset.input.value;if(v==='personalizado')return;const set=v==='todos'?Object.keys(payments):v==='normal'?['efectivo','transferencia']:[v];for(const [k,input] of Object.entries(payments))input.checked=set.includes(k);};
  box.append(pays);
  const make=()=>({name:name.input.value.trim(),price:Number(price.input.value),
   description:desc.input.value.trim(),promoType:type.input.value,
   rollCount:type.input.value==='sushi'?Number(rolls.input.value):0,piecesPerRoll:Number(pieces.input.value),
   sauceCount:Number(sauces.input.value),korokes:type.input.value==='sushi'?Number(korokes.input.value):0,
   payments:Object.keys(payments).filter(k=>payments[k].checked),available:available.input.checked});
  if(create){
   const file=E('input');file.type='file';file.accept='image/*';const label=E('label','Fotografía real de la promoción');label.append(file);box.append(label);
   box.append(info('Al crear una promoción disponible, se guarda la foto y se publica en la carta. Si falla algún paso, recupera la promoción existente; no la crees otra vez.'));
   const createButton=button('Crear y publicar promoción',async()=>{
    if(state.busy||!canWrite())return;
    const item=make();
    if(item.name.length<2||!Number.isSafeInteger(item.price)||item.price<1||!item.payments.length||!file.files?.length){status('Completa nombre, precio, medios de pago y fotografía real.');return;}
    const diferencia=desajustePiezas(item);
    if(diferencia){
     status('El título indica '+diferencia.esperadas+' piezas, pero el armado suma '+
      diferencia.actuales+'. Corrige los rolls antes de crear para no guardar otro borrador.');
     return;
    }
    if(item.promoType!=='sushi'&&item.description.length<2){status('Describe lo que incluye esta promoción.');return;}
    state.busy=true;createButton.disabled=true;let created=null,notice='';
    try{
     const rev=state.admin.revision,base64=await jpegBase64(file.files[0]);
     status('Guardando promoción y fotografía exclusivamente en Romo…');
     const result=await request('POST',{action:'promotion-create',expectedRevision:rev,fields:{item},motivo:'Crear promoción con foto: '+item.name});
     if(result.guardado!==true||result.auditado!==true||result.draftOnly!==true||result.revision!==rev+1||!/^promo:[a-z0-9-]{5,80}$/i.test(result.recordId||''))throw Error('No se confirmó la creación. Actualiza la lista antes de repetir.');
     created=result.recordId;
     const photo=await photoRequest('POST',{action:'save',sku:created,base64,expectedVersion:0},created);
     if(photo.guardado!==true||photo.auditado!==true||photo.draftOnly!==true)throw Error('La foto no quedó confirmada.');
     if(item.available){
      await publicarPromocion(created,false,result.revision);
      const confirmada=await request('GET');
      if(!(confirmada.publishedPromotions||[]).some(x=>x.sku==='monthly:romoq-'+created.slice(6)))
       throw Error('La carta pública no confirmó la publicación. Revisa el borrador existente.');
      notice='✓ Promoción publicada con foto en la carta de Romo.';
     }else notice='Promoción guardada y desactivada. Actívala desde su ficha cuando quieras publicarla.';
    }catch(e){notice=(created?'La promoción ya existe; revisa su foto y pulsa Publicar promoción en la lista. ':'')+String(e.message||e);}
    finally{state.busy=false;await load();status(notice);if(createButton.isConnected)createButton.disabled=!canWrite();}
   });box.append(createButton);
  }else if(p._base){
   name.wrap.hidden=true;price.wrap.hidden=true;desc.wrap.hidden=true;available.wrap.hidden=true;type.wrap.hidden=true;typeNote.hidden=true;
   box.append(button('Guardar armado en la carta',()=>{
    const x=make(),config=Object.fromEntries(['rollCount','piecesPerRoll','sauceCount','korokes','payments'].map(k=>[k,x[k]]));
    if(!config.payments.length||!Number.isInteger(config.rollCount)||config.rollCount<1||config.rollCount>20){status('Revisa la cantidad de rolls y los medios de pago.');return;}
    void saveCommercial('original-promo-config',{sku:p.sku,config},'Actualizar armado de '+p.name);
   }));
  }else box.append(button('Guardar cambios de promoción',()=>void save('promotion-edit',{id:p.sku,item:make()},'Editar promoción '+name.input.value.trim())));
  return box;
 }
 function restaurarReferenciasOriginales(target,tipo){
  const items=tipo==='ingredient'?(state.base?.ingredients||[]).filter(x=>(state.admin?.data?.archivedIngredients||[]).includes(x.sku)):
   (state.base?.products||[]).filter(x=>(state.base?.archivedProducts||[]).includes(x.sku)&&
    (tipo==='promotion'?((x.kind==='monthly'&&x.sourceId!=='handroll-individual')||(x.categoriaSlug==='mensual'&&x.kind!=='monthly')):true));
  if(!items.length)return;
  const box=panel('Fichas retiradas · '+items.length);
  box.append(info('No forman parte del catálogo activo. Se conserva su historial.'));
  for(const p of items){
   const line=row();
   line.append(E('strong',p.name),button('Restaurar',()=>{
    if(tipo==='ingredient')void save('ingredient-base-restore',{id:p.sku},'Restaurar ingrediente '+p.name,'¿Restaurar '+p.name+'?');
    else void saveCommercial('original-product-restore',{sku:p.sku},'Restaurar '+p.name,'¿Restaurar esta ficha? Su disponibilidad anterior se conserva.');
   },true));box.append(line);
  }
  target.append(box);
 }
 function renderPromos(){
  const target=host('promociones');if(!target)return;clear(target);
  const note=cardNote();note.firstElementChild.textContent='Crea, edita y publica tus promociones de Romo. Las promociones activas se actualizan al guardar; las no publicadas conservan su borrador.';target.append(note);
  restaurarReferenciasOriginales(target,'promotion');
  const newCard=panel('＋ Crear promoción y publicar');
  newCard.append(info('Tipos de Romo: sushi personalizable, gohan fijo o combo fijo; no pizzas. Las fotos permanecen privadas hasta publicar la versión aprobada.'));
  newCard.append(promotionForm(null,true));const createArea=sectionCard();createArea.append(info('Nueva promoción. Abre el formulario solo para crear; las existentes aparecen abajo.'),newCard);target.append(createArea);
  const pendientes=promos().filter(p=>!p._base&&!promoPublicada(p));
  if(pendientes.length){
   const pendientesBox=sectionCard();
   pendientesBox.style.background='#fff9f9';
   pendientesBox.append(css(E('h4','Pendientes de publicación · '+pendientes.length),
    'color:#96162e;margin:0 0 7px;font-size:16px'),
    info('Estas promociones ya existen; no las crees de nuevo. Puedes publicarlas o corregir su armado aquí.'));
   for(const p of pendientes){
    const linea=css(E('div'),'border-top:1px solid #eedde1;padding:10px 0');
    const titulo=css(E('strong',p.name),'display:block;color:#241e21;font-size:15px');
    const cantidad=desajustePiezas(p);
    linea.append(titulo,info(money(p.price)+' · '+
     (cantidad?'Revisar: anuncia '+cantidad.esperadas+' piezas y suma '+cantidad.actuales+'.':
      p.available===false?'Desactivada · actívala en su ficha.':'Lista para comprobar y publicar.')));
    if(p.available!==false){
     const activar=button(cantidad&&cantidad.rollsPropuestos?
      'Corregir a '+cantidad.rollsPropuestos+' rolls y publicar':'Publicar ahora',
      ()=>void publicarEnUnPaso(p));
     activar.disabled=!state.admin?.publicacionHabilitada;
     linea.append(activar);
    }
    pendientesBox.append(linea);
   }
   target.append(pendientesBox);
  }
  const search=field('Buscar promoción por nombre');search.input.type='search';
  const existing=sectionCard();existing.append(css(E('h4','Promociones existentes · Ver o editar'),'font-size:17px;color:#2a2023;margin:0 0 9px'),search.wrap);target.append(existing);
  const list=E('div');existing.append(list);
  const draw=()=>{
   clear(list);const found=promos().filter(p=>norm(p.name).includes(norm(search.input.value))).sort((a,b)=>a.name.localeCompare(b.name,'es'));
   list.append(info(found.length+' promociones disponibles en administración.'));
   for(const p of found){
    const percent=p._base?(p.originalPrice?Math.round(100*(1-p.price/p.originalPrice)):0):Number(state.admin.data.discounts?.[p.sku]||0);
    const finalPrice=p._base?p.price:percent?Math.max(1,Math.round(p.price*(100-percent)/100)):p.price;
    const published=!p._base&&promoPublicada(p);
    const item=itemCard(p.name,finalPrice,percent?(p.originalPrice||p.price):0,p.available===false?'Agotado':'Disponible',p._base||published?'Publicada':p.available===false?'Desactivada':'Borrador');
    if(!p._base){
     item.append(info((p.available===false?'Agotada o desactivada':published?'Disponible en carta':'Disponible en borrador')+' · '+(p.promoType==='sushi'?(p.rollCount*p.piecesPerRoll)+' piezas · '+p.rollCount+' rolls · '+p.korokes+' korokes':p.promoType==='gohan'?'Gohan definido':'Combo definido')+' · '+p.sauceCount+' salsas · '+(p.payments||[]).join(', ')));
     item.open=false;
     item.append(info(published?'Publicada en carta · guardar los cambios actualiza su publicación.':'No publicada · pulsa Publicar promoción para mostrarla a clientes.'));
     const publication=retirar=>void publicarEnUnPaso(p,retirar);
     const publish=button(published?'Actualizar en carta':'Publicar ahora',()=>publication(false));publish.disabled=!state.admin.publicacionHabilitada||p.available===false;item.append(publish);
     if(published){const withdraw=button('Retirar promoción de la carta',()=>void publication(true),true);withdraw.disabled=!state.admin.publicacionHabilitada;item.append(withdraw);}
     const edit=panel('Editar promoción');edit.append(promotionForm(p,false));item.append(edit);
     const discount=field('Descuento (%)',percent,'number');discount.input.max='99';const preview=info('');const show=()=>{const n=Number(discount.input.value);preview.textContent=Number.isInteger(n)&&n>=0&&n<=99?'Antes '+money(p.price)+' · Ahora '+money(Math.max(1,Math.round(p.price*(100-n)/100))):'Descuento entre 0 y 99%';};discount.input.oninput=show;show();
     item.append(discount.wrap,preview,button('Guardar descuento',()=>void save('discount-set',{id:p.sku,percent:Number(discount.input.value)},'Descuento de '+p.name),true));
     const remove=button('Eliminar promoción',()=>void eliminarPromocionPropia(p),true);
     remove.disabled=!canWrite()||(published&&!state.admin.publicacionHabilitada);
     remove.style.color='#a00e28';item.append(remove);
    }else{
     item.append(info('Promoción vigente. Guarda nombre, precio, disponibilidad, descuento o armado desde su formulario.'));
     const config=p.config||p;item.append(info((Number.isInteger(config.rollCount)&&config.rollCount>0?config.rollCount+' rolls · ':'')+(Number.isInteger(config.sauceCount)?config.sauceCount+' salsas · ':'')+(Number.isInteger(config.korokes)?config.korokes+' korokes · ':'')+(Array.isArray(config.payments)?'Pagos: '+config.payments.join(', '):'Armado original conservado')));
     if(p.kind==='monthly'&&p.sourceId!=='handroll-individual'){
      const edit=panel('Editar armado completo de la promoción');
      edit.append(info('Configura rolls, piezas por roll, salsas, korokes y medios de pago. El nombre, precio y disponibilidad se editan por separado.'),promotionForm({...p,promoType:'sushi',piecesPerRoll:p.piecesPerRoll||((p.size&&p.rollCount)?p.size/p.rollCount:12)},false));item.append(edit);
     }
     const live=p._original||p;
     const f=stack(),name=field('Nombre',live.name),price=field('Precio vigente',live.price,'number'),
       desc=field('Descripción',live.description||''),av=field('Disponible',live.available!==false,'checkbox');
     f.append(name.wrap,price.wrap,desc.wrap,av.wrap);
     f.append(button('Guardar cambios en la carta',()=>void saveBasePromo(p,{name:name.input.value.trim(),price:Number(price.input.value),description:desc.input.value.trim(),available:av.input.checked},null)));
     const discount=field('Descuento (%)',live.originalPrice?Math.round(100*(1-live.price/live.originalPrice)):0,'number');f.append(discount.wrap);
     f.append(button('Aplicar descuento a la carta',()=>void saveBasePromo(p,null,Number(discount.input.value)),true));
     f.append(button('Eliminar promoción',()=>void saveCommercial('original-product-archive',{sku:p.sku},'Retirar promoción '+p.name,'¿Retirar esta promoción del catálogo activo de Romo? Los pedidos anteriores se conservan.'),true));
     item.append(f);
    }
    item.append(fotoProductoOPrivada(p));list.append(item);
   }
  };
  search.input.oninput=draw;draw();
 }
 function legacy(show){
  if(!state.root)return;
  for(const selector of ['[data-romo-carta-list]','[data-romo-carta-form]']){
   const node=state.root.querySelector(selector);
   if(node)node.hidden=!show;
  }
  const search=state.root.querySelector('[data-romo-carta-search]');
  const group=search?.parentElement;
  if(group)group.hidden=!show;
  const oldIngredientSearch=state.root.querySelector('[data-romo-ingredient-search]');if(oldIngredientSearch)oldIngredientSearch.hidden=!show;
  for(const selector of ['[data-romo-categories-list]','[data-romo-ingredients-list]','[data-romo-promos-list]']){
   const node=state.root.querySelector(selector);
   if(node)node.hidden=!show;
  }
 }
 function render(){
  if(!state.root?.isConnected||!state.admin)return;
  // La administración de borradores no debe sustituir la carta comercial.
  legacy(true);
  // Mostrar todos los formularios incluso en modo consulta; los botones de escritura siguen bloqueados por el servidor.
  renderProducts();renderCategories();renderIngredients();renderPromos();
  // El editor existente alimenta la revisión comercial; no sustituirlo por borradores.
  // Se conserva accesible en un bloque plegable, sin duplicar formularios a la vista.
  legacy(true);
  const area=state.root.querySelector('[data-romo-area="productos"]');
  if(area){
   let details=area.querySelector('[data-romo-editor-comercial]');
   if(!details){details=panel('Carta vigente · edición comercial existente');details.dataset.romoEditorComercial='1';}
   const filter=area.querySelector('[data-romo-carta-search]')?.parentElement;
   for(const node of [filter,area.querySelector('[data-romo-carta-list]'),area.querySelector('[data-romo-carta-form]')])
    if(node&&node.parentElement!==details)details.append(node);
   if(!details.isConnected)area.append(details);
  }
  for(const name of ['categories','ingredients','promos']){
   const node=state.root.querySelector('[data-romo-'+name+'-list]');
   if(node)node.hidden=true;
  }
  const oldSearch=state.root.querySelector('[data-romo-ingredient-search]');
  if(oldSearch)oldSearch.hidden=true;
 }
 window.romoMontarGestionCartaQA=function({container,base}={}){
  if(!container||!container.isConnected||base?.storeId!==STORE)return false;
  state.root=container;state.base=base;state.admin=null;state.limit=16;
  legacy(true);
  const configArea=container.querySelector('[data-romo-area="productos"]');
  if(configArea)window.ukiMontarConfigCartaV1?.({container:configArea,options:[[STORE,'Romo’s Sushi La Serena']],id:'romoCartaConfigLocal',isCurrent:()=>state.root===container&&container.isConnected});
  for(const name of ['productos','categorias','ingredientes','promociones']){
   const target=host(name);if(target)clear(target);
  }
  void load();return true;
 };
})();
