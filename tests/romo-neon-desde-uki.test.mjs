import test from 'node:test';
import assert from 'node:assert/strict';
import {crearRomoNeonDesdeUki,contextoTurnoRomo} from '../firebase/romo-neon/romo-desde-uki.mjs';

const SUC='Romo’s Sushi La Serena';
const stamp=Date.parse('2026-12-01T20:00:00Z'),day='2026-12-01',turno=day+'@'+(stamp-20000);
const id='812fc037-2895-4ca8-9953-62bac5c1b058',lock='c72d5ca1-cb87-49ed-9b88-e0e123d28e25';
const raw=['*ROMO’S SUSHI*','Sucursal: '+SUC,'N° de pedido: 123','Referencia de carta: RS-123456789ABC',
 '*COCINA*','*- 1 × 24 piezas*','Pollo y salsa de soya','Importe línea: $6.000','Total productos: $6.000',
 '*ENTREGA*','RETIRO · '+SUC,'*PAGO*','Pago: Transferencia'].join('\n');
const row={id,estado:'pendiente',branch:'serena',codigo_pedido:'RS-123456789ABC',
 creado_en:new Date(stamp).toISOString(),total_indicado:6000,cliente:'Prueba',telefono:'',mensaje:raw};
function prueba({sucursal=true,escritura=true,puedeAceptar=true}={}){
 let estado={suc:SUC,pedidos:[],propinas:[],nextId:5,fechaOperativa:day,
  cajasDiarias:{[SUC+'|'+day]:{turnoId:turno,turnoAbierto:true,baseConfirmada:true,inicioMs:stamp-20000}}};
 const token='ALFAALFA.'+Buffer.from(JSON.stringify({sub:'1234567890'})).toString('base64url')+'.FIRMAFIRMA';
 const logs=[];
 const api=crearRomoNeonDesdeUki({activo:()=>sucursal,getToken:async()=>token,clock:()=>stamp,nuevoToken:()=>lock,
  validarEstado:(x,s)=>x.suc===s,
  abrirLocal:async(_p,s,pass)=>{assert.equal(pass,'clave-de-prueba');assert.equal(s,SUC);
   return {estado,key:'solo memoria',salt:'sal'};},
  abrirConClave:async()=>({estado,key:'solo memoria',salt:'sal'}),
  cifrarLocal:async(p,s,key,salt)=>{
   assert.equal(s,SUC);assert.equal(key,'solo memoria');assert.equal(salt,'sal');
   // Simulates crypto output. Only the real Uki adapter does AES-GCM.
   estado=p;return {sucursal:SUC,formato:'uki-v813-browser',cifrado:'ENVELOPE-DE-ENSAYO'};
  },
  fetchFn:async(url,o)=>{
   assert.ok(url.startsWith('https://romos-sushi-panel.vercel.app/api/'));
   assert.ok(url.endsWith('?desde=uki-la-serena'));
   assert.equal(o.headers.Authorization,'Bearer '+token);
   assert.equal(o.redirect,'error');
   assert.doesNotMatch(o.body||'',/clave-de-prueba|solo memoria|Pollo y salsa/);
   const c=o.body?JSON.parse(o.body):null;logs.push({url,method:o.method,c});
   let data;
   if(url.includes('estado-cifrado'))data={revision:390,aceptacionDesdeUkiHabilitada:escritura,snapshot:{sucursal:SUC}};
   else if(o.method==='GET')data={branch:'serena',orders:[row],puedeAceptar};
   else if(c.estado==='reservar'){
    assert.deepEqual(c,{estado:'reservar',id,claimToken:lock});data={estado:'reservada'};
   }else{
    assert.equal(c.claimToken,lock);assert.equal(c.id,id);assert.equal(c.expectedRevision,390);
    assert.equal(c.snapshot.sucursal,SUC);assert.equal(c.snapshot.cifrado,'ENVELOPE-DE-ENSAYO');
    data={estado:'aceptada',pedido_interno:c.pedidoId,revision:391};
   }
   return {ok:true,json:async()=>({ok:true,storeId:'romo:serena',...data})};
  }});
 return {api,logs,estado:()=>estado};
}
test('abre la misma referencia y usa las reservas y revisión del Neon de Romo, sin escribir en Uki',async()=>{
 const f=prueba();
 const listado=await f.api.listar();
 assert.equal(listado.orders[0].marca,'romo');assert.equal(listado.puedeAceptar,true);
 assert.equal(f.api.ver(id).total,6000);
 const r=await f.api.guardar({id,minutos:45,password:'clave-de-prueba'});
 assert.equal(r.porCobrar,true);assert.equal(r.folio,1);
 assert.equal(f.estado().pedidos[0].pagado,false);assert.equal(f.estado().pedidos[0].cocinaMinutos,45);
 assert.equal(f.estado().pedidos[0].turnoClave,turno);assert.equal(f.estado().pedidos[0].id,5);
 assert.match(f.estado().pedidos[0].productos[0].detalle,/Pollo y salsa/);
 assert.deepEqual(f.logs.map(x=>x.method),['GET','GET','PATCH','PATCH']);
 assert.equal(f.api.desbloqueada(),true);
 f.api.cerrar();assert.equal(f.api.desbloqueada(),false);
});
test('conflictos o permisos faltantes no reservan ni crean un pedido',async()=>{
 const f=prueba({escritura:false});await f.api.listar();
 await assert.rejects(f.api.guardar({id,minutos:45,password:'clave-de-prueba'}),/No se confirmó la caja activa/);
 assert.deepEqual(f.logs.map(x=>x.method),['GET','GET']);
 const f2=prueba({sucursal:false});
 await assert.rejects(f2.api.listar(),/solo se atiende desde Uki La Serena/);
 assert.equal(f2.logs.length,0);
});
test('el folio proviene del turno abierto de Romo y no de una caja de Uki',()=>{
 const estado=prueba().estado();
 estado.pedidos=[{suc:SUC,turnoClave:turno,numeroTurno:7,registradoEn:stamp-2000}];
 assert.equal(contextoTurnoRomo(estado,stamp).numeroTurno,8);
 estado.cajasDiarias[SUC+'|'+day].turnoAbierto=false;
 assert.throws(()=>contextoTurnoRomo(estado,stamp),/turno abierto/);
});
