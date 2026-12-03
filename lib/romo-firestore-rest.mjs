/** Firestore server bridge for the verified Romo project. No Firebase client key or DB password. */
import {randomUUID} from 'node:crypto';
export const ROMO_FIREBASE_PROJECT='romo-sushi-la-serena';
const resource=`projects/${ROMO_FIREBASE_PROJECT}/databases/(default)/documents`;
const base=`https://firestore.googleapis.com/v1/${resource}`;
export const marcaBandeja='romo_bandeja_uki_v1/serena/meta/cambios';
export const turnoBandeja='romo_operacion_v1/serena/turnos/actual';
const afectaBandeja=/^projects\/romo-sushi-la-serena\/databases\/\(default\)\/documents\/(?:romo_bandeja_uki_v1\/serena\/(?:solicitudes|pedidos_manuales)|romo_operacion_v1\/serena\/pedidos)\/[\w-]+$/;
const pathOk=path=>typeof path==='string'&&path.length<1000&&
 path.split('/').length%2===0&&path.split('/').every(x=>/^[a-zA-Z0-9_-]{1,160}$/.test(x));

function encode(v){
 if(v===null)return {nullValue:null};
 if(typeof v==='string')return {stringValue:v};
 if(typeof v==='boolean')return {booleanValue:v};
 if(Number.isSafeInteger(v))return {integerValue:String(v)};
 if(typeof v==='number'&&Number.isFinite(v))return {doubleValue:v};
 if(v instanceof Uint8Array)return {bytesValue:Buffer.from(v).toString('base64')};
 if(v instanceof Date&&Number.isFinite(v.getTime()))return {timestampValue:v.toISOString()};
 if(Array.isArray(v))return {arrayValue:{values:v.map(encode)}};
 if(v&&Object.getPrototypeOf(v)===Object.prototype)return {mapValue:{fields:encodeFields(v)}};
 throw Error('Valor de Firestore Romo no válido');
}
function encodeFields(v){return Object.fromEntries(Object.entries(v).map(([k,x])=>[k,encode(x)]));}
function decode(v){
 if(Object.hasOwn(v,'nullValue'))return null;
 if(Object.hasOwn(v,'stringValue'))return v.stringValue;
 if(Object.hasOwn(v,'booleanValue'))return v.booleanValue;
 if(Object.hasOwn(v,'doubleValue'))return v.doubleValue;
 if(Object.hasOwn(v,'integerValue')){
  const n=Number(v.integerValue);
  if(Number.isSafeInteger(n))return n;
  return BigInt(v.integerValue);
 }
 if(v.bytesValue!==undefined)return Buffer.from(v.bytesValue,'base64');
 if(v.timestampValue!==undefined)return v.timestampValue;
 if(v.arrayValue)return (v.arrayValue.values??[]).map(decode);
 if(v.mapValue)return decodeFields(v.mapValue.fields);
 throw Error('Respuesta de Firestore Romo no válida');
}
function decodeFields(fields={}){return Object.fromEntries(Object.entries(fields).map(([k,v])=>[k,decode(v)]));}
function safeError(code){const e=Error('Firestore de Romo rechazó la petición');e.code=code;return e;}
const estadosFirestore=new Set(['ABORTED','DEADLINE_EXCEEDED','FAILED_PRECONDITION','INTERNAL',
 'INVALID_ARGUMENT','NOT_FOUND','PERMISSION_DENIED','RESOURCE_EXHAUSTED','UNAUTHENTICATED','UNAVAILABLE']);
const causasFirestore=new Set(['BILLING_DISABLED','CONSUMER_SUSPENDED','IAM_PERMISSION_DENIED','RATE_LIMIT_EXCEEDED',
 'QUOTA_EXCEEDED','SERVICE_DISABLED','ACCESS_TOKEN_SCOPE_INSUFFICIENT']);
export function diagnosticoFirestoreRomo(error){
 const d=error?.firestore;
 if(d)return JSON.stringify(d);
 return 'SIN_CODIGO_FIRESTORE';
}

