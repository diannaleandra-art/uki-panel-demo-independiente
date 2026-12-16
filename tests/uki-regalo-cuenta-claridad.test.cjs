const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const html=fs.readFileSync(path.join(__dirname,'../firebase/uki-sushi-local.html'),'utf8');
const a=html.indexOf('function ukiRegaloCuentaResultadoV1(p){'),b=html.indexOf('async function ukiRespaldarRegaloCuentaV1(p){',a);
assert.ok(a>=0&&b>a);
function setup({enabled=true,busy=false,doubt=false,benefit=null}={}){
 const ctx={window:{UkiRegalosCocinaV1:{confirmado:p=>p?.estado==='Cancelado'||p?.esPremio?null:benefit}},fmt:n=>'$'+n.toLocaleString('es-CL'),esc:String,
  ukiPisoPedidoRegaloV2:()=>({minimo:11001,min12:30001}),ukiRegaloCuentaBloqueaV1:()=>busy||doubt,ukiRegaloCuentaDudaV1:{has:()=>doubt},ukiRegaloCuentaEnCursoV1:busy,
  ukiRegaloCuentaDisponibleV1:p=>enabled&&p?.qrSolicitudes?.length&&p.modalidad==='Consumo en local'&&p.marcaCarta!=='romo'&&p?.estado==='Pendiente'&&!p.pagado&&!p.esPremio&&!p.regaloCuentaConfirmadaV1&&!p.regaloPilotoV1&&p.subtotal>11000};
 vm.createContext(ctx);vm.runInContext(html.slice(a,b),ctx);return p=>ctx.ukiRegaloCuentaUIV1(p);
}
const pending={id:123,suc:'Uki Regimiento Arica',estado:'Pendiente',pagado:false,subtotal:15600,total:15600,productos:[{nombre:'48 piezas'}]};
const qrPending={...pending,modalidad:'Consumo en local',qrSolicitudes:['8ad9c6b6-8aeb-457f-8d19-a5b6279bd5d6']};
test('solo la cuenta de carta QR puede solicitar un beneficio, no el pedido manual',()=>{
 assert.equal(setup()(pending),'');
 const view=setup()(qrPending);assert.match(view,/Beneficio sorpresa · por comprobar/);assert.match(view,/Solo participan los productos pedidos por el cliente desde la carta QR/);assert.doesNotMatch(view,/🎁/);assert.match(view,/Comprobar beneficio y confirmar total/);assert.match(view,/name="sinPago" type="checkbox" required/);
});
test('resultado confirmado identifica regalo exacto y no repite formulario',()=>{
 const view=setup({benefit:{nombre:'1 koroke sorpresa gratis',precio:0}})({...pending,regaloPilotoV1:{}});
 assert.match(view,/🎁 Regalo confirmado: 1 koroke sorpresa gratis · \$0/);assert.doesNotMatch(view,/<form/);
});
test('descuento confirmado identifica el monto sin inventar el porcentaje',()=>assert.match(setup({benefit:{descuento:950}})({...pending,regaloPilotoV1:{}}),/Descuento sorpresa confirmado · −\$950/));
test('confirmado sin suerte distingue del pedido aún sin comprobar',()=>assert.match(setup()({...pending,regaloCuentaConfirmadaV1:{}}),/Sin beneficio sorpresa · total confirmado/));
test('si existe beneficio no verificado, no se muestra resultado inventado',()=>assert.match(setup()({...pending,regaloPilotoV1:{}}),/no verificado/));
test('respaldo pendiente tiene prioridad sobre cualquier regalo',()=>{
 const view=setup({busy:true,benefit:{nombre:'1 koroke'}})(pending);assert.match(view,/no cobres/);assert.doesNotMatch(view,/🎁/);
 assert.match(setup({doubt:true})(pending),/Volver a comprobar respaldo/);
});
test('sin elegibilidad no agrega un panel innecesario, en todos los locales',()=>{
 for(const p of [{...pending,pagado:true},{...pending,estado:'Cancelado'},{...pending,subtotal:11000},{...pending,esPremio:true}])assert.equal(setup()(p),'');
 for(const suc of ['Uki Regimiento Arica','Uki La Serena']){
  assert.equal(setup()({...pending,suc}),'');
  assert.match(setup()({...qrPending,suc}),/por comprobar/);
 }
 assert.equal(setup()({...qrPending,suc:'Uki La Serena',marcaCarta:'romo'}),'');
 assert.equal(setup({enabled:false})(qrPending),'');
});
test('mesa QR sobre 30000 conserva relleno y otro beneficio; no pide clasificar productos manuales',()=>{
 const view=setup()({...qrPending,subtotal:31000});assert.match(view,/name="variante"/);assert.doesNotMatch(view,/name="sinPromos"/);assert.match(view,/name="otro"/);
});
test('bloque una sola vez, visible antes de documentos; conserva las reglas y el respaldo',()=>{
 const marker='${ukiRegaloCuentaUIV1(p)}';assert.equal(html.split(marker).length,2);assert.ok(html.includes(marker+'\n    ${ukiDocumentosPedidoUI(p)}'));
 assert.match(html,/const r=await ukiPedirRegaloCuentaV1\(body\)/);assert.match(html,/await ukiRespaldarRegaloCuentaV1\(p\)/);
});
const cuenta=require('../firebase/uki-regalos-cuenta-panel-v1.js');
const cocina=require('../firebase/uki-regalos-cocina-v1.js');
test('integración con módulos reales de regalo y elegibilidad, incluidas tres marcas/locales',()=>{
 const start=html.indexOf('function ukiPisoPedidoRegaloV2(p){');
 for(const [suc,marcaCarta] of [['Uki Regimiento Arica','uki'],['Uki La Serena','uki'],['Uki La Serena','romo']]){
  const p={...pending,suc,marcaCarta,estado:'Pendiente',pagado:false,modalidad:'Retiro',registradoEn:1};
  const ctx={S:{suc},ukiMarcaPedidoRomo:p=>p.marcaCarta==='romo',ukiRegalosCuentaDisponibleV1:true,ukiRegalosCuentaRomoDisponibleV1:true,esDelPeriodo:()=>true,ukiCierreConfirmadoPedido:()=>false,
   window:{UkiRegalosCocinaV1:cocina,UkiRegalosCuentaPanelV1:cuenta},fmt:n=>'$'+n.toLocaleString('es-CL'),esc:String,
   ukiRegaloCuentaBloqueaV1:()=>false};
  vm.createContext(ctx);vm.runInContext(html.slice(start,b),ctx);
  assert.equal(ctx.ukiRegaloCuentaUIV1(p),'');
  for(const modalidad of ['Retiro','Delivery','Consumo en local'])assert.equal(ctx.ukiRegaloCuentaUIV1({...p,modalidad}),'');
  const mesa={...p,modalidad:'Consumo en local',qrSolicitudes:qrPending.qrSolicitudes};
  if(marcaCarta==='romo')assert.equal(ctx.ukiRegaloCuentaUIV1(mesa),'');
  else assert.match(ctx.ukiRegaloCuentaUIV1(mesa),/por comprobar/);
  p.regaloCuentaConfirmadaV1={id:'test'};assert.match(ctx.ukiRegaloCuentaUIV1(p),/Sin beneficio sorpresa/);
  p.regaloPilotoV1={version:1,estado:'confirmado',tipo:'koroke-sorpresa',descuento:0,regalo:{precio:0}};
  assert.match(ctx.ukiRegaloCuentaUIV1(p),/1 koroke sorpresa gratis/);
  assert.equal(cocina.lineaCocina(p),'🎁 REGALO · 1 koroke sorpresa gratis');
  p.regaloPilotoV1={version:1,estado:'confirmado',tipo:'5-porciento',descuento:950,regalo:null};
  assert.match(ctx.ukiRegaloCuentaUIV1(p),/Descuento sorpresa confirmado/);
  p.regaloPilotoV1={version:1,estado:'confirmado',tipo:'12-piezas',descuento:0,regalo:{precio:0,variante:'pollo'}};
  assert.match(ctx.ukiRegaloCuentaUIV1(p),/12 piezas gratis · Pollo/);
  p.regaloPilotoV1={version:1,estado:'confirmado',tipo:'2-korokes',descuento:0,regalo:{precio:0}};
  assert.match(ctx.ukiRegaloCuentaUIV1(p),/2 korokes gratis/);
 }
});

