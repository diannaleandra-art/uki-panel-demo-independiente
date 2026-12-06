const test=require('node:test'),a=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const {CAMPO,SUCURSAL,vista,siguiente}=require('../firebase/uki-cocina-delivery.js');
const ctx={sucursal:SUCURSAL,periodo:p=>p.vigente!==false,esRomo:p=>p.romo===true,esTransferencia:p=>p.medio==='Transferencia'};
const pedido=x=>({id:31,suc:SUCURSAL,estado:'Pendiente',modalidad:'Delivery',productos:[{nombre:'Roll'}],medio:'Transferencia',...x});
let avanzar=(p,accion,extra)=>{const n=siguiente(p,accion,ctx,extra);a.ok(n);return {...p,[CAMPO]:n};};
test('Transferencia pendiente no llega ni a Cocina ni a Delivery',()=>{
 const p=pedido({pagado:false});a.equal(vista(p,ctx),null);a.equal(siguiente(p,'preparando',ctx),null);
 a.equal(vista({...p,pagado:true},ctx),'cocina');
});
test('Mismo folio pasa a cocina y después al delivery con asignación y ruta',()=>{
 const p=pedido({pagado:true});
 a.equal(siguiente(p,'listo',ctx),null);
 const cocina=avanzar(p,'preparando'),listo=avanzar(cocina,'listo');
 a.equal(vista(cocina,ctx),'cocina');a.equal(vista(listo,ctx),'delivery');
 a.equal(siguiente(listo,'en_camino',ctx),null);
 const asignado=avanzar(listo,'asignado',{repartidor:'  Ana '});
 const enCamino=avanzar(asignado,'en_camino');
 a.equal(enCamino.id,31);a.equal(enCamino[CAMPO].repartidor,'Ana');a.equal(enCamino[CAMPO].estado,'en_camino');
 a.equal(p[CAMPO],undefined);a.equal(enCamino.pagado,true);
});
test('Retiro y consumo no entran al delivery. Cambiar modalidad invalida la etapa anterior',()=>{
 for(const modalidad of ['Retiro','Consumo en local']){
  const p=avanzar(avanzar(pedido({pagado:true,modalidad}),'preparando'),'listo');
  a.equal(vista(p,ctx),'retiro');a.equal(siguiente(p,'asignado',ctx,{repartidor:'Ana'}),null);
  a.equal(vista({...p,modalidad:'Delivery'},ctx),'cocina');
 }
});
test('No mezcla otra sede, otros turnos, pedidos terminados o anulados',()=>{
 for(const cambios of [{suc:'Uki Regimiento Arica'},{vigente:false},{estado:'Cancelado'},{estado:'Entregado'},{esPremio:true}]){
  const p=pedido({pagado:true,...cambios});a.equal(vista(p,ctx),null);a.equal(siguiente(p,'preparando',ctx),null);
 }
});
test('Pagos al recibir no se marcan pagados ni generan otro pedido',()=>{
 const p=pedido({medio:'Efectivo',pagado:false,total:15000});
 const d=avanzar(avanzar(p,'preparando'),'listo');a.equal(vista(d,ctx),'delivery');
 a.equal(d.pagado,false);a.equal(d.total,15000);
});
test('La vista guardada no actúa sin sincronización y conserva la entrega del panel',async()=>{
 const p=pedido({cliente:'& <Cliente>',pagado:true}),root={UkiContextoSerena:{enabled:false},prompt:()=> 'Ana'};
 vm.runInNewContext(fs.readFileSync(require.resolve('../firebase/uki-cocina-delivery.js'),'utf8'),{window:root});
 let sync=false,save=0,finish=0;
 const mod=root.ukiCrearCocinaDelivery({sucursal:()=>SUCURSAL,pedidos:()=>[p],periodo:ctx.periodo,esRomo:ctx.esRomo,esTransferencia:ctx.esTransferencia,
  sincronizado:()=>sync,ocupado:()=>false,responsable:()=> 'Operador',render(){},aviso(){},guardar:async()=>{save++;return true;},entregar:async()=>{finish++;},
  comanda:()=>'<detalle>',referencia:()=> '#31',entrega:()=>({direccion:'<dirección>'}),compartir:()=>'',esc:v=>String(v).replaceAll('<','&lt;')});
 mod.abrir('cocina');a.match(mod.render(),/&lt;detalle>/);
 await mod.actuar(p.id,'preparando');a.equal(save,0);
 sync=true;
 await mod.actuar(p.id,'preparando');await mod.actuar(p.id,'listo');
 mod.abrir('delivery');a.match(mod.render(),/&lt;dirección>/);
 await mod.actuar(p.id,'asignado');await mod.actuar(p.id,'en_camino');await mod.actuar(p.id,'entregar');
 a.equal(save,4);a.equal(finish,1);
});

