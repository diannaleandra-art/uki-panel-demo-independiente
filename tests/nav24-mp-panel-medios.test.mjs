import test from 'node:test';
import assert from 'node:assert/strict';
import {projectMercadoPago,mount,buildClient} from '../firebase/uki-nav24-mp-panel-preview.mjs';
const receipt=(store,id,amount,fee=0)=>({store,provider_id:String(id),method:'Mercado Pago',amount,fee,approved_at:'2026-12-22T12:00:00Z',closure_id:null});
test('Regimiento only, La Serena supports Uki and Romo separately; no physical cash',()=>{
 const a=projectMercadoPago([receipt('uki:arica',1,9000,300),{method:'Transferencia',amount:5000}],'arica');
 assert.equal(a.gross,9000);assert.equal(a.net,8700);assert.equal(a.cash,0);assert.equal(a.stores.length,1);
 const b=projectMercadoPago([receipt('uki:serena',2,20000,600),receipt('romo:serena',3,12000,null)],'serena');
 assert.deepEqual(b.stores.map(x=>[x.store,x.gross]),[['uki:serena',20000],['romo:serena',12000]]);
 assert.equal(b.net,null);assert.equal(b.cash,0);
});
test('invalid duplicate, scope or missing confirmed date never creates totals',()=>{
 const a=receipt('uki:arica',1,9000);assert.throws(()=>projectMercadoPago([a,a],'arica'));assert.throws(()=>projectMercadoPago([a],'serena'));
 assert.throws(()=>projectMercadoPago([{...a,approved_at:null}],'arica'));assert.throws(()=>projectMercadoPago([{...a,fee:9001}],'arica'));
});
test('no automatic mount or payment actions in active panel',()=>{assert.equal(mount({root:{},config:{enabled:true}}),false)});
test('Navidad completa: acreditaciones independientes en ambos paneles y no efectivo',()=>{
 const a=projectMercadoPago([receipt('uki:arica',2101,21500,600)],'arica');
 const b=projectMercadoPago([receipt('uki:serena',2102,27500,800),receipt('romo:serena',2103,19000,500)],'serena');
 assert.equal(a.gross,21500);assert.equal(b.gross,46500);assert.equal(a.cash+b.cash,0);
 assert.deepEqual(b.stores.map(x=>x.gross),[27500,19000]);
});
