import {crearGuardadoRomoDesdeFormularioQA} from './uki-romo-guardado-atomico-qa.mjs';
import {construirCandidatoRomoFormatoUkiQA} from './uki-romo-pedido-formato-qa.mjs';
import {prepararBorradorRomoDesdeSolicitudQA} from './uki-romo-recepcion-formulario-qa.mjs';

const STORE='romo:serena',SUC='Romo’s Sushi La Serena';
const HOST='https://romos-sushi-panel.vercel.app/api/';
const PATHS={solicitudes:'romo-solicitudes-carta-qa',boveda:'romo-estado-cifrado-panel-qa'};
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const ENDING='?desde=uki-la-serena';
const check=(x,m)=>{if(!x)throw Error(m);};
const dateCL=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Santiago',year:'numeric',month:'2-digit',day:'2-digit'});

export function contextoTurnoRomo(estado,stamp){
 check(estado?.suc===SUC&&Array.isArray(estado.pedidos),'El estado no pertenece a la caja de Romo.');
 const dia=estado.fechaOperativa||dateCL.format(stamp);
 const hoy=dateCL.format(stamp),ayer=dateCL.format(stamp-86400000);
 const caja=estado.cajasDiarias?.[SUC+'|'+dia];
 check((dia===hoy||dia===ayer)&&caja?.turnoAbierto===true&&caja.baseConfirmada===true&&
  typeof caja.turnoId==='string'&&caja.turnoId.startsWith(dia+'@'),
 'Romo no tiene un turno abierto y confirmado. Revisa su caja antes de aceptar.');
 const precierres=(Array.isArray(caja.precierres)?caja.precierres:[]).filter(p=>p?.fechaOperativa===dia);
 const inicio=Math.max(0,Number(caja.desdeMs)||0,Number(caja.inicioMs)||0,
  Number(caja.turnoPrecierreAbierto?.inicioMs)||0,...precierres.map(p=>Number(p.finMs)||0));
 const desde=Math.max(0,Number(caja.desdeMs)||0,...precierres.map(p=>Number(p.finMs)||0));
 const actuales=estado.pedidos.filter(p=>{
  if(p.suc!==SUC)return false;
  const t=Number(p.registradoEn)||Date.parse(p.fechaISO)||0;
  return p.turnoClave===caja.turnoId?
   Math.max(t,Number(p.turnoIncorporadoEn)||0)>=inicio:
   !p.turnoClave&&t>=desde&&dateCL.format(t)===dia;
 });
 return {turnoClave:caja.turnoId,numeroTurno:Math.max(actuales.length,0,
  ...actuales.map(p=>Number(p.numeroTurno)||0))+1,registradoEn:stamp,
  fechaISO:new Date(stamp).toISOString(),confirmoPago:false,confirmoDiferenciaTotal:false};
}

