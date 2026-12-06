'use strict';
const test=require('node:test'),a=require('node:assert/strict');
const {webcrypto}=require('node:crypto');
const {candidato,pedidoKey,detalle}=require('../firebase/uki-panel-bandeja-repartidor.js');
const sede='Uki La Serena';
const p={id:10,suc:sede,fechaISO:'2026-12-06T15:00:00Z',estado:'Pendiente',modalidad:'Delivery',cliente:'Prueba',pagado:true,
 operacionCocinaDeliveryV1:{modalidad:'Delivery',estado:'listo'}};
test('Solo salen deliveries listos de la sede, nunca transferencias no verificadas',()=>{
 const puede=(x,s=sede)=>candidato(x,s,()=>true,()=>true);
 a.equal(puede(p),true);a.equal(puede({...p,pagado:false}),false);
 a.equal(puede({...p,modalidad:'Retiro'}),false);a.equal(puede(p,'Uki Regimiento Arica'),false);
 a.equal(puede({...p,estado:'Cancelado'}),false);
});
test('Un pedido manual tiene clave estable y el de carta mantiene el identificador firmado',async()=>{
 a.equal(await pedidoKey(p,webcrypto),await pedidoKey({...p,total:5000},webcrypto));
 a.notEqual(await pedidoKey(p,webcrypto),await pedidoKey({...p,fechaISO:'2026-12-07T15:00:00Z'},webcrypto));
 const carta='aa1b7dd4-0d42-49f7-8163-985fb0a208d7';
 a.equal(await pedidoKey({...p,cartaSolicitudRemotaId:carta},webcrypto),carta);
});
test('La tarjeta comparte Romo, datos de entrega y saldo, pero no el total de caja',()=>{
 const d=detalle({...p,total:17000},{direccion:'Balmaceda 1612',telefono:'+56 911223344'},true,'#10',0);
 a.equal(d.marca,'romo');a.equal(d.cobrar,0);a.equal(d.total,undefined);
 a.throws(()=>detalle(p,{},false,'#10',0),/Completa la dirección/);
});
