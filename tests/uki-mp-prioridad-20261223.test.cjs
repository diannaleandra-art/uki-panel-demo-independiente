'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const html=fs.readFileSync(path.join(__dirname,'../firebase/uki-sushi-local.html'),'utf8');
test('only accredited native Mercado Pago pending delivery is prioritized, with no writes',()=>{
 const fn=html.match(/const mpPagadoPorEntregar=p=>[^;]+;/)?.[0];assert.ok(fn);
 const acceptance=html.match(/function ukiMpEsperaAceptacion\(p\)\{[^\n]+\}/)?.[0];assert.ok(acceptance);
 const qualifies=new Function('ukiNav24Meta','window','ukiMpAceptandoAhora','ukiMpOperacionClave',acceptance+fn+'return mpPagadoPorEntregar;')(x=>x.scheduled,{},new Set(),p=>p.id);
 const rows=[{id:1,pagado:true,estado:'Entregado',mpReference:'a',mercadoPago:{reference:'a'}},{id:2,pagado:false,estado:'Pendiente'},{id:3,pagado:true,estado:'Pendiente',mpReference:'c',mercadoPago:{reference:'c'}},{id:4,pagado:true,estado:'Pendiente',mpReference:'d',mercadoPago:{reference:'d'},scheduled:true},{id:5,pagado:true,estado:'Pendiente',mpReference:'e'},{id:6,pagado:true,estado:'Pendiente',mpReference:'f',mercadoPago:{reference:'f'},mpAceptacionPendienteV1:true}];
 const before=JSON.stringify(rows);
 assert.deepEqual(rows.slice().sort((a,b)=>Number(qualifies(b))-Number(qualifies(a))).map(x=>x.id),[3,1,2,4,5,6]);
 assert.equal(JSON.stringify(rows),before);
 assert.match(html,/unificados\.sort\(\(a,b\)=>Number\(mpPagadoPorEntregar\(b\.p\)\)-Number\(mpPagadoPorEntregar\(a\.p\)\)\)/);
 assert.match(html,/Mercado Pago · pagado · por entregar/);
 assert.match(html,/Cobro registrado\. Acepta para enviar a cocina, sin cobrar otra vez/);
 assert.doesNotMatch(html,/Ver pedidos pagados pendientes/);
});
