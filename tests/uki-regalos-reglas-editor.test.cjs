'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const source=fs.readFileSync(process.env.UKI_CONFIG_SOURCE||path.join(__dirname,'../firebase/uki-config-editor-v1.js'),'utf8');
const {DEFAULTS}=require('../lib/uki-regalos-config-panel-v1.cjs');
class Element{
 constructor(tag){this.tagName=tag;this.children=[];this.textContent='';this.value='';this.checked=false;this.style={};this.dataset={};this.isConnected=true;this.events={};}
 append(...xs){for(const x of xs){this.children.push(x);if(this.tagName==='select'&&this.children.length===1)this.value=x.value;}}
 get options(){return this.children;}
 get selectedIndex(){return this.children.findIndex(x=>x.value===this.value);}
 prepend(x){this.children.unshift(x);}
 replaceChildren(...xs){this.children=[];this.append(...xs);}
 setAttribute(){}
 addEventListener(k,fn){this.events[k]=fn;}
 querySelector(sel){return walk(this).find(x=>sel==='#'+x.id)||null;}
}
const walk=n=>[n,...n.children.flatMap(walk)];
const find=(n,tag,text)=>walk(n).find(x=>x.tagName===tag&&x.textContent===text);
const flush=async()=>{for(let i=0;i<25;i++)await Promise.resolve();};
function fixture(store='uki:serena',bannerEnabled=false,productsEnabled=false){
 const box=new Element('main'),writes=[];
 const configs={},banners={},gifts={};let conflict=false,allowConfirm=true,holdPost=null;
 for(const k of ['uki:serena','romo:serena','uki:arica']){
  gifts[k]={version:0,rules:{...DEFAULTS},...(productsEnabled?{products:[],productOptions:{'dish:papitas':'Papitas fritas','dish:gyozas-pollo':'Gyozas de pollo'}}:{})};
  configs[k]={hours:{weekdayOpen:'12:00',weekdayClose:'23:00',weekendOpen:'12:00',weekendClose:'00:00',summer:true},armados:Object.fromEntries([24,36,60].map(n=>[n,{enabled:true,rolls:Array.from({length:n/12},()=>['Pollo','Palta','Panko'])}])),customArmados:[]};
 }
 let id=0;const versions=Object.fromEntries(Object.keys(configs).map(k=>[k,0]));
 const win={ukiInventarioToken:async()=> 'token-fixture'};
 vm.runInNewContext(source,{window:win,document:{createElement:tag=>new Element(tag)},crypto:{randomUUID:()=>String(++id).padStart(32,'0')},confirm:()=>allowConfirm,AbortSignal,
 fetch:async(url,opts)=>{if(opts?.method==='POST'){const d=JSON.parse(opts.body);writes.push(d);if(holdPost){const wait=holdPost;holdPost=null;await wait;}if(d.action==='giftRules'){const row=gifts[d.store];if(conflict||row.version!==d.expected_version)return {ok:false,json:async()=>({ok:false,error:'Otra persona cambió las reglas'})};row.version++;row.rules=d.rules;if(d.products!==undefined)row.products=d.products;return {ok:true,json:async()=>({ok:true,store:d.store,version:row.version,rules:row.rules,auditado:true,...(d.products!==undefined?{products:row.products}:{})})};}if(d.action==='banner')banners[d.store]=d.banner;else configs[d.store]=d.config;versions[d.store]++;return {ok:true,json:async()=>({ok:true})};}const params=new URL(url).searchParams,k=params.get('store');if(params.get('regalos')==='1')return {ok:true,json:async()=>({ok:true,store:k,editorVersion:1,advanced:true,...gifts[k]})};return {ok:true,json:async()=>({ok:true,store:k,config:configs[k],version:versions[k],photos:{},customPhotos:{},customPhotoVersions:{},bannerEditorVersion:bannerEnabled?1:0,banner:banners[k]||null,customEditorVersion:1,customSizes:[24,36,48,60,72,84,96],customOptions:[['Pollo','Kanicama'],['Palta','Pepino','Cebollín'],['Panko','Tempura']]})};}
 });
 win.ukiMontarConfigCartaV1({container:box,options:[[store,store],...[['uki:serena','Uki'],['romo:serena','Romo'],['uki:arica','Regimiento']].filter(x=>x[0]!==store)],isCurrent:()=>true});
 const editor=box.children[0];editor.open=true;editor.events.toggle();return {box,editor,configs,writes,banners,gifts,setConflict:x=>conflict=x,setConfirm:x=>allowConfirm=x,holdPost:()=>{let release;holdPost=new Promise(r=>release=r);return release;}};
}

