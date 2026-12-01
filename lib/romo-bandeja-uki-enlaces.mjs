import {createHmac} from 'node:crypto';
import Links from './seguimiento-enlaces-seguros-v1.cjs';
import {verificarEnlaceRomoPersistido} from './romo-seguimiento-enlaces-heredados.mjs';

const STORE='romo:serena',BRANCH='serena';
const REQUEST_KEY=/^[A-Za-z0-9_-]{32,100}$/;
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const ROOT='romo_bandeja_uki_v1/serena/seguimiento-enlaces/';
const TAG=Buffer.from('ROMOUKI1');
const seconds=ms=>Math.floor(ms/1000);
const get=async(tx,ref)=>{const s=await tx.get(ref);return s.exists?s.data():null;};
export function esEnlaceBandejaRomoUki(token,verificado){
 return verificado?.storeId===STORE&&
  Buffer.from(token.split('.')[5]||'','base64url').subarray(0,TAG.length).equals(TAG);
}

// El formato del enlace es el mismo que ya admite la carta. El nonce es
// independiente de los enlaces anteriores, y la consulta exige huella guardada.
export function crearEnlacesBandejaRomoUki({db,secret}={}){
 if(db?.projectId!=='romo-sushi-la-serena'||typeof secret!=='string'||!/^[0-9a-f]{64}$/i.test(secret))
  throw Error('Seguimiento Romo no configurado');
 const ref=id=>db.doc(ROOT+id);
 function build({id,key,createdAt}){
  if(typeof id!=='string'||!UUID.test(id)||typeof key!=='string'||!REQUEST_KEY.test(key))
   throw Error('Solicitud no verificable para seguimiento');
  const nonceBytes=Buffer.concat([TAG,createHmac('sha256',Buffer.from(secret,'hex'))
   .update('seguimiento/romo-uki-firebase/v1/'+id+'/'+key).digest().subarray(0,18-TAG.length)]);
  return Links.issueLink({storeId:STORE,orderId:id,issuedAtSeconds:seconds(Date.parse(createdAt)),nonceBytes},secret);
 }
 async function verificar(tx,token,ahora){
  const v=Links.verifyLink(token,secret,{atSeconds:seconds(ahora)});
  if(!esEnlaceBandejaRomoUki(token,v))return {origen:'invalido'};
  const link=await get(tx,ref(v.orderId));
  if(!link)return {origen:'no_encontrado'};
  const confirmado=await verificarEnlaceRomoPersistido({token,secret,nowSeconds:seconds(ahora),leerEnlace:()=>link});
  return confirmado?{origen:'firebase',id:confirmado.orderId}:{origen:'invalido'};
 }
 return Object.freeze({
  preparar(datos){
   const link=build(datos);
   return {ref:ref(datos.id),token:link.token,
    doc:{storeId:STORE,branch:BRANCH,orderId:link.orderId,tokenHash:link.tokenHash,
     issuedAtSeconds:link.issuedAtSeconds,expiresAtSeconds:link.expiresAtSeconds,status:'active',revokedAt:null}};
  },
  verificar,
  async recuperar(tx,datos,ahora){
   const issued=build(datos);
   return (await verificar(tx,issued.token,ahora)).origen==='firebase'?issued.token:null;
  }
 });
}
