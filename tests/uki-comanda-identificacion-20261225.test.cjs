'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const html=fs.readFileSync(require.resolve('../firebase/uki-sushi-local.html'),'utf8');
const remotas=fs.readFileSync(require.resolve('../firebase/uki-carta-remotas-panel.js'),'utf8');
const bloque=(a,b)=>html.slice(html.indexOf(a),html.indexOf(b,html.indexOf(a)));
const ctx={S:{suc:'Uki La Serena'},ukiReferenciaCorta:p=>'Turno #'+String(p.numeroTurno).padStart(2,'0'),ukiMpEsperaAceptacion:()=>false,ukiNav24Meta:()=>null,ukiMarcaPedidoRomo:p=>p.marcaCarta==='romo',ukiComandaHoras:()=>[],fechaTxt:()=>'',ukiRetiroSalsasComanda:()=>'',ukiNormalizarModalidadCarta:v=>v||'',window:{},ukiCambioComandaCocina:()=>null};
vm.createContext(ctx);vm.runInContext(bloque('function ukiFormatoPase(','function ukiDetalleCuentaTexto('),ctx);
vm.runInContext(bloque('/* Native panel candidate.','</script>'),ctx);
ctx.window.UkiNav24Operacion=ctx.UkiNav24Operacion;
vm.runInContext(bloque('function ukiNav24Meta(p)','function ukiNav24ResumenCobros'),ctx);
vm.runInContext(bloque('function ukiCodigoPanel(','function ukiFolioBorrador(')+bloque('function ukiTelefonoNormalizado(','function ukiTextoBusqueda(')+bloque('function extraerMensajeCartaUki(','function leerTextoD(')+bloque('function ukiComandaLineasClaras(','async function ukiCopiarComandaCocina(')+bloque('function ukiModalidadComanda(','// La comanda es una proyección'),ctx);
const romo=remotas.slice(remotas.indexOf('function ukiRomoComandaClaraHistorica('),remotas.indexOf('async function ukiRomoImprimirAltaConfirmada('));vm.runInContext(romo,ctx);
const base={id:521,numeroTurno:14,suc:'Uki La Serena',cliente:'Cliente de prueba',telefono:'+56912345678',modalidad:'Retiro',productos:[{cantidad:2,nombre:'Handroll',detalle:'Pollo / Palta / Panko\nSIN QUESO CREMA'}]};
test('códigos de carta, WhatsApp, ID persistente y secuencia son distintos e iguales en documentos; no se altera el pedido',()=>{
 for(const suc of ['Uki La Serena','Uki Regimiento Arica']){
  const p={...base,suc,codigoCarta:'MP-PRUEBA-123',marcaCarta:'romo'};
  const before=JSON.stringify(p),txt=ctx.ukiTextoComandaCocina(p);
  assert.match(txt,/Identificar pedido: CARTA #MP-PRUEBA-123/);
  assert.match(txt,/WhatsApp \(últimos 4\): 5678/);
  assert.match(txt,new RegExp('Código del panel: '+(suc.includes('Regimiento')?'RA':'LS')+'-000521'));
  assert.match(txt,/Secuencia de caja: #14/);
  assert.doesNotMatch(txt,/56912345678/);
  assert.equal(before,JSON.stringify(p));
 }
 const manual=ctx.ukiTextoComandaCocina(base);
 assert.match(manual,/Identificar pedido: WHATSAPP 5678/);
 assert.match(manual,/2 × Handroll/);assert.match(manual,/SIN QUESO CREMA/);
 assert.match(ctx.ukiTextoComandaCocina({...base,telefono:'',codigoCliente:'',cliente:'Mesa'}),/Identificar pedido: PEDIDO #14/);
});
test('cartas conservan todos los armados, cantidades, adicionales y notas; los precios quedan fuera de cocina',()=>{
 const msg='N.º de pedido: 973\nCliente: Prueba\nWhatsApp: +56912345678\n*COCINA*\n*− 2 × Promo 48 piezas*\nPiezas: 96 (48 por promo)\n2 × Roll 1: Pollo / Palta / Panko\n2 × Roll 2: Kanikama / Cebollín / Tempura\nSIN QUESO CREMA\n*− 3 × Korokes*\nObservación: sin salsa\nImporte línea: $3000\n*− 1 × Gohan*\nSalmón, sin cebollín\n*ENTREGA*\nRetiro\n*PAGO*\nTotal productos: $30000';
 const parsed=ctx.extraerMensajeCartaUki(msg);
 const p={...base,codigoCarta:'973',textoOriginal:msg,productos:parsed.items.map(i=>({nombre:i.nombre,cantidad:i.cant,precioUnit:i.precio,detalle:i.det}))};
 const txt=ctx.ukiTextoComandaCocina(p);
 assert.match(txt,/2 × Promo 48 piezas\n  Piezas: 96 \(48 por promo\)/);
 assert.match(txt,/2 × Roll 1:\n    Pollo \/ Palta \/ Panko/);
 assert.match(txt,/2 × Roll 2:\n    Kanikama \/ Cebollín \/ Tempura/);
 assert.match(txt,/SIN QUESO CREMA\n\n3 × Korokes/);
 assert.match(txt,/Observación: sin salsa\n\n1 × Gohan/);
 assert.match(txt,/Salmón, sin cebollín/);assert.doesNotMatch(txt,/\$|Importe línea/);
 assert.ok(txt.includes('#973'));
 const remoto=ctx.ukiRomoComandaClaraHistorica({folio:7,codigo:'ROMO-123',telefono:base.telefono,modalidad:'Retiro'},parsed.lineasCocina.join('\n'));
 assert.match(remoto,/CARTA #ROMO-123/);assert.match(remoto,/Folio Romo \(registro separado\): #7/);assert.match(remoto,/2 × Roll 1:/);
});

test('una condición explícita queda en el roll correcto; una instrucción sin número no se atribuye por proximidad',()=>{
 const lineas=ctx.ukiComandaLineasClaras([
  '*− 1 × Promo 48 piezas*','Piezas: 48',
  'Roll 1: Pollo · Palta · Envoltura de Panko',
  'Roll 2: Kanikama / Cebollín / Tempura / Sin nori',
  'Roll 3: Camarón · Palta · Panko · Sin queso crema',
  'Roll 4: Pollo / Pepino / Tempura',
  'SIN QUESO CREMA',
  '*− 1 × Gohan de pollo*','Sin cebollín'
 ]);
 const comanda=lineas.join('\n');
 assert.match(comanda,/Roll 2:\n    Kanikama \/ Cebollín \/ Tempura\n    ! ROLL 2: SIN NORI\n  Roll 3:/);
 assert.match(comanda,/Roll 3:\n    Camarón \/ Palta \/ Panko\n    ! ROLL 3: SIN QUESO CREMA\n  Roll 4:/);
 assert.match(comanda,/Roll 4:\n    Pollo \/ Pepino \/ Tempura\n  ! CONFIRMAR A QUÉ ROLL CORRESPONDE: SIN QUESO CREMA/);
 assert.doesNotMatch(comanda,/ROLL 4: SIN QUESO/);
 assert.match(comanda,/1 × Gohan de pollo\n  ! SIN CEBOLLÍN/);
 assert.match(ctx.ukiComandaLineasClaras(['− 1 × Promo 48 piezas','Sin queso crema','Roll 1: pollo']).join('\n'),/CONFIRMAR A QUÉ ROLL CORRESPONDE/);
});
test('impresión de cocina: nombre local y modalidad antes del identificador, papel correcto y estilo de restricción',()=>{
 const elements=new Map(),frames=[];
 const document={getElementById:id=>elements.get(id),createElement:tag=>({tag,dataset:{},setAttribute(){},replaceChildren(...parts){this.parts=parts;}}),body:{appendChild:el=>elements.set(el.id,el)}};
 const S={suc:'Uki Regimiento Arica'};
 const ventana={print(){const el=elements.get('ukiReciboImpresion');frames.push({papel:el.dataset.papel,formato:el.dataset.formato,parts:el.parts.map(p=>[p.className,p.textContent])});}};
 const print=vm.runInNewContext(bloque('function ukiImprimirDocumentoPedido(','function ukiImprimirComandaCocina(')+'\nukiImprimirDocumentoPedido',{document,S,window:ventana});
 const txt='LOCAL: Uki Regimiento Arica\nMODALIDAD: DELIVERY\nIdentificar pedido: CARTA #973\nCódigo del panel: RA-000521\nSecuencia de caja: #14\n────────────────\n1 × Promo 48 piezas\n  Roll 3:\n    Camarón / Palta / Panko\n    ! ROLL 3: SIN QUESO CREMA';
 print('COMANDA DE COCINA',txt);S.suc='Uki La Serena';print('COMANDA DE COCINA',txt.replace('Uki Regimiento Arica','Uki La Serena'));print('CUENTA DEL CLIENTE',txt);
 assert.deepEqual(frames.map(f=>f.papel),['58','80','80']);
 assert.deepEqual(frames[0].parts.slice(0,3),[['uki-comanda-local','Uki Regimiento Arica'],['uki-comanda-modalidad','DELIVERY'],['uki-comanda-referencia','CARTA #973']]);
 assert.ok(frames[0].parts.some(([cl,t])=>cl==='uki-comanda-modificacion'&&t==='ROLL 3: SIN QUESO CREMA'));
 assert.equal(frames[2].formato,'normal');
 assert.doesNotMatch(html.match(/\.uki-comanda-modificacion\{[^}]+\}/)[0],/border|padding/);
 assert.match(html,/\[data-formato="cocina"\]\[data-papel="80"\]\{max-width:70mm\}/);
});

test('el acceso de un pedido guardado por cobrar usa la misma impresión que Guardar e imprimir, detalle y cocina automática',()=>{
 const impresiones=[],avisos=[];
 const S={suc:'Uki La Serena',vista:'pedidos',pedidos:[]};
 const c={S,ukiMpIngresoEnVerificacion:p=>p.mpIngresoPendienteV1===true,ukiMpEsperaAceptacion:p=>p.mpAceptacionPendienteV1===true,ukiRegaloCuentaBloqueaV1:()=>false,
  ukiTextoComandaCocina:ctx.ukiTextoComandaCocina,ukiCodigoPanel:ctx.ukiCodigoPanel,
  ukiImprimirDocumentoPedido:(titulo,texto)=>impresiones.push([titulo,texto]),aviso:msg=>avisos.push(msg),
  ukiMostrarImpresionNueva:(s,r,imprimir)=>imprimir()};
 vm.createContext(c);
 vm.runInContext(bloque('function ukiImprimirComandaAcceso(','function ukiDocumentosPedidoUI(')+bloque('function ukiImprimirComandaCocina(','function ukiCopiarCuenta(')+bloque('function ukiImprimirNuevoConfirmado(','async function ndGuardar('),c);
 for(const suc of ['Uki La Serena','Uki Regimiento Arica']){
  S.suc=suc;
  const p={...base,suc,estado:'Pendiente',pagado:false};S.pedidos=[p];const original=JSON.stringify(p);
  assert.match(c.ukiImprimirComandaAcceso(p),/ukiImprimirComandaCocina\(521\)/);
  c.ukiImprimirNuevoConfirmado(p);c.ukiImprimirComandaCocina(p.id);
  assert.deepEqual(impresiones.at(-1),impresiones.at(-2));assert.equal(JSON.stringify(p),original);
  assert.equal(c.ukiImprimirComandaAcceso({...p,mpAceptacionPendienteV1:true}),'');
  assert.equal(c.ukiImprimirComandaAcceso({...p,mpIngresoPendienteV1:true}),'');
  assert.equal(c.ukiImprimirComandaAcceso({...p,estado:'Cancelado'}),'');
 }
 assert.match(html,/boton\('ukiImprimirComandaCocina','Imprimir','comanda de cocina'\)/);
 assert.match(html,/comanda:ukiTextoComandaCocina/);
 assert.match(html,/imprimir:ukiImprimirDocumentoPedido/);
 assert.match(html,/ukiMpTimbreResumen\(p\)\+ukiTimbreResumenPedido\(p\)\+ukiImprimirComandaAcceso\(p\)/);
 assert.equal(avisos.length,0);
});

test('Una reserva se imprime con la fecha elegida, sin fecha histórica fija',()=>{
 const p={...base,reservaRecepcionV1:{fecha:'2027-01-02',hora:'19:30',forma:'full'}};
 assert.match(ctx.ukiTextoComandaCocina(p),/PEDIDO RESERVADO · 02\/01\/2027 · 19:30/);
 assert.doesNotMatch(ctx.ukiTextoComandaCocina(p),/24 DIC/);
});
