import {createHash} from 'node:crypto';
import {vistaEdicionesRomoQA} from './romo-carta-ediciones-seguras-qa.mjs';
import {crearConexionRomoFirestoreREST,crearTokenRomoFirestore,ROMO_FIREBASE_PROJECT} from './romo-firestore-rest.mjs';

const STORE='romo:serena';
export const RUTA_CATALOGO_ROMO_EN_UKI='romo_bandeja_uki_v1/serena/catalogo/vigente';
let dbActivo,tokenActivo;
export function credencialFirebaseRomoEnUki(env=process.env){
 if(env.VERCEL_ENV!=='production'||env.ROMO_FIREBASE_PROJECT_ID!==ROMO_FIREBASE_PROJECT)
  throw Error('Conexión Firebase de Romo no configurada');
 tokenActivo??=crearTokenRomoFirestore({projectNumber:env.ROMO_FIREBASE_PROJECT_NUMBER,
   serviceAccount:env.ROMO_FIREBASE_SERVICE_ACCOUNT,
   readVercelOidc:async()=> (await import('@vercel/oidc')).getVercelOidcToken()});
 return tokenActivo;
}
export function conectarFirebaseRomoEnUki(env=process.env){
 const getAccessToken=credencialFirebaseRomoEnUki(env);
 dbActivo??=crearConexionRomoFirestoreREST({getAccessToken});
 return dbActivo;
}
const canon=data=>{
 if(data&&Object.getPrototypeOf(data)===Object.prototype)
  return Object.fromEntries(Object.keys(data).sort().map(k=>[k,canon(data[k])]));
 if(Array.isArray(data))return data.map(canon);
 return data;
};
function revisionCanonica(base,row){
 if(row?.store_id!==STORE)throw Error('No se recibió una revisión de Romo');
 const vista=vistaEdicionesRomoQA(base,row);
 if(!Number.isSafeInteger(vista.revision)||vista.revision<1)
  throw Error('La revisión inicial de la carta todavía no está confirmada');
 const contenido=JSON.stringify(canon(typeof row.contenido==='string'?JSON.parse(row.contenido):row.contenido));
 if(Buffer.byteLength(contenido,'utf8')>180000)throw Error('La revisión de Romo supera el tamaño permitido');
 return {store_id:STORE,revision:vista.revision,base_sha256:vista.baseSha256,contenido,habilitado:true,
  huella:createHash('sha256').update(contenido).digest('hex')};
}
function escoger(actual,nueva){
 if(!actual)return nueva;
 if(actual.store_id!==STORE||actual.habilitado!==true||!Number.isSafeInteger(actual.revision))
  throw Error('La revisión guardada no pertenece a Romo');
 if(actual.revision===nueva.revision&&(actual.huella!==nueva.huella||actual.base_sha256!==nueva.base_sha256))
  throw Error('Dos precios distintos tienen la misma revisión. No se modificó Firebase.');
 return actual.revision>=nueva.revision?actual:nueva;
}

// El menú y la cotización comparten el documento publicado. Nunca se degrada a
// una revisión anterior, ni se ocultan contradicciones del catálogo comercial.
export async function resolverPreciosRomoEnUki({base,leerComercial,db=conectarFirebaseRomoEnUki()}={}){
 if(db.projectId!==ROMO_FIREBASE_PROJECT)throw Error('Proyecto incorrecto para precios de Romo');
 const ref=db.doc(RUTA_CATALOGO_ROMO_EN_UKI);
 let fila,fuenteDisponible=true;
 try{fila=await leerComercial();}catch{fuenteDisponible=false;}
 if(!fuenteDisponible){
  const snap=await ref.get(),actual=snap.exists?snap.data():null;
  if(actual?.habilitado!==true)throw Error('No hay una revisión publicada de Romo en Firebase');
  return vistaEdicionesRomoQA(base,actual);
 }
 const nueva=revisionCanonica(base,fila);
 const snap=await ref.get();const actual=snap.exists?snap.data():null;
 if(escoger(actual,nueva)===actual)return vistaEdicionesRomoQA(base,actual);
 return db.runTransaction(async tx=>{
  const live=await tx.get(ref),previa=live.exists?live.data():null;
  const aprobada=escoger(previa,nueva);
  if(aprobada===nueva)tx.set(ref,nueva);
  return vistaEdicionesRomoQA(base,aprobada);
 });
}
