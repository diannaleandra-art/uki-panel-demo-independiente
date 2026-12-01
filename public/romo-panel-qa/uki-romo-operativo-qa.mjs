/**
 * ROMO · cliente INTERNO del MISMO panel Uki. Sin otro panel.
 *
 * Orquesta carga/guardado de una copia total cifrada de Romo.
 * Los métodos cifrar/descifrar se pasan desde el panel Uki EXISTENTE,
 * para reutilizar exactamente su AES-GCM, PBKDF2 y validación de estado.
 * El servidor SOLO recibe el sobre cifrado y número de revisión.
 *
 * Desactivado en QA hasta publicar una API segura y aprobar la conexión.
 */
export const ROMO_OPERATIVO_SUCURSAL_QA='Romo’s Sushi La Serena';
export const ROMO_OPERATIVO_ID_QA='romo:serena';
const ROMO_OPERATIVO_ENDPOINT_QA='/api/romo-estado-cifrado-panel-qa';

export class RomoGuardarConflictoQA extends Error{
 constructor(){super('Romo cambió en otro teléfono. Recarga antes de guardar.');this.code='REVISION_CONFLICTO';}
}
export function crearPuenteRomoOperativoQA({
 endpoint=ROMO_OPERATIVO_ENDPOINT_QA,
 getGoogleToken=()=>window.ukiInventarioToken?.(),
 fetchFn=fetch,
 cifrar,descifrar,validarEstado
}={}){
 if(typeof cifrar!=='function'||typeof descifrar!=='function'||typeof validarEstado!=='function')
  throw new Error('El cifrado y validación deben provenir del panel Uki existente');
 const disponible=()=>Boolean(ROMO_OPERATIVO_ENDPOINT_QA)&&endpoint===ROMO_OPERATIVO_ENDPOINT_QA;
 // Solo el GET autorizado puede informar si la escritura está permitida.
 // Sin confirmar capacidad, jamás se envía un POST, aunque la UI tenga botones.
 let escrituraPermitida=false;
 const escrituraHabilitada=()=>escrituraPermitida===true;
 const request=async(method,body,{soloRevision=false}={})=>{
  if(!disponible())throw new Error('Operaciones de Romo no habilitadas');
  if(method==='GET'&&!soloRevision)escrituraPermitida=false;
  if(method==='POST'&&!escrituraHabilitada())
   throw Error('Romo está en modo consulta. No se envió ningún cambio a Neon.');
  const token=await getGoogleToken();
  if(typeof token!=='string'||token.length<30)throw new Error('Utiliza el mismo acceso Google de Uki');
  const response=await fetchFn(soloRevision?endpoint+'?soloRevision=1':endpoint,{
   method,headers:{
    Authorization:'Bearer '+token,
    ...(method==='POST'?{'Content-Type':'application/json'}:{})
   },
   ...(method==='POST'?{body:JSON.stringify(body)}:{}),
   cache:'no-store',credentials:'same-origin'
  });
  if(response.status===409)throw new RomoGuardarConflictoQA();
  if(!response.ok)throw new Error('No se confirmó el acceso o guardado de Romo');
  const value=await response.json();
  if(value?.ok!==true||value.storeId!==ROMO_OPERATIVO_ID_QA||
     !Number.isSafeInteger(value.revision)||value.revision<0)
   throw new Error('Respuesta operativa Romo inválida');
  if(method==='GET')escrituraPermitida=value.escrituraHabilitada===true;
  return value;
 };
 return Object.freeze({
  disponible,escrituraHabilitada,
  async cargarRevision(){
   // Mantener la capacidad anterior mientras corre la consulta de fondo.
   // Una respuesta fallida o sin permiso sigue dejando el panel en consulta.
   try{
    const result=await request('GET',null,{soloRevision:true});
    return result.revision;
   }catch(error){escrituraPermitida=false;throw error;}
  },
  /**
   * Adaptador nuevo para el MISMO cifrado AES-GCM ya usado por Uki.
   * Devuelve el sobre tal cual, sin enviarlo al almacenamiento Uki.
   * La aplicación padre lo descifra con la clave actual en el navegador.
   */
  async cargarSobre(){
   const result=await request('GET');
   if(result.revision===0&&result.snapshot!==null)
    throw new Error('Estado inicial cifrado de Romo inválido');
   if(result.revision>0&&(
       !result.snapshot||result.snapshot.sucursal!==ROMO_OPERATIVO_SUCURSAL_QA||
       result.snapshot.formato!=='uki-v813-browser'||result.snapshot.version!==1))
    throw new Error('La respuesta no corresponde a Romo La Serena');
   return Object.freeze({storeId:ROMO_OPERATIVO_ID_QA,revision:result.revision,
    snapshot:result.snapshot??null,escrituraHabilitada:escrituraPermitida});
  },
  /**
   * Sólo sobre cifrado válido, jamás contraseñas, objeto de pedidos claro,
   * localStorage de Uki ni modificaciones a la nube Firebase de Uki.
   */
  async guardarSobre({expectedRevision,snapshot}={}){
   if(!Number.isSafeInteger(expectedRevision)||expectedRevision<0)
    throw new Error('Revisión de Romo obligatoria');
   if(!snapshot||typeof snapshot!=='object'||Array.isArray(snapshot)||
      snapshot.sucursal!==ROMO_OPERATIVO_SUCURSAL_QA||
      snapshot.formato!=='uki-v813-browser'||snapshot.version!==1||
      typeof snapshot.cifrado!=='string'||!snapshot.cifrado)
    throw new Error('Paquete cifrado Romo inválido');
   const result=await request('POST',{expectedRevision,snapshot});
   if(result.revision!==expectedRevision+1)
    throw new Error('No se confirmó la revisión guardada de Romo');
   return Object.freeze({revision:result.revision});
  },
  async cargar({password}={}){
   if(!disponible())throw new Error('Operaciones de Romo no habilitadas');
   const result=await request('GET');
   if(result.revision===0){
    if(result.snapshot!==null)throw new Error('Estado inicial de Romo incorrecto');
    return Object.freeze({revision:0,estado:null});
   }
   if(!result.snapshot||typeof password!=='string'||password.length<12)
    throw new Error('Contraseña habitual de Uki requerida para abrir Romo');
   const estado=await descifrar(result.snapshot,ROMO_OPERATIVO_SUCURSAL_QA,password);
   if(estado?.suc!==ROMO_OPERATIVO_SUCURSAL_QA||!validarEstado(estado,ROMO_OPERATIVO_SUCURSAL_QA))
    throw new Error('El estado recibido no corresponde a Romo');
   return Object.freeze({revision:result.revision,estado});
  },
  async guardar({estado,password,revision,snapshotAnterior=null}={}){
   if(!disponible())throw new Error('Operaciones de Romo no habilitadas');
   if(!Number.isSafeInteger(revision)||revision<0||
      estado?.suc!==ROMO_OPERATIVO_SUCURSAL_QA||
      !validarEstado(estado,ROMO_OPERATIVO_SUCURSAL_QA)||
      typeof password!=='string'||password.length<12)
    throw new Error('Estado o contraseña de Romo no válido');
   const snapshot=await cifrar(estado,ROMO_OPERATIVO_SUCURSAL_QA,password,snapshotAnterior);
   // Nunca enviar texto de contraseñas o pedidos: solo el objeto cifrado.
   if(snapshot?.sucursal!==ROMO_OPERATIVO_SUCURSAL_QA)
    throw new Error('El cifrado recibido no corresponde a Romo');
   const result=await request('POST',{expectedRevision:revision,snapshot});
   if(result.revision!==revision+1)throw new Error('Revisión guardada incorrecta');
   return Object.freeze({revision:result.revision,snapshot});
  }
 });
}
if(typeof window!=='undefined'){
 window.ukiRomoOperativoDisponibleQA=()=>Boolean(ROMO_OPERATIVO_ENDPOINT_QA);
}
