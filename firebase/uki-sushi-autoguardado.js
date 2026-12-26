/* Uki Sushi — guardado automatico para operacion interna.
 * No escribe sin activación explícita tras leer la revisión remota.
 * Cambios de vista y filtros no generan sincronizaciones.
 * Las fallas conservan la copia local. La reconexión exige una prueba del manifiesto.
 */
const OMITIR=new Set(["vista","pinSuc","codigos","msg","busy","confirmCierre",
 "filtro","filtroFecha","filtroCliente"]);
export function huellaOperativa(estado){
 if(!estado||typeof estado!=="object")throw Error("Estado no disponible");
 const datos={};
 for(const [k,v] of Object.entries(estado))if(!OMITIR.has(k))datos[k]=v;
 return JSON.stringify(datos);
}
export function errorTemporalAutoguardado(e){
 const codigo=String(e?.code||"").split("/").at(-1);
 return ["PENDIENTE","unavailable","deadline-exceeded","network-request-failed"].includes(codigo)||
  e?.name==="NetworkError"||e?.name==="TimeoutError"||
  (e?.name==="TypeError"&&/failed to fetch|load failed|networkerror|network request failed/i.test(e.message||""));
}
const limiteServicio=e=>String(e?.code||"").split("/").at(-1)==="resource-exhausted";
const idGeneracion=x=>typeof x==="string"&&/^[a-f0-9]{32}$/.test(x);
export function crearAutoGuardadoOperativo({guardar,getEstado,avisar,delay=1500,
 scheduler=(fn,ms)=>setTimeout(fn,ms),cancel=id=>clearTimeout(id),puedeEnviar=()=>true,
 leerRemoto=null,conexionDisponible=()=>true,permitirRecuperar=()=>true}){
 if(typeof guardar!=="function"||typeof getEstado!=="function"||typeof avisar!=="function")
  throw Error("Faltan funciones de guardado");
 let sucursal=null,revision=null,huellaGuardada=null,timer=null;
 let activo=false,bloqueado=false,ocupado=false,estado="desactivado",detalleEstado="",token=0,remotoPendiente=null;
 let aceptacionesMP=new Map();
 function registrarAceptacionesMP(copia){
  aceptacionesMP=new Map((copia?.pedidos||[]).filter(p=>p.pagado===true&&p.mpAceptacionPendienteV1===false&&p.mpAceptadoEnV1&&p.mpReference).map(p=>[p.id,[p.mpReference,p.mpAceptadoEnV1]]));
 }
 function aceptacionMPConfirmada(p){
  const a=aceptacionesMP.get(p?.id);
  return !!(activo&&p?.suc===sucursal&&a&&a[0]===p.mpReference&&a[1]===p.mpAceptadoEnV1);
 }
 let guardados=0,enCurso=null,sesionEnCurso=null,enRecuperacion=null,fallido=null,timerReconexion=null,intentosRed=0,avisoRecuperacionPendiente=false;
 // Sin el limite de 10 de QA. Conserva deduplicacion, debounce y parada por conflicto.
 function informar(nuevo,detalle="",recuperado=false){
  estado=nuevo;detalleEstado=detalle;avisar({estado,detalle,revision,sucursal,activo,bloqueado,recuperado});
 }
 function pararTimer(){if(timer!==null){cancel(timer);timer=null;}}
 function detenerReconexion(){
  if(timerReconexion!==null){cancel(timerReconexion);timerReconexion=null;}
 }
 function programarReconexion(){
  if(!fallido||fallido.limiteServicio||timerReconexion!==null||!conexionDisponible()||!permitirRecuperar(sucursal)||intentosRed>=4)return;
  timerReconexion=scheduler(()=>{timerReconexion=null;void recuperar();},1500*(2**intentosRed));
 }
 function desactivar(){
  token++;pararTimer();detenerReconexion();fallido=null;intentosRed=0;avisoRecuperacionPendiente=false;activo=false;bloqueado=false;
  sucursal=null;revision=null;huellaGuardada=null;aceptacionesMP.clear();remotoPendiente=null;informar("desactivado");
 }
 function activar({suc,rev,estadoBase}){
  if(typeof suc!=="string"||!suc||!Number.isSafeInteger(rev)||rev<0)
   throw Error("Primero cargar una revisión segura");
  if(estadoBase?.suc!==suc)throw Error("Sucursal incorrecta");
  desactivar();sucursal=suc;revision=rev;
  huellaGuardada=huellaOperativa(estadoBase);registrarAceptacionesMP(estadoBase);
  activo=true;informar("sincronizado","Nube verificada");
 }
 function cambioLocal(){
  if(!activo||bloqueado)return;
  const actual=getEstado();
  if(!actual||actual.suc!==sucursal){desactivar();return;}
  if(huellaOperativa(actual)===huellaGuardada){
   if(!ocupado){pararTimer();if(estado!=="sincronizado")informar("sincronizado");}return;
  }
  pararTimer();informar("pendiente","Cambios guardados solo en este dispositivo");
  timer=scheduler(()=>{timer=null;return enviar()},delay);
 }
 function enviar({reintento=false}={}){
  const sesion=token;
  if(enCurso){
   if(sesionEnCurso===sesion)return enCurso;
   // Un envío anterior no es el respaldo de esta sesión. Esperarlo y
   // reevaluar la caja vigente, sin reutilizar su revisión ni su copia.
   return enCurso.then(()=>sesion===token&&activo&&!bloqueado?enviar({reintento}):undefined);
  }
  sesionEnCurso=sesion;
  enCurso=Promise.resolve().then(()=>sesion===token?enviarRevision(reintento):undefined)
   .finally(()=>{enCurso=null;sesionEnCurso=null;});
  return enCurso;
 }
 function recuperar({manual=false}={}){
  if(enRecuperacion)return enRecuperacion;
  const sesion=token;
  enRecuperacion=(async()=>{
   if(enCurso)await enCurso;
   const intento=fallido;
   const vigente=()=>!!intento&&fallido===intento&&activo&&bloqueado&&
    token===sesion&&sucursal===intento.sucursal&&revision===intento.revision&&
    getEstado()?.suc===sucursal;
   if(!vigente()||(intento.limiteServicio&&!manual)||!permitirRecuperar(sucursal)||!conexionDisponible())return false;
   detenerReconexion();intentosRed++;
   informar("verificando","Comprobando en la nube el guardado pendiente.");
   try{
    const remoto=await leerRemoto(sucursal);
    if(!vigente())return false;
    if(!permitirRecuperar(sucursal)){
     informar("error","La comprobación quedó en pausa. La copia local se conserva.");
     return false;
    }
    if(remoto?.sucursal!==sucursal||!Number.isSafeInteger(remoto.revision)||remoto.revision<revision||
       (remoto.revision>0&&!idGeneracion(remoto.generacion))){
     fallido=null;
     informar("error","No se pudo comprobar una revisión vigente. La copia local se conserva.");
     return false;
    }
    if(remoto.revision===intento.revision+1&&intento.generacion&&remoto.generacion===intento.generacion){
     fallido=null;bloqueado=false;intentosRed=0;guardados++;
     revision=remoto.revision;huellaGuardada=intento.huella;registrarAceptacionesMP(JSON.parse(intento.huella));
     if(huellaOperativa(getEstado())===huellaGuardada){
      avisoRecuperacionPendiente=false;
      informar("sincronizado","Guardado comprobado al recuperar la conexión.",true);
     }else{avisoRecuperacionPendiente=true;cambioLocal();}
     return estadoActualRespaldado();
    }
    if(remoto.revision!==intento.revision){
     fallido=null;informar("conflicto","Otro equipo guardó cambios. La copia local se conserva sin sobrescribir.");
     return false;
    }
    if(!conexionDisponible()||!puedeEnviar(getEstado())){
     informar("error","Esperando la conexión o la confirmación de la copia local.");
     programarReconexion();return false;
    }
    // La nube sigue exactamente en la revisión esperada. El guardado
    // conservador vuelve a comprobar esa misma revisión en su transacción.
    fallido=null;bloqueado=false;informar("pendiente","Retomando la copia local.");
    await enviar({reintento:true});
    return token===sesion&&estadoActualRespaldado();
   }catch(e){
    if(vigente()){
     if(limiteServicio(e))intento.limiteServicio=true;
     else if(!errorTemporalAutoguardado(e))fallido=null;
     informar("error",limiteServicio(e)?"Firebase indica un límite del servicio. La copia local se conserva; se pausaron los reintentos automáticos.":"No se pudo confirmar el respaldo. La copia local se conserva.");
     programarReconexion();
    }
    return false;
   }
  })().finally(()=>{enRecuperacion=null;});
  return enRecuperacion;
 }
 async function confirmar(suc,coincide){
  const vigente=()=>activo&&!bloqueado&&sucursal===suc&&coincide(getEstado());
  // Esperar el commit ya iniciado. Podía contener una edición anterior.
  if(enCurso)await enCurso;
  if(!vigente())return false;
  if(!estadoActualRespaldado())await enviar();
  return vigente()&&estadoActualRespaldado();
 }
 async function enviarRevision(reintento=false){
  if(!activo||bloqueado||ocupado)return;

  const copia=getEstado();
  if(!copia||copia.suc!==sucursal){desactivar();return;}
  const huella=huellaOperativa(copia);
  if(huella===huellaGuardada){
   const recuperado=reintento||avisoRecuperacionPendiente;
   avisoRecuperacionPendiente=false;
   if(estado!=="sincronizado")informar("sincronizado","",recuperado);
   return;
  }
  // Un nuevo guardado local, si se confirma, volverá a programar el envío.
  if(!puedeEnviar(copia))return;
  const revisionOriginal=revision,id=token,intento={sucursal,revision,huella,generacion:null};
  ocupado=true;informar("guardando","Guardando copia cifrada");
  try{
   const r=await guardar({sucursal,revisionEsperada:revisionOriginal,estado:copia,
    identificarIntento:g=>{if(idGeneracion(g))intento.generacion=g;}
   });
   if(id!==token||!activo||sucursal!==copia.suc)return;
   if(!Number.isSafeInteger(r?.revision)||r.revision!==revisionOriginal+1)
    throw Object.assign(Error("Revisión de guardado inesperada"),{code:"REVISION"});
   revision=r.revision;huellaGuardada=huella;registrarAceptacionesMP(copia);guardados++;intentosRed=0;
   const recuperado=reintento||avisoRecuperacionPendiente;
   avisoRecuperacionPendiente=false;
   informar("sincronizado","Guardado confirmado en Firebase",recuperado);
  }catch(e){
   if(id!==token||!activo)return;
   bloqueado=true;pararTimer();
   const tipo=e?.code==="CONFLICTO"?"conflicto":"error";
   const recuperable=tipo==="error"&&typeof leerRemoto==="function"&&(errorTemporalAutoguardado(e)||limiteServicio(e));
   intento.limiteServicio=limiteServicio(e);
   fallido=recuperable?intento:null;
   informar(tipo,recuperable?"Guardado sin confirmar. "+(intento.limiteServicio?"Firebase indica un límite del servicio. Se pausaron los reintentos automáticos; conserva la copia local.":(e?.name==="ErrorSnapshotUki"?String(e.message||"")+" ":"")+"Se comprobará al recuperar la conexión.") :
    "Se conservan los cambios locales sin sobrescribir la nube: "+String(e?.message||e));
   programarReconexion();
  }finally{
   ocupado=false;
   if(id===token&&activo&&!bloqueado&&remotoPendiente!==null&&remotoPendiente>revision){
     bloqueado=true;pararTimer();
     informar("conflicto","Se detectó una revisión remota más reciente. Mantén esta copia local.");
   }else if(id===token&&activo&&!bloqueado&&huellaOperativa(getEstado())!==huellaGuardada){
     cambioLocal();
   }
   remotoPendiente=null;
  }
 }
 function revisionRemota(rev){
  if(!activo||bloqueado||!Number.isSafeInteger(rev)||rev<=revision)return;
  if(ocupado&&sesionEnCurso===token){remotoPendiente=Math.max(remotoPendiente||0,rev);return;} // Comprobar después del commit propio.
  bloqueado=true;pararTimer();
  informar("conflicto","Otro equipo guardó una revisión más reciente. Recarga la nube antes de seguir.");
 }
 // Un indicador visual "sincronizado" no alcanza: el registro recién editado
 // debe coincidir también con la huella exacta del último guardado remoto.
 function estadoActualRespaldado(){
  if(!activo||bloqueado||ocupado||estado!=="sincronizado"||huellaGuardada===null)return false;
  try{
   const actual=getEstado();
   return !!actual&&actual.suc===sucursal&&huellaOperativa(actual)===huellaGuardada;
  }catch{return false;}
 }
 function resumen(){return Object.freeze({estado,revision,sucursal,activo,bloqueado,ocupado,guardados,
  actualRespaldado:estadoActualRespaldado(),recuperable:!!fallido,detalle:detalleEstado});}
 // Copia independiente de la revisión exacta confirmada, para conciliar sin pisar cambios.
 function baseConfirmada(){return activo&&huellaGuardada!==null?JSON.parse(huellaGuardada):null;}
 return Object.freeze({activar,desactivar,cambioLocal,revisionRemota,enviar,confirmar,recuperar,resumen,baseConfirmada,aceptacionMPConfirmada});
}

