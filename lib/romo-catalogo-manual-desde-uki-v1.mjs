import {vistaEdicionesRomoQA} from './romo-carta-ediciones-seguras-qa.mjs';
import {RUTA_CATALOGO_ROMO_EN_UKI} from './romo-bandeja-uki-precios.mjs';
import {ROMO_FIREBASE_PROJECT} from './romo-firestore-rest.mjs';
const STORE='romo:serena',KIND=new Set(['classic','premium','monthly','pizza','dish','topping','extra']);
const SHA=/^[a-f0-9]{64}$/;
const fail=(status,message)=>Object.assign(new Error(message),{status});
const obj=v=>v&&typeof v==='object'&&!Array.isArray(v);
const text=(s,max)=>typeof s==='string'&&s.length<=max;
const skuSeguro=k=>typeof k==='string'&&/^[a-zA-Z0-9:_-]{1,100}$/.test(k);
const campos=(objeto,keys)=>obj(objeto)&&keys.length===Object.keys(objeto).length&&keys.every(k=>Object.hasOwn(objeto,k));
const numero=(v,min,max)=>Number.isSafeInteger(v)&&v>=min&&v<=max;
const modo=m=>({'Retiro':'retiro','Delivery':'delivery','Consumo en local':'consumo-local'})[m];
const propio=d=>structuredClone(d);

export function proyectarCatalogoManualRomo({base,revision}={}){
 if(revision?.store_id!==STORE||revision.habilitado!==true||!numero(revision.revision,1,1e9))
  throw fail(503,'La carta de Romo no tiene una versión vigente confirmada.');
 const vista=vistaEdicionesRomoQA(base,revision);
 const cap=new Set(vista.archivedCategories),retirados=new Set(vista.archivedProducts),vistos=new Set();
 const items=[];
 for(const p of [...vista.products,...vista.publishedPromotions]){
  if(p.available!==true||retirados.has(p.sku)||cap.has(p.categoriaSlug)||p.sku==='dish:sushi-burger-promo'||!KIND.has(p.kind))continue;
  if(!skuSeguro(p.sku)||vistos.has(p.sku)||!text(p.name,100)||!p.name.trim()||!numero(p.price,1,1000000))
   throw fail(503,'No se pudo comprobar una referencia de la carta de Romo.');
  vistos.add(p.sku);
  const c=p.config||p;
  const pagos=(Array.isArray(c.payments)?c.payments:[]).filter(x=>typeof x==='string');
  const modos=(Array.isArray(c.modes)?c.modes:[]).filter(x=>typeof x==='string');
  // Offers restricted to a means of payment go through the dedicated carta.
  // The manual form does not commit a tender; it must not grant those offers.
  if(pagos.length)continue;
  const detalle=Object.fromEntries(['promoType','rollCount','piecesPerRoll','size']
   .filter(k=>typeof c[k]==='string'||Number.isSafeInteger(c[k])).map(k=>[k,c[k]]));
  items.push({sku:p.sku,kind:p.kind,name:p.name,price:p.price,available:true,modos,config:detalle});
 }
 if(!items.length||items.length>150)throw fail(503,'No hay productos disponibles para tomar este pedido.');
 return {ok:true,storeId:STORE,branch:'serena',revision:vista.revision,baseSha256:vista.baseSha256,items};
}
export function validarSeleccionManualRomo(s){
 if(!campos(s,['revision','baseSha256','items'])||!numero(s.revision,1,1e9)||!SHA.test(s.baseSha256||'')||
    !Array.isArray(s.items)||s.items.length<1||s.items.length>20||s.items.some(x=>
     !campos(x,['sku','cantidad','nota'])||!skuSeguro(x.sku)||!numero(x.cantidad,1,100)||!text(x.nota,160)||/[\r\n\x00-\x1f]/.test(x.nota)))
  throw fail(400,'Revisa los productos seleccionados en la carta de Romo.');
 return propio(s);
}
export function confirmarSeleccionManualRomo(catalogo,seleccion,modalidad){
 if(catalogo.revision!==seleccion.revision||catalogo.baseSha256!==seleccion.baseSha256)
  throw fail(409,'Cambió la carta de Romo. Actualiza los precios y vuelve a seleccionar los productos.');
 const porSku=new Map(catalogo.items.map(p=>[p.sku,p]));
 const productos=seleccion.items.map(it=>{
  const p=porSku.get(it.sku);
  if(!p||p.modos.length&&!p.modos.includes(modo(modalidad)))
   throw fail(409,'Un producto ya no está disponible para esta modalidad. Revisa la carta de Romo.');
  return {sku:p.sku,clienteDetalle:it.nota.trim(),nombre:p.name,cantidad:it.cantidad,precioUnit:p.price};
 });
 const subtotal=productos.reduce((t,p)=>t+p.precioUnit*p.cantidad,0);
 const detalle=productos.map(p=>p.cantidad+' × '+p.nombre+(p.clienteDetalle?' · '+p.clienteDetalle:'')).join('\n');
 if(!numero(subtotal,1,3000000)||detalle.length>1500)throw fail(400,'Reduce la cantidad de productos o las indicaciones de la comanda.');
 return {productos,subtotal,detalle};
}
export function crearCatalogoManualRomo({db,leerBase}={}){
 if(db?.projectId!==ROMO_FIREBASE_PROJECT||typeof leerBase!=='function')throw fail(503,'No se pudo confirmar la carta de Romo.');
 const documento=db.doc(RUTA_CATALOGO_ROMO_EN_UKI);
 return {
  async listar(){
   const [base,snap]=await Promise.all([leerBase(),documento.get()]);
   return proyectarCatalogoManualRomo({base,revision:snap.exists?snap.data():null});
  },
  preparar:leerBase,
  async confirmar(tx,base,seleccion,modalidad){
   const snap=await tx.get(documento);
   return confirmarSeleccionManualRomo(proyectarCatalogoManualRomo({base,revision:snap.exists?snap.data():null}),seleccion,modalidad);
  }
 };
}
