const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..'),main=fs.existsSync(path.join(root,'firebase/uki-sushi-local.html'));
const src=fs.readFileSync(path.join(root,main?'firebase/uki-sushi-local.html':'public/romo-panel-qa/index.html'),'utf8');
function slice(a,b){const i=src.indexOf(a),j=src.indexOf(b,i);assert.ok(i>=0&&j>i);return src.slice(i,j)}
if(main){
 const rem=fs.readFileSync(path.join(root,'firebase/uki-carta-remotas-panel.js'),'utf8');
 const p={suc:'Uki La Serena',marcaCarta:'romo',id:12,pagado:false,estado:'Pendiente',modalidad:'Delivery',envio:2000,subtotal:10000,total:12000,propina:0,productos:[{cantidad:1,nombre:'Handroll',precioUnit:10000,detalle:'Pollo'}],regaloPilotoV1:{version:1,estado:'confirmado',tipo:'2-korokes',descuento:0,regalo:{precio:0,variante:null}}};
 const cocina=require(path.join(root,'firebase/uki-regalos-cocina-v1.js'));
 test('Romo pertenece a la misma sucursal de caja, pero su cuenta conserva su marca, delivery y regalo',()=>{
  const S={suc:'Uki La Serena'};
  const code=slice('function ukiDetalleCuentaTexto(p){','function ukiDetalleCuentaVista(p){');
  const f=new Function('S','window','ukiMarcaPedidoRomo','ukiDescuentoRegaloGuardado','ukiMontoProductosOtroLocal','ukiMontoEnvioOtroLocal','ukiCodigosDocumentoLineas','fmt',code+'\nreturn ukiDetalleCuentaTexto;')(
   S,{UkiRegalosCocinaV1:cocina},x=>S.suc==='Uki La Serena'&&x.marcaCarta==='romo',()=>0,()=>0,()=>0,()=>['Pedido 12'],n=>'$'+n);
  const txt=f(p);
  assert.match(txt,/ROMO’S SUSHI · DETALLE DE CUENTA/);assert.match(txt,/Romo’s Sushi La Serena/);
  assert.match(txt,/2 korokes gratis · \$0/);assert.match(txt,/TOTAL: \$12000/);assert.doesNotMatch(txt,/SALDO POR PAGAR EN UKI/);
  assert.match(f({...p,marcaCarta:'uki'}),/UKI SUSHI · DETALLE DE CUENTA/);
  assert.equal(f({...p,suc:'Uki Regimiento Arica'}),'');
 });
 test('La comanda compartida lleva marca y premio confirmado sin importes; no se duplica el pedido',()=>{
  const code=slice('function ukiTextoComandaCocina(p){','async function ukiCopiarComandaCocina(id){');
  const f=new Function('extraerMensajeCartaUki','ukiModalidadComanda','ukiCambioComandaCocina','ukiMarcaPedidoRomo','ukiCodigosDocumentoLineas','ukiComandaHoras','fechaTxt','window','ukiRetiroSalsasComanda',code+'\nreturn ukiTextoComandaCocina;')(
   ()=>({lineasCocina:[],items:[]}),x=>x.modalidad.toUpperCase(),()=>null,x=>x.marcaCarta==='romo',()=>['Pedido del panel: #12'],()=>[],()=>'',{UkiRegalosCocinaV1:cocina},()=> '');
  const txt=f(p);
  assert.match(txt,/ROMO’S SUSHI/);assert.match(txt,/MODALIDAD: DELIVERY/);assert.match(txt,/🎁 REGALO · 2 korokes gratis/);assert.doesNotMatch(txt,/\$|12000/);
  assert.doesNotMatch(f({...p,regaloPilotoV1:undefined}),/🎁 REGALO/);
 });
 test('El acceso al detalle Romo anterior sólo imprime el folio obtenido de la consulta existente',()=>{
  assert.match(rem,/if\(!data.cancelado\)acciones.append\(btn\('🖨️ Imprimir comanda',\(\)=>ukiRomoImprimirAltaConfirmada\(data.id,data.folio,ukiRomoSesionSerena\)\)\)/);
  assert.match(rem,/const data=await ukiRomoPedirCajaSerena\('romo-gestion',id\)/);
 });
}else{
 test('El acceso de consulta Romo anterior ofrece impresión sin guardar, sólo para comanda válida',()=>{
  const code=slice('function ukiRomoImprimirComandaBotonQA(p){','function ukiDetalleCuentaTexto(p){');
  const f=new Function('ukiTextoComandaCocina',code+'\nreturn ukiRomoImprimirComandaBotonQA;')(p=>p.texto||'');
  assert.match(f({id:22,estado:'Pendiente',texto:'2 × roll'}),/ukiImprimirComandaCocina\(22\)/);
  assert.equal(f({id:22,estado:'Cancelado',texto:'2 × roll'}),'');
  assert.equal(f({id:22,esPremio:true,texto:'2 × roll'}),'');
  assert.equal(f({id:22,estado:'Pendiente'}),'');
  assert.match(src,/ukiRomoImprimirComandaBotonQA\(p\)\+ukiTiempoPedidoUI\(p\)/);
 });
}
