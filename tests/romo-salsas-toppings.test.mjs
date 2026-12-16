import {test} from 'node:test';
import assert from 'node:assert/strict';
import {prepararGestionRomoQA,prepararCambioRomoQA,vistaEdicionesRomoQA} from '../lib/romo-carta-ediciones-seguras-qa.mjs';
import {construirFeedRomoQA} from '../lib/romo-carta-feed-cotizacion-qa.mjs';
const carta={ok:true,storeId:'romo:serena',brand:'romo',branch:'serena',readOnly:true,source:'carta-aprobada-en-codigo',
 categories:['entradas','salsas','fusion','mensual','clasicas'].map(slug=>({slug,nombre:slug})),
 ingredients:Array.from({length:20},(_,i)=>({sku:'ingredient:'+i,name:'Ingrediente '+i})),products:[
 {sku:'extra:Soya',sourceId:'Soya',kind:'extra',name:'Soya adicional',price:500,categoriaSlug:'salsas',available:true},
 ...Array.from({length:39},(_,i)=>({sku:'dish:d'+i,sourceId:'d'+i,kind:'dish',name:'Plato '+i,price:1000,categoriaSlug:'entradas',available:true,description:''}))]};
const identity={brand:'romo',role:'duenos',userId:'test-owner'};
const baseSha256=vistaEdicionesRomoQA(carta,null).baseSha256;
const init=()=>({store_id:'romo:serena',revision:1,base_sha256:baseSha256,contenido:{storeId:'romo:serena',revision:1,overrides:{},gestion:{categories:[],products:[],promotions:[]}}});
const asRow=r=>({store_id:'romo:serena',revision:r.revision,base_sha256:baseSha256,contenido:r.contenido});
const act=(row,action,fields,id=identity)=>prepararGestionRomoQA({carta,row,expectedRevision:row.revision,baseSha256,motivo:'Prueba de catálogo',identity:id,action,fields});
const fields=(kind,name,price)=>({kind,name,price,description:'Adicional al gusto',categoriaSlug:kind==='extra'?'salsas':kind==='topping'?'fusion':'entradas',available:true});
test('crear, editar, descontar y eliminar salsa con SKU estable y revisión',()=>{
 const first=act(init(),'product-create',fields('extra','Salsa especial',900));
 assert.match(first.sku,/^extra:romoq-/);
 const second=act(asRow(first),'product-patch',{sku:first.sku,patch:{name:'Salsa especial dos',price:700,originalPrice:900,available:false}});
 assert.equal(first.sku,second.sku);assert.equal(second.revision,3);
 const view=vistaEdicionesRomoQA(carta,asRow(second));const feed=construirFeedRomoQA(carta,view);
 assert.equal(feed.customProducts[0].name,'Salsa especial dos');assert.equal(feed.customProducts[0].price,700);assert.equal(feed.customProducts[0].originalPrice,900);assert.equal(feed.customProducts[0].available,false);
 assert.equal(feed.baseCount,40);
 const deleted=act(asRow(second),'product-delete',{sku:first.sku});assert.equal(vistaEdicionesRomoQA(carta,asRow(deleted)).products.length,40);
});
test('crear topping y plato fijo anterior, conserva sus tipos y categorías',()=>{
 const top=act(init(),'product-create',fields('topping','Crocante especial',1250));
 const dish=act(asRow(top),'product-create',{...fields('dish','Plato nuevo',3000),kind:undefined});
 const feed=construirFeedRomoQA(carta,vistaEdicionesRomoQA(carta,asRow(dish)));
 assert.deepEqual(feed.customProducts.map(p=>[p.kind,p.categoriaSlug]),[['topping','fusion'],['dish','entradas']]);
 assert.equal(feed.customProducts[0].id,top.sku.slice(8));
 assert.throws(()=>act(asRow(top),'product-patch',{sku:top.sku,patch:{categoriaSlug:'entradas'}}));
});
test('rechaza salsas duplicadas, nombres inseguros, precio y categoría incorrectos',()=>{
 for(const f of [fields('extra','Soya',100),fields('extra',' sóya ',100),fields('extra','__proto__',100),fields('extra','Salsa *',100),fields('extra','Salsa nueva',0),{...fields('extra','Salsa nueva',100),categoriaSlug:'fusion'}])
  assert.throws(()=>act(init(),'product-create',f));
});
test('permisos y revisión del editor no se relajan',()=>{
 assert.throws(()=>act(init(),'product-create',fields('extra','Nueva salsa',600),{...identity,role:'agendador',branches:['serena']}));
 assert.throws(()=>prepararGestionRomoQA({carta,row:init(),expectedRevision:0,baseSha256,motivo:'Prueba de catálogo',identity,action:'product-create',fields:fields('extra','Nueva salsa',600)}));
});
test('descuento de salsa original mantiene su SKU y nombre base',()=>{
 const r=prepararCambioRomoQA({carta,row:init(),expectedRevision:1,baseSha256,motivo:'Descuento de salsa',identity,sku:'extra:Soya',patch:{price:400,originalPrice:500}});
 const f=construirFeedRomoQA(carta,vistaEdicionesRomoQA(carta,asRow(r)));
 assert.ok(f.changes.some(p=>p.sku==='extra:Soya'&&p.price===400&&p.originalPrice===500));
});
test('lectura alternativa solo proyecta adicionales confirmados y no expone datos internos',async()=>{
 const {default:handler}=await import('../api/romo-promociones-publicas-qa.js');
 const {proyectarAdicionales}=handler._test;
 const first=act(init(),'product-create',fields('extra','Salsa especial',900));
 const second=act(asRow(first),'product-patch',{sku:first.sku,patch:{available:false,price:700,originalPrice:900}});
 const view=proyectarAdicionales(second.contenido);
 assert.equal(view.length,1);assert.equal(view[0].available,false);assert.equal(view[0].originalPrice,900);assert.equal(view[0].kind,'extra');
 assert.ok(!('actorId' in view[0]));
 assert.throws(()=>proyectarAdicionales({gestion:{products:[{...second.nuevo,price:-1}]}}));
});
test('Romo ya permite editar/restaurar el texto de un producto original sin cambiar ID, precio ni disponibilidad',()=>{
 const update=(row,patch,user=identity)=>prepararCambioRomoQA({carta,row,expectedRevision:row.revision,baseSha256,sku:'dish:d0',patch,identity:user,motivo:'Texto comercial de prueba'});
 const first=update(init(),{name:'Plato especial',description:'Descripción visible'});
 const view=vistaEdicionesRomoQA(carta,asRow(first));const item=view.products.find(x=>x.sku==='dish:d0');
 assert.equal(item.name,'Plato especial');assert.equal(item.description,'Descripción visible');assert.equal(item.price,1000);assert.equal(item.sourceId,'d0');assert.equal(item.available,true);
 const feed=construirFeedRomoQA(carta,view);const row=feed.changes.find(x=>x.sku==='dish:d0');
 assert.equal(row.name,'Plato especial');assert.equal(row.description,'Descripción visible');assert.equal(row.price,undefined);
 const restored=update(asRow(first),{name:'Plato 0',description:''});
 assert.equal(vistaEdicionesRomoQA(carta,asRow(restored)).products.find(x=>x.sku==='dish:d0').name,'Plato 0');
 assert.throws(()=>update(init(),{name:'No permitido'},{...identity,brand:'uki'}));
});

