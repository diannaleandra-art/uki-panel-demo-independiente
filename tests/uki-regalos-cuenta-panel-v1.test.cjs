'use strict';
const assert=require('node:assert/strict'),test=require('node:test');
const ui=require('../firebase/uki-regalos-cuenta-panel-v1.js');
const arroz={nombre:'Gohan',cantidad:1,precioUnit:19000,skuCarta:'dish:gohan'};
const p={id:531,registradoEn:1796618905123,suc:'Uki La Serena',estado:'Pendiente',pagado:false,
 modalidad:'Delivery',subtotal:19000,envio:3200,propina:450,total:22650,productos:[arroz]};
const clave='caja:serena:'+p.id+':'+p.registradoEn;
const cinco={version:1,estado:'confirmado',tipo:'5-porciento',descuento:950,regalo:null};
const opciones={sinPago:true,manualSinPromos:false,tieneOtroBeneficio:false,variante:null};
test('una cuenta manual sólo se prepara antes del pago y conserva delivery y propina',()=>{
 assert.throws(()=>ui.solicitud(p,{...opciones,sinPago:false}),/no has recibido/);
 assert.throws(()=>ui.solicitud({...p,pagado:true},opciones),/no has recibido/);
 const b=ui.solicitud(p,opciones);
 const c=ui.cambios(p,b,{id:clave,subtotal:19000,envio:3200,subtotalNeto:18050,beneficio:cinco});
 assert.equal(c.total,21700);assert.equal(c.subtotal,18050);
 assert.equal(c.regaloPilotoV1.descuento,950);
 assert.equal(ui.admisible({...p,...c}),false);
 assert.equal(p.total,22650);
});
test('la clasificación no puede venir de otra cuenta ni cambiar importes',()=>{
 const b=ui.solicitud(p,opciones);
 assert.throws(()=>ui.cambios(p,b,{id:clave+'0',subtotal:19000,envio:3200,subtotalNeto:18050,beneficio:cinco}),/No se comprobó/);
 assert.throws(()=>ui.cambios(p,b,{id:clave,subtotal:19000,envio:3200,subtotalNeto:17000,beneficio:cinco}),/No coincide/);
 assert.equal(ui.solicitud({...p,marcaCarta:'romo'},opciones).marca,'romo');
 assert.equal(ui.admisible({...p,suc:'Uki Regimiento Arica'}),true);
 for(const t of [{...p,suc:'Otro local'},
  {...p,cartaSolicitudRemotaId:'carta-confirmada'},{...p,pagosProductos:[{medio:'Transferencia'}]}])
   assert.equal(ui.admisible(t),false);
});
test('las dos rondas usan la misma cuenta y no una decisión por ronda',()=>{
 const ids=['41f69d84-7325-4f53-a7bc-2e8c57d5b291','031aeffb-5020-4f95-bbfb-bbe2bdbb4ea0'];
 const m={...p,modalidad:'Consumo en local',envio:0,propina:0,total:19000,qrSolicitudes:ids.map(x=>'MESA-'+x)};
 const b=ui.solicitud(m,{...opciones,mesa:4});
 assert.deepEqual(b.idsRondas,ids);
 const c=ui.cambios(m,b,{id:'mesa:'+ids[0],subtotal:19000,envio:0,subtotalNeto:18050,beneficio:cinco});
 assert.equal(c.total,18050);
 assert.throws(()=>ui.solicitud({...m,qrSolicitudes:[ids[0],ids[0]]},{...opciones,mesa:4}),/rondas/);
});
