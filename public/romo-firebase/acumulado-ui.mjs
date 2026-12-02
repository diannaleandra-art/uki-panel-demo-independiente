import {crearAcumuladoRomo,cuentaAcumuladaRomoValida,ACUM_CUENTA} from './acumulado.mjs';

const TIPOS=Object.freeze({inicial:'Saldo inicial contado',entrada:'Entrada',gasto:'Gasto',retiro:'Retiro',cierre:'Cierre definitivo'});
const dinero=n=>new Intl.NumberFormat('es-CL',{style:'currency',currency:'CLP',maximumFractionDigits:0}).format(n);
const fecha=n=>new Intl.DateTimeFormat('es-CL',{dateStyle:'short',timeStyle:'short',timeZone:'America/Santiago'}).format(n);
export function csvAcumuladoRomo(movimientos){
 const csv=x=>typeof x==='number'?String(x):'"'+String(x).replace(/^([\s\uFEFF]*[=+\-@]|[\t\r\n])/,"'$1").replaceAll('"','""')+'"';
 const lineas=[['Fecha y hora Chile','Tipo','Importe','Saldo anterior','Saldo final','Motivo','Responsable','Turno'],
  ...movimientos.map(m=>[fecha(m.creadoMs),TIPOS[m.tipo],m.delta,m.antes,m.saldo,m.concepto,m.responsable,m.turnoId??''])];
 return '\uFEFF'+lineas.map(x=>x.map(csv).join(';')).join('\r\n');
}
export function montarAcumuladoRomoUI({$,router,leer,leerMovimientos,rows}){
 let sesion=0,actor=null,api=null,cuenta=null,movs=[],pendiente=null,ocupado=false;
 const status=s=>{$('estado-acumulado').textContent=s;};
 const formulario=$('movimiento-form'),tipo=$('movimiento-tipo'),n=$('movimiento-importe');
 const motivo=$('movimiento-motivo'),resp=$('movimiento-responsable'),arqueo=$('arqueo-inicial');
 const confirmacion=$('movimiento-confirmacion'),grabar=$('movimiento-grabar');
 function limpiar(){
  $('acumulada').hidden=true;formulario.hidden=true;confirmacion.hidden=true;
  $('movimiento-historial').hidden=true;grabar.disabled=false;
  $('saldo-acumulado').replaceChildren();$('movimiento-listado').replaceChildren();
  cuenta=null;movs=[];pendiente=null;formulario.reset();
 }
 function pintar(turno){
  const inicial=!cuenta;
  $('acumulada').hidden=false;
  rows('saldo-acumulado',[['Saldo de Romo',cuenta?dinero(cuenta.saldo):'Sin conteo inicial']]);
  if(inicial&&turno?.estado==='abierto'){
   formulario.hidden=true;status('Primero cierra el turno de Romo. Después podrás registrar el saldo inicial de efectivo que tienes guardado.');return;
  }
  for(const option of tipo.options){option.disabled=inicial?option.value!=='inicial':option.value==='inicial';option.hidden=option.disabled;}
  tipo.value=inicial?'inicial':'entrada';n.min=inicial?'0':'1';arqueo.required=inicial;
  $('confirmacion-inicial').hidden=!inicial;
  $('texto-movimiento').textContent=inicial?
   'Cuenta el dinero guardado de Romo. Los cierres anteriores no se importan ni se vuelven a sumar.':
   'Si el gasto ya se descontó del cierre, no lo registres otra vez aquí.';
  formulario.hidden=false;
  if(movs.length){
   $('movimiento-listado').replaceChildren(...movs.map(m=>{
    const li=document.createElement('li');
    li.textContent=fecha(m.creadoMs)+' · '+TIPOS[m.tipo]+' · '+dinero(m.delta)+' · Saldo '+dinero(m.saldo)+' · '+m.concepto+' · '+m.responsable;
    return li;
   }));
   $('movimiento-historial').hidden=false;
  }
 }
 function valida(m){
  return m?.marca==='romo'&&m.local==='serena'&&Object.hasOwn(TIPOS,m.tipo)&&
   ['creadoMs','delta','antes','saldo'].every(k=>Number.isSafeInteger(m[k]))&&
   m.creadoMs>=1700000000000&&m.creadoMs<8640000000000000&&typeof m.concepto==='string'&&typeof m.responsable==='string';
 }
 async function cargar(mensaje=''){
  const actual=sesion;
  if(!api||ocupado)return;
  ocupado=true;limpiar();$('acumulada').hidden=false;status('Consultando el efectivo acumulado de Romo…');
  try{
   const [data,turno]=await Promise.all([leer(ACUM_CUENTA),leer('turnos/actual')]);
   if(actual!==sesion)return;
   if(data&&!cuentaAcumuladaRomoValida(data))throw Error('Saldo no confirmado.');
   cuenta=data;
   if(cuenta)try{movs=(await leerMovimientos()).filter(valida);}catch{mensaje+=' No se pudo cargar el historial. Usa Actualizar.';}
   if(actual!==sesion)return;
   status(mensaje.trim());pintar(turno);
  }catch{if(actual===sesion)status('No pudimos confirmar el saldo. No se muestra como $0 ni se ofrecen movimientos hasta actualizar.');}
  finally{if(actual===sesion)ocupado=false;}
 }
 formulario.addEventListener('submit',e=>{
  e.preventDefault();if(ocupado||!api||formulario.hidden)return;
  const v=n.valueAsNumber;
  if(!Number.isSafeInteger(v)||v<(cuenta?1:0)||v>100000000||
   motivo.value.trim().length<3||resp.value.trim().length<2||(!cuenta&&!arqueo.checked))return;
  pendiente={opId:crypto.randomUUID(),tipo:tipo.value,importe:v,concepto:motivo.value,responsable:resp.value,conteoConfirmado:arqueo.checked};
  rows('movimiento-resumen',[['Movimiento',TIPOS[tipo.value]],['Importe',dinero(v)],['Motivo',motivo.value],['Responsable',resp.value]]);
  formulario.hidden=true;confirmacion.hidden=false;
 });
 $('movimiento-volver').addEventListener('click',()=>{if(!ocupado){pendiente=null;formulario.hidden=false;confirmacion.hidden=true;}});
 grabar.addEventListener('click',async()=>{
  if(!pendiente||ocupado||!api)return;
  const actual=sesion;
  ocupado=true;grabar.disabled=true;status('Guardando el movimiento de Romo…');
  try{
   await api.guardar(pendiente);if(actual!==sesion)return;
   ocupado=false;
   await cargar('Movimiento confirmado en la caja de Romo.');
  }catch(e){
   if(actual===sesion)status((String(e?.code||'').startsWith('romo-acum-')?e.message:'No se confirmó el movimiento. El reintento conserva la misma referencia.'));
  }finally{if(actual===sesion){ocupado=false;grabar.disabled=false;}}
 });
 $('movimiento-csv').addEventListener('click',()=>{
  if(!api||!movs.length)return;
  const href=URL.createObjectURL(new Blob([csvAcumuladoRomo(movs)],{type:'text/csv;charset=utf-8'}));
  const a=document.createElement('a');a.href=href;a.download='romo-la-serena-efectivo-acumulado.csv';a.click();setTimeout(()=>URL.revokeObjectURL(href),10000);
 });
 return Object.freeze({
  cargar,
  cambiarActor(nuevo){++sesion;ocupado=false;actor=nuevo;api=actor?crearAcumuladoRomo({db:router,actor}):null;limpiar();}
 });
}
