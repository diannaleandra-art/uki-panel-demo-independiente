import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'fs';
import vm from 'vm';
const panel=readFileSync(new URL('../firebase/uki-sushi-local.html',import.meta.url),'utf8');
const fixtures=JSON.parse(readFileSync(new URL('./fixtures-nav24.json',import.meta.url),'utf8'));
function block(start,end){let i=panel.indexOf(start),j=panel.indexOf(end,i+start.length);assert(i>=0&&j>i);return panel.slice(i,j);}
const save=panel.match(/p\.productos=D\.items\.filter\(x=>x\.nombre\)\.map\(x=>\(\{nombre:x\.nombre,cantidad:x\.cant,precioUnit:x\.precio,detalle:x\.det,\.\.\.ukiDatosCatalogoItem\(x\)\}\)\);/);assert(save);
for(const {brand,suc,p,message} of fixtures){
 test(suc+' '+brand+' '+p.name+' edición directa y aviso cocina sin repetir pedido',()=>{
 const ctx={ahora:()=> '2026-12-22T15:00:00Z',S:{suc,pedidos:[],ajustesHistoricos:[]},D:null,window:{},modoNuevo:'',ukiBaseRectificacionEdicion:null,fmt:n=>'$'+n,ukiNormalizarModalidadCarta:()=> 'Retiro',ukiMontoEnvioOtroLocal:()=>0,ukiRegaloCuentaBloqueaV1:()=>false,ukiDatosCatalogoItem:()=>({}),ukiMarcaPedidoRomo:p=>p.marcaCarta==='romo',ukiRecuperarTimbreEdicionQA(){},ukiFirmaOtrosCambiosRectificacion:()=>'',ir(){},aviso(){},render(){},$:()=>null,ukiConfirmarProductoAgregado(){},ukiCodigosDocumentoLineas:()=>[],ukiComandaHoras:()=>[],fechaTxt:()=>'',ukiRetiroSalsasComanda:()=>''};
 vm.createContext(ctx);vm.runInContext(block('function ukiFormatoPase(','function ukiDetalleCuentaTexto('),ctx);const acceptance=panel.match(/function ukiMpEsperaAceptacion\(p\)\{[^\n]+\}/)?.[0];assert.ok(acceptance);vm.runInContext('const ukiMpAceptandoAhora=new Set();const ukiMpOperacionClave=p=>p.suc+\':\'+p.id;'+acceptance,ctx);if(panel.includes('function ukiNav24Meta(p)')){vm.runInContext(block('/* Native panel candidate.','</script>'),ctx);ctx.window.UkiNav24Operacion=ctx.UkiNav24Operacion;vm.runInContext(block('function ukiNav24Meta(p)','function ukiNav24ResumenCobros'),ctx);}vm.runInContext(block('function extraerMensajeCartaUki(t){','function leerTextoD()')+block('function editarPedido(id){','function reanalizar()')+block('const UKI_NAV24_EDITOR=','async function ukiEditarPromoNav24EnPedido')+block('function ukiModalidadComanda(p){','async function ukiCopiarComandaCocina')+'\nthis.saveProducts=p=>{'+save[0]+'};',ctx);
 const mixed=message.replace('\n\n*ENTREGA*','\n*− 1 × Bebida de prueba*\nSin hielo\n\n*ENTREGA*');
 const parsed=ctx.extraerMensajeCartaUki(mixed);
 const order={id:999,suc,estado:'Pendiente',pagado:false,modalidad:'Retiro',medio:'Transferencia',subtotal:p.price*2,total:p.price*2,cliente:'Prueba aislada',marcaCarta:brand,textoOriginal:mixed,cartaSolicitudRemotaId:'pedido-ensayo-999',productos:parsed.items.map(i=>({nombre:i.nombre,cantidad:i.cant,precioUnit:i.precio,detalle:i.det}))};
 ctx.S.pedidos.push(order);ctx.editarPedido(999);
 const original=ctx.D.items[0],sections=ctx.ukiNav24Secciones(ctx.D,0),opts=ctx.ukiNav24Opciones(brand,brand==='uki'?[]:{});
 assert.equal(sections.length,1);assert.equal(sections[0].rolls.length,p.recipe.length);
 const values=structuredClone(sections.map(s=>s.rolls));values[0][0].protein='Salmón';
 const updated=ctx.ukiNav24AplicarEdicion(ctx.D,0,sections,values,opts);
 assert.equal(updated.precio,original.precio+opts.protein.find(([n])=>n==='Salmón')[1]*2);
 assert(updated.det.includes('Bebida de prueba'));assert(updated.det.includes('Sin hielo'));assert.equal(updated.det.match(/PROMO EDITADA/g)?.length,1);
 ctx.D.items[0]=updated;ctx.saveProducts(order);assert.equal(order.id,999);assert.equal(order.pagado,false);assert.equal(order.cartaSolicitudRemotaId,'pedido-ensayo-999');
 const cocina=ctx.ukiTextoComandaCocina(order);assert(cocina.includes('PROMO EDITADA'));assert(cocina.includes(p.name+' · '+p.size+' piezas'));assert(cocina.includes('Piezas: '+p.size*2));assert(cocina.includes('Korokes: '+p.korokes*2));assert(cocina.includes('Salmón'));assert(cocina.includes('Bebida de prueba'));
 const sec2=ctx.ukiNav24Secciones(ctx.D,0);assert.equal(sec2.length,1);const restore=structuredClone(sec2.map(s=>s.rolls));restore[0][0]={...restore[0][0],...p.recipe[0]};const back=ctx.ukiNav24AplicarEdicion(ctx.D,0,sec2,restore,opts);assert(!back.det.includes('PROMO EDITADA'));assert.equal(back.precio,original.precio);
 });
}
