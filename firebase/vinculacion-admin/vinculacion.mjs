import {derivarClave,descifrarBloque} from './uki-cifrado-bloques.mjs';
const PROJECT='uki-panel-f4909';
const ADMIN_HASH='e318cb6c1c1a3efd9ecada0406f0ea6c72b415542b824dee8cf8b23c500e743d';
export async function esCorreoAdmin(email){
 if(typeof email!=='string')return false;
 const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(email));
 return Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('')===ADMIN_HASH;
}
const SUCURSALES=new Set(['regimiento','la-serena']);
const reject=code=>{throw Object.assign(new Error(code),{code})};
export function crearComprobador({projectId,auth,leer}) {
 if(projectId!==PROJECT||typeof leer!=='function'||!auth)reject('config');
 let busy=false;
 async function comprobar(sucursal,clave){
  if(busy)reject('en-curso');
  if(!SUCURSALES.has(sucursal)||typeof clave!=='string'||clave.length<12)reject('entrada');
  busy=true;
  try{
   const user=auth.currentUser;
   if(!user||!(await esCorreoAdmin(user.email))||user.emailVerified!==true)reject('acceso');
   const uid=user.uid;
   const verificar=async()=>{
    if(auth.currentUser?.uid!==uid)reject('sesion');
    const token=await user.getIdTokenResult();
    if(token.signInProvider!=='google.com'||token.claims.email_verified!==true||!(await esCorreoAdmin(token.claims.email)))reject('acceso');
    if(auth.currentUser?.uid!==uid)reject('sesion');
   };
   await verificar();
   const path=['uki_operacion_v1',sucursal];
   const m=await leer(path);
   if(!m||m.branch!==sucursal||m.schemaVersion!==2||!Number.isSafeInteger(m.rev)||m.rev<1||
     !/^[a-f0-9]{32}$/.test(m.generacion)||typeof m.salt!=='string'||m.salt.length!==24||
     !Number.isSafeInteger(m.totalBloques)||m.totalBloques<1||m.totalBloques>180)reject('formato');
   await verificar();
   const b=await leer([...path,'bloques',m.generacion+'_0000']);
   if(!b||b.branch!==sucursal||b.generacion!==m.generacion||b.indice!==0||
      b.formato!=='uki-cloud-chunk-v1'||typeof b.paquete!=='string'||b.paquete.length>=350000)reject('bloque');
   try{
    const key=await derivarClave(clave,m.salt);
    // Autenticar un bloque; no reconstruir, mostrar ni conservar datos de clientes.
    await descifrarBloque({clave:key,branch:sucursal,generacion:m.generacion,registro:JSON.parse(b.paquete)});
   }catch{reject('clave-o-bloque')}
   await verificar();
   const latest=await leer(path);
   await verificar();
   if(!latest||['branch','schemaVersion','rev','generacion','salt','totalBloques'].some(k=>latest[k]!==m[k]))reject('revision-cambio');
   return Object.freeze({sucursal,revision:m.rev,bloques:m.totalBloques,lecturas:3,soloLectura:true});
  }finally{busy=false;clave=undefined}
 }
 return Object.freeze({comprobar});
}
