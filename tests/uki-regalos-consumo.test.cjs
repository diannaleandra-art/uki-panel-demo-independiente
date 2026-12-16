'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs');
const gift=require('../firebase/uki-regalos-consumo-v1.js');
const live=require('../lib/inventario-ventas-live-v1.cjs');
const report=require('../lib/uki-regalos-consumo-informe-v1.cjs');
const inventory=require('../lib/uki-consumo-panel-v1.cjs');
const at='2026-12-15T20:00:00.000Z',start='2026-12-15T03:00:00.000Z',end='2026-12-16T03:00:00.000Z';
const benefit={version:1,estado:'confirmado',tipo:'producto-sorpresa',descuento:0,regalo:{sku:'dish:papitas',nombre:'Papitas fritas',cantidad:2,precio:0}};
const order={id:1,estado:'Entregado',pagado:true,fechaISO:at,subtotal:12000,total:13500,regaloPilotoV1:benefit};
const f=(store='uki:arica',quantity=2)=>({store,sku:'dish:papitas',quantity});
const fact=(id,g,state='prepared')=>({id,at,state,rolls:[],gift:g});
test('Sólo premios físicos confirmados y entregados cuentan; las marcas comparten bodega sin mezclarse',()=>{
 a.deepEqual(gift.fact(order,'uki:arica'),f());
 a.deepEqual(gift.fact(order,'uki:serena'),f('uki:serena'));
 a.deepEqual(gift.fact({...order,marcaCarta:'romo'},'uki:serena'),f('romo:serena'));
 a.deepEqual(gift.fact(order,'romo:serena'),f('romo:serena'));
 for(const p of [{...order,estado:'Cancelado'},{...order,estado:'Pendiente'},{...order,esPremio:true},{...order,regaloPilotoV1:{...benefit,descuento:10}},{...order,regaloPilotoV1:{...benefit,regalo:{...benefit.regalo,precio:20}}},{...order,regaloPilotoV1:{...benefit,regalo:{...benefit.regalo,nombre:'Otro'}}}])a.equal(gift.fact(p,'uki:serena'),null);
 a.equal(order.total,13500);
 a.deepEqual(gift.fact({...order,regaloPilotoV1:{...benefit,tipo:'2-korokes',regalo:{precio:0}}},'uki:arica'),{store:'uki:arica',sku:'gift:koroke',quantity:2});
});
test('Compatibilidad con snapshots anteriores y rechazo de premios de origen, monto o cantidad inválidos',()=>{
 const body={revision:7,start,capturedAt:end,facts:[{id:1,at,state:'prepared',rolls:[]},fact(2,f('romo:serena')),fact(3,null,'review')]};
 a.deepEqual(live.validate('uki:serena',body,Date.parse(end)),bodyToFacts(body));
 for(const g of [f('uki:arica'),f('romo:serena',6),{...f('romo:serena'),precio:0},{...f('romo:serena'),sku:'dish:inventado'}]){
  a.throws(()=>live.validate('uki:serena',{...body,facts:[fact(2,g)]},Date.parse(end)));
 }
 a.throws(()=>live.validate('uki:arica',{...body,facts:[fact(2,f(),'review')]},Date.parse(end)));
});
function bodyToFacts({revision,start,capturedAt,facts}){return {revision,start,capturedAt,facts}}
test('El informe no duplica los premios de la copia Romo; recetas explícitas por marca y unidades compatibles',()=>{
 const serena=report.relevant([fact(1,f('uki:serena')),fact(2,f('romo:serena')),fact(2,f('romo:serena')), {id:3,at,state:'review',rolls:[]}],'uki:serena',start,end);
 const duplicated=report.relevant([fact(2,f('romo:serena'))],'romo:serena',start,end);
 const recipe={store_id:'uki:serena',product_sku:'dish:papitas',variant_key:'base',confirmed:true,recipe_lines:[{sku:'ingredient:papas',unit:'kg',quantity:0.25},{sku:'extra:envase',unit:'un',quantity:1}]};
 const r=report.summarize([{store:'uki:serena',giftData:serena},{store:'romo:serena',giftData:duplicated}],[recipe],{shared:true});
 a.equal(r.products.length,2);a.equal(r.products.find(x=>x.store==='romo:serena').quantity,2);a.equal(r.missing,2);
 a.deepEqual(r.ingredients,[{store:'uki:serena',sku:'ingredient:papas',unit:'g',quantity:500},{store:'uki:serena',sku:'extra:envase',unit:'un',quantity:2}]);
 a.equal(r.unknown,1);
 a.equal(report.summarize([{store:'uki:serena',giftData:serena}],[{...recipe,confirmed:false}]).ingredients.length,0);
 a.equal(report.summarize([{store:'uki:serena',giftData:serena}],[{...recipe,recipe_lines:[...recipe.recipe_lines,{sku:'extra:envase',unit:'un',quantity:1}]}]).ingredients.length,0);
});
test('Informe por período con regalo real de Romo en caja compartida sólo realiza SELECT y no altera comparación física',async()=>{
 const calls=[];
 const db={query:async(q,params)=>{calls.push(q);a.match(q,/^SELECT/);
  if(q.includes('AS today'))return [{start,end,now:end,today:'2026-12-16'}];
  if(q.includes('uki_inventario_revisiones_live'))return [{created_at:end,day:'2026-12-15',items:[]}];
  if(q.includes('costeo_recetas_estado_v1')){a.deepEqual(params,['uki:serena','romo:serena',['dish:papitas']]);return [{store_id:'romo:serena',product_sku:'dish:papitas',variant_key:'base',confirmed:true,recipe_lines:[{sku:'ingredient:papas',quantity:250,unit:'g'}]}];}
  return [];
 }};
 const finance={query:async(q,args)=>{
  a.match(q,/^SELECT/);
  if(q.includes('fin_consumo_ventas_live_v1'))return [{window_start:start,captured_at:end,facts:args[0]==='uki:serena'?[fact(1,f('romo:serena'))]:[fact(1,f('romo:serena'))]}];
  return [];
 }};
 const r=await inventory.report(db,finance,'serena','romo:serena','2026-12-15',[{sku:'ingredient:papas',name:'Papas',stock_unit:'kg'}],{shared:true,withJustifications:false});
 a.equal(r.giftSummary.products.length,1);a.equal(r.giftSummary.products[0].quantity,2);
 a.deepEqual(r.giftSummary.ingredients,[{store:'romo:serena',sku:'ingredient:papas',name:'Papas',quantity:500,unit:'g'}]);
 a.equal(r.rows[0].gift,null);a.equal(r.rows[0].outflow,null);a.equal(r.prepared.length,0);
 a.ok(calls.some(q=>q.includes('costeo_recetas_estado_v1')));
});
test('Se aprovecha el envío existente después de respaldo y se muestra detalle sin modificar el conteo',()=>{
 const publisher=fs.readFileSync('firebase/uki-inventario-admin-embebido.js','utf8');
 const ui=fs.readFileSync('firebase/uki-consumo-panel-v1.js','utf8');
 a.match(publisher,/fact\.gift=window\.UkiRegalosConsumoV1\.fact\(p,store\)/);
 a.match(publisher,/for\(const f of facts\)delete f\.gift/);
 a.match(ui,/Regalos sorpresa entregados/);a.match(ui,/evitar sumarlos dos veces/);
});
