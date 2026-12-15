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

window.ukiMontarConfigCartaV1=function({container,options,isCurrent=()=>true,id='ukiCartaConfigLocal'}={}){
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
 let serial=0,current=null,busy=false,dirty=false,previousStore=select.value;
 const endpoint=store=>API_CONFIG+'?manage=1&store='+encodeURIComponent(store);
 async function read(){
  const seq=++serial,store=select.value;dirty=false;previousStore=store;form.replaceChildren();message.textContent='Consultando configuración…';current=null;
  try{const r=await fetch(endpoint(store),{cache:'no-store',signal:AbortSignal.timeout(10000)}),data=await r.json();
   if(seq!==serial||!box.isConnected)return;
   if(!r.ok||!data.ok||data.store!==store)throw Error(data.error||'No disponible');
   current=data;render();message.textContent='';
  }catch(e){if(seq===serial){message.textContent='No se pudo consultar. '+e.message;form.append(btn('Reintentar',read));}}
 }
 async function write(fields,expectedStore=current?.store){
  if(!current||expectedStore!==current.store)return false;
  if(busy||!current||!isCurrent()||select.value!==current.store)return false;
  if(fields.action!=='config'&&dirty){message.textContent='Guarda primero los cambios de horarios y combinaciones.';return false;}
  busy=true;const store=current.store;select.disabled=true;message.textContent='Guardando…';
  try{
   const token=await window.ukiInventarioToken?.();if(!token)throw Error('Inicia sesión con Google como administradora.');if(!isCurrent()||select.value!==store||!box.isConnected)throw Error('Cambiaste de carta antes de guardar.');
   const r=await fetch(API_CONFIG,{method:'POST',cache:'no-store',credentials:'omit',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify({store,...fields})});
   const d=await r.json();if(!r.ok||!d.ok)throw Error(d.error||'No se pudo guardar');
   await read();if(current?.store===store)message.textContent='✓ Configuración guardada.';return true;
  }catch(e){message.textContent=e.message;return false;}
  finally{busy=false;select.disabled=false;}
 }
 function field(parent,label,type,value){const l=el('label',label),i=el('input');i.type=type;if(type==='checkbox')i.checked=value;else i.value=value;l.append(i);parent.append(l);return i;}
 function render(){
  form.replaceChildren();const c=JSON.parse(JSON.stringify(current.config));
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
   const v=Number(current.photoVersions?.[size]||0),visible=!!current.photos[size],targetStore=current.store;
   if(visible){const img=el('img');img.alt='Foto actual';img.src=endpoint(current.store)+'&photo='+size+'&v='+v;img.style.cssText='width:132px;height:88px;object-fit:cover;border-radius:8px;display:block';group.append(img);}
   const file=el('input');file.type='file';file.accept='image/*';file.setAttribute('aria-label','Foto de '+size+' piezas');group.append(file);
   group.append(btn(visible?'Cambiar foto':'Subir foto',async()=>{if(!file.files?.length){message.textContent='Selecciona una foto.';return;}try{const pic=await resizePhoto(file.files[0]);await write({action:'photo',size,expected_version:v,...pic},targetStore);}catch(e){message.textContent=e.message;}}));
   if(visible)group.append(btn('Restaurar foto original',()=>{if(confirm('¿Restaurar la foto original de '+size+' piezas?'))void write({action:'resetPhoto',size,expected_version:v});}));
  }
  const save=btn('Guardar horario y combinaciones',()=>void write({action:'config',expected_version:current.version,config:c}));save.className='sm ok';form.append(save);
 }
 select.onchange=()=>{if(dirty&&!confirm('¿Cambiar de carta sin guardar estos cambios?')){select.value=previousStore;return;}void read();};box.addEventListener('toggle',()=>{if(box.open&&!current&&!busy)void read();});
};
})();
