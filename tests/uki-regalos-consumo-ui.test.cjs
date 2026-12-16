'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'../public/romo-panel-qa/uki-consumo-panel-v1.js'),'utf8');
class Node {
 constructor(tag){this.tag=tag;this.children=[];this.style={};this.dataset={};this.value='';this.textContent='';}
 append(...xs){this.children.push(...xs);}
 replaceChildren(...xs){this.children=xs;}
 setAttribute(){}
}
const walk=n=>[n,...n.children.flatMap(walk)];
const data={start:'2026-12-15T03:00:00Z',end:'2026-12-16T03:00:00Z',hasClose:true,openingDay:'2026-12-14',prepared:[],sales:[],rows:[],sinCobro:[],giftSummary:{known:3,unknown:1,missing:1,products:[{store:'romo:serena',name:'Papitas fritas',quantity:2,recipeConfirmed:true},{store:'uki:serena',name:'Pollo furay con papas',quantity:1,recipeConfirmed:false}],ingredients:[{store:'romo:serena',name:'Papas',quantity:500,unit:'g'}]}};
test('Vista real del informe: cantidades por marca, receta pendiente y WhatsApp sin alterar reporte anterior',()=>{
 const window={},document={readyState:'complete',getElementById:()=>null,createElement:tag=>new Node(tag)};
 vm.runInNewContext(source.replace(/\n\}\)\(\);\s*$/,'\nwindow.qaDraw=drawReport;window.qaShare=compactReport;\n})();'),{window,document,Intl,Date});
 const root=new Node('section');window.qaDraw(root,data);
 const text=walk(root).map(x=>x.textContent).join('|');
 for(const line of ['Regalos sorpresa entregados','Papitas fritas','Pollo furay con papas','500 g','Receta','Pendiente','Comparación con el inventario físico','Productos sin cobro de este local','Cobertura parcial'])a.ok(text.includes(line),line);
 const share=window.qaShare(data,'2026-12-15','Local');a.match(share,/2 × Papitas fritas/);a.match(share,/Pollo furay con papas.*receta pendiente/);
 const old={...data};delete old.giftSummary;window.qaDraw(root,old);a.ok(!walk(root).some(x=>x.textContent==='Regalos sorpresa entregados'));
});
