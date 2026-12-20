import {createHash,createHmac} from 'node:crypto';
import {validarSolicitudRomo,confirmarCotizacionSolicitudRomoQA} from './romo-solicitudes-carta-qa.mjs';
import {cotizarSolicitudRomoServidorQA,configurarCotizadorRomoQA,verificarCotizadorRomoQA} from './romo-cotizacion-servidor-qa.mjs';
const ORIGEN='https://romos-sushi-serena.vercel.app',PANEL='https://romos-sushi-panel.vercel.app',STORE='romo:serena';
const RECEPTOR='https://uki-sushi-pedidos.vercel.app/api/carta-solicitudes-live?modo=entrada-romo';
const allowed=new Set([400,409,429]);
const fail=(status,msg)=>Object.assign(Error(msg),{status});
export const configuradaCajaUnica=env=>env.VERCEL_ENV==='production'&&env.ROMO_CAJA_UNICA_UKI==='true'&&
 /^\d{13}$/.test(env.ROMO_CAJA_UNICA_UKI_DESDE_MS||'');
export const cajaUnicaHabilitada=env=>configuradaCajaUnica(env)&&Date.now()>=Number(env.ROMO_CAJA_UNICA_UKI_DESDE_MS);
function origenComercial(env){
 const u=new URL(env.ROMO_PRIVATE_DATABASE_URL||'');
 const esperado=String(env.ROMO_PRIVATE_DATABASE_HOST||'').toLowerCase();
 if(!esperado||u.hostname!==esperado||!['postgres:','postgresql:'].includes(u.protocol)||
   u.pathname!=='/romos_sushi'||u.username!=='romos_app_service'||!u.password||u.hash)throw Error('Origen comercial no autorizado');
 for(const name of ['UKI_INVENTARIO_LIVE_DATABASE_URL','UKI_INVENTARIO_QA_DATABASE_URL','UKI_FIN_PRIVATE_DATABASE_URL','UKI_FIN_QA_DATABASE_URL']){
  let host;try{host=new URL(env[name]).hostname;}catch{}
  if(host===esperado)throw Error('Origen comercial no autorizado');
 }
 return u.toString();
}
export async function enviarAlReceptorUki(body,clave,{fetchFn=fetch,clock=Date.now}={}){
 if(typeof clave!=='string'||!/^[A-Za-z0-9_-]{40,160}$/.test(clave))throw Error('Falta la firma de recepción');
 const texto=JSON.stringify(body),t=String(clock());
 const firma=createHmac('sha256',clave).update('romo:serena:caja-uki:entrada:v1\n'+t+'\n'+texto).digest('hex');
 const r=await fetchFn(RECEPTOR,{method:'POST',body:texto,headers:{'Content-Type':'application/json','x-romo-caja-tiempo':t,'x-romo-caja-firma':firma},
  redirect:'error',cache:'no-store',signal:AbortSignal.timeout(9500)});
 const d=await r.json().catch(()=>null);
 if(!r.ok||d?.ok!==true||d.storeId!==STORE){
  if(allowed.has(r.status))throw fail(r.status,'Revisa el pedido de Romo antes de enviarlo de nuevo');
  throw Error('Uki no confirmó esta recepción');
 }
 return d;
}
// Las líneas y sus importes vienen del cotizador comercial, no del navegador.
export function detalleRegaloRomo(d,verificado,r){
 if(!r||r.version!==1||verificado.subtotalProductos<100||!Array.isArray(verificado.detalles)||
    verificado.detalles.length!==d.cotizacion.items.length||
    (r.variante!=null&&!['pollo','kanicama','vegetariano'].includes(r.variante)))return null;
 const lineas=verificado.detalles.map(x=>({total:x.totalLinea,promocionMes:typeof x.sku==='string'&&
    (x.sku.startsWith('monthly:')||x.sku==='dish:sushi-burger-promo')}));
 if(lineas.some((x,i)=>typeof verificado.detalles[i]?.sku!=='string'||!Number.isSafeInteger(x.total)||x.total<=0)||
    lineas.reduce((a,x)=>a+x.total,0)!==verificado.subtotalProductos)return null;
 const transferencia=['transferencia','edenred','junaeb'].includes(d.cotizacion.payment);
 if(transferencia&&r.pagoDiferido!==true)return null;
 return {variante:r.variante??null,pagoDiferido:transferencia,edenredSinTransferencia:false,
  solicitaBienvenida:r.solicitaBienvenida===true,lineas};
}
export async function atenderRomoCajaUnica(req,res,{env=process.env,conectar,cotizar=cotizarSolicitudRomoServidorQA,enviar=enviarAlReceptorUki,verificarCotizador=verificarCotizadorRomoQA}={}){
 res.setHeader('Cache-Control','private,no-store,max-age=0');
 res.setHeader('Vary','Origin');
 res.setHeader('X-Content-Type-Options','nosniff');
 const responder=(s,error)=>res.status(s).json({ok:false,storeId:STORE,error});
 if(req.headers?.origin!==ORIGEN||req.headers?.host!==new URL(PANEL).host)return responder(403,'Origen Romo no autorizado');
 res.setHeader('Access-Control-Allow-Origin',ORIGEN);
 res.setHeader('Access-Control-Allow-Methods','GET,POST,OPTIONS');
 res.setHeader('Access-Control-Allow-Headers','Content-Type');
 if(!cajaUnicaHabilitada(env))return responder(503,'Recepción única de Romo sin habilitar');
 if(req.method==='OPTIONS')return res.status(204).end();
 if(!['GET','POST'].includes(req.method))return responder(405,'Método no habilitado');
 try{
  const cotizador=configurarCotizadorRomoQA(env),salt=env.ROMO_SOLICITUDES_RATE_SALT;
  if(cotizador?.carta!==ORIGEN||cotizador.panel!==PANEL||typeof salt!=='string'||salt.length<24)throw Error('Configuración Romo incompleta');
  const uri=origenComercial(env);
  const db=conectar?conectar(uri):(await import('@neondatabase/serverless')).neon(uri,{fetchOptions:{signal:AbortSignal.timeout(5000)}});
  if(req.method==='GET'){
   const [filas,a,cotizadorListo]=await Promise.all([
    db.query('SELECT revision FROM public.romo_carta_ediciones_v1 WHERE store_id=$1 AND revision>=1 LIMIT 1',[STORE]),
    enviar({estadoRecepcion:true},env.ROMO_EN_UKI_CLAVE),
    verificarCotizador(env)
   ]);
   if(filas.length!==1||a.caja!=='uki:serena'||cotizadorListo!==true)throw Error('No se pudo verificar la caja o la carta');
   return res.status(200).json({ok:true,enabled:true,storeId:STORE,caja:'uki:serena',countsAsSale:false,regalos:a.regalos===true,minimo:Number.isInteger(a.minimo)&&a.minimo>=100&&a.minimo<=11001?a.minimo:11001,min12:Number.isInteger(a.min12)&&a.min12>=100&&a.min12<=30001?a.min12:30001});
  }
  if(!/^application\/json(?:;|$)/i.test(req.headers?.['content-type']||'')||
     JSON.stringify(req.body??null).length>170000)return responder(400,'Pedido no válido');
  if(req.body?.action==='sorpresa-carrito'){
   const {token,cotizacion,totalIndicado}=req.body;
   if(typeof token!=='string'||!/^[0-9a-f]{32}$/.test(token)||!Number.isSafeInteger(totalIndicado)||
      cotizacion?.mode!=='retiro'||cotizacion.deliveryFee!==0)return responder(400,'Carrito no válido');
   const v=await cotizar({db,body:{cotizacion,totalIndicado},env,soloCarrito:true});
   const lineas=v.detalles.map(x=>({total:x.totalLinea,promocionMes:x.sku.startsWith('monthly:')||x.sku==='dish:sushi-burger-promo'}));
   const ip=String(req.headers['x-forwarded-for']||req.socket?.remoteAddress||'').split(',')[0].trim().slice(0,100);
   const ipHash=createHash('sha256').update('romo:serena:carrito:'+salt+':'+ip).digest('hex');
   const r=await enviar({action:'sorpresa-carrito',token,lineas,ipHash},env.ROMO_EN_UKI_CLAVE);
   return res.status(200).json({ok:true,storeId:STORE,premio:r.premio??null});
  }
  const {recepcionCaja,regaloPiloto,sorteoCarrito,...pedido}=req.body??{};
  if(recepcionCaja!=='uki:serena')return responder(409,'La caja de Romo cambió. Actualiza la carta antes de enviar. Si ya enviaste el pedido, confirma por WhatsApp y no lo repitas.');
  const d=validarSolicitudRomo(pedido);
  const verificado=await cotizar({db,body:pedido,env});
  confirmarCotizacionSolicitudRomoQA(d,verificado);
  const ip=String(req.headers['x-forwarded-for']||req.socket?.remoteAddress||'').split(',')[0].trim().slice(0,100);
  const ipHash=createHash('sha256').update('romo:serena:caja-uki:'+salt+':'+ip).digest('hex');
  const m={branch:'serena',storeId:STORE,key:d.key,codigo:d.codigo,cliente:d.cliente,telefono:d.telefono,mensaje:d.mensaje,
   total:d.total,modo:d.cotizacion.mode,subtotal:verificado.subtotalProductos,envio:verificado.deliveryFee,pago:d.cotizacion.payment,
   recargo:d.cotizacion.mode==='delivery'&&verificado.deliverySurcharge===300&&verificado.deliveryFee>=1300?300:0,ipHash};
  const sorpresa=detalleRegaloRomo(d,verificado,regaloPiloto);
  if(sorpresa)m.regaloPiloto=sorpresa;
  if(sorteoCarrito&&typeof sorteoCarrito==='object')m.sorteoCarrito=sorteoCarrito;
  const recibido=await enviar(m,env.ROMO_EN_UKI_CLAVE);
  return res.status(recibido.repetido?200:201).json(recibido);
 }catch(e){return responder(allowed.has(e?.status)?e.status:503,allowed.has(e?.status)?e.message:'No se pudo confirmar la solicitud de Romo en Uki');}
}