const control=(f,label)=>find(f.box,'label',label).children[0];
const button=(f,text)=>find(f.box,'button',text);
test('Los regalos se consultan a demanda, se guardan por carta y no se envía la configuración de horarios',async()=>{
 const f=fixture();await flush();a.equal(button(f,'Guardar reglas de regalos'),undefined);
 await button(f,'Consultar y editar reglas').onclick();const chance=control(f,'Probabilidad de ganar (%) · 0 pausa todos los sorteos');
 a.equal(chance.value,'20');const base=structuredClone(f.configs['uki:serena']);chance.value='30';chance.events.input();
 const card=find(f.box,'fieldset','');const active=find(card,'label','Participa en el sorteo').children[0];active.checked=false;active.events.change();
 await button(f,'Guardar reglas de regalos').onclick();await flush();
 a.equal(f.writes.length,1);a.equal(f.writes[0].action,'giftRules');a.equal(f.writes[0].expected_version,0);
 a.equal(f.writes[0].rules.chance,30);a.equal(f.writes[0].rules.cap12,0);a.equal(f.writes[0].store,'uki:serena');
 a.deepEqual(f.configs['uki:serena'],base);a.equal(f.gifts['romo:serena'].rules.chance,20);a.equal(f.gifts['uki:arica'].rules.chance,20);
});
test('Restaurar reglas originales no escribe hasta pulsar Guardar',async()=>{
 const f=fixture('romo:serena');await flush();await button(f,'Consultar y editar reglas').onclick();
 let chance=control(f,'Probabilidad de ganar (%) · 0 pausa todos los sorteos');chance.value='0';chance.events.input();await button(f,'Guardar reglas de regalos').onclick();
 a.equal(f.gifts['romo:serena'].rules.chance,0);button(f,'Restaurar condiciones originales').onclick();a.equal(f.writes.length,1);
 await button(f,'Guardar reglas de regalos').onclick();a.equal(f.gifts['romo:serena'].rules.chance,20);a.equal(f.writes[1].expected_version,1);
});
test('No se envían reglas con un porcentaje vacío o un mínimo más bajo',async()=>{
 const f=fixture('uki:arica');await flush();await button(f,'Consultar y editar reglas').onclick();
 let chance=control(f,'Probabilidad de ganar (%) · 0 pausa todos los sorteos');chance.value='';chance.events.input();await button(f,'Guardar reglas de regalos').onclick();a.equal(f.writes.length,0);
 chance.value='20';chance.events.input();const floors=walk(f.box).filter(x=>x.tagName==='label'&&x.textContent==='Desde ($, monto de productos)');floors[0].children[0].value='99';await button(f,'Guardar reglas de regalos').onclick();a.equal(f.writes.length,0);
});
test('Edición sucia impide cambiar local sin confirmar y no se mezcla con horarios',async()=>{
 const f=fixture();await flush();await button(f,'Consultar y editar reglas').onclick();
 const chance=control(f,'Probabilidad de ganar (%) · 0 pausa todos los sorteos');chance.value='25';chance.events.input();
 f.setConfirm(false);const select=walk(f.box).find(x=>x.tagName==='select');select.value='romo:serena';select.onchange();a.equal(select.value,'uki:serena');button(f,'Guardar cambios de la carta').onclick();await flush();a.equal(f.writes.length,0);
 f.setConfirm(true);await button(f,'Guardar reglas de regalos').onclick();a.equal(f.writes[0].store,'uki:serena');
});
test('Conflicto conserva cambios en pantalla y no comunica falso guardado',async()=>{
 const f=fixture();await flush();await button(f,'Consultar y editar reglas').onclick();const chance=control(f,'Probabilidad de ganar (%) · 0 pausa todos los sorteos');chance.value='55';chance.events.input();f.setConflict(true);
 await button(f,'Guardar reglas de regalos').onclick();a.equal(chance.value,'55');a.equal(f.gifts['uki:serena'].version,0);a.ok(find(f.box,'p','Otra persona cambió las reglas'));
});

