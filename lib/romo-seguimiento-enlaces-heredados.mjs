import Links from './seguimiento-enlaces-seguros-v1.cjs';
const STORE='romo:serena',BRANCH='serena';
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const HASH=/^[a-f0-9]{64}$/;
const zoned=/^\d{4}-\d\d-\d\d[T ]\d\d:\d\d:\d\d(?:\.\d{1,6})?(?:Z|[+-]\d\d(?::?\d\d)?)$/;
const ms=x=>typeof x==='string'&&zoned.test(x)?Date.parse(x):NaN;
const sameScope=r=>r?.store_id===STORE&&r?.branch===BRANCH;

/** Convert stored metadata, never reconstruct links or read a production signing key. */
export function proyectarEnlacesHeredadosRomo(enlaces,solicitudes){
 if(!Array.isArray(enlaces)||!Array.isArray(solicitudes))throw Error('origen_enlaces_incompleto');
 const seenIds=new Set(),seenHashes=new Set(),orders=new Set();
 for(const s of solicitudes){
  if(!sameScope(s)||!UUID.test(s.id??'')||orders.has(s.id))throw Error('solicitud_fuera_del_origen');
  orders.add(s.id);
 }
 return enlaces.map(row=>{
  const id=row?.solicitud_id,hash=row?.token_hash;
  if(!sameScope(row)||!orders.has(id)||seenIds.has(id)||!HASH.test(hash??'')||seenHashes.has(hash))
   throw Error('enlace_no_conciliado');
  const issued=ms(row.emitido_en),expiry=ms(row.vence_en),revoked=row.revocado_en;
  if(!Number.isFinite(issued)||!Number.isFinite(expiry)||expiry<=issued||expiry-issued>Links.MAX_SECONDS*1000||
     (row.estado==='active'?revoked!==null:row.estado!=='revoked'||!Number.isFinite(ms(revoked))))
   throw Error('vigencia_no_conciliada');
  seenIds.add(id);seenHashes.add(hash);
  return Object.freeze({storeId:STORE,branch:BRANCH,orderId:id,tokenHash:hash,status:row.estado,
   issuedAtSeconds:Math.round(issued/1000),expiresAtSeconds:Math.round(expiry/1000),revokedAt:revoked});
 });
}

// Both the old signed link and its unchanged persisted fingerprint are required.
export async function verificarEnlaceRomoPersistido({token,secret,nowSeconds,leerEnlace}={}){
 const decoded=Links.verifyLink(token,secret,{atSeconds:nowSeconds});
 if(decoded?.storeId!==STORE||typeof leerEnlace!=='function')return null;
 const saved=await leerEnlace(decoded.orderId);
 if(saved?.branch!==BRANCH||
    (saved.issuedAtSeconds!==undefined&&saved.issuedAtSeconds!==decoded.issuedAtSeconds)||
    !Links.matchesPersistedLink(decoded,saved,{atSeconds:nowSeconds}))return null;
 return decoded;
}

export function resumenEnlacesHeredadosRomo(enlaces,solicitudes,ahora=Date.now()){
 const docs=proyectarEnlacesHeredadosRomo(enlaces,solicitudes);
 const now=Math.floor(ahora/1000);
 const revocados=docs.filter(x=>x.status==='revoked').length;
 const vigentes=docs.filter(x=>x.status==='active'&&x.expiresAtSeconds>now).length;
 return Object.freeze({total:docs.length,revocados,vigentes,vencidos:docs.length-revocados-vigentes});
}
