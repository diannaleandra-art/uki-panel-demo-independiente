import test from 'node:test';
import assert from 'node:assert/strict';
import {contarTimbresPedidoRomo,claveTelefonoTimbreRomo} from '../lib/romo-timbres-pedido-v1.mjs';

const hoy=Date.parse('2026-12-02T00:00:00Z');
const pedido={id:'nuevo',marca:'romo',local:'serena',telefono:'+56 9 1111 2222',cobrado:false,timbre:false};
const pagado={...pedido,cobrado:true,cobrarMs:Date.parse('2026-10-01T00:00:00Z')};
const caso=(canon,legado)=>({query:async(parent,q)=>{
 assert.equal(parent,'romo_operacion_v1/serena');
 assert.equal(q.from[0].collectionId,'pedidos');
 return q.where.fieldFilter.op==='IN'?legado:canon;
}});
test('proyecta el timbre del pedido y cuenta solo compras vigentes pagadas de Romo, sin duplicados',async()=>{
 assert.equal(claveTelefonoTimbreRomo('0911112222'),'56911112222');
 const una={...pagado,id:'otra',telefono:'911112222'};
 const vieja={...pagado,id:'vieja',cobrarMs:Date.parse('2026-07-01T00:00Z')};
 assert.equal(await contarTimbresPedidoRomo(caso([una],[una,vieja,{...pagado,id:'cancelada',cancelado:true},
  {...pagado,id:'otro',telefono:'+56911112223'},{...pagado,id:'uki',marca:'uki'},{...pedido,id:'sin-pago'}]),pedido,hoy),2);
 assert.equal(await contarTimbresPedidoRomo(caso([pagado],[]),pagado,hoy),1);
});
test('no emite sin saldo comprobable o si ya está enviado; la tarjeta nunca supera 10',async()=>{
 const tx=caso([],Array.from({length:12},(_,i)=>({...pagado,id:'orden'+i})));
 assert.equal(await contarTimbresPedidoRomo(tx,pedido,hoy),10);
 assert.equal(await contarTimbresPedidoRomo(tx,{...pedido,timbre:true},hoy),null);
 assert.equal(await contarTimbresPedidoRomo(caso([],[]),pagado,hoy),null);
});
