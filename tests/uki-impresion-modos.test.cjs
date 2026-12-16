const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..');
const main=fs.existsSync(path.join(root,'firebase/uki-sushi-local.html'));
const src=fs.readFileSync(path.join(root,main?'firebase/uki-sushi-local.html':'public/romo-panel-qa/index.html'),'utf8');
const slice=(start,end)=>{const a=src.indexOf(start),b=src.indexOf(end,a);assert.ok(a>=0&&b>a);return src.slice(a,b);};
const renderer=slice('function vNuevo(){','\n// Corrección histórica:');
const shared=main?slice('function ukiRomoManualSecciones(f){','function vNuevo(){')+slice('function ukiNuevoModosIngresoUI(f=null){','function ukiNuevoAccionesUI(f=null){'):'';
const modes=['whatsapp','manual','retiro'];
function renderMode(suc,modo,romoShared=false,romoUnica=false){
 const draft={fecha:'2026-12-16',cliente:'Prueba',telefono:'',modalidad:'Retiro',retiroRapido:modo==='retiro',items:[{nombre:'Handroll pollo',cant:1,precio:3800}],pagado:false,envio:0,texto:''};
 if(romoUnica)draft.marcaCarta='romo';
 const f={modo,borrador:draft,itemsManuales:draft.items,productosCarta:[],usarCarta:false,pago:{firmaCompleto:false},minutos:45,busy:false};
 const ctx={
  S:{suc,vista:'nuevo',pedidos:[]},D:draft,modoNuevo:modo,ROMO_SUCURSAL_QA:'Romo’s Sushi La Serena',
  window:{UkiRetiroRapido:{}},ukiSolicitudWhatsAppActiva:null,
  ukiRetiroModo:()=>modo==='retiro',ukiRomoFormularioUI:()=>null,
  ukiRomoManualActual:()=>romoShared?f:null,ukiRomoSubtotalManual:()=>3800,
  ukiRetiroRapidoUI:()=>'<section id="test-retiro">Retiro rápido</section>',
  ukiRetiroRapidoPagoUI:()=>'<section id="test-pago">Pago retiro</section>',
  ukiRetiroRapidoResumenUI:()=>'<section id="test-pago">Pago retiro</section>',
  ukiRomoRetiroPaso:()=>'<section id="test-retiro">Retiro rápido</section>',
  ukiNuevoPegarWhatsAppUI:()=>'<section id="test-wa">Texto del pedido</section>',
  ukiNuevoPanelCliente:s=>'<section id="test-cliente">'+s+'</section>',
  ukiNuevoPanelProductos:s=>'<section id="test-productos">'+s+'</section>',
  ukiSubtotalBorradorConRegalo:(_d,sub)=>sub,ukiMontoPropina:()=>0,
  ukiRomoPagoNormal:()=>true,ukiMarcaPedidoRomo:d=>suc==='Uki La Serena'&&d?.marcaCarta==='romo',
  ukiRevisionBancoBorradorValidaQA:()=>true,ukiTimbreObligatorioGuardar:()=>false,
  ukiPideRectificacionPago:()=>false,ukiCobroPendiente:()=>false, getCliente:()=>null,
  esc:String,fmt:String,Math,Number,String,Array,JSON,Object
 };
 // Ejecutar el renderizador real; sólo las otras secciones/consultas de
 // negocio son sustituidas por fragmentos inocuos. No existe red ni datos reales.
 const helpers=[...(renderer+shared).matchAll(/\b((?:uki|vInicio|getCliente|ventasValidas|nuevoDraft|fmt|esc|row)[A-Za-z0-9_]*)\s*\(/g)].map(m=>m[1]);
 for(const key of helpers)if(!(key in ctx)&&!['vNuevo','ukiRomoManualSecciones','ukiNuevoModosIngresoUI'].includes(key))ctx[key]=()=>'';
 const code=new Function(...Object.keys(ctx),shared+renderer+'\nreturn vNuevo();');
 return code(...Object.values(ctx));
}
const locations=main?[['Uki Regimiento Arica',false],['Uki La Serena',false],['Uki La Serena',true]]:[['Romo’s Sushi La Serena',false]];
for(const [suc,romo] of locations){
 for(const mode of modes)test((romo?'Romo en panel compartido':suc)+' · '+mode+' muestra exactamente un botón junto a Guardar',()=>{
  const html=renderMode(suc,mode,romo);
  assert.match(html,/Pegar WhatsApp/);assert.match(html,/Manual/);assert.match(html,/Retiro rápido/);
  assert.equal((html.match(/id="ukiGuardarImprimirCocina"/g)||[]).length,1);
  assert.match(html,/id="uki(?:Romo)?GuardarPedido"[^>]*onclick="ndGuardar\(\)"[\s\S]*id="ukiGuardarImprimirCocina"[^>]*onclick="ukiGuardarEImprimirNuevo\(\)"/);
  if(mode==='retiro')assert.match(html,/id="test-retiro"/);
  else assert.doesNotMatch(html,/id="test-retiro"/);
  if(mode==='whatsapp')assert.match(html,/Texto del pedido/);
 });
}

if(main)for(const mode of modes)test('Caja única La Serena · Romo marcado · '+mode+' usa el mismo formulario Uki',()=>{
 const html=renderMode('Uki La Serena',mode,false,true);
 assert.match(html,/ROMO · Registra y confirma el pago normalmente/);
 assert.match(html,/id="ukiGuardarPedido"/);
 assert.doesNotMatch(html,/id="ukiRomoGuardarPedido"/);
 assert.equal((html.match(/id="ukiGuardarImprimirCocina"/g)||[]).length,1);
});