export function crearConexionRomoFirestoreREST({getAccessToken,fetchFn=fetch}={}){
 if(typeof getAccessToken!=='function'||typeof fetchFn!=='function')throw Error('Falta conectar el servidor Firebase de Romo');
 async function post(action,body,parent=''){
  const token=await getAccessToken();
  if(typeof token!=='string'||!token||/\s/.test(token))throw Error('Credencial temporal de Firestore no válida');
  if(parent&&!pathOk(parent))throw Error('Ruta inválida en Firestore de Romo');
  const r=await fetchFn(base+(parent?'/'+parent:'')+':'+action,{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},
   redirect:'error',cache:'no-store',body:JSON.stringify(body),signal:AbortSignal.timeout(12000)});
  const d=await r.json().catch(()=>null);
  if(!r.ok){
   const e=safeError(d?.error?.status==='ABORTED'?'ABORTED':'FIRESTORE_'+r.status);
   const upstream=d?.error??(Array.isArray(d)?d.find(row=>row?.error)?.error:null);
   const status=estadosFirestore.has(upstream?.status)?upstream.status:'DESCONOCIDO';
   const details=Array.isArray(upstream?.details)?upstream.details:[];
   const reason=details.find(item=>causasFirestore.has(item?.reason))?.reason??
    (/quota exceeded/i.test(upstream?.message??'')?'QUOTA_EXCEEDED':
     /requires? an index/i.test(upstream?.message??'')?'INDEX_REQUIRED':null);
   e.firestore={action,http:r.status,status,reason};
   throw e;
  }
  if(!d)throw safeError('INVALID_RESPONSE');
  return d;
 }
 function name(path){if(!pathOk(path))throw Error('Ruta inválida en Firestore de Romo');return resource+'/'+path;}
 async function getAll(refs,transaction){
  const names=refs.map(ref=>name(ref.path));
  if(!names.length||new Set(names).size!==names.length)throw Error('Lectura Firestore inválida');
  const r=await post('batchGet',{documents:names,...(transaction?{transaction}:{})});
  if(!Array.isArray(r))throw safeError('INVALID_RESPONSE');
  const byName=new Map();
  for(const row of r){
   const n=row?.found?.name??row?.missing;
   if(!names.includes(n)||byName.has(n))throw safeError('INVALID_RESPONSE');
   byName.set(n,row.found?{exists:true,updateTime:row.found.updateTime,data:()=>decodeFields(row.found.fields)}:{exists:false,data:()=>undefined});
  }
  if(byName.size!==names.length)throw safeError('INVALID_RESPONSE');
  return names.map(n=>byName.get(n));
 }
 function doc(path){
  name(path);
  const ref={path,get:async()=>(await getAll([{path}]))[0]};
  return Object.freeze(ref);
 }
 async function revisionBandeja(){
  const docs=await getAll([doc(marcaBandeja),doc(turnoBandeja)]);
  if(docs.some(s=>s.exists&&!Number.isFinite(Date.parse(s.updateTime))))return null;
  return docs.map(s=>s.exists?s.updateTime:'ausente').join('|');
 }
 function handle({transaction,readOnly,writes}){
  function reading(){if(writes.length)throw Error('Las lecturas preceden a las escrituras');}
  function writing(){if(readOnly)throw Error('La transacción es de solo lectura');}
  return Object.freeze({
   async get(ref){reading();return (await getAll([ref],transaction))[0];},
   async getAll(...refs){reading();return getAll(refs,transaction);},
   async query(parent,structuredQuery){
    reading();
    const from=structuredQuery?.from;
    if(!Array.isArray(from)||from.length!==1||typeof from[0]?.collectionId!=='string'||
       !/^[a-zA-Z0-9_-]{1,160}$/.test(from[0].collectionId)||from[0].allDescendants)
     throw Error('Consulta Firestore Romo no válida');
    const rows=await post('runQuery',{transaction,structuredQuery},parent);
    if(!Array.isArray(rows)||rows.some(r=>!r||typeof r!=='object'||r.error))throw safeError('INVALID_RESPONSE');
    const prefix=`${name(parent)}/${from[0].collectionId}/`;
    return rows.filter(r=>r.document).map(r=>{
     if(typeof r.document.name!=='string'||!r.document.name.startsWith(prefix)||
        !/^[a-zA-Z0-9_-]{1,160}$/.test(r.document.name.slice(prefix.length)))
      throw safeError('INVALID_RESPONSE');
     return decodeFields(r.document.fields);
    });
   },
   set(ref,value){writing();writes.push({update:{name:name(ref.path),fields:encodeFields(value)}});},
   delete(ref){writing();writes.push({delete:name(ref.path)});}
  });
 }
 async function runTransaction(work,{readOnly=false}={}){
  let retryTransaction;
  for(let attempt=0;attempt<3;attempt++){
   let token;
   try{
    const b=await post('beginTransaction',{options:readOnly?{readOnly:{}}:{readWrite:retryTransaction?{retryTransaction}:{}}});
    if(typeof b.transaction!=='string'||!b.transaction)throw safeError('INVALID_RESPONSE');
    token=b.transaction;
    const writes=[];
    const result=await work(handle({transaction:token,readOnly,writes}));
    if(writes.length){
     // La señal es parte del mismo commit. No toca pedidos, caja ni historial.
     if(writes.some(w=>afectaBandeja.test(w.update?.name??w.delete)))
      writes.push({update:{name:name(marcaBandeja),fields:encodeFields({revision:randomUUID()})}});
     const receipt=await post('commit',{transaction:token,writes});
     if(!Array.isArray(receipt.writeResults)||receipt.writeResults.length!==writes.length||!receipt.commitTime)
      throw safeError('COMMIT_NO_CONFIRMADO');
    }else await post('rollback',{transaction:token});
    return result;
   }catch(error){
    if(token)await post('rollback',{transaction:token}).catch(()=>{});
    // Reintentar únicamente un ABORTED explícito. No repetir después de un
    // corte o resultado de commit incierto, que podría haber guardado.
    if(error?.code!=='ABORTED'||readOnly||attempt===2)throw error;
    retryTransaction=token;
   }
  }
  throw safeError('ABORTED');
 }
 return Object.freeze({projectId:ROMO_FIREBASE_PROJECT,doc,runTransaction,revisionBandeja});
}

