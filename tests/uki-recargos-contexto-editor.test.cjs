'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const html=fs.readFileSync(path.join(__dirname,'../firebase/uki-armado-ingredientes-admin.js'),'utf8');
class El{
 constructor(tag){this.tagName=tag;this.children=[];this.style={};this.textContent='';this.value='';}
 append(...xs){for(const x of xs){this.children.push(x);if(this.tagName==='select'&&this.children.length===1)this.value=x.value;}}
 replaceChildren(...xs){this.children=[];this.append(...xs);}
}
const all=x=>[x,...x.children.flatMap(all)];
function fixture(){
 const root=new El('div'),sent=[],messages=[];
 let branch='arica';
 const state={branch,items:[],overrides:[],originals:{proteina:{classic:['Cerdo'],burgerExtraProtein:['Cerdo']}},busy:false,availability:true};
 const ctx={state,contextLabels:{classic:'Sushi clásico',burgerExtraProtein:'Sushi Burger · proteína extra'},skuNombre:s=>String(s).toLowerCase(),pesos:n=>'$'+n,document:{createElement:t=>new El(t)},window:{confirm:()=>true},branch:()=>branch,status:x=>messages.push(x),request:async(action,record,chosen)=>sent.push({action,record,chosen}),load:async()=>{},
 makeSelect:(xs,v)=>{const e=new El('select');e.value=v;return e;},makeInput:(label,value)=>{const container=new El('label'),input=new El('input');container.textContent=label;input.value=value;container.append(input);return {container,input};}};
 const start=html.indexOf('function originalContexts('),end=html.indexOf('async function deleteIngredient(',start);
 a.ok(start!==-1&&end>start);vm.createContext(ctx);vm.runInContext(html.slice(start,end),ctx);
 return {root,sent,messages,state,ctx,swap:b=>{branch=b},find:(tag,text)=>all(root).find(e=>e.tagName===tag&&(text===undefined||e.textContent===text))};
}
const flush=async()=>{for(let i=0;i<15;i++)await Promise.resolve();};
test('editor original: elegir preparación, guardar un precio explícito y restaurar solo ese ajuste',async()=>{
 const f=fixture();a.equal(f.ctx.originalEditor('proteina','Cerdo',f.root),true);
 const price=f.find('input'),save=f.find('button','Guardar recargo');save.onclick();await flush();a.equal(f.sent.length,0);
 const sel=f.find('select');sel.value='burgerExtraProtein';sel.onchange();
 f.find('input').value='875';f.find('button','Guardar recargo').onclick();await flush();
 a.equal(f.sent.length,1);a.equal(f.sent[0].record.scope,'burgerExtraProtein');a.equal(f.sent[0].record.surcharge,875);
 a.equal(f.sent[0].chosen,'arica');
 f.state.overrides=[{category:'proteina',name:'Cerdo',scope:'burgerExtraProtein',active:true,available:true,surcharge:875,version:2}];sel.onchange();
 f.find('button','Quitar ajuste / restaurar regla anterior').onclick();await flush();
 a.equal(f.sent[1].action,'original-reset');a.equal(f.sent[1].record.expected_version,2);
});
test('un formulario viejo no escribe en la sucursal nueva',async()=>{
 const f=fixture();f.ctx.originalEditor('proteina','Cerdo',f.root);
 f.find('input').value='900';f.swap('serena');f.find('button','Guardar recargo').onclick();await flush();
 a.equal(f.sent.length,0);
});