export function crearRomoNeonDesdeUki({activo,getToken,abrirLocal,abrirConClave,cifrarLocal,validarEstado,
 fetchFn=fetch,clock=Date.now,nuevoToken=()=>crypto.randomUUID()}={}){
 let lista=[],capacidad=false,ocupado=false,sesion=null,persona='',epoca=0;
 const desbloqueada=()=>activo()&&!!sesion&&sesion.persona===persona&&sesion.vence>clock();
 function cerrar(){sesion=null;persona='';lista=[];capacidad=false;epoca++;}
 function uidToken(t){
  try{return JSON.parse(atob(t.split('.')[1].replace(/-/g,'+').replace(/_/g,'/'))).sub||'';}
  catch{return '';}
 }
 async function request(route,method='GET',body){
  check(activo(),'Romo solo se atiende desde Uki La Serena.');
  const guard=epoca;
  const token=await getToken();
  check(typeof token==='string'&&token.length>30&&!token.startsWith('UKIDEV1.'),
   'Entra con tu cuenta Google autorizada para Romo.');
  const uid=uidToken(token);
  check(uid&&activo()&&guard===epoca,'Cambió la sesión, vuelve a Pedidos.');
  if(persona!==uid){sesion=null;persona=uid;}
  const r=await fetchFn(HOST+PATHS[route]+ENDING,{method,mode:'cors',credentials:'omit',cache:'no-store',
   redirect:'error',signal:AbortSignal.timeout(method==='GET'&&route==='solicitudes'?3500:12000),
   headers:{Authorization:'Bearer '+token,...(body?{'Content-Type':'application/json'}:{})},
   ...(body?{body:JSON.stringify(body)}:{})});
  const data=await r.json().catch(()=>null);
  check(guard===epoca&&persona===uid&&activo(),'Cambió la sesión. Revisa la caja de Romo antes de repetir.');
  check(r.ok&&data?.ok===true&&data.storeId===STORE,
   (typeof data?.error==='string'?data.error.slice(0,220):'No se confirmó la conexión con Romo.'));
  return data;
 }
 async function listar(){
  const data=await request('solicitudes');
  check(data.branch==='serena'&&Array.isArray(data.orders)&&data.orders.length<=100,'La bandeja no corresponde a Romo La Serena.');
  lista=data.orders.filter(p=>p?.branch==='serena'&&p.estado==='pendiente'&&UUID.test(p.id||''));
  capacidad=data.puedeAceptar===true;
  return {ok:true,puedeAceptar:capacidad,orders:lista.map(({id,estado,codigo_pedido,creado_en})=>({
   id,estado,codigo_pedido,creado_en,marca:'romo'}))};
 }
 function fila(id){
  check(activo()&&capacidad&&UUID.test(id||''),'La atención de Romo no está habilitada.');
  const r=lista.find(p=>p.id===id);
  check(r&&!r.en_reserva,'La solicitud cambió o está en revisión. Actualiza Pedidos.');
  return r;
 }
 function ver(id){
  const p=fila(id),borrador=prepararBorradorRomoDesdeSolicitudQA(p);
  return {id,codigo:p.codigo_pedido,cliente:p.cliente,mensaje:p.mensaje,
   modalidad:borrador.modalidad,total:borrador.romoTotalIndicadoQA};
 }
 async function guardar({id,minutos,password}={}){
  check(!ocupado,'Ya se está guardando un pedido de Romo.');
  check([30,45,60].includes(minutos),'Selecciona un tiempo de preparación.');
  check(desbloqueada()||typeof password==='string'&&password.length>=12,'Usa la clave que ya abre el panel de Romo.');
  const solicitud=fila(id),draft=prepararBorradorRomoDesdeSolicitudQA(solicitud);
  const visible=draft.items.reduce((n,p)=>n+p.cant*p.precio,0)+(draft.modalidad==='Delivery'?draft.envio:0);
  check(!draft.romoDeliveryPendienteQA&&visible===solicitud.total_indicado&&draft.items.every(p=>p.precio>0),
   'La cotización ya no coincide con el pedido. Revisa el importe antes de guardar.');
  ocupado=true;
  try{
   const remote=await request('boveda');
   check(Number.isSafeInteger(remote.revision)&&remote.revision>=1&&remote.aceptacionDesdeUkiHabilitada===true&&
    remote.snapshot?.sucursal===SUC,'No se confirmó la caja activa de Romo. No se creó ningún pedido.');
   let opened;
   try{
    if(desbloqueada()&&!password){
     opened=await abrirConClave(remote.snapshot,SUC,sesion.key,sesion.salt);
    }else opened=await abrirLocal(JSON.stringify(remote.snapshot),SUC,password);
    sesion={key:opened.key,salt:opened.salt,persona,vence:clock()+60*60000};
   }catch{
    sesion=null;
    throw Error('Vuelve a ingresar la clave de Romo. No se guardó el pedido.');
   }
   finally{password='';}
   const contexto=contextoTurnoRomo(opened.estado,clock());
   const driver=crearGuardadoRomoDesdeFormularioQA({
    habilitado:true,nuevoToken,validarEstado,estadoVisible:()=>({estado:opened.estado,revision:remote.revision}),
    bandeja:Object.freeze({
     disponible:()=>activo()&&capacidad,
     reservar:(id,claimToken)=>request('solicitudes','PATCH',{estado:'reservar',id,claimToken}),
     confirmarGuardado:fields=>request('solicitudes','PATCH',{estado:'aceptada',...fields})
    }),
    construirCandidato:async({estado,draft})=>{
     const res=await construirCandidatoRomoFormatoUkiQA({estado,draft,contexto});
     const p=estado.pedidos.find(p=>p.id===res.pedidoId);
     check(p&&p.pagado===false&&p.total===visible,'No se comprobó el pedido por cobrar.');
     p.cocinaMinutos=minutos;
     return res;
    },
    cifrarEstado:datos=>cifrarLocal(datos,SUC,opened.key,opened.salt),
    aplicarConfirmado:()=>{lista=lista.filter(p=>p.id!==id);}
   });
   const saved=await driver.guardarSolicitud({solicitud,draft,estado:opened.estado,
    revision:remote.revision,confirmoArmado:true,confirmoImportes:true,confirmoPago:false});
   return {...saved,folio:contexto.numeroTurno,porCobrar:true};
  }finally{ocupado=false;}
 }
 return Object.freeze({listar,ver,guardar,cerrar,desbloqueada});
}