test('Los mínimos originales permanecen y el piso avanzado se usa solo al solicitarlo',()=>{
 const p={...pending,subtotal:2500,total:2500,modalidad:'Retiro',registradoEn:1,productos:[{nombre:'Handroll',cantidad:1,precioUnit:2500}]};
 assert.equal(cuenta.admisible(p),false);assert.equal(cuenta.admisible(p,1000),true);
 assert.throws(()=>cuenta.solicitud(p,{sinPago:true,minimo:1000,min12:2000}),/Elige pollo/);
 const body=cuenta.solicitud(p,{sinPago:true,minimo:1000,min12:2000,variante:'pollo'});
 assert.equal(body.subtotal,2500);assert.equal(body.variante,'pollo');assert.equal(body.minimo,undefined);
 assert.equal(cuenta.cambios(p,body,{id:'caja:arica:123:1',subtotal:2500,envio:0,subtotalNeto:2500,beneficio:null},1000).total,2500);
});

test('Producto sorpresa de $0 aparece en cocina y cuenta sin cambiar total en los tres locales',()=>{
 const regalo={sku:'dish:papitas',nombre:'Papitas fritas',cantidad:2,precio:0};
 const b={version:1,estado:'confirmado',tipo:'producto-sorpresa',descuento:0,regalo};
 for(const [suc,marcaCarta,scope] of [['Uki Regimiento Arica','uki','arica'],['Uki La Serena','uki','serena'],['Uki La Serena','romo','romo']]){
  const p={...pending,suc,marcaCarta,modalidad:'Delivery',envio:1500,propina:500,total:17600,registradoEn:1,productos:[{nombre:'48 piezas',cantidad:1,precioUnit:15600}]};
  const body=cuenta.solicitud(p,{sinPago:true});
  const cambios=cuenta.cambios(p,body,{id:'caja:'+scope+':123:1',subtotal:15600,envio:1500,subtotalNeto:15600,beneficio:b});
  assert.equal(cambios.total,17600);assert.equal(cambios.subtotal,15600);
  const nuevo={...p,...cambios};
  assert.equal(cocina.lineaCocina(nuevo),'🎁 REGALO · 2 × Papitas fritas de regalo');
  assert.match(setup({benefit:cocina.confirmado(nuevo)})(nuevo),/2 × Papitas fritas de regalo · \$0/);
  assert.equal(cocina.confirmado({...nuevo,regaloPilotoV1:{...b,regalo:{...regalo,precio:100}}}),null);
 }
});

