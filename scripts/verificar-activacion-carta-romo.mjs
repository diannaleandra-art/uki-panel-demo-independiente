import assert from 'node:assert/strict';
import entorno from '../lib/seguimiento-qa-entorno-v1.cjs';
import {configurarCotizadorRomoQA,cotizarConEdicionRomoQA} from '../lib/romo-cotizacion-servidor-qa.mjs';
import {crearTokenRomoFirestore,crearConexionRomoFirestoreREST} from '../lib/romo-firestore-rest.mjs';
const e=process.env;
if(e.VERCEL_ENV==='production'&&e.ROMO_EN_UKI_RUTA==='true'){
 const c=configurarCotizadorRomoQA(e);
 assert.ok(c&&entorno.config(e)?.live===true,'Faltan funciones actuales de carta o seguimiento');
 assert.equal(c.carta,'https://romos-sushi-serena.vercel.app');
 assert.equal(c.panel,'https://romos-sushi-panel.vercel.app');
 for(const k of ['ROMO_EN_UKI_BACKEND','ROMO_EN_UKI_SEGUIMIENTO','ROMO_EN_UKI_CAJA_FIREBASE_AUTORITATIVA','ROMO_EN_UKI_AVISOS','ROMO_EN_UKI_CARTA','ROMO_EN_UKI_PRECIOS'])assert.equal(e[k],'true',k);
 assert.ok((e.ROMO_SOLICITUDES_RATE_SALT||'').length>=24,'Identidad de cotización incompleta');
 const db=crearConexionRomoFirestoreREST({getAccessToken:crearTokenRomoFirestore({
  projectNumber:e.ROMO_FIREBASE_PROJECT_NUMBER,readVercelOidc:()=>e.VERCEL_OIDC_TOKEN,
  serviceAccount:e.ROMO_FIREBASE_SERVICE_ACCOUNT})});
 const get=async (u,o={})=>{
  const r=await fetch(u,{cache:'no-store',redirect:'error',signal:AbortSignal.timeout(12000),...o});
  assert.ok(r.ok,'Fuente de carta Romo dio HTTP '+r.status);
  return await r.json();
 };
 const [turn,catalog,base,live]=await Promise.all([
  db.doc('romo_operacion_v1/serena/turnos/actual').get(),
  db.doc('romo_bandeja_uki_v1/serena/catalogo/vigente').get(),
  get(c.carta+'/api/romo-catalogo-aprobado-qa',{headers:{Origin:c.panel,Accept:'application/json'}}),
  get(c.panel+'/api/romo-carta-cambios-publicos-qa',{headers:{Origin:c.carta,Accept:'application/json'}})
 ]);
 const caja=turn.data(),edicion=catalog.data();
 assert.ok(caja?.marca==='romo'&&caja?.local==='serena'&&caja?.estado==='abierto','Caja Romo La Serena no disponible');
 assert.ok(edicion?.habilitado===true&&edicion?.revision===live.revision&&edicion?.base_sha256===live.baseSha256,
  'La revisión Firebase no coincide con la carta vigente');
 const sku='dish:korokes-4';
 const prod=base.products?.find(p=>p.sku===sku),edit=live.changes?.find(p=>p.sku===sku);
 assert.ok(prod&&((edit?.available??prod.available)!==false),'No se pudo elegir un producto vigente solo para cotizar');
 const precio=edit?.price??prod.price;
 const body={totalIndicado:precio,cotizacion:{branch:'serena',mode:'retiro',payment:'efectivo',
  revision:live.revision,baseSha256:live.baseSha256,subtotalProductos:precio,deliveryFee:0,
  items:[{kind:'dish',productId:'korokes-4',qty:1}]}};
 const cotizacion=await cotizarConEdicionRomoQA({body,leerBase:async()=>base,leerEdicion:async()=>edicion,
  calcular:data=>get(c.carta+'/api/romo-cotizacion-servidor-qa',{method:'POST',
   headers:{Origin:c.panel,'Content-Type':'application/json','X-Romo-Cotizador-Secret':c.secret,Accept:'application/json'},
   body:JSON.stringify(data)})});
 assert.equal(cotizacion.total,precio);assert.equal(cotizacion.countsAsSale,false);
 console.log('ROMO_CARTA_COTEJO_REAL '+JSON.stringify({cajaAbierta:true,revisionVerificada:true,cotizacionSinPedido:true}));
}