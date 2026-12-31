/* Uki Sushi — protocolo de foto completa CIFRADA por sucursal, solo habilitar tras autorizar reglas de producción.
 * No conectar con pedidos reales hasta probar reglas y recuperación de datos.
 * 1. Se escriben bloques cifrados e inmutables en una generación nueva.
 * 2. Una transacción mueve el manifiesto SOLO si la revisión esperada coincide.
 * 3. Los clientes leen únicamente la generación confirmada en el manifiesto.
 * Un conflicto nunca sobrescribe silenciosamente los registros ajenos.
 *
 * Requiere:
 *   dividirEstado/reunirEstado de uki-particion-local.js
 *   derivarClave/nuevaSal/nuevaGeneracion/cifrarBloque/descifrarBloque
 *   Firebase SDK: doc/getDocFromServer/writeBatch/runTransaction
 */
export class ErrorSnapshotUki extends Error {
 constructor(codigo,mensaje){super(mensaje);this.name="ErrorSnapshotUki";this.code=codigo;}
}
const RAMAS=Object.freeze({"Uki Regimiento Arica":"regimiento","Uki La Serena":"la-serena"});
const LIMITE_BLOQUES=180;
const TAMANO_BLOQUE_ENCRIPTADO=350000;
const MAX_PARALELO_LOTES=4; // Lotes independientes; todos deben confirmar antes del manifiesto.
const BATCH_SIZE=8; // Asegurar margen para el límite de 20 lecturas de reglas por lote.
const MAX_PARALELO_LECTURA=6;
const fail=(codigo,mensaje)=>{throw new ErrorSnapshotUki(codigo,mensaje)};
const esGeneracion=id=>typeof id==="string"&&/^[a-f0-9]{32}$/.test(id);
const camposManifiesto=data=>data&&
 data.schemaVersion===2&&Number.isSafeInteger(data.rev)&&data.rev>=1&&
 esGeneracion(data.generacion)&&
 typeof data.salt==="string"&&data.salt.length>=20&&data.salt.length<=28&&
 Number.isSafeInteger(data.totalBloques)&&data.totalBloques>=1&&data.totalBloques<=LIMITE_BLOQUES;
