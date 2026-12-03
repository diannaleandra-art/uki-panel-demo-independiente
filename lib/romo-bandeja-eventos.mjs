import {createHash} from 'node:crypto';
import {marcaBandeja,turnoBandeja,ROMO_FIREBASE_PROJECT} from './romo-firestore-rest.mjs';
import {credencialFirebaseRomoEnUki} from './romo-bandeja-uki-precios.mjs';

// No salen pedidos, importes ni datos del cliente. Solo cambia una huella
// cuando Firestore confirma una modificación en la bandeja o el turno.
export function compartirObservacionRomo(observar,{espera=80}={}){
 let listeners=new Set(),cancel=null,partes=[],ultima=null,timer=null,gen=0;
 function cerrar(){
  gen++;clearTimeout(timer);timer=null;partes=[];ultima=null;
  const fin=cancel;cancel=null;fin?.();
 }
 return (emitir,fallo)=>{
  const l={emitir,fallo};listeners.add(l);
  if(listeners.size===1){
   const actual=++gen;
   const error=()=>{
    if(gen!==actual)return;
    const activos=[...listeners];listeners.clear();cerrar();
    for(const sub of activos)sub.fallo();
   };
   try{
    const stop=observar((i,version)=>{
     if(gen!==actual||!Number.isInteger(i)||i<0||i>1||typeof version!=='string')return;
     partes[i]=version;
     if(partes[0]===undefined||partes[1]===undefined)return;
     clearTimeout(timer);
     timer=setTimeout(()=>{
      if(gen!==actual)return;
      const rev=createHash('sha256').update(partes.join('|')).digest('hex');
      if(ultima===rev)return;
      ultima=rev;
      for(const sub of listeners)sub.emitir(rev);
     },espera);
    },error);
    if(gen===actual)cancel=stop;else stop?.();
   }catch{error();}
  }else if(ultima)emitir(ultima);
  return ()=>{
   if(listeners.delete(l)&&!listeners.size)cerrar();
  };
 };
}

let conectar;
export function observarConfirmacionRomo(emitir,fallo){
 conectar??=compartirObservacionRomo((cambiar,error)=>{
  let cancelado=false;
  const stop=[];
  void (async()=>{
   const db=await crearCliente();
   if(cancelado)return;
   for(const [i,path] of [marcaBandeja,turnoBandeja].entries()){
    stop.push(db.doc(path).onSnapshot(s=>{
     if(cancelado)return;
     const t=s.updateTime;
     if(s.exists&&!t)return error();
     cambiar(i,s.exists?t.seconds+':'+t.nanoseconds:'ausente');
   },e=>{
    console.warn('Romo en vivo: Firestore no confirmó la escucha',Number.isInteger(e?.code)?e.code:'sin-codigo');
    error();
   }));
   }
  })().catch(()=>{if(!cancelado){console.warn('Romo en vivo: no se pudo iniciar la escucha');error();}});
  return ()=>{cancelado=true;for(const abortar of stop)abortar();};
 });
 return conectar(emitir,fallo);
}

let cliente;
async function crearCliente(){
 if(!cliente)cliente=(async()=>{
  const getAccessToken=credencialFirebaseRomoEnUki();
  const [{Firestore},{GoogleAuth,OAuth2Client}]=await Promise.all([
   import('@google-cloud/firestore'),import('google-auth-library')
  ]);
  const authClient=new OAuth2Client();
  authClient.getRequestHeaders=async()=>new Headers({Authorization:'Bearer '+await getAccessToken()});
  return new Firestore({projectId:ROMO_FIREBASE_PROJECT,
   auth:new GoogleAuth({projectId:ROMO_FIREBASE_PROJECT,authClient}),preferRest:false});
 })().catch(e=>{cliente=null;throw e;});
 return cliente;
}