test('Editar tasa de descuento y mínimos de manera explícita',async()=>{
 const f=fixture('romo:serena');await flush();await button(f,'Consultar y editar reglas').onclick();
 const discount=control(f,'Porcentaje del descuento sorpresa (%)');a.equal(discount.disabled,false);discount.value='12';discount.events.input();
 const floors=walk(f.box).filter(x=>x.tagName==='label'&&x.textContent==='Desde ($, monto de productos)');floors[0].children[0].value='9900';floors[0].children[0].events.input();
 await button(f,'Guardar reglas de regalos').onclick();a.equal(f.gifts['romo:serena'].rules.discount,12);a.equal(f.gifts['romo:serena'].rules.min12,9900);a.equal(f.gifts['uki:serena'].rules.discount,5);
});

test('Crear producto queda pausado; editar y eliminar requieren guardar en el local elegido',async()=>{
 const f=fixture('romo:serena',false,true);await flush();await button(f,'Consultar y editar reglas').onclick();
 button(f,'Crear regalo de producto').onclick();a.equal(f.writes.length,0);
 await button(f,'Guardar reglas de regalos').onclick();a.deepEqual(f.gifts['romo:serena'].products,[{sku:'dish:papitas',quantity:1,min:15000,cap:0}]);
 const qty=control(f,'Cantidad de porciones de regalo');qty.value='2';qty.events.input();
 const card=walk(f.box).find(x=>x.tagName==='fieldset'&&find(x,'legend','Regalo de producto'));
 const active=find(card,'label','Participa en el sorteo').children[0];active.checked=true;active.events.change();
 await button(f,'Guardar reglas de regalos').onclick();a.deepEqual(f.gifts['romo:serena'].products,[{sku:'dish:papitas',quantity:2,min:15000,cap:5}]);
 button(f,'Eliminar regalo').onclick();a.equal(f.gifts['romo:serena'].products.length,1);
 await button(f,'Guardar reglas de regalos').onclick();a.deepEqual(f.gifts['romo:serena'].products,[]);a.deepEqual(f.gifts['uki:serena'].products,[]);
});

test('Ambos editores bloquean otros cambios durante el guardado, conservan local y reactivan ante éxito y conflicto',async()=>{
 for(const store of ['uki:arica','uki:serena','romo:serena']){
  const f=fixture(store,true,true);await flush();
  const form=f.editor.children[1].children[3],select=walk(f.box).find(x=>x.tagName==='select');
  const weekday=control(f,'Domingo a jueves · abre');
  weekday.value='13:00';weekday.onchange();
  const release=f.holdPost();button(f,'Guardar cambios de la carta').onclick();await flush();
  a.equal(form.inert,true);a.equal(select.disabled,true);
  select.value=store==='uki:arica'?'uki:serena':'uki:arica';select.onchange();a.equal(select.value,store);
  release();await flush();a.equal(form.inert,false);a.equal(select.disabled,false);
  a.equal(f.configs[store].hours.weekdayOpen,'13:00');a.equal(f.writes[0].store,store);
  await button(f,'Consultar y editar reglas').onclick();
  const chance=control(f,'Probabilidad de ganar (%) · 0 pausa todos los sorteos');chance.value='27';chance.events.input();
  f.setConflict(true);const done=f.holdPost();const saving=button(f,'Guardar reglas de regalos').onclick();await flush();
  a.equal(form.inert,true);a.equal(select.disabled,true);done();await saving;
  a.equal(form.inert,false);a.equal(select.disabled,false);a.equal(chance.value,'27');a.equal(f.gifts[store].rules.chance,20);
 }
});