export function crearSnapshotsUki({db,auth,api,blocks,codec,controlGuardado=null,preparacionManualMs=45000,subirLoteManual=null,compactarManual=false}){
 if(!db||!auth||!api||!blocks||!codec)fail("CONFIG","Falta configuración");
 for(const p of ["doc","getDocFromServer","writeBatch","runTransaction"])
   if(typeof api[p]!=="function")fail("SDK","Falta API "+p);
 for(const p of ["dividirEstado","reunirEstado"])
   if(typeof blocks[p]!=="function")fail("BLOQUES","Falta "+p);
 for(const p of ["derivarClave","nuevaSal","nuevaGeneracion","cifrarBloque","descifrarBloque"])
   if(typeof codec[p]!=="function")fail("CIFRADO","Falta "+p);
 const nombreRama=s=>{
   if(!Object.prototype.hasOwnProperty.call(RAMAS,s))fail("SUCURSAL","Sucursal no reconocida");
   return RAMAS[s];
 };
 const verificarSesion=()=>{
   if(!auth.currentUser||!auth.currentUser.uid)fail("LOGIN","Primero ingresa con Google");
   return auth.currentUser.uid;
 };
 // Solo resultados de cargar() de esta misma instancia pueden acreditar la
 // lectura anterior. No confiar en estados/revisiones suministrados por el panel.
 // Copia independiente: la propuesta de pago puede modificar objetos anidados.
 const basesMP=new WeakMap();
 // Caché de memoria de una sola generación confirmada por sucursal. Nunca
 // almacena la contraseña ni se usa si cambia usuario, revisión o manifiesto.
 const memoriaMP=new Map();
 function reconocerBaseMP(resultado,uid,sucursal,manifest,primerPaquete){
   const copia=structuredClone(resultado.estado);
   const base={uid,sucursal,revision:resultado.revision,generacion:manifest.generacion,estado:copia};
   basesMP.set(resultado,base);
   memoriaMP.set(sucursal,{...base,salt:manifest.salt,totalBloques:manifest.totalBloques,primerPaquete});
   return resultado;
 }
 const refManifiesto=branch=>api.doc(db,"uki_operacion_v1",branch);
 const refBloque=(branch,generation,index)=>api.doc(db,"uki_operacion_v1",branch,"bloques",generation+"_"+String(index).padStart(4,"0"));
 const validarManifest=(data,branch)=>{
   if(data==null)return {revision:0,manifest:null};
   if(!camposManifiesto(data)||data.branch!==branch)fail("FORMATO","Manifiesto remoto incorrecto");
   return {revision:data.rev,manifest:data};
 };
 async function cargar(sucursal,password,{signal,informa,reutilizarBloques=false,reutilizarBloquesMP=false}={}){
   const uid=verificarSesion(),branch=nombreRama(sucursal);
   const rapida=(reutilizarBloquesMP||(reutilizarBloques&&branch==='regimiento'))&&typeof api.getDocFromCache==='function';
   const quedoVigente=()=>{
     if(signal?.aborted)fail('CARGA_CANCELADA','Se interrumpió la lectura de la nube.');
     if(rapida&&auth.currentUser?.uid!==uid)fail('LOGIN','La sesión Google cambió durante la lectura.');
   };
   quedoVigente();
   const manifestSnap=await api.getDocFromServer(refManifiesto(branch));
   quedoVigente();
   if(rapida&&(manifestSnap.metadata?.fromCache||manifestSnap.metadata?.hasPendingWrites))
     fail("PENDIENTE","No se confirmó la revisión vigente desde el servidor.");
   const {revision,manifest}=validarManifest(manifestSnap.exists()?manifestSnap.data():null,branch);
   if(!manifest)return {revision:0,estado:null};
   const servidorConfirmado=manifestSnap.metadata?.fromCache===false&&manifestSnap.metadata?.hasPendingWrites===false;
   const previa=reutilizarBloquesMP&&servidorConfirmado?memoriaMP.get(sucursal):null;
   if(previa&&previa.uid===uid&&previa.revision===revision&&previa.generacion===manifest.generacion&&previa.salt===manifest.salt&&previa.totalBloques===manifest.totalBloques){
     // Verificar de nuevo la contraseña contra el ciphertext autenticado de
     // ESTA generación. No se confía en la memoria si el descifrado falla.
     try{
       const clave=await codec.derivarClave(password,manifest.salt);quedoVigente();
       await codec.descifrarBloque({clave,branch,generacion:manifest.generacion,registro:JSON.parse(previa.primerPaquete)});quedoVigente();
       const resultado={revision,estado:structuredClone(previa.estado),generacion:manifest.generacion};
       basesMP.set(resultado,{uid,sucursal,revision,generacion:manifest.generacion,estado:structuredClone(previa.estado)});
       informa?.(manifest.totalBloques,manifest.totalBloques);
       return resultado;
     }catch{quedoVigente();}
   }
   informa?.(0,manifest.totalBloques);
   const derivando=Promise.resolve(codec.derivarClave(password,manifest.salt));
   if(rapida)void derivando.catch(()=>{}); // La clave y las lecturas pueden avanzar a la vez.
   else await derivando;
   const resultados=new Array(manifest.totalBloques);
   let siguiente=0,leidos=0,primerPaquete=null;
   async function abrirBloque(snap,i){
     quedoVigente();
     if(!snap.exists())fail("INCOMPLETO","Falta parte "+i+" del respaldo remoto");
     const doc=snap.data();
     if(doc.branch!==branch||doc.generacion!==manifest.generacion||
        doc.indice!==i||doc.formato!=="uki-cloud-chunk-v1"||
        typeof doc.paquete!=="string"||doc.paquete.length>TAMANO_BLOQUE_ENCRIPTADO)
       fail("FORMATO","Bloque remoto no coincide");
     if(i===0)primerPaquete=doc.paquete;
     const clave=await derivando;
     quedoVigente();
     return codec.descifrarBloque({clave,branch,generacion:manifest.generacion,registro:JSON.parse(doc.paquete)});
   }
   async function leerBloque(i){
     const ref=refBloque(branch,manifest.generacion,i);
     if(rapida){
       try{
         const local=await api.getDocFromCache(ref);
         quedoVigente();
         // Solo ciphertext inmutable de la generación que acaba de confirmar el servidor.
         if(local.exists()&&local.metadata?.hasPendingWrites===false)return await abrirBloque(local,i);
       }catch{quedoVigente();}
     }
     return abrirBloque(await api.getDocFromServer(ref),i);
   }
   async function trabajador(){
     while(siguiente<manifest.totalBloques){
       quedoVigente();
       const i=siguiente++;
       const decrypted=await leerBloque(i);
       quedoVigente();
       resultados[i]=decrypted;
       if(informa)informa(++leidos,manifest.totalBloques);
     }
   }
   await Promise.all(Array.from({length:Math.min(manifest.totalBloques,MAX_PARALELO_LECTURA)},()=>trabajador()));
   quedoVigente();
   const estado=blocks.reunirEstado(resultados,sucursal);
   if(!estado||estado.suc!==sucursal)fail("SUCURSAL","Los datos corresponden a otra sucursal");
   const resultado={revision,estado};
   if(servidorConfirmado&&primerPaquete&&auth.currentUser?.uid===uid)
     reconocerBaseMP(resultado,uid,sucursal,manifest,primerPaquete);
   return resultado;
 }
 async function inspeccionar(sucursal){
   const uid=verificarSesion(),branch=nombreRama(sucursal);
   const snap=await api.getDocFromServer(refManifiesto(branch));
   if(verificarSesion()!==uid)fail("LOGIN","La sesión cambió durante la comprobación.");
   if(snap.metadata?.fromCache||snap.metadata?.hasPendingWrites)
     fail("PENDIENTE","Esperando la revisión confirmada del servidor.");
   const {revision,manifest}=validarManifest(snap.exists()?snap.data():null,branch);
   return {sucursal,revision,generacion:manifest?.generacion??null};
 }
 const faseDoble=Symbol("doble");
 async function guardar({[faseDoble]:doble,sucursal,password,revisionEsperada,estado,identificarIntento,preparacionMpMs=0,mpVigente=null,mpAntesCommit=null,mpBaseConfirmada=null}){
   const uid=verificarSesion(),branch=nombreRama(sucursal);
   if(!Number.isSafeInteger(revisionEsperada)||revisionEsperada<0)
     fail("REVISION","Revisión local incorrecta");
   if(!estado||estado.suc!==sucursal)fail("SUCURSAL","Los datos mezclan locales");
   // Limitar esperas de preparación para todos los medios ANTES de publicar el manifiesto.
   // Un lote tardío solo puede dejar bloques huérfanos de una generación nueva.
   // Nunca abandonar por timeout una transacción de manifiesto ya iniciada.
   const mpPreparacion=Number.isFinite(preparacionMpMs)&&preparacionMpMs>0&&typeof mpVigente==='function';
   const comprobarMP=()=>{
     if(mpPreparacion&&(verificarSesion()!==uid||!mpVigente()))fail("PENDIENTE","Recepción MP interrumpida antes de publicar la caja.");
   };
   const limitePreparacion=mpPreparacion?preparacionMpMs:(Number.isFinite(preparacionManualMs)&&preparacionManualMs>0?preparacionManualMs:45000);
   const esperarMP=async (promesa,etapa="preparación")=>{
     let timer;
     try{
       const resultado=await Promise.race([promesa,new Promise((_,reject)=>{
         timer=setTimeout(()=>reject(new ErrorSnapshotUki(mpPreparacion?"MP_PREPARACION_TIMEOUT":"PENDIENTE",mpPreparacion?"La preparación MP no respondió; se comprobará la revisión antes de reintentar.":"Sin respuesta en "+etapa+"; se comprobará la revisión antes de reintentar.")),limitePreparacion);
       })]);
       comprobarMP();return resultado;
     }finally{clearTimeout(timer);}
   };
   comprobarMP();
   const estadoCifrado=structuredClone(estado);
   const piezas=blocks.dividirEstado(estadoCifrado,sucursal,{compactar:!mpPreparacion&&compactarManual});
   if(!piezas.length||piezas.length>LIMITE_BLOQUES)
     fail("CUOTA","Demasiados bloques. Descarga un respaldo y consulta antes de continuar.");
   // Si ya hay una generación, conservar su SAL. Así otra persona con la misma
   // contraseña puede descifrarla. No se publica la contraseña ni la clave.
   const manifestSnap=await esperarMP(api.getDocFromServer(refManifiesto(branch)),"lectura de la revisión Firebase");
   if(manifestSnap.metadata?.fromCache||manifestSnap.metadata?.hasPendingWrites)fail('PENDIENTE','Esperando la revisión confirmada del servidor.');
   const origen=validarManifest(manifestSnap.exists()?manifestSnap.data():null,branch);
   if(origen.revision!==revisionEsperada)
     fail("CONFLICTO","Otro equipo guardó cambios. Recarga antes de intentar guardar.");
   // Usa la última revisión realmente almacenada, no el borrador visible.
   // Reutilizar únicamente una imagen confirmada de la misma generación del servidor.
   // No se confía en la copia editable ni en una revisión local sin confirmar.
   const mem=memoriaMP.get(sucursal);
   const memoriaVerificada=!mpPreparacion&&manifestSnap.metadata?.fromCache===false&&manifestSnap.metadata?.hasPendingWrites===false&&
     mem?.uid===uid&&mem.revision===origen.revision&&mem.generacion===origen.manifest?.generacion&&
     mem.salt===origen.manifest?.salt&&mem.totalBloques===origen.manifest?.totalBloques?mem:null;
   const proteger=controlGuardado?.activo?.({operacionMP:mpPreparacion})===true;
   let anterior=null,firmaPropuesta=null;
   if(proteger){
     if(typeof controlGuardado.validar!=='function')fail('TRANSFERENCIA_PENDIENTE','Control de guardado no disponible');
     firmaPropuesta=JSON.stringify(estado);
     if(JSON.stringify(estadoCifrado)!==firmaPropuesta)fail("PENDIENTE","La propuesta cambió antes de cifrar.");
     if(origen.revision===0)fail('TRANSFERENCIA_PENDIENTE','Primero valida la revisión inicial de esta sucursal');
     const acreditada=mpPreparacion&&mpBaseConfirmada&&basesMP.get(mpBaseConfirmada);
     if(acreditada&&acreditada.uid===uid&&acreditada.sucursal===sucursal&&
       acreditada.revision===revisionEsperada&&acreditada.generacion===origen.manifest.generacion){
       comprobarMP();anterior=structuredClone(acreditada.estado);
     }else if(!mpPreparacion&&memoriaVerificada){
       anterior=structuredClone(memoriaVerificada.estado);
     }else{
       const base=await esperarMP(cargar(sucursal,password,{reutilizarBloquesMP:mpPreparacion}),"lectura de los bloques del historial");
       if(base.revision!==revisionEsperada||!base.estado)fail('CONFLICTO','La caja cambió durante la comprobación');
       anterior=base.estado;
     }
     const checked=await esperarMP(controlGuardado.validar({anterior,nuevo:estado,sucursal,operacionMP:mpPreparacion}),"verificación de pedidos y pagos");
     if(checked?.ok!==true||JSON.stringify(estado)!==firmaPropuesta)fail('TRANSFERENCIA_PENDIENTE','No se confirmó el estado propuesto');
   }
   const salt=origen.manifest?origen.manifest.salt:codec.nuevaSal();
   const clave=await esperarMP(codec.derivarClave(password,salt),"preparación de la clave de cifrado");
   // Comprobar que la clave sea correcta si ya existe un manifiesto. No basta
   // con derivar una clave cualquiera que cifraría información ilegible.
   if(origen.manifest && origen.manifest.totalBloques>0){
     // La contraseña se valida siempre contra el ciphertext autenticado de esta misma generación.
     let paquete=!mpPreparacion?memoriaVerificada?.primerPaquete:null;
     if(!paquete){
       const oldSnap=await esperarMP(api.getDocFromServer(refBloque(branch,origen.manifest.generacion,0)),"lectura del bloque de comprobación");
       if(!oldSnap.exists())fail("INCOMPLETO","Falta el registro remoto inicial");
       paquete=oldSnap.data().paquete;
     }
     try{
       await esperarMP(codec.descifrarBloque({clave,branch,generacion:origen.manifest.generacion,
         registro:JSON.parse(paquete)}),"comprobación de la contraseña");
     }catch(e){if(["MP_PREPARACION_TIMEOUT","PENDIENTE"].includes(e?.code))throw e;fail("CLAVE","La contraseña no permite abrir los registros existentes")}
   }
   const generacion=codec.nuevaGeneracion();
   if(!esGeneracion(generacion)||origen.manifest?.generacion===generacion)
      fail("GENERACION","Generación no válida");
   identificarIntento?.(generacion);
   const encrypted=await esperarMP(Promise.all(piezas.map(async (p,i)=>{
     const r=await codec.cifrarBloque({clave,branch,generacion,bloque:p});
     const paquete=JSON.stringify(r);
     if(paquete.length>TAMANO_BLOQUE_ENCRIPTADO)
       fail("CUOTA","Un bloque cifrado supera el tamaño permitido");
     return {branch,generacion,indice:i,formato:"uki-cloud-chunk-v1",paquete};
   })));
   // Subir bloques inmutables. Los fallos dejan una generación huérfana,
   // NUNCA publican un manifiesto parcial.
   const subirLote=async start=>{
     if(verificarSesion()!==uid)fail("LOGIN","La sesión cambió durante el guardado.");comprobarMP();
     if(!mpPreparacion&&subirLoteManual){
       await subirLoteManual({uid,branch,generacion,registros:encrypted.slice(start,start+BATCH_SIZE)});
       return;
     }
     const batch=api.writeBatch(db);
     for(let j=start;j<Math.min(start+BATCH_SIZE,encrypted.length);j++)
       batch.set(refBloque(branch,generacion,j),encrypted[j]);
     await esperarMP(batch.commit(),"subida de bloques cifrados");
   };
   const paralelo=!mpPreparacion&&subirLoteManual?2:MAX_PARALELO_LOTES;
   for(let inicio=0;inicio<encrypted.length;inicio+=BATCH_SIZE*paralelo){
     const lotes=[];
     for(let n=0;n<paralelo&&inicio+n*BATCH_SIZE<encrypted.length;n++)
       lotes.push(subirLote(inicio+n*BATCH_SIZE));
     // Incluso si falla un lote, no publicar ni intentar otro grupo.
     const resultados=await Promise.allSettled(lotes);
     const fallo=resultados.find(x=>x.status==='rejected'&&String(x.reason?.code||'').split('/').at(-1)==='resource-exhausted')||resultados.find(x=>x.status==='rejected');
     if(fallo)throw fallo.reason;
     comprobarMP();
   }
   // Verificación final de solo lectura; ninguna confirmación de banco se
   // solicita aquí ni se vuelve a cobrar. No hacer llamadas externas dentro
   // de la transacción reintentable de Firestore.
   if(proteger){
     if(controlGuardado.activo({operacionMP:mpPreparacion})!==true||JSON.stringify(estado)!==firmaPropuesta)
       fail('TRANSFERENCIA_PENDIENTE','El pedido cambió durante el guardado');
     const checked=await esperarMP(controlGuardado.validar({anterior,nuevo:estado,sucursal,operacionMP:mpPreparacion}),"verificación de pedidos y pagos");
     if(checked?.ok!==true||JSON.stringify(estado)!==firmaPropuesta)
       fail('TRANSFERENCIA_PENDIENTE','No se pudo verificar el abono antes de confirmar la caja');
   }
   // Commit final de solo un documento. Firestore reintenta la transacción
   // y vuelve a leer la revisión, impidiendo perder modificaciones concurrentes.
   comprobarMP();
   if(verificarSesion()!==uid)fail("LOGIN","La sesión cambió durante el guardado.");
   try{
     if(doble===true)return {branch,uid,revisionEsperada,manifest:{branch,schemaVersion:2,rev:revisionEsperada+1,generacion,salt,totalBloques:encrypted.length,actualizadoPor:uid}};
     const committed=await api.runTransaction(db,async t=>{
       comprobarMP();
       const live=await t.get(refManifiesto(branch));
       comprobarMP();
       const now=validarManifest(live.exists()?live.data():null,branch);
       if(now.revision!==revisionEsperada)
         fail("CONFLICTO","Otro equipo guardó primero. Tus datos no han sobrescrito los suyos.");
       // La lectura de la transacción puede tardar por la red. No bloquear
       // la interfaz hasta que exista una revisión comprobada y se vaya a
       // publicar el manifiesto. No hay await entre el guardia y la escritura.
       if(mpPreparacion&&typeof mpAntesCommit==="function"){
         if(mpAntesCommit()!==true)fail("PENDIENTE","Recepción MP aplazada por un cambio local.");
         comprobarMP();
       }
       const rev=revisionEsperada+1;
       t.set(refManifiesto(branch),{branch,schemaVersion:2,rev,generacion,
         salt,totalBloques:encrypted.length,actualizadoPor:uid});
       return rev;
     },...(mpPreparacion?[{maxAttempts:1}]:[]));
     if(auth.currentUser?.uid===uid){
       // Los lotes y la publicación del manifiesto ya fueron confirmados.
       // La siguiente lectura comprueba el manifiesto servidor y la clave.
       const resultado={revision:committed,estado:estadoCifrado};
       reconocerBaseMP(resultado,uid,sucursal,{generacion,salt,totalBloques:encrypted.length},encrypted[0].paquete);
     }
     return {revision:committed,generacion,bloques:encrypted.length};
   }catch(e){
     const code=String(e?.code||"").split("/").at(-1);
     if(["CONFLICTO","permission-denied","unauthenticated","resource-exhausted"].includes(code))throw e;
     fail("PENDIENTE","No se pudo confirmar la publicación de la revisión en Firebase. Comprueba el estado remoto antes de reintentar.");
   }
 }
 async function sincronizarPar({clave,modificar,vigente}){
   const uid=verificarSesion(),locales=Object.keys(RAMAS);
   function comprobar(){
    if(verificarSesion()!==uid||vigente()!==true)fail("CONFLICTO","Revisa la sesión antes de continuar");
   }
   comprobar();
   const lecturas=await Promise.all(locales.map(s=>cargar(s,clave(s))));
   comprobar();
   if(lecturas.some(x=>!x.estado||!x.revision))fail("SUCURSAL","Falta una sucursal");
   const estados=lecturas.map(x=>structuredClone(x.estado));
   const resultado=modificar(estados,lecturas.map(x=>x.revision));
   if(resultado?.repetido)return resultado;
   if(resultado?.confirmar!==true)fail("PENDIENTE","Operación no confirmada");
   const preparados=await Promise.all(locales.map((s,i)=>guardar({[faseDoble]:true,sucursal:s,estado:estados[i],revisionEsperada:lecturas[i].revision,password:clave(s)})));
   comprobar();
   await api.runTransaction(db,async t=>{
    const docs=await Promise.all(preparados.map(x=>t.get(refManifiesto(x.branch))));
    comprobar();
    preparados.forEach((x,i)=>{
     const d=docs[i];
     if(x.uid!==uid||!d.exists()||validarManifest(d.data(),x.branch).revision!==x.revisionEsperada)
      fail("CONFLICTO","Otro equipo guardó primero. Vuelve a revisar el pedido.");
    });
    preparados.forEach(x=>t.set(refManifiesto(x.branch),x.manifest));
   });
   return resultado;
 }
 return Object.freeze({cargar,guardar,inspeccionar,sincronizarPar});
}