test('Regimiento tiene su carril, y La Serena opera Romo en la caja compartida',()=>{
 const reg='Uki Regimiento Arica';
 const p=pedido({pagado:true,suc:reg}),r=pedido({pagado:true,marcaCarta:'romo'});
 const regCtx={...ctx,sucursal:reg};
 a.equal(vista(p,regCtx),'cocina');
 a.equal(vista({...p,marcaCarta:'romo'},regCtx),null);
 a.equal(vista(r,ctx),'cocina');
 a.equal(vista(r,regCtx),null);
 a.equal(vista({...r,pagado:false},ctx),null);
 a.equal(vista(avanzar(avanzar(r,'preparando'),'listo'),ctx),'delivery');
});
test('Las pestañas y las acciones se mantienen en la sucursal elegida y Romo queda identificado',async()=>{
 const reg='Uki Regimiento Arica',root={UkiContextoSerena:{enabled:false}};
 vm.runInNewContext(fs.readFileSync(require.resolve('../firebase/uki-cocina-delivery.js'),'utf8'),{window:root});
 const p=pedido({pagado:true,suc:reg}),r=pedido({pagado:true,marcaCarta:'romo'});
 let sede=reg;
 const mod=root.ukiCrearCocinaDelivery({sucursal:()=>sede,pedidos:()=>[p,r],periodo:ctx.periodo,esRomo:ctx.esRomo,esTransferencia:ctx.esTransferencia,
  sincronizado:()=>true,ocupado:()=>false,responsable:()=> 'Operador',render(){},aviso(){},guardar:async()=>true,
  comanda:()=>'',referencia:()=> '#31',esc:String});
 mod.abrir('cocina');a.match(mod.render(),/Cocina · Uki Regimiento Arica/);a.doesNotMatch(mod.render(),/Romo’s Sushi/);
 await mod.actuar(31,'preparando');a.equal(p[CAMPO].estado,'preparando');a.equal(r[CAMPO],undefined);
 sede=SUCURSAL;mod.abrir('cocina');a.match(mod.render(),/Romo’s Sushi/);await mod.actuar(31,'preparando');
 a.equal(r[CAMPO].estado,'preparando');
});

test('Delivery de Romo toma la dirección y GPS sin confundirlos con el cobro',()=>{
 const html=fs.readFileSync(require.resolve('../firebase/uki-sushi-local.html'),'utf8');
 const body=html.slice(html.indexOf('function ukiRepartidorTextoBreve'),html.indexOf('function ukiRepartidorHabilitado'));
 const datos=vm.runInNewContext(body+';ukiRepartidorDatos',{URL,ukiMarcaPedidoRomo:p=>p.marcaCarta==='romo',ukiTelefonoNormalizado:x=>x});
 const msg='*ROMO’S SUSHI*\n🛵 Delivery: Balmaceda 1612\nReferencia: Portón negro\n📍 https://www.google.com/maps?q=-29.9,-71.2\n\nDelivery: $2.500';
 const r=datos({marcaCarta:'romo',textoOriginal:msg});
 a.equal(r.direccion,'Balmaceda 1612 · Portón negro');a.match(r.gps,/google\.com\/maps/);
 a.equal(datos({marcaCarta:'romo',textoOriginal:'Delivery: por confirmar con el local'}).direccion,'');
 a.equal(datos({textoOriginal:'🛵 Delivery: Balmaceda 1612'}).direccion,'');
});