test('Imprimir antes de verificar y después de ganar regalo físico: misma comanda actualizada, sin otra venta',()=>{
 const start=html.indexOf('function ukiModalidadComanda(p){');
 const end=html.indexOf('async function ukiCopiarComandaCocina(id){',start);
 const impStart=html.indexOf('function ukiImprimirComandaCocina(id){');
 const impEnd=html.indexOf('function ukiCopiarCuenta(id){',impStart);
 for(const [suc,marcaCarta,scope] of [['Uki Regimiento Arica','uki','arica'],['Uki La Serena','uki','serena'],['Uki La Serena','romo','romo']]){
  for(const modalidad of ['Retiro','Delivery','Consumo en local']){
   const p={...pending,suc,marcaCarta,modalidad,envio:modalidad==='Delivery'?1500:0,registradoEn:1,productos:[{nombre:'48 piezas',cantidad:1,precioUnit:15600}]};
   p.total=p.subtotal+p.envio;
   const S={suc,pedidos:[p]},imprimidas=[],avisos=[];
   let bloqueado=false;
   const ctx={S,window:{UkiRegalosCocinaV1:cocina},extraerMensajeCartaUki:()=>({lineasCocina:[],items:[]}),ukiMarcaPedidoRomo:x=>x.marcaCarta==='romo',ukiCodigosDocumentoLineas:x=>['Pedido #'+x.id],ukiComandaHoras:()=>[],fechaTxt:()=>'',ukiRetiroSalsasComanda:()=>'',ukiRegaloCuentaBloqueaV1:()=>bloqueado,ukiImprimirDocumentoPedido:(_title,txt)=>imprimidas.push(txt),aviso:x=>avisos.push(x)};
   vm.createContext(ctx);vm.runInContext(html.slice(start,end)+'\n'+html.slice(impStart,impEnd),ctx);
   const original=JSON.stringify(p);ctx.ukiImprimirComandaCocina(p.id);assert.equal(JSON.stringify(p),original);
   assert.match(imprimidas[0],/Pedido #123/);assert.doesNotMatch(imprimidas[0],/REGALO|REEMPLAZA LA COMANDA ANTERIOR/);
   const body=cuenta.solicitud(p,{sinPago:true});
   const beneficio={version:1,estado:'confirmado',tipo:'producto-sorpresa',descuento:0,regalo:{sku:'dish:papitas',nombre:'Papitas fritas',cantidad:1,precio:0}};
   Object.assign(p,cuenta.cambios(p,body,{id:'caja:'+scope+':123:1',subtotal:15600,envio:p.envio,subtotalNeto:15600,beneficio}));
   bloqueado=true;ctx.ukiImprimirComandaCocina(p.id);assert.equal(imprimidas.length,1);assert.match(avisos.at(-1),/respaldo/);
   bloqueado=false;const confirmado=JSON.stringify(p);
   const ui=setup({benefit:cocina.confirmado(p)})(p);assert.match(ui,/reemplaza la comanda anterior/);assert.match(ui,/ukiImprimirComandaCocina\(123\)/);
   ctx.ukiImprimirComandaCocina(p.id);
   assert.match(imprimidas[1],/REEMPLAZA LA COMANDA ANTERIOR/);assert.match(imprimidas[1],/Pedido #123/);assert.match(imprimidas[1],/REGALO · 1 × Papitas fritas de regalo/);
   assert.doesNotMatch(imprimidas[1],/\$|15600/);assert.equal(S.pedidos.length,1);assert.equal(JSON.stringify(p),confirmado);assert.equal(p.pagado,false);assert.equal(p.total,15600+p.envio);
   S.suc='otro local';ctx.ukiImprimirComandaCocina(p.id);assert.equal(imprimidas.length,2);
   S.suc=suc;p.estado='Cancelado';ctx.ukiImprimirComandaCocina(p.id);assert.equal(imprimidas.length,2);
  }
 }
});

test('La acción con regalo no aparece por descuento, sin premio, premio no verificado o regalo de carta ya incluido',()=>{
 const confirmed={...pending,regaloCuentaConfirmadaV1:{id:'test'}};
 for(const benefit of [null,{descuento:950}])assert.doesNotMatch(setup({benefit})(confirmed),/Imprimir comanda con regalo/);
 assert.doesNotMatch(setup({benefit:{nombre:'2 korokes gratis'}})({...pending,regaloPilotoV1:{}}),/Imprimir comanda con regalo/);
 assert.doesNotMatch(setup({busy:true,benefit:{nombre:'2 korokes gratis'}})(confirmed),/Imprimir comanda con regalo/);
 assert.doesNotMatch(setup({benefit:{nombre:'2 korokes gratis'}})({...confirmed,estado:'Cancelado'}),/Imprimir comanda con regalo/);
});
