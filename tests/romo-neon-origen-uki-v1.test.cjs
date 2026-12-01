'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {createHmac}=require('node:crypto');
const {origenNeonDesdeUki,permiteAceptarNeonDesdeUki,avisarPedidoNeonAUki}=require('../lib/romo-neon-origen-uki-v1.cjs');
const req={method:'GET',headers:{origin:'https://diannaleandra-art.github.io',host:'romos-sushi-panel.vercel.app'},
 query:{desde:'uki-la-serena'}};
const env={VERCEL_ENV:'production', ROMO_UKI_NEON_ENABLED:'true',ROMO_UKI_NEON_ACEPTAR_ENABLED:'true',
 ROMO_SOLICITUDES_LECTURA_QA_ENABLED:'true',ROMO_SOLICITUDES_ACEPTACION_QA_ENABLED:'true',
 ROMO_UKI_NEON_AVISOS_ENABLED:'true',ROMO_EN_UKI_CLAVE:'x'.repeat(50)};
test('solo permite leer Neon o aceptar el pedido con una sesión autorizada; nunca inicializa la caja',()=>{
 assert.equal(origenNeonDesdeUki(req,'boveda',env),true);
 assert.equal(origenNeonDesdeUki({...req,method:'POST'},'boveda',env),false);
 const patch={...req,method:'PATCH',body:{estado:'aceptada',id:'uno',claimToken:'dos',pedidoId:'3',
  expectedRevision:390,snapshot:{}}};
 assert.equal(origenNeonDesdeUki(patch,'solicitudes',env),true);
 assert.equal(origenNeonDesdeUki({...patch,body:{...patch.body,expectedRevision:0}},'solicitudes',env),false);
 assert.equal(origenNeonDesdeUki({...patch,body:{action:'avisos-push'}},'solicitudes',env),false);
 assert.equal(origenNeonDesdeUki({...req,method:'POST'},'solicitudes',env),false);
 assert.equal(origenNeonDesdeUki({...req,query:{desde:'uki-arica'}},'solicitudes',env),false);
 assert.equal(origenNeonDesdeUki(req,'solicitudes',{}),false);
 assert.equal(permiteAceptarNeonDesdeUki({...env,ROMO_ESTADO_CIFRADO_ESCRITURA_QA_ENABLED:'false'}),true);
 assert.equal(permiteAceptarNeonDesdeUki({...env,ROMO_SOLICITUDES_ACEPTACION_QA_ENABLED:'false'}),false);
});
test('el aviso de una solicitud Neon usa la suscripción de Uki y no incluye datos del comprador',async()=>{
 const id='812fc037-2895-4ca8-9953-62bac5c1b058',t=1796155200000;
 await avisarPedidoNeonAUki(id,env,{clock:()=>t,fetchFn:async(url,o)=>{
  assert.equal(url,'https://uki-sushi-pedidos.vercel.app/api/carta-solicitudes-live');
  assert.deepEqual(JSON.parse(o.body),{action:'romo-aviso-nuevo',branch:'serena',storeId:'romo:serena',id});
  assert.equal(o.headers['x-romo-aviso-firma'],createHmac('sha256',env.ROMO_EN_UKI_CLAVE)
   .update('romo-aviso-uki:v1\n'+t+'\n'+o.body).digest('hex'));
  return {status:202};
 }});
});
