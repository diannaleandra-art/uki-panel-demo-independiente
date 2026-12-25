/* Recuperación local cifrada de un pedido nuevo NO pagado. No toca caja,
 * no conserva confirmaciones bancarias ni reintenta ninguna escritura. */
let ukiCheckpointTimer=null,ukiCheckpointGeneracion=0;
const ukiCheckpointKey=s=>'uki-borrador-sesion-v1:'+s;
const ukiCheckpointAAD=s=>new TextEncoder().encode(ukiCheckpointKey(s));
function ukiCheckpointElegible(){
 return !UKI_RECEPCION_MODO&&!!S.suc&&!!claveSesion&&S.vista==='nuevo'&&!D.editando&&!D.pagado&&
 !D.retiroRapido&&!D.cartaSolicitudRemotaId&&!ukiCartaRemotaActiva&&!ukiSolicitudWhatsAppActiva&&!D.qrSolicitudes?.length&&
 !ukiBorradorActivo&&!ukiGuardadoSolicitudEnCurso&&!(typeof ukiRomoManualActual==="function"&&ukiRomoManualActual())&&ukiBorradorTieneContenido();
}
function ukiCheckpointEliminar(){
 clearTimeout(ukiCheckpointTimer);ukiCheckpointGeneracion++;
 try{if(S.suc)sessionStorage.removeItem(ukiCheckpointKey(S.suc));}catch{}
}
function ukiCheckpointProgramar(){
 clearTimeout(ukiCheckpointTimer);
 if(S.suc&&S.vista==="nuevo"&&(D.pagado||D.editando||D.retiroRapido)){ukiCheckpointEliminar();return;}
 if(!ukiCheckpointElegible())return;
 ukiCheckpointTimer=setTimeout(()=>void ukiCheckpointGuardar(),500);
}
async function ukiCheckpointGuardar(){
 if(!ukiCheckpointElegible())return;
 const suc=S.suc,key=claveSesion,gen=++ukiCheckpointGeneracion;
 // Sólo campos de preparación; el pago se debe confirmar nuevamente.
 const datos=Object.fromEntries(['texto','fecha','cliente','telefono','codigoCarta','codigoCliente','sucursalCarta','mesaReferencia','modalidad','envio','kmRecorrido','medio','medioEnvio','items','marcaCarta','retiroRapido'].filter(k=>D[k]!==undefined).map(k=>[k,D[k]]));
 const raw=JSON.stringify({datos,modo:modoNuevo,compositor:ukiCamposEnProceso(),fecha:Date.now()});
 if(raw.length>100000)return;
 try{
  const iv=crypto.getRandomValues(new Uint8Array(12));
  const cifrado=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:ukiCheckpointAAD(suc)},key,new TextEncoder().encode(raw));
  if(gen===ukiCheckpointGeneracion&&S.suc===suc&&claveSesion===key&&ukiCheckpointElegible())
   sessionStorage.setItem(ukiCheckpointKey(suc),JSON.stringify({iv:ukiB64(iv),cifrado:ukiB64(cifrado)}));
 }catch{}
}
async function ukiCheckpointRetomar(){
 if(UKI_RECEPCION_MODO||!S.suc||!claveSesion||S.vista!=='inicio')return;
 const suc=S.suc,key=claveSesion;
 try{
  const raw=sessionStorage.getItem(ukiCheckpointKey(suc));if(!raw)return;
  const p=JSON.parse(raw),plano=await crypto.subtle.decrypt({name:'AES-GCM',iv:ukiBytes(p.iv),additionalData:ukiCheckpointAAD(suc)},key,ukiBytes(p.cifrado));
  const b=JSON.parse(new TextDecoder().decode(plano));
  if(S.suc!==suc||claveSesion!==key||S.vista!=='inicio')return;
  if(Date.now()-b.fecha>24*60*60*1000||!Array.isArray(b.datos?.items)){ukiCheckpointEliminar();return;}
  if(!window.confirm('Hay un pedido nuevo sin guardar en este equipo. ¿Retomarlo? No se ha confirmado ningún pago.')){ukiCheckpointEliminar();return;}
  nuevoDraft(); D={...D,...b.datos,pagado:false,editando:null}; modoNuevo=b.modo==='whatsapp'?'whatsapp':b.modo==='retiro'?'retiro':'manual';
  S.vista='nuevo';render();for(const [id,v] of Object.entries(b.compositor||{})){const el=document.getElementById(id);if(el)el.value=v;}
  ukiCheckpointProgramar();
 }catch{}
}
document.addEventListener('input',e=>{if(e.target?.closest?.('#app'))ukiCheckpointProgramar();});
document.addEventListener('change',e=>{if(e.target?.closest?.('#app'))ukiCheckpointProgramar();});
document.addEventListener('visibilitychange',()=>{if(document.hidden)void ukiCheckpointGuardar();});
