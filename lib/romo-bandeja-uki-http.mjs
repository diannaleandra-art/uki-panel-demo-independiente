import {createHash,createHmac,timingSafeEqual} from 'node:crypto';
import {createRequire} from 'node:module';
import entorno from './romo-entorno-panel.cjs';
import seguimientoEntorno from './seguimiento-qa-entorno-v1.cjs';
import {conectarFirebaseRomoEnUki} from './romo-bandeja-uki-precios.mjs';
import {diagnosticoFirestoreRomo} from './romo-firestore-rest.mjs';
import {crearLecturaCompartidaRomo} from './romo-bandeja-lectura-compartida.mjs';
import {crearBandejaRomoParaUki,MARCA_ROMO_UKI as STORE} from './romo-bandeja-uki-serena.mjs';
import {crearAceptacionRomoDesdeUki} from './romo-caja-desde-uki-v1.mjs';
import {consultarReporteRomo} from './romo-reportes-desde-uki-v1.mjs';
import {crearCatalogoManualRomo} from './romo-catalogo-manual-desde-uki-v1.mjs';
import {crearGestionRomoDesdeUki,consultarResumenCierreRomo} from './romo-gestion-desde-uki-v1.mjs';
import {consultarResumenDetalleRomo,guardarPlanCierreRomo} from './romo-resumen-turno-detalle.mjs';
import {crearPrecierresRomo} from './romo-precierres-desde-uki-v1.mjs';
import {crearMovimientosRomo} from './romo-movimientos-desde-uki-v1.mjs';
import {crearEnlacesBandejaRomoUki} from './romo-bandeja-uki-enlaces.mjs';
import {configurarCotizadorRomoQA,cotizarConEdicionRomoQA} from './romo-cotizacion-servidor-qa.mjs';

const HOST='romos-sushi-panel.vercel.app';
const CARTA='https://romos-sushi-serena.vercel.app';
const AVISOS_UKI='https://uki-sushi-pedidos.vercel.app/api/carta-solicitudes-live';
const require=createRequire(import.meta.url);
const leerBaseCatalogoRomo=async()=>{
 const h=await require('./romo-oidc-s2s-qa.cjs').headersOIDCRomoQA(process.env);
 const r=await fetch(CARTA+'/api/romo-catalogo-aprobado-qa',{headers:{...h,Origin:'https://'+HOST,Accept:'application/json'},
  cache:'no-store',redirect:'error',signal:AbortSignal.timeout(6000)});
 if(!r.ok)throw Error('La carta de Romo no respondió.');
 const texto=await r.text();
 if(texto.length>200000)throw Error('La carta de Romo no se pudo leer.');
 return JSON.parse(texto);
};
let servicio,lecturaCompartida;
const haceFirma=(clave,ts,cuerpo)=>createHmac('sha256',clave).update(`romo-uki-serena:v1\n${ts}\n${cuerpo}`).digest('hex');
export function validarFirmaUkiSerena(headers,cuerpo,clave,t=Date.now()){
 const ts=headers['x-uki-serena-tiempo'],firma=headers['x-uki-serena-firma'];
 if(typeof clave!=='string'||clave.length<32||!/^\d{13}$/.test(ts||'')||Math.abs(t-Number(ts))>30000||
    !/^[a-f0-9]{64}$/.test(firma||''))return false;
 return timingSafeEqual(Buffer.from(firma,'hex'),Buffer.from(haceFirma(clave,ts,cuerpo),'hex'));
}
function habilitado(req,env){
 return env.VERCEL_ENV==='production'&&entorno.entornoPanelRomoAutorizado(env)&&
  env.ROMO_EN_UKI_BACKEND==='true'&&String(req.headers?.host||'').toLowerCase()===HOST&&
  /^[a-zA-Z0-9_-]{40,160}$/.test(env.ROMO_EN_UKI_CLAVE||'');
}
function bandeja(env){
 if(!servicio){
  const db=conectarFirebaseRomoEnUki(env);
  const enlaces=seguimientoHabilitado(env)?crearEnlacesBandejaRomoUki({db,secret:env.ROMO_SEGUIMIENTO_TOKEN_SECRET_HEX}):null;
  servicio=crearBandejaRomoParaUki({db,enlaces});
 }
 return servicio;
}
export function seguimientoHabilitado(env){
 return env.ROMO_EN_UKI_SEGUIMIENTO==='true'&&seguimientoEntorno.config(env)?.live===true;
}
export async function atenderClienteRomoEnUki(req,res,token,cfg,env=process.env){
 if(!cfg.live||!habilitado(req,env)||!seguimientoHabilitado(env))
  return res.status(503).json({ok:false,error:'Seguimiento de Romo no disponible temporalmente'});
 try{
  const vista=await bandeja(env).consultarCliente({token,action:req.method==='POST'?req.body:null,bank:cfg.banks[STORE]});
  return res.status(200).json({ok:true,...vista});
 }catch(e){
  const status=[400,403,404,409].includes(e?.status)?e.status:503;
  return res.status(status).json({ok:false,error:status===503?'No se pudo consultar el seguimiento de Romo':e.message});
 }
}
function cotizadorFirebase(env){
 const cfg=configurarCotizadorRomoQA(env);
 if(cfg?.carta!==CARTA||cfg.panel!==`https://${HOST}`)return null;
 async function leer(path,body){
  const r=await fetch(CARTA+path,{method:body?'POST':'GET',cache:'no-store',redirect:'error',
   signal:AbortSignal.timeout(9000),headers:{Origin:cfg.panel,Accept:'application/json',
    ...(body?{'Content-Type':'application/json','X-Romo-Cotizador-Secret':cfg.secret}:{})},
   ...(body?{body:JSON.stringify(body)}:{})});
  if(!r.ok)throw Error('Cotizador de Romo no disponible');
  const raw=await r.text();if(raw.length>200000)throw Error('Cotización demasiado grande');
  return JSON.parse(raw);
 }
 return ({body,revision})=>cotizarConEdicionRomoQA({body,leerEdicion:async()=>revision,
  leerBase:()=>leer('/api/romo-catalogo-aprobado-qa'),calcular:data=>leer('/api/romo-cotizacion-servidor-qa',data)});
}
const pedidoCampos={reservar:['claimToken'],liberar:['claimToken'],aceptada:['claimToken','pedidoId'],
 rechazada:['motivo'],recuperar:['motivo','nombreResponsable','confirmoSinPedido']};
