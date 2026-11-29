/* Google se autentica en Uki abierto como página principal. La credencial
 * vuelve únicamente al iframe de Uki que abrió la ventana, no a Romo. */
export const UKI_ORIGIN='https://diannaleandra-art.github.io';
const PREFIX='uki-google-la-serena-v1:';
const VALID_NONCE=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const VALID_TICKET=/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/;
const tipo=x=>PREFIX+x;
const error=(code,message)=>Object.assign(Error(message),{code});
const validoTicket=t=>typeof t==='string'&&t.length<=12288&&VALID_TICKET.test(t);

export function abrirGoogleUki({win,abrir,autenticar,random,baseUrl,setTimer=setTimeout,clearTimer=clearTimeout,
 setPoll=setInterval,clearPoll=clearInterval}){
 return new Promise((resolve,reject)=>{
  const nonce=random();
  if(!VALID_NONCE.test(nonce))return reject(error('uki/enlace','No se pudo preparar el acceso seguro.'));
  const url=new URL('./uki-google-la-serena-acceso.html?v=20261129-google4',baseUrl);
  if(url.origin!==UKI_ORIGIN)return reject(error('uki/enlace','Acceso no disponible en este sitio.'));
  url.hash=nonce;
  let ventana,autorizado=false,consumido=false,terminado=false,timer,poll,cierre;
  function salir(e,user){
   if(terminado)return;
   terminado=true;
   win.removeEventListener('message',recibir);
   clearTimer(timer);clearTimer(cierre);clearPoll(poll);
   if(e)reject(e);else resolve(user);
  }
  function enviar(accion){
   try{ventana?.postMessage({type:tipo(accion),nonce},UKI_ORIGIN);}catch{}
  }
  async function recibir(e){
   if(terminado||!ventana||e.origin!==UKI_ORIGIN||e.source!==ventana||e.data?.nonce!==nonce)return;
   const m=e.data;
   if(m.type===tipo('lista')&&!consumido){autorizado=true;enviar('autorizada');return;}
   if(!autorizado||consumido)return;
   if(m.type===tipo('cancelar')){
    salir(error('uki/cancelado','No se inició sesión. Puedes volver a intentarlo.'));
    return;
   }
   if(m.type!==tipo('credencial')||!validoTicket(m.ticket))return;
   consumido=true;clearTimer(cierre);clearPoll(poll);
   try{
    const user=await autenticar(m.ticket);
    if(!user||!user.uid)throw Error('Sin usuario');
    if(terminado)return;
    enviar('conectada');salir(null,user);
   }catch{
    if(terminado)return;
    enviar('fallo');salir(error('uki/google-no-conectado','No se completó Google en la bandeja. Vuelve a iniciar el acceso.'));
   }
  }
  win.addEventListener('message',recibir);
  try{ventana=abrir(url.href);}catch{}
  if(!ventana){salir(error('uki/ventana-bloqueada','No se abrió la ventana de Google. Puedes usar el panel directo de Uki.'));return;}
  timer=setTimer(()=>{enviar('fallo');salir(error('uki/expirado','El acceso a Google expiró. Vuelve a abrirlo.'));},180000);
  poll=setPoll(()=>{
   if(ventana.closed&&!consumido&&!cierre){
    // Safari puede recuperar la pestaña y entregar el mensaje justo al cerrarse la ventana.
    cierre=setTimer(()=>{if(!consumido)salir(error('uki/cancelado','La ventana se cerró sin conectar Google.'));},2500);
   }
  },700);
 });
}

export function prepararPaginaGoogleUki({win,nonce,onDisponible,onConectada,onFallo}){
 if(win.origin!==UKI_ORIGIN||win.top!==win||!win.opener||!VALID_NONCE.test(nonce))return null;
 const opener=win.opener;
 let permitido=false,enviado=false,finalizado=false;
 function enviar(accion,extra={}){
  try{opener.postMessage({type:tipo(accion),nonce,...extra},UKI_ORIGIN);return true;}catch{return false;}
 }
 function recibir(e){
  if(finalizado||e.origin!==UKI_ORIGIN||e.source!==opener||e.data?.nonce!==nonce)return;
  if(e.data.type===tipo('autorizada')&&!permitido){permitido=true;onDisponible();return;}
  if(!permitido)return;
  if(e.data.type===tipo('fallo')||enviado&&e.data.type===tipo('conectada')){
   finalizado=true;win.removeEventListener('message',recibir);
   if(e.data.type===tipo('conectada'))onConectada();else onFallo();
  }
 }
 win.addEventListener('message',recibir);
 if(!enviar('lista')){win.removeEventListener('message',recibir);return null;}
 return {
  entregar(ticket){
   if(!permitido||enviado||finalizado||!validoTicket(ticket))return false;
   enviado=true;return enviar('credencial',{ticket});
  },
  cancelar(){if(!enviado&&!finalizado)enviar('cancelar');}
 };
}