/** Exchange a Vercel runtime identity for a short-lived server credential. */
export function crearTokenRomoFirestore({projectNumber,readVercelOidc,serviceAccount,fetchFn=fetch,now=Date.now}={}){
 if(!/^\d{8,20}$/.test(String(projectNumber))||typeof readVercelOidc!=='function'||
    serviceAccount!==`romo-operativo@${ROMO_FIREBASE_PROJECT}.iam.gserviceaccount.com`)
  throw Error('Identidad de servidor Romo incompleta');
 const audience=`//iam.googleapis.com/projects/${projectNumber}/locations/global/workloadIdentityPools/romo-vercel/providers/vercel-romos`;
 let cached=null,inFlight=null;
 const request=async(url,data,token)=>{
  const response=await fetchFn(url,{method:'POST',headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},
   redirect:'error',cache:'no-store',body:JSON.stringify(data),signal:AbortSignal.timeout(10000)});
  if(!response.ok)throw Error('Google no autorizó al servidor de Romo');
  return response.json();
 };
 async function renew(){
  const subjectToken=await readVercelOidc();
  if(typeof subjectToken!=='string'||!/^[-_A-Za-z0-9]+\.[-_A-Za-z0-9]+\.[-_A-Za-z0-9]+$/.test(subjectToken))
   throw Error('Falta la identidad temporal de Vercel');
  const sts=await request('https://sts.googleapis.com/v1/token',{
   grantType:'urn:ietf:params:oauth:grant-type:token-exchange',
   audience,subjectToken,scope:'https://www.googleapis.com/auth/cloud-platform',
   requestedTokenType:'urn:ietf:params:oauth:token-type:access_token',subjectTokenType:'urn:ietf:params:oauth:token-type:jwt'
  });
  if(typeof sts?.access_token!=='string'||!sts.access_token||/\s/.test(sts.access_token))throw Error('Google no otorgó una credencial temporal');
  const grant=await request(`https://iamcredentials.googleapis.com/v1/projects/-/serviceAccounts/${serviceAccount}:generateAccessToken`,
   {scope:['https://www.googleapis.com/auth/datastore'],lifetime:'900s'},sts.access_token);
  const expiry=Date.parse(grant?.expireTime);
  if(typeof grant?.accessToken!=='string'||!grant.accessToken||/\s/.test(grant.accessToken)||!Number.isFinite(expiry)||expiry<=now())
   throw Error('La credencial temporal de Romo no está disponible');
  cached={token:grant.accessToken,expiry};
  return cached.token;
 }
 return async()=>{
  if(cached&&cached.expiry>now()+60_000)return cached.token;
  if(!inFlight)inFlight=renew().finally(()=>{inFlight=null;});
  return inFlight;
 };
}
