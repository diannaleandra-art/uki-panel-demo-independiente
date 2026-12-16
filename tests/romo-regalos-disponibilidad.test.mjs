import {test} from 'node:test';
import a from 'node:assert/strict';
import {disponibilidadRegalosRomoQA} from '../lib/romo-carta-feed-cotizacion-qa.mjs';
const keys=['korokes-4','gyozas-pollo','gyozas-camaron','alitas-papas','papitas','pollo-furay'];
const ids=[...keys,...Array.from({length:34},(_,i)=>'d'+i)];
const products=ids.map(id=>({sku:'dish:'+id,kind:'dish',sourceId:id,name:id,price:1000,available:true,categoriaSlug:'entradas'}));
const base={storeId:'romo:serena',brand:'romo',source:'carta-aprobada-en-codigo',readOnly:true,products};
const view={storeId:'romo:serena',products:products.map(p=>({...p})),revision:3,baseSha256:'a'.repeat(64),archivedProducts:[],archivedCategories:[]};
test('Proyección exclusiva con seis SKU, bloquea agotado y retirados; no divulga precio',()=>{
 const v={...view,archivedProducts:['dish:korokes-4'],products:view.products.map(p=>p.sku==='dish:papitas'?{...p,available:false}:p)};
 const result=disponibilidadRegalosRomoQA(base,v);
 a.equal(result.giftAvailability.length,6);
 a.equal(result.giftAvailability.find(x=>x.sku==='dish:papitas').available,false);
 a.equal(result.giftAvailability.find(x=>x.sku==='dish:korokes-4').available,false);
 a.equal(result.giftAvailability.find(x=>x.sku==='dish:gyozas-pollo').available,true);
 a.ok(result.giftAvailability.every(x=>Object.keys(x).sort().join('|')==='available|sku'));
 a.ok(disponibilidadRegalosRomoQA(base,{...view,archivedCategories:['entradas']}).giftAvailability.every(x=>x.available===false));
 a.throws(()=>disponibilidadRegalosRomoQA(base,{...view,revision:0}));
});
