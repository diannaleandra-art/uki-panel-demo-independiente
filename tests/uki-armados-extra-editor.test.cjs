'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'../firebase/uki-config-editor-v1.js'),'utf8');
class Element{
 constructor(tag){this.tagName=tag;this.children=[];this.textContent='';this.value='';this.checked=false;this.style={};this.dataset={};this.isConnected=true;this.events={};}
 append(...xs){for(const x of xs){this.children.push(x);if(this.tagName==='select'&&this.children.length===1)this.value=x.value;}}
 prepend(x){this.children.unshift(x);}
 replaceChildren(...xs){this.children=[];this.append(...xs);}
 setAttribute(){}
 addEventListener(k,fn){this.events[k]=fn;}
 querySelector(sel){return walk(this).find(x=>sel==='#'+x.id)||null;}
}
const walk=n=>[n,...n.children.flatMap(walk)];
const find=(n,tag,text)=>walk(n).find(x=>x.tagName===tag&&x.textContent===text);
const flush=async()=>{for(let i=0;i<25;i++)await Promise.resolve();};
function fixture(store='uki:serena',bannerEnabled=false,extraReady=true){
 const box=new Element('main'),writes=[];
 const configs={},banners={};
 for(const k of ['uki:serena','romo:serena','uki:arica']){
  configs[k]={hours:{weekdayOpen:'12:00',weekdayClose:'23:00',weekendOpen:'12:00',weekendClose:'00:00',summer:true},armados:Object.fromEntries([24,36,60].map(n=>[n,{enabled:true,rolls:Array.from({length:n/12},()=>['Pollo','Palta','Panko'])}])),customArmados:[]};
 }
 if(!extraReady)for(const cfg of Object.values(configs))cfg.customArmados=[{id:'a'+'1'.repeat(32),name:'Guardado',size:24,enabled:true,rolls:[['Pollo','Palta','Panko'],['Pollo','Palta','Panko']]}];
 let id=0;const versions=Object.fromEntries(Object.keys(configs).map(k=>[k,0]));
 const win={ukiInventarioToken:async()=> 'token-fixture'};
 vm.runInNewContext(source,{window:win,document:{createElement:tag=>new Element(tag)},crypto:{randomUUID:()=>String(++id).padStart(32,'0')},confirm:()=>true,AbortSignal,
 fetch:async(url,opts)=>{if(opts?.method==='POST'){const d=JSON.parse(opts.body);writes.push(d);if(d.action==='banner')banners[d.store]=d.banner;else configs[d.store]={...configs[d.store],...d.config};versions[d.store]++;return {ok:true,json:async()=>({ok:true})};}const k=new URL(url).searchParams.get('store');return {ok:true,json:async()=>({ok:true,store:k,config:configs[k],version:versions[k],photos:{},customPhotos:{},customPhotoVersions:{},bannerEditorVersion:bannerEnabled?1:0,banner:banners[k]||null,customEditorVersion:extraReady?1:0,customSizes:[24,36,48,60,72,84,96],customOptions:[['Pollo','Kanicama'],['Palta','Pepino','Cebollín'],['Panko','Tempura']]})};}
 });
 win.ukiMontarConfigCartaV1({container:box,options:[[store,store],...[['uki:serena','Uki'],['romo:serena','Romo'],['uki:arica','Regimiento']].filter(x=>x[0]!==store)],isCurrent:()=>true});
 const editor=box.children[0];editor.open=true;editor.events.toggle();return {box,editor,configs,writes,banners};
}
test('editor: agregar, cambiar nombre, activar, guardar y eliminar con aislamiento de carta',async()=>{
 const f=fixture();await flush();
 const base=structuredClone(f.configs['uki:serena'].armados);
 find(f.box,'button','＋ Crear combinación').onclick();
 let name=find(f.box,'label','Nombre').children[0];name.value='Especial familia';name.oninput();
 const enabled=find(f.box,'label','Disponible en la carta').children[0];a.equal(enabled.checked,false);enabled.checked=true;enabled.onchange();
 find(f.box,'button','Guardar cambios de la carta').onclick();await flush();
 a.equal(f.writes.length,1);a.equal(f.writes[0].store,'uki:serena');a.equal(f.configs['uki:serena'].customArmados[0].name,'Especial familia');
 a.equal(f.configs['uki:serena'].customArmados[0].enabled,true);a.deepEqual(f.configs['uki:serena'].armados,base);
 a.deepEqual(f.configs['romo:serena'].customArmados,[]);a.deepEqual(f.configs['uki:arica'].customArmados,[]);
 find(f.box,'button','Eliminar combinación').onclick();
 find(f.box,'button','Guardar cambios de la carta').onclick();await flush();
 a.equal(f.writes[1].expected_version,1);a.deepEqual(f.configs['uki:serena'].customArmados,[]);
});
test('editor: no envía una ficha con nombre inválido',async()=>{
 const f=fixture('romo:serena');await flush();find(f.box,'button','＋ Crear combinación').onclick();
 const name=find(f.box,'label','Nombre').children[0];name.value='';name.oninput();find(f.box,'button','Guardar cambios de la carta').onclick();await flush();a.equal(f.writes.length,0);
});
test('editor de portada guarda texto y visibilidad sólo del local seleccionado y restaura original',async()=>{
 const f=fixture('romo:serena',true);await flush();
 const title=find(f.box,'label','Título').children[0];title.value='Especial de verano';title.events.input();
 const visible=find(f.box,'label','Mostrar banner').children[0];visible.checked=false;visible.events.input();
 const mode=find(f.box,'label','Imagen').children[0];mode.value='none';mode.onchange();
 await find(f.box,'button','Guardar banner').onclick();await flush();
 a.equal(f.writes[0].store,'romo:serena');a.equal(f.writes[0].action,'banner');a.equal(f.banners['romo:serena'].title,'Especial de verano');a.equal(f.banners['romo:serena'].visible,false);a.equal(f.banners['uki:serena'],undefined);a.equal(f.configs['romo:serena'].armados[24].rolls.length,2);
 find(f.box,'button','Restaurar banner original').onclick();await flush();a.equal(f.banners['romo:serena'],null);
});

test('si no está listo el extra, ambos paneles comparten un guardado de horarios que no incluye ni borra las fichas',async()=>{
 for(const store of ['uki:arica','uki:serena','romo:serena']){
  const f=fixture(store,false,false);await flush();
  a.equal(find(f.box,'button','＋ Crear combinación'),undefined);
  const previous=structuredClone(f.configs[store].customArmados);
  find(f.box,'button','Guardar cambios de la carta').onclick();await flush();
  a.equal(f.writes.length,1);a.equal(f.writes[0].store,store);a.equal(Object.hasOwn(f.writes[0].config,'customArmados'),false);
  a.deepEqual(f.configs[store].customArmados,previous);
 }
});