test('Romo ya elimina toppings propios: no cambia los originales, otros productos ni el registro de revisión anterior',()=>{
 const first=act(init(),'product-create',fields('topping','Tofu especial',1500));
 const second=act(asRow(first),'product-create',fields('extra','Salsa de la casa',900));
 const before=JSON.stringify(second.contenido);
 const third=act(asRow(second),'product-delete',{sku:first.sku});
 const feed=construirFeedRomoQA(carta,vistaEdicionesRomoQA(carta,asRow(third)));
 assert.equal(feed.baseCount,40);
 assert.equal(feed.customProducts.length,1);assert.equal(feed.customProducts[0].sku,second.sku);
 assert.equal(JSON.stringify(second.contenido),before);assert.equal(third.revision,second.revision+1);
 assert.throws(()=>act(asRow(third),'product-delete',{sku:'extra:Soya'}));
 assert.throws(()=>act(asRow(second),'product-delete',{sku:first.sku},{...identity,role:'agendador'}));
});

test('Romo ya permite editar el armado original en su revisión comercial, sin cambiar precio, SKU ni otros productos',()=>{
 const promo={sku:'monthly:promo-60',sourceId:'promo-60',name:'Promo 60 piezas',kind:'monthly',price:16000,available:true,categoriaSlug:'mensual',size:60,rollCount:5,sauceCount:3,korokes:1,payments:['efectivo','transferencia']};
 const fixture={...carta,products:[...carta.products.slice(0,39),promo]};
 const hash=vistaEdicionesRomoQA(fixture,null).baseSha256;
 const starting={...init(),base_sha256:hash};
 const config={rollCount:6,piecesPerRoll:10,sauceCount:4,korokes:2,payments:['transferencia','debito']};
 const change=prepararGestionRomoQA({carta:fixture,row:starting,expectedRevision:1,baseSha256:hash,identity,motivo:'Revisar armado original',action:'original-promo-config',fields:{sku:promo.sku,config}});
 const view=vistaEdicionesRomoQA(fixture,{...asRow(change),base_sha256:hash});
 const p=view.products.find(i=>i.sku===promo.sku);
 assert.equal(p.price,promo.price);assert.equal(p.sourceId,promo.sourceId);assert.equal(p.size,60);assert.equal(p.rollCount,6);assert.equal(p.korokes,2);assert.deepEqual(p.payments,config.payments);
 assert.equal(view.products.find(x=>x.sku==='extra:Soya').price,500);assert.equal(promo.rollCount,5);
});