const iguales=(body,keys)=>Object.keys(body).sort().join('|')===[...keys].sort().join('|');
export async function avisarNuevoRomoEnUki(id,clave,{fetchFn=fetch,ahora=Date.now}={}){
 const body=JSON.stringify({action:'romo-aviso-nuevo',branch:'serena',storeId:STORE,id});
 const t=String(ahora());
 const firma=createHmac('sha256',clave).update('romo-aviso-uki:v1\n'+t+'\n'+body).digest('hex');
 const r=await fetchFn(AVISOS_UKI,{method:'PATCH',body,cache:'no-store',redirect:'error',
  headers:{'Content-Type':'application/json','x-romo-aviso-tiempo':t,'x-romo-aviso-firma':firma},
  signal:AbortSignal.timeout(9000)});
 if(r.status!==202)throw Error('No se pudo programar el aviso de Romo');
}
export async function atenderRomoEnUki(req,res,{env=process.env,privado=false}={}){
 res.setHeader('Cache-Control','private,no-store,max-age=0');
 res.setHeader('X-Content-Type-Options','nosniff');
 const fail=(status,message)=>res.status(status).json({ok:false,storeId:STORE,error:message});
 if(!privado){
  res.setHeader('Vary','Origin');
  if(req.headers?.origin!==CARTA)return fail(403,'La petición no procede de la carta Romo');
  res.setHeader('Access-Control-Allow-Origin',CARTA);
  res.setHeader('Access-Control-Allow-Methods','GET,POST,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers','Content-Type');
  if(!['GET','POST','OPTIONS'].includes(req.method))return fail(405,'Método no permitido');
 }
 if(!habilitado(req,env))return fail(503,'Conexión de Romo a Uki no activada');
 if(!privado&&req.method==='OPTIONS')return res.status(204).end();
 const body=req.body,text=JSON.stringify(body??null);
 if(req.method==='POST'&&(!/^application\/json(?:;|$)/i.test(req.headers['content-type']||'')||
   !body||typeof body!=='object'||Array.isArray(body)))return fail(400,'Solicitud inválida');
 try{
  if(privado){
   if(req.method!=='POST')return fail(405,'Método no permitido');
   if(text.length>(body.op==='registrar-manual'?8000:2500)||!validarFirmaUkiSerena(req.headers,text,env.ROMO_EN_UKI_CLAVE))return fail(403,'Sesión de servidor Uki no autorizada');
   if(body.branch!=='serena'||body.storeId!==STORE||!/^[a-f0-9]{64}$/.test(body.actor||''))return fail(400,'Sucursal no autorizada');
   const base=['branch','storeId','actor','op'];
   const mismaCaja=env.ROMO_EN_UKI_CAJA_FIREBASE_AUTORITATIVA==='true'&&seguimientoHabilitado(env);
   if(body.op==='resumen-detalle'&&iguales(body,base)){
    if(!mismaCaja)return fail(503,'La caja actual de Romo no está disponible.');
    return res.status(200).json(await consultarResumenDetalleRomo({db:conectarFirebaseRomoEnUki(env)}));
   }
   if(body.op==='preparar-cierre'&&iguales(body,[...base,'turnoId','revision','habitual','repartidor','base','responsable','observaciones','preparar'])){
    if(!mismaCaja)return fail(503,'La caja actual de Romo no está disponible.');
    return res.status(200).json(await guardarPlanCierreRomo({...body,db:conectarFirebaseRomoEnUki(env)}));
   }
   if(body.op==='listar'&&iguales(body,base)){
    const leerCompleta=async()=>{
     const [datos,cierre]=await Promise.all([bandeja(env).listar(),mismaCaja?
       consultarResumenCierreRomo({db:conectarFirebaseRomoEnUki(env)}).catch(()=>null):null]);
     return {...datos,puedeAceptar:mismaCaja,cierre};
    };
    if(!mismaCaja)return res.status(200).json(await leerCompleta());
    lecturaCompartida??=crearLecturaCompartidaRomo({
     leerRevision:()=>conectarFirebaseRomoEnUki(env).revisionBandeja(),leerCompleta
    });
    return res.status(200).json(await lecturaCompartida());
   }
   if(body.op==='pedidos-dia'&&iguales(body,[...base,'fecha'])){
    if(!mismaCaja)return fail(503,'No está disponible el archivo de Romo.');
    return res.status(200).json(await bandeja(env).pedidosPorDia(body.fecha));
   }
   if(['revisar-caja','aceptar-caja'].includes(body.op)){
    if(!mismaCaja)return fail(503,'La caja operativa de Romo todavía no está vinculada.');
    if(!iguales(body,[...base,'id',...(body.op==='aceptar-caja'?['turnoId','minutos',...(Object.hasOwn(body,'borrador')?['borrador']:[])]:[])]))
     return fail(400,'Operación de caja inválida.');
    const caja=crearAceptacionRomoDesdeUki({db:conectarFirebaseRomoEnUki(env)});
    return res.status(200).json(await (body.op==='revisar-caja'?caja.revisar(body):caja.aceptar(body)));
   }
   if(body.op==='registrar-manual'){
    if(!mismaCaja)return fail(503,'La caja operativa de Romo todavía no está vinculada.');
    const seleccion=Object.hasOwn(body,'seleccionCatalogo');
    if(!iguales(body,[...base,'id','turnoId','minutos','borrador',...(seleccion?['seleccionCatalogo']:[])]))return fail(400,'Datos de pedido manual inválidos.');
    const db=conectarFirebaseRomoEnUki(env);
    const caja=crearAceptacionRomoDesdeUki({db,...(seleccion?{catalogoManual:crearCatalogoManualRomo({db,leerBase:leerBaseCatalogoRomo})}:{})});
    return res.status(200).json(await caja.registrarManual(body));
   }
   if(body.op==='catalogo-manual'){
    if(!mismaCaja)return fail(503,'La caja operativa de Romo todavía no está vinculada.');
    if(!iguales(body,base))return fail(400,'Consulta de catálogo inválida.');
    const db=conectarFirebaseRomoEnUki(env);
    return res.status(200).json(await crearCatalogoManualRomo({db,leerBase:leerBaseCatalogoRomo}).listar());
   }
   if(body.op==='reporte-cierres'){
    if(!mismaCaja)return fail(503,'La caja de Romo aún no está conectada.');
    if(!iguales(body,[...base,'desde','hasta']))return fail(400,'Período inválido.');
    return res.status(200).json(await consultarReporteRomo({db:conectarFirebaseRomoEnUki(env),desde:body.desde,hasta:body.hasta}));
   }
   if(['precierre-consultar','precierre-compartir','precierre-iniciar','precierre-guardar'].includes(body.op)){
    if(!mismaCaja)return fail(503,'La caja de Romo aún no está conectada.');
    const tarea=body.op.slice('precierre-'.length);
    const claves={consultar:[],compartir:['opId','nombre','inicioMs'],iniciar:['turnoId','opId','nombre'],guardar:['turnoId','opId','activoId','revision','contado','observaciones']};
    if(!iguales(body,[...base,...claves[tarea]]))return fail(400,'Solicitud de precierre inválida.');
    return res.status(200).json(await crearPrecierresRomo({db:conectarFirebaseRomoEnUki(env)})[tarea](body));
   }
   if(['movimiento-consultar','movimiento-registrar','movimiento-reversar'].includes(body.op)){
    if(!mismaCaja)return fail(503,'La caja de Romo aún no está conectada.');
    const tarea=body.op.slice('movimiento-'.length);
    const claves={consultar:[],registrar:['turnoId','opId','tipo','monto','medio','concepto','responsable','confirmado',
     ...(body.tipo==='propina-manual'?['referencia']:[])],
     reversar:['turnoId','opId','id','razon','responsable','rectificador']};
    if(!iguales(body,[...base,...claves[tarea]]))return fail(400,'Movimiento de Romo inválido.');
    return res.status(200).json(await crearMovimientosRomo({db:conectarFirebaseRomoEnUki(env)})[tarea](body));
   }
   if(['consultar-caja','seguir-caja','cambiar-caja'].includes(body.op)){
    if(!mismaCaja)return fail(503,'La caja de Romo aún no está conectada.');
    const extras=body.op==='consultar-caja'?[]:body.op==='seguir-caja'?['accion','valor','revision','version']:
     ['accion','opId',...(body.accion==='cobrar'?['partes','transferenciaRevisada',...(Object.hasOwn(body,'revision')?['revision','responsable']:[]),
      ...(Object.hasOwn(body,'detalleCobro')?['detalleCobro']:[])]:
      body.accion==='rectificarPago'?['monto','medio','motivo','revision','responsable','confirmado','transferenciaRevisada','rectificador']:
      body.accion==='quitarCobro'?['motivo','revision','responsable']:body.accion==='editar'?['borrador','revision','responsable']:
      body.accion==='cancelar'?['motivo']:[])];
    if(!iguales(body,[...base,'id',...extras]))return fail(400,'Operación de Romo inválida.');
    const caja=crearGestionRomoDesdeUki({db:conectarFirebaseRomoEnUki(env)});
    const metodo={'consultar-caja':'consultar','seguir-caja':'seguir','cambiar-caja':'cambiar'}[body.op];
    return res.status(200).json(await caja[metodo](body));
   }
   if(body.op==='verificar-cobro'&&iguales(body,[...base,'id','pedidoId','requiereTransferencia']))
    return res.status(200).json(await bandeja(env).verificarCobro(body));
   if(body.op==='publicar-estado'&&seguimientoHabilitado(env)&&iguales(body,[...base,'id','pedidoInterno','revision',
      'generacion','total','pagos','montoOtroLocal','propinaTransferencia','estado','pagado','transferenciaVerificada','modalidad']))
    return res.status(200).json(await bandeja(env).publicarEstado(body));
   if(body.op==='flujo'&&seguimientoHabilitado(env)&&
      iguales(body,[...base,'id','pedidoInterno','accion','valor','modalidad','revision','esperado']))
    return res.status(200).json(await bandeja(env).cambiarFlujo(body));
   if(body.op!=='cambiar'||!Object.hasOwn(pedidoCampos,body.estado)||
      !iguales(body,[...base,'estado','id',...pedidoCampos[body.estado]]))return fail(400,'Acción no disponible');
   return res.status(200).json(await bandeja(env).cambiar(body));
  }
  if(env.ROMO_EN_UKI_CARTA!=='true'||env.ROMO_EN_UKI_PRECIOS!=='true'||!seguimientoHabilitado(env))return fail(503,'Recepción de la carta Romo no activada');
  const cotizar=cotizadorFirebase(env),sal=env.ROMO_SOLICITUDES_RATE_SALT;
  if(!cotizar||typeof sal!=='string'||sal.length<24)return fail(503,'No se puede confirmar la carta vigente de Romo');
  if(req.method==='GET'){
   await bandeja(env).leerCatalogo();
   return res.status(200).json({ok:true,enabled:true,storeId:STORE,countsAsSale:false});
  }
  if(text.length>170000)return fail(413,'Pedido demasiado grande');
  const ip=String(req.headers['x-forwarded-for']||req.socket?.remoteAddress||'').split(',')[0].slice(0,100);
  const ipHash=createHash('sha256').update(`romo-uki-carta:${sal}:${ip}`).digest('hex');
  const {avisoInterno,...result}=await bandeja(env).registrar({body,ipHash,cotizar});
  if(avisoInterno&&result.repetido===false&&env.ROMO_EN_UKI_AVISOS==='true'){
   try{
    const {waitUntil}=require('@vercel/functions');
    waitUntil(avisarNuevoRomoEnUki(avisoInterno,env.ROMO_EN_UKI_CLAVE).catch(()=>console.warn('Avisos Romo: no se programó el aviso.')));
   }catch{console.warn('Avisos Romo: programación no disponible.');}
  }
  return res.status(result.repetido?200:201).json(result);
 }catch(e){
  if([400,404,409,429].includes(e?.status))return fail(e.status,e.message);
  if(e?.firestore)console.error('Recepción Romo: Firestore no confirmó',diagnosticoFirestoreRomo(e));
  return fail(503,'No se pudo confirmar la recepción de Romo');
 }
}
