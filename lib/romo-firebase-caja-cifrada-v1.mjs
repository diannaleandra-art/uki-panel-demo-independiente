import {createHash} from 'node:crypto';
import {ROMO_FIREBASE_PROJECT} from './romo-firestore-rest.mjs';
import {validarSobreCifradoRomoQA} from './romo-estado-cifrado-persistencia-qa.mjs';

const STORE='romo:serena';
const ROOT='romo_bandeja_uki_v1/serena';
const VAULT=ROOT+'/operacion/estado';
const PART_BYTES=400000;
const formato='romo-estado-fraccionado-v1';
const fail=(status,message)=>Object.assign(Error(message),{status});
const sha=s=>createHash('sha256').update(s,'utf8').digest('hex');
const revisionValida=n=>Number.isSafeInteger(n)&&n>=1&&n<=1000000000;
const leer=async(tx,ref)=>{const doc=await tx.get(ref);return doc.exists?doc.data():null;};
const ruta=(rev,part)=>ROOT+'/operacion_partes/r'+rev+'_'+part;
const SELECT_ORIGINAL='SELECT revision,snapshot FROM public.romo_estado_operativo_v1 WHERE store_id=$1 LIMIT 1';

// Serialize fields explicitly so equal envelopes get the same checksum
// regardless of property order in PostgreSQL or Firestore.
const serial=(p)=>{
 validarSobreCifradoRomoQA(p);
 return JSON.stringify({
  formato:p.formato,version:p.version,sucursal:p.sucursal,salt:p.salt,iv:p.iv,cifrado:p.cifrado
 });
};
function preparar(snapshot,revision){
 if(!revisionValida(revision))throw fail(409,'Revisión de caja Romo inválida.');
 serial(snapshot);
 const {cifrado,...sobre}=snapshot;
 const partes=cifrado.match(new RegExp('.{1,'+PART_BYTES+'}','g'));
 return {partes,doc:{formato,storeId:STORE,revision,sobre,cantidad:partes.length,
  bytes:Buffer.byteLength(cifrado),huella:sha(serial(snapshot)),estado:'preparado'}};
}
function manifestValido(m){
 return m?.formato===formato&&m.storeId===STORE&&revisionValida(m.revision)&&
  m.estado==='preparado'&&Number.isSafeInteger(m.cantidad)&&m.cantidad>=1&&m.cantidad<=5&&
  Number.isSafeInteger(m.bytes)&&m.bytes>=24&&m.bytes<=2000000&&
  Math.ceil(m.bytes/PART_BYTES)===m.cantidad&&/^[a-f0-9]{64}$/.test(m.huella||'')&&
  m.sobre?.formato==='uki-v813-browser'&&m.sobre.sucursal==='Romo’s Sushi La Serena';
}
async function reconstruir(tx,db,m){
 if(!manifestValido(m))throw fail(409,'El respaldo de Firebase no corresponde a la caja original de Romo.');
 const docs=await Promise.all(Array.from({length:m.cantidad},(_,i)=>leer(tx,db.doc(ruta(m.revision,i)))));
 if(docs.some((v,i)=>!v||v.revision!==m.revision||v.orden!==i||
   typeof v.cifrado!=='string'||Buffer.byteLength(v.cifrado)!==
    (i<m.cantidad-1?PART_BYTES:m.bytes-i*PART_BYTES)||
   v.huella!==sha(v.cifrado)))
  throw fail(409,'Una parte del respaldo de Romo falta o cambió.');
 const original={...m.sobre,cifrado:docs.map(v=>v.cifrado).join('')};
 if(sha(serial(original))!==m.huella)throw fail(409,'El respaldo de Romo no coincide con el original.');
 return original;
}
const metadatos=m=>({ok:true,storeId:STORE,revision:m.revision,bytesCifrados:m.bytes,
 partes:m.cantidad,huella:m.huella,estado:m.estado});

export function crearBovedaRomoFirebasePreparada({db}={}){
 if(db?.projectId!==ROMO_FIREBASE_PROJECT||typeof db.runTransaction!=='function')
  throw fail(503,'No se confirmó el proyecto Firebase de Romo.');
 const manifest=db.doc(VAULT);
 return Object.freeze({
  // Copy only. This does not activate a turn, connect the commercial
  // menu, write to Uki, delete Neon, or reconcile a second ledger.
  async copiarOriginal({snapshot,revision}={}){
   const {doc,partes}=preparar(snapshot,revision);
   return db.runTransaction(async tx=>{
    const anterior=await leer(tx,manifest);
    if(anterior){
     if(anterior.revision!==revision||anterior.huella!==doc.huella)
      throw fail(409,'Firebase ya contiene otra revisión de Romo. No se sobrescribió.');
     await reconstruir(tx,db,anterior);
     return {...metadatos(anterior),repetido:true};
    }
    const paths=partes.map((_,i)=>db.doc(ruta(revision,i)));
    const prev=await Promise.all(paths.map(ref=>leer(tx,ref)));
    if(prev.some(Boolean))throw fail(409,'Hay partes previas sin verificar. No se modificó Firebase.');
    for(const [i,cifrado] of partes.entries())tx.set(paths[i],{
     revision,orden:i,cifrado,huella:sha(cifrado)
    });
    tx.set(manifest,doc);
    return {...metadatos(doc),repetido:false};
   });
  },
  async verificarOriginal({snapshot,revision}={}){
   const expected=preparar(snapshot,revision).doc;
   return db.runTransaction(async tx=>{
    const m=await leer(tx,manifest);
    if(!m||m.revision!==revision||m.huella!==expected.huella)
     throw fail(409,'La copia todavía no coincide con la revisión original de Romo.');
    await reconstruir(tx,db,m);
    return metadatos(m);
   },{readOnly:true});
  }
 });
}
// Read from the already isolated Romo SQL client. Never query a Uki ledger.
export async function inspeccionarOriginalRomo({db}={}){
 if(typeof db?.query!=='function')throw fail(503,'No se pudo leer el respaldo de Romo.');
 const rows=await db.query(SELECT_ORIGINAL,[STORE]);
 if(!Array.isArray(rows)||rows.length!==1)throw fail(409,'No se encontró una única copia de Romo.');
 const {revision:rev,snapshot:value}=rows[0];
 const revision=Number(rev),snapshot=typeof value==='string'?JSON.parse(value):value;
 return {snapshot,revision,metadatos:metadatos(preparar(snapshot,revision).doc)};
}
