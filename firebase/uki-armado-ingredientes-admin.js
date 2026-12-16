/* Uki · Administración de INGREDIENTES DEL ARMADO.
 * No agrega productos independientes ni toca inventario/caja/cierres.
 * Se incrusta dentro de la pestaña ya existente Carta y precios. */
(function(){
'use strict';
const QA_HOST=/^(?:uki-sushi-inventario|uki-sushi-panel)-[a-z0-9-]+-diannaleandra-7046\.vercel\.app$/;
const API=(QA_HOST.test(location.hostname)?location.origin:'https://uki-sushi-inventario.vercel.app')+'/api/uki-ingredientes-armado-live';
const categories=[['vegetal','Vegetal'],['proteina','Proteína'],['envoltura','Envoltura']];
const surfaces=[['classic','Sushi clásico'],['premium','Sushi premium'],['monthly','Promos del mes'],['handroll','Handrolls'],['burger','Sushi Burger'],['gohan','Gohan']];
const state={branch:'',items:[],overrides:[],originals:null,extraEditor:false,busy:false,availability:null,check:0};
const contextLabels={...Object.fromEntries(surfaces),burgerExtraProtein:'Sushi Burger · proteína extra',burgerExtraVegetal:'Sushi Burger · vegetal extra'};
const get=id=>document.getElementById(id);
const branch=()=>{const selected=get('invBranch')?.value||(typeof S!=='undefined'&&S?.suc==='Uki La Serena'?'serena':typeof S!=='undefined'&&S?.suc==='Uki Regimiento Arica'?'arica':'');return ['arica','serena'].includes(selected)?selected:''};
function status(message){if(get('ukiIngEstado'))get('ukiIngEstado').textContent=message}
function connection(ready,message){
 state.availability=ready;
 const create=get('ukiIngCrear');if(create)create.disabled=!ready;
 const indicator=get('ukiIngConexion');if(indicator)indicator.textContent=message;
}
function pesos(value){return '$'+Number(value).toLocaleString('es-CL')}
const html=[
 '<details class="card" id="ukiArmadoIngredientes" style="margin-top:15px;border:1.5px solid #e5a560">',
 '<summary style="font-size:16px;font-weight:700;cursor:pointer">＋ Agregar ingrediente al armado</summary>',
 '<p class="muted">Agrega vegetales, proteínas o envolturas para elegir dentro de cada roll, handroll o preparación. No es un producto independiente ni modifica inventario.</p>',
 '<p class="muted">Cada sucursal tiene sus opciones. «Incluida» significa $0 adicional; «Con recargo» exige indicar el precio exacto.</p>',
 '<p id="ukiIngSucursal" class="mini-help"></p>',
 '<p id="ukiIngConexion" class="mini-help" role="status">Comprobando conexión con ingredientes…</p>',
 '<p role="status" id="ukiIngEstado" class="muted">Pulsa Actualizar para consultar ingredientes configurados.</p>',
 '<button type="button" class="sm" id="ukiIngActualizar">Actualizar ingredientes</button>',
 '<label for="ukiIngBuscar" style="margin-top:12px;font-weight:650">Buscar vegetal, proteína o envoltura</label>',
 '<input id="ukiIngBuscar" type="search" placeholder="Ej. Frutilla, pollo, panko" autocomplete="off">',
 '<div id="ukiIngLista" aria-label="Opciones de armado por categoría"></div>',
 '<div class="card" id="ukiIngNuevo" style="padding:10px;background:#fffaf5">',
 '<b>＋ Nuevo ingrediente</b>',
 '<label>Nombre<input data-uki-ingredient="name" type="text" maxlength="70" placeholder="Ej. Frutilla" autocomplete="off"></label>',
 '<label>Categoría<select data-uki-ingredient="category"><option value="vegetal">Vegetal</option><option value="proteina">Proteína</option><option value="envoltura">Envoltura</option></select></label>',
 '<label>Valor<select data-uki-ingredient="mode"><option value="included">Incluida · $0 adicional</option><option value="charge">Con recargo</option></select></label>',
 '<label data-uki-ingredient-charge-label hidden>Recargo por preparación ($)<input data-uki-ingredient="surcharge" type="number" inputmode="numeric" min="1" max="50000" step="1" placeholder="Ingresa el valor"></label>',
 '<fieldset data-uki-ingredient-surfaces style="border:1px solid #eadfd2;border-radius:10px;margin:10px 0"><legend>Aparece en</legend>',
 ...surfaces.map(([id,label])=>'<label style="display:flex;gap:9px;align-items:center;padding:4px 0"><input style="width:auto;min-height:0" type="checkbox" value="'+id+'" '+(id==='classic'?'checked':'')+'>'+label+'</label>'),
 '</fieldset>',
 '<label style="display:flex;gap:8px;align-items:center"><input data-uki-ingredient="available" type="checkbox" checked style="width:auto;min-height:0"> Disponible para elegir</label>',
 '<button class="sm ok" type="button" id="ukiIngCrear" disabled style="width:100%">Agregar ingrediente</button>',
 '</div>',

 '</details>'
].join('');
const categoryOptions=()=>categories.map(([k,v])=>({k,v}));
function makeSelect(options,value){
 const element=document.createElement('select');
 for(const [k,label]of options){const o=document.createElement('option');o.value=k;o.textContent=label;element.append(o)}
 element.value=value;return element;
}
function makeInput(label,value,maxLength=70){
 const container=document.createElement('label');
 container.textContent=label;
 const input=document.createElement('input');input.value=value||'';input.maxLength=maxLength;
 container.append(input);return {container,input};
}
function syncCategory(box){
 const category=box.querySelector('[data-uki-ingredient="category"]')?.value;
 const allowed={vegetal:surfaces.map(x=>x[0]),proteina:['classic','premium','monthly','handroll','burger'],envoltura:['classic','premium','monthly','handroll']};
 for(const input of box.querySelectorAll('[data-uki-ingredient-surfaces] input')){
  const ok=(allowed[category]||[]).includes(input.value);
  input.disabled=!ok;input.closest('label').hidden=!ok;
  if(!ok)input.checked=false;
 }
}
function syncMode(box){
 const mode=box.querySelector('[data-uki-ingredient="mode"]');
 const label=box.querySelector('[data-uki-ingredient-charge-label]');
 if(label)label.hidden=mode?.value!=='charge';
}
function getPayload(box){
 const name=box.querySelector('[data-uki-ingredient="name"]')?.value.trim().replace(/\s+/g,' ');
 const category=box.querySelector('[data-uki-ingredient="category"]')?.value;
 const mode=box.querySelector('[data-uki-ingredient="mode"]')?.value;
 const charge=box.querySelector('[data-uki-ingredient="surcharge"]');
 const surcharge=mode==='charge'?Number(charge?.value):0;
 const selected=[...box.querySelectorAll('[data-uki-ingredient-surfaces] input:checked')].map(x=>x.value);
 const available=box.querySelector('[data-uki-ingredient="available"]')?.checked===true;
 if(!name||name.length<2||name.length>70||!categories.some(x=>x[0]===category))throw Error('Escribe nombre y categoría válidos');
 if(!selected.length)throw Error('Selecciona al menos una preparación');
 if(!Number.isSafeInteger(surcharge)||surcharge<0||surcharge>50000||(mode==='charge'&&surcharge<1))
  throw Error('Indica el precio del recargo en pesos chilenos. No inventaremos un valor.');
 return {name,category,surcharge,surfaces:selected,available};
}
async function request(action,fields,chosen=branch()){
 const token=await window.ukiInventarioToken?.();
 if(!token)throw Error('Accede como administradora con Google para gestionar ingredientes.');
 if(chosen!==branch())throw Error('Cambiaste de sucursal. Actualiza la lista antes de guardar.');
 const r=await fetch(API,{method:'POST',mode:'cors',credentials:'omit',cache:'no-store',
  headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
  body:JSON.stringify({...fields,action,branch:chosen}),signal:AbortSignal.timeout(15000)});
 const data=await r.json().catch(()=>({}));
 if(!r.ok||data.ok!==true)throw Error(data.error||'No se pudo guardar. Ningún ingrediente cambió.');
 return data;
}
async function load(){
 if(state.busy||!get('ukiIngLista')||!get('ukiArmadoIngredientes')?.open)return;
 if(state.availability!==true){void checkAvailability(branch());return;}
 const selected=branch();
 if(state.branch!==selected){state.items=[];state.overrides=[];state.originals=null;state.extraEditor=false;state.branch=selected;render();}
 state.busy=true;
 status('Consultando ingredientes de '+(selected==='arica'?'Regimiento Arica':'La Serena')+'…');
 try{
  const data=await request('listar',{},selected);if(selected!==branch())return;
  state.items=Array.isArray(data.items)?data.items:[];
  state.overrides=data.originalEditorVersion===1&&Array.isArray(data.overrides)?data.overrides:[];
  state.originals=data.originalEditorVersion===1&&data.originals?data.originals:null;state.extraEditor=data.extraEditorVersion===1;
  render();status('✓ '+state.items.length+' ingrediente(s) configurados en esta sucursal. El stock nunca cambia la disponibilidad.');
 }catch(e){status('No se pudieron consultar ingredientes: '+String(e.message||e));}
 finally{state.busy=false;}
}
async function send(action,box,record,renderedBranch=branch()){
 if(state.busy)return;
 if(renderedBranch!==branch()||state.branch!==branch()){status('Actualiza los ingredientes de la sucursal seleccionada.');return;}
 if(state.availability!==true){status('No se verificó la conexión. Pulsa Actualizar ingredientes e intenta nuevamente.');return;}
 let item;try{item=getPayload(box)}catch(e){status(String(e.message));return}
 const selected=branch();state.busy=true;status('Guardando '+item.name+'…');
 try{
  const fields=action==='crear'?{item}:{item,sku:record.sku,expected_version:record.version};
  await request(action,fields,selected);
  if(selected!==branch())return;
  state.busy=false;await load();
  status('✓ Ingrediente '+(action==='crear'?'agregado':'actualizado')+' para '+(selected==='arica'?'Regimiento Arica':'La Serena')+'.');
  if(action==='crear'){
   box.querySelector('[data-uki-ingredient="name"]').value='';
   get('ukiArmadoIngredientes').open=true;
  }
 }catch(e){status('No se guardó: '+String(e.message||e))}
 finally{state.busy=false;}
}
async function toggleIngredient(record,renderedBranch){
 if(state.busy)return;
 if(renderedBranch!==branch()||state.branch!==branch()){status('Actualiza los ingredientes de la sucursal seleccionada.');return;}
 if(state.availability!==true){status('No se verificó la conexión. Pulsa Actualizar ingredientes e intenta nuevamente.');return;}
 const remove=record.available===true;
 if(!window.confirm(remove?'¿Quitar «'+record.name+'» de los armados de esta sucursal? Los pedidos anteriores se conservan.':'¿Volver a mostrar «'+record.name+'» en los armados?'))return;
 const selected=branch();state.busy=true;status('Actualizando '+record.name+'…');
 try{
  await request(remove?'retirar':'restaurar',{sku:record.sku,expected_version:record.version},selected);
  state.busy=false;await load();
  if(selected===branch())status(remove?'✓ Ingrediente retirado de la carta; historial intacto.':'✓ Ingrediente restaurado en la carta.');
 }catch(e){status('No se modificó: '+String(e.message||e));}
 finally{state.busy=false;}
}
// Catálogo base del menú Uki aprobado (clásicos + premium): referencia visual.
 // Los precios y el agotado de estas opciones se gestionan en sus controles ya existentes.
const baseArmado={
 "vegetal": [
  "Cebollín",
  "Ciboulette",
  "Palta",
  "Pepino",
  "Pimentón",
  "Tomate",
  "Aceituna amarga",
  "Aceituna sin amargo",
  "Choclo",
  "Cilantro",
  "Cebolla caramelizada",
  "Champiñón",
  "Piña",
  "Palmito",
  "Albahaca",
  "Maní",
  "Ralladura de limón",
  "Zanahoria",
  "Frutilla",
  "Pepinillo",
  "Ají verde"
 ],
 "proteina": [
  "Pollo",
  "Kanicama",
  "Berenjena crispy",
  "Cerdo",
  "Camarón",
  "Carne",
  "Salmón",
  "Pulpo"
 ],
 "envoltura": [
  "Tempura",
  "Panko",
  "Ciboulette",
  "Sésamo",
  "Merkén",
  "Pepino",
  "Mixta",
  "Nori",
  "Queso",
  "Palta",
  "Queso maní",
  "Queso ciboulette",
  "Queso sésamo",
  "Queso panko",
  "Jamón serrano",
  "Palta queso",
  "Salmón ahumado",
  "Salmón palta"
 ]
};
const skuNombre=n=>String(n||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('es-CL').trim();

function originalContexts(cat,name){
 const source=state.originals?.[cat];if(!source)return [];
 return Object.entries(source).filter(([scope,names])=>Array.isArray(names)&&names.some(n=>skuNombre(n)===skuNombre(name))).map(([scope])=>scope);
}
async function originalAction(action,record,renderedBranch){
 if(state.busy||state.availability!==true||renderedBranch!==branch()||state.branch!==branch())return status('Actualiza la carta de esta sucursal antes de continuar.');
 state.busy=true;status('Guardando '+record.name+'…');
 try{await request(action,record,renderedBranch);state.busy=false;if(renderedBranch===branch()){await load();status('✓ Cambio guardado en esta preparación.');}}
 catch(e){status('No se guardó: '+String(e.message||e));}
 finally{state.busy=false;}
}
function originalEditor(cat,name,target){
 const contexts=originalContexts(cat,name);if(!contexts.length)return false;
 const selected=state.branch,details=document.createElement('details');details.className='card';details.style.cssText='padding:10px;margin:8px 0;background:white';
 const title=document.createElement('summary');title.textContent=name+' · editar recargos';details.append(title);
 const help=document.createElement('p');help.className='mini-help';help.textContent='Cambia solo la preparación que elijas. Si quitas el ajuste, se recupera su regla anterior. Un recargo nuevo no cambia los pedidos anteriores.';details.append(help);
 const choice=makeSelect(contexts.map(k=>[k,contextLabels[k]||k]),contexts[0]),label=document.createElement('label');label.textContent='Preparación';label.append(choice);details.append(label);
 const form=document.createElement('div');details.append(form);
 function renderContext(){
  form.replaceChildren();const scope=choice.value,previous=state.overrides.find(x=>x.category===cat&&skuNombre(x.name)===skuNombre(name)&&x.scope===scope);
  const legacy=state.items.find(x=>x.category===cat&&skuNombre(x.name)===skuNombre(name)&&x.surfaces.includes(scope)),active=previous?.active===true;
  const existing=active?previous:legacy;
  const statusLine=document.createElement('p');statusLine.className='mini-help';
  statusLine.textContent=active?(previous.available?'Ajuste actual: '+pesos(previous.surcharge):'Retirado de esta preparación'):legacy?(legacy.available?'Personalización anterior: '+pesos(legacy.surcharge):'Retirado por personalización anterior'):'Sin ajuste: se mantiene la regla de precio y beneficio original.';
  form.append(statusLine);
  const price=makeInput('Nuevo recargo ($; 0 = incluido)',existing?.available?String(existing.surcharge):'');
  price.input.type='number';price.input.inputMode='numeric';price.input.min='0';price.input.max='50000';price.input.step='1';price.input.placeholder='Indica el valor exacto';form.append(price.container);
  const button=(text,fn)=>{const el=document.createElement('button');el.type='button';el.className='sm';el.textContent=text;el.onclick=fn;form.append(el);return el;};
  const record={category:cat,name,scope,expected_version:previous?.version||0};
  const save=button('Guardar recargo',()=>{
   const raw=price.input.value.trim(),surcharge=Number(raw);
   if(!raw||!Number.isSafeInteger(surcharge)||surcharge<0||surcharge>50000)return status('Indica el recargo exacto en pesos; escribe 0 si está incluido.');
   void originalAction('original-set',{...record,surcharge,available:true},selected);
  });save.className='sm ok';
  if(!active||previous.available)button('Retirar de esta preparación',()=>{
   if(window.confirm('¿Retirar «'+name+'» de '+contextLabels[scope]+'? Los demás armados se conservan.'))void originalAction('original-set',{...record,surcharge:existing?.surcharge||0,available:false},selected);
  });
  if(active)button('Quitar ajuste / restaurar regla anterior',()=>{
   if(window.confirm('¿Restaurar la regla anterior de '+name+' solo en esta preparación?'))void originalAction('original-reset',record,selected);
  });
 }
 choice.onchange=renderContext;renderContext();target.append(details);return true;
}
async function deleteIngredient(record,renderedBranch){
 if(state.busy||state.availability!==true||renderedBranch!==branch()||state.branch!==branch())return status('Actualiza los ingredientes de esta sucursal.');
 const original=baseArmado[record.category]?.some(n=>skuNombre(n)===skuNombre(record.name));
 if(!window.confirm(original?'¿Eliminar esta personalización? Se recuperarán los valores originales o los ajustes por preparación que hayas guardado.':'¿Eliminar definitivamente «'+record.name+'» de los armados de esta sucursal? Los pedidos anteriores se conservan.'))return;
 state.busy=true;status('Eliminando '+record.name+'…');
 try{await request('eliminar',{sku:record.sku,expected_version:record.version},renderedBranch);state.busy=false;if(renderedBranch===branch()){await load();status('✓ Ingrediente o personalización eliminada.');}}
 catch(e){status('No se eliminó: '+String(e.message||e));}finally{state.busy=false;}
}

function renderExtraEditor(target,query){
 if(!state.extraEditor)return;
 const selected=state.branch,group=document.createElement('details');group.className='card';group.open=!!query;
 const title=document.createElement('summary');title.textContent='Adicionales de Sushi Burger';group.append(title);
 const help=document.createElement('p');help.className='mini-help';help.textContent='Crea opciones que el cliente puede comprar aparte, sin agregarlas a los ingredientes incluidos. El cambio es solo para este local.';group.append(help);
 function editor(record){
  const box=document.createElement('details');box.className='card';
  const head=document.createElement('summary');head.textContent=record?record.name+' · '+pesos(record.surcharge)+(record.available?'':' · Agotado'):'＋ Crear adicional';box.append(head);
  const name=makeInput('Nombre',record?.name||''),price=makeInput('Precio por adicional ($)',record?String(record.surcharge):'');
  price.input.type='number';price.input.min='0';price.input.max='50000';price.input.step='1';price.input.inputMode='numeric';
  const type=makeSelect([['proteina','Proteína extra'],['vegetal','Vegetal extra']],record?.category||'proteina');type.disabled=!!record;
  const lab=document.createElement('label');lab.textContent='Tipo';lab.append(type);
  const av=document.createElement('input');av.type='checkbox';av.checked=record?.available??true;av.style.width='auto';
  const al=document.createElement('label');al.append(av,document.createTextNode(' Disponible'));
  box.append(name.container,lab,price.container,al);
  const save=document.createElement('button');save.type='button';save.className='sm ok';save.textContent=record?'Guardar cambios':'Crear adicional';save.onclick=()=>{
   const nameValue=name.input.value.trim(),raw=price.input.value.trim(),surcharge=Number(raw);
   if(nameValue.length<2||!raw||!Number.isSafeInteger(surcharge)||surcharge<0||surcharge>50000)return status('Escribe el nombre y un precio válido en pesos.');
   void originalAction('extra-save',{category:type.value,name:nameValue,previous_name:record?.name||nameValue,surcharge,available:av.checked,expected_version:record?.version||0},selected);
  };box.append(save);
  if(record){const del=document.createElement('button');del.type='button';del.className='sm';del.textContent='Eliminar adicional';del.onclick=()=>{
   if(window.confirm('¿Eliminar '+record.name+' de los adicionales de esta sucursal? Los pedidos anteriores no se cambian.'))void originalAction('extra-delete',{category:record.category,name:record.name,expected_version:record.version},selected);
  };box.append(del);}
  group.append(box);
 }
 if(!query)editor(null);
 for(const row of state.overrides.filter(x=>x.customExtra&&x.active&&(!query||skuNombre(x.name).includes(query))))editor(row);
 target.append(group);
}
function render(){
 const target=get('ukiIngLista');if(!target)return;
 target.replaceChildren();
 const query=skuNombre(get('ukiIngBuscar')?.value||'');
 renderExtraEditor(target,query);
 let visibles=0;
 const estilos={
  vegetal:{title:'🌿 Vegetales',bg:'#f2f9f0',border:'#a8cda4',ink:'#285b35'},
  proteina:{title:'🍗 Proteínas',bg:'#fff5ed',border:'#e7b28c',ink:'#854624'},
  envoltura:{title:'🍙 Envolturas',bg:'#f5f3fb',border:'#c2b2df',ink:'#58416d'}
 };
 for(const cat of ['vegetal','proteina','envoltura']){
  const style=estilos[cat],allCustom=state.items.filter(x=>x.category===cat);
  const custom=allCustom.filter(x=>!query||skuNombre(x.name).includes(query));
  const names=baseArmado[cat].filter(name=>
   (state.originals||!allCustom.some(x=>skuNombre(x.name)===skuNombre(name)))&&(!query||skuNombre(name).includes(query)));
  if(!custom.length&&!names.length)continue;
  visibles++;
  const group=document.createElement('details');group.open=cat==='vegetal'||!!query;
  group.style.cssText='border:1.5px solid '+style.border+';border-radius:15px;background:'+style.bg+';margin:12px 0;overflow:hidden';
  const head=document.createElement('summary');head.style.cssText='cursor:pointer;padding:13px 14px;font-weight:750;color:'+style.ink+';font-size:16px';
  head.textContent=style.title+' · '+(query?(names.length+custom.length)+' coincidencias':(baseArmado[cat].length+allCustom.filter(x=>!baseArmado[cat].some(n=>skuNombre(n)===skuNombre(x.name))).length)+' opciones');
  group.append(head);
  const body=document.createElement('div');body.style.cssText='padding:0 12px 12px';
  const description=document.createElement('p');description.className='muted';
  description.textContent=state.originals?'Abre un ingrediente original para cambiarlo por preparación. Los ajustes personalizados anteriores se conservan.':'Opciones originales de la carta y agregadas en esta sucursal. Los recargos de las originales dependen del armado.';
  body.append(description);
  const grid=document.createElement('div');grid.style.cssText='display:flex;flex-wrap:wrap;gap:7px;margin:10px 0';
  for(const name of [...names].sort((a,b)=>a.localeCompare(b,'es'))){
   if(originalEditor(cat,name,body))continue;
   const chip=document.createElement('span');chip.style.cssText='background:#fff;border:1px solid '+style.border+';border-radius:10px;padding:7px 9px;font-size:13px;color:#4b423a';
   chip.textContent=name;chip.title='Opción original de la carta. Su recargo depende del producto o promoción.';
   grid.append(chip);
  }
  body.append(grid);
  if(custom.length){
   const label=document.createElement('h3');label.style.cssText='font-size:15px;color:'+style.ink+';margin:16px 0 8px';
   label.textContent='Personalizados en este local · '+custom.length;
   body.append(label);
   for(const item of [...custom].sort((a,b)=>a.name.localeCompare(b.name,'es'))){
    renderEditorIngrediente(item,body);
   }
  }
  group.append(body);target.append(group);
 }
 if(!visibles){const msg=document.createElement('p');msg.className='muted';
 msg.textContent='No hay ingredientes con ese nombre. Limpia la búsqueda para ver todos.';target.append(msg);}
}
function renderEditorIngrediente(item,target){
  const renderedBranch=state.branch;
  const wrapper=document.createElement('details');wrapper.className='card';wrapper.style.cssText='padding:10px;margin:8px 0';
  const title=document.createElement('summary');title.style.cursor='pointer';
  title.textContent=item.name+' · '+(categories.find(x=>x[0]===item.category)?.[1]||item.category)+' · '+(item.surcharge?pesos(item.surcharge):'Incluida')+' · '+(item.available?'Disponible':'Agotado');
  wrapper.append(title);
  const form=document.createElement('div');form.style.cssText='display:grid;gap:8px;padding-top:9px';
  const n=makeInput('Nombre del ingrediente',item.name);n.input.dataset.ukiIngredient='name';form.append(n.container);
  const categoryLabel=document.createElement('label');categoryLabel.textContent='Categoría';
  const category=makeSelect(categories,item.category);category.dataset.ukiIngredient='category';categoryLabel.append(category);form.append(categoryLabel);
  const modeLabel=document.createElement('label');modeLabel.textContent='Valor';
  const mode=makeSelect([['included','Incluida · $0 adicional'],['charge','Con recargo']],item.surcharge?'charge':'included');
  mode.dataset.ukiIngredient='mode';modeLabel.append(mode);form.append(modeLabel);
  const priceLabel=document.createElement('label');priceLabel.textContent='Recargo por preparación ($)';priceLabel.dataset.ukiIngredientChargeLabel='';
  const price=document.createElement('input');price.type='number';price.inputMode='numeric';price.min='1';price.max='50000';price.value=item.surcharge||'';price.dataset.ukiIngredient='surcharge';
  priceLabel.append(price);form.append(priceLabel);
  const field=document.createElement('fieldset');field.dataset.ukiIngredientSurfaces='';field.style.cssText='border:1px solid #eadfd2;border-radius:10px;padding:8px';
  const legend=document.createElement('legend');legend.textContent='Aparece en';field.append(legend);
  for(const [id,label]of surfaces){const row=document.createElement('label');row.style.cssText='display:flex;gap:8px;align-items:center;padding:4px 0';const input=document.createElement('input');input.type='checkbox';input.value=id;input.checked=item.surfaces.includes(id);input.style.cssText='width:auto;min-height:0';row.append(input,document.createTextNode(label));field.append(row)}
  form.append(field);
  const availableLabel=document.createElement('label');availableLabel.style.cssText='display:flex;gap:8px;align-items:center';const checkbox=document.createElement('input');checkbox.type='checkbox';checkbox.checked=item.available===true;checkbox.dataset.ukiIngredient='available';checkbox.style.cssText='width:auto;min-height:0';availableLabel.append(checkbox,document.createTextNode('Disponible para elegir'));form.append(availableLabel);
  const button=document.createElement('button');button.type='button';button.className='sm ok';button.textContent='Guardar cambios';button.onclick=()=>send('editar',form,item,renderedBranch);form.append(button);
  const retire=document.createElement('button');retire.type='button';retire.className='sm';
  retire.style.cssText='border:1px solid #bb7060;color:#973729';
  retire.textContent=item.available?'🗑 Quitar ingrediente de la carta':'↩ Volver a mostrar ingrediente';
  retire.onclick=()=>toggleIngredient(item,renderedBranch);form.append(retire);
  if(state.originals){const del=document.createElement('button');del.type='button';del.className='sm';del.textContent='Eliminar definitivamente';del.onclick=()=>deleteIngredient(item,renderedBranch);form.append(del);}
  mode.onchange=()=>syncMode(form);category.onchange=()=>syncCategory(form);syncMode(form);syncCategory(form);wrapper.append(form);target.append(wrapper);
}
async function checkAvailability(chosen){
 const seq=++state.check;
 const box=get('ukiArmadoIngredientes');if(!box)return;
 // El editor permanece visible aunque falle la conexión. Solo bloqueamos guardar.
 connection(false,'Comprobando ingredientes de esta sucursal…');
 if(!['arica','serena'].includes(chosen)){
  connection(false,'No se pudo identificar la sucursal. Sal y vuelve a ingresar.');
  return;
 }
 try{
  const response=await fetch(API+'?branch='+encodeURIComponent(chosen)+'&context=1',{
   method:'GET',credentials:'omit',cache:'no-store',mode:'cors',
   signal:AbortSignal.timeout(10000)
  });
  if(seq!==state.check||chosen!==branch()||get('ukiArmadoIngredientes')!==box)return;
  if(!response.ok){
   connection(false,'Sin conexión con ingredientes ('+response.status+'). Pulsa Actualizar ingredientes.');
   return;
  }
  const data=await response.json().catch(()=>({}));
  if(seq!==state.check||chosen!==branch()||get('ukiArmadoIngredientes')!==box)return;
  const ready=data.ok===true&&data.branch===chosen&&Array.isArray(data.items);
  connection(ready,ready?'✓ Ingredientes disponibles para '+(chosen==='arica'?'Regimiento Arica':'La Serena')+'.':
   'No se pudo verificar el catálogo. Pulsa Actualizar ingredientes.');
  if(ready&&box.open)void load();
 }catch{
  if(seq===state.check&&get('ukiArmadoIngredientes')===box){
   connection(false,'No se pudo conectar con ingredientes. Pulsa Actualizar ingredientes.');
  }
 }
}
function mount(){
 const host=get('ukiPreciosPanel');if(!host)return;
 if(!get('ukiArmadoIngredientes')){
  // Este formulario va justo después de «Agregar producto», dentro de Carta y precios.
  // No necesita otra pestaña, otro ingreso ni modifica el inventario.
  const categoryArea=get('ukiCartaAreaIngredientes');
  const addProduct=get('ukiPriceAddBox');
  if(categoryArea)categoryArea.insertAdjacentHTML('beforeend',html);
  else if(addProduct)addProduct.insertAdjacentHTML('afterend',html);
  else host.insertAdjacentHTML('beforeend',html);
  const block=get('ukiIngNuevo'),mode=block.querySelector('[data-uki-ingredient="mode"]');
  // Agregar cerca de la búsqueda, sin obligar a recorrer toda la lista.
  const wrapper=document.createElement('details');wrapper.id='ukiIngAddPlegable';
  wrapper.style.cssText='border:1.5px solid #a6c9a4;border-radius:12px;margin:12px 0;padding:12px;background:#f3faf2';
  const summary=document.createElement('summary');summary.style.cssText='font-weight:750;cursor:pointer;color:#315c38';
  summary.textContent='＋ Agregar ingrediente';wrapper.append(summary);
  block.parentNode.insertBefore(wrapper,block);wrapper.append(block);
  get('ukiIngLista').parentNode.insertBefore(wrapper,get('ukiIngLista'));
  const find=get('ukiIngBuscar');if(find)find.oninput=()=>render();
  mode.onchange=()=>syncMode(block);block.querySelector('[data-uki-ingredient="category"]').onchange=()=>syncCategory(block);syncMode(block);syncCategory(block);
  get('ukiIngCrear').onclick=()=>send('crear',block);
  get('ukiIngActualizar').onclick=()=>state.availability===true?void load():void checkAvailability(branch());
  const editor=get('ukiArmadoIngredientes');
  // Si se conserva Ingredientes seleccionada después de un render, abrir su lista.
  const selectedArea=document.querySelector('[data-uki-carta-area="ingredientes"]');
  if(selectedArea?.getAttribute('aria-pressed')==='true')editor.open=true;
  editor.addEventListener('toggle',()=>{
   if(!editor.open)return;
   if(state.availability===true)void load();
   else void checkAvailability(branch());
  });
 }
 const selected=branch();if(state.branch!==selected){state.branch=selected;state.items=[];state.overrides=[];state.originals=null;state.extraEditor=false;render();}
 const statusText=get('ukiIngSucursal');
 if(statusText)statusText.textContent='Sucursal: '+(selected==='arica'?'Uki Regimiento Arica':'Uki La Serena');
 void checkAvailability(selected);
 const tab=document.querySelector('[data-uki-tab="precios"]');
 if(tab&&!tab.dataset.ukiIngredientesListener){
  tab.dataset.ukiIngredientesListener='1';tab.addEventListener('click',()=>{const editor=get('ukiArmadoIngredientes');if(editor?.open)void load();});
 }
}
const prevMount=window.ukiInventarioMontar;
if(typeof prevMount!=='function')return;
window.ukiInventarioMontar=function(...args){const out=prevMount(...args);mount();return out};
})();