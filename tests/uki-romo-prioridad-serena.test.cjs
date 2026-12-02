'use strict';
const assert=require('node:assert/strict');
const {test}=require('node:test');
const {createContext,runInContext}=require('node:vm');
const {readFileSync}=require('node:fs');
const context=createContext({setInterval(){},ukiMesaBranch:()=>'serena',esc:s=>String(s).replaceAll('<','&lt;').replaceAll('>','&gt;'),
 S:{suc:'Uki La Serena'},ukiWhatsAppDatosDesdeTexto:()=>({}),ukiWhatsAppFicha:()=>'<p>Ficha compartida</p>',
 ukiCodigoWhatsApp:()=>null,fmt:s=>'$'+s,fechaTxt:s=>String(s)});
runInContext(readFileSync(require.resolve('../firebase/uki-carta-remotas-panel.js'),'utf8'),context);
const romo={id:'49688ebf-e744-4070-9b37-e73c54dcd8d9',estado:'pendiente',marca:'romo',
 codigo_pedido:'R123',creado_en:'2026-12-01T20:01:00Z'};
test('una misma bandeja ordena ambas marcas y conserva coincidencias de folio',()=>{
 const lista=context.ukiRomoResumenDeLaSerena({ok:true,orders:[romo,romo]},'serena');
 assert.equal(lista.length,1);
 const propia={codigo_pedido:'R123',creado_en:'2026-12-01T20:00:00Z'};
 const juntas=context.ukiCartaOrdenPrioridad([propia],lista);
 assert.equal(juntas.length,2);
 assert.equal(juntas[0].marca,'romo');
 assert.equal(juntas[1].marca,'uki');
 assert.equal(juntas[1].p,propia);
 assert.match(context.ukiCartaRomoResumenFicha(lista[0]),/Romo’s Sushi/);
 assert.doesNotMatch(context.ukiCartaRomoResumenFicha(lista[0]),/onclick|Aceptar y revisar|Marcar pagado/);
});
test('Regimiento Arica y el panel sin la conexión mantienen su bandeja sin Romo',()=>{
 assert.equal(context.ukiRomoResumenDeLaSerena({ok:true,orders:[romo]},'arica').length,0);
 assert.equal(context.ukiRomoResumenDeLaSerena({ok:false,orders:[romo]},'serena').length,0);
 const uki=[{id:1},{id:2}];
 assert.deepEqual(Array.from(context.ukiCartaOrdenPrioridad(uki,[]),p=>p.p.id),[1,2]);
});
test('Aceptar y revisar aparece solo con autorización para la caja de Romo y en La Serena',()=>{
 runInContext('ukiRomoPuedeAceptarSerena=true',context);
 try{
  assert.match(context.ukiCartaRomoResumenFicha(romo),/Rechazar solicitud.+Aceptar y revisar/s);
  context.ukiMesaBranch=()=>'arica';
  assert.equal(context.ukiRomoResumenDeLaSerena({ok:true,orders:[romo]},'arica').length,0);
 }finally{context.ukiMesaBranch=()=>'serena';runInContext('ukiRomoPuedeAceptarSerena=false',context);}
});
test('Los registrados de ambas marcas se ordenan juntos. Romo usa la misma tarjeta de Pedidos',()=>{
 const r={...romo,folio:1,cliente:'Cliente Romo',pagado:false,estadoCaja:'Pendiente',fechaISO:'2026-12-01T22:06:00Z',total_indicado:2500};
 const uki={id:1,fechaISO:'2026-12-01T22:07:00Z'};
 assert.deepEqual(Array.from(context.ukiRomoMezclarRegistrados([uki],[r]),x=>x.marca),['uki','romo']);
 assert.match(context.ukiRomoCardRegistrada(r),/data-uki-pedido-id="romo-.+order-head.+Origen: Romo’s Sushi.+Por cobrar/s);
 assert.equal(context.ukiRomoCategoriaRegistrado(r,'sin-pago'),true);
 assert.equal(context.ukiRomoCategoriaRegistrado(r,'pagados'),false);
});
