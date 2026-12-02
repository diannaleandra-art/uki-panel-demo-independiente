export const ACUM_CUENTA='acumulado/cuenta',ACUM_MOV='movimientos_acumulado';
const MIN_MS=1700000000000,MAX=1000000000,MAX_MOV=100000000;
const uuid=x=>typeof x==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(x);
const text=(s,min,max)=>typeof s==='string'&&s.trim().length>=min&&s.trim().length<=max;
const money=(n,min=0,max=MAX_MOV)=>Number.isSafeInteger(n)&&n>=min&&n<=max;
const stamp=n=>Number.isSafeInteger(n)&&n>=MIN_MS;
const scoped=x=>x?.marca==='romo'&&x.local==='serena';
const base={modelo:1,marca:'romo',local:'serena'};
const error=(code,s)=>{throw Object.assign(Error(s),{code:'romo-acum-'+code});};
function owner(p){if(!p||p.rol!=='duena'||!/^[A-Za-z0-9_-]{1,128}$/.test(p.uid||''))error('permiso','Solo una cuenta dueña puede administrar el efectivo acumulado de Romo.');}
export function cuentaAcumuladaRomoValida(c){
 return scoped(c)&&c.modelo===1&&money(c.saldo,0,MAX)&&money(c.version,1,MAX)&&stamp(c.inicioMs)&&
  /^(m|c)-[a-f0-9-]{36}$/.test(c.ultimoMov||'');
}
function escribir(tx,{anterior,id,tipo,importe,concepto,responsable,actor,ts,turnoId=null}){
 const antes=anterior?.saldo??0,delta=['gasto','retiro'].includes(tipo)?-importe:importe;
 const saldo=antes+delta;
 if(!money(saldo,0,MAX))error('saldo','El movimiento supera el saldo disponible o los límites de la caja.');
 const version=(anterior?.version??0)+1;
 const mov={...base,id,tipo,importe,delta,antes,saldo,version,concepto,responsable,actor:actor.uid,creadoMs:ts,turnoId};
 tx.set(ACUM_CUENTA,{...base,saldo,version,inicioMs:anterior?.inicioMs??ts,ultimoMov:id});
 tx.set(ACUM_MOV+'/'+id,mov);
 return mov;
}
export function crearAcumuladoRomo({db,actor,now=Date.now}={}){
 owner(actor);
 if(typeof db?.atomic!=='function')error('conexion','No se confirmó la conexión de Romo.');
 return Object.freeze({guardar({opId,tipo,importe,concepto,responsable,conteoConfirmado=false}={}){
  if(!uuid(opId)||!['inicial','entrada','gasto','retiro'].includes(tipo)||
     !money(importe,tipo==='inicial'?0:1)||!text(concepto,3,120)||!text(responsable,2,80))
   error('datos','Revisa el importe, el motivo y la persona responsable.');
  if(tipo==='inicial'&&conteoConfirmado!==true)error('conteo','Confirma que el saldo inicial corresponde a efectivo físicamente contado.');
  const ts=now(),id='m-'+opId;concepto=concepto.trim();responsable=responsable.trim();
  if(!stamp(ts))error('fecha','La fecha del equipo no es válida.');
  return db.atomic(async tx=>{
   const [anterior,prev,turno]=await Promise.all([tx.get(ACUM_CUENTA),tx.get(ACUM_MOV+'/'+id),...(tipo==='inicial'?[tx.get('turnos/actual')]:[])]);
   if(prev){
    if(!scoped(prev)||prev.tipo!==tipo||prev.importe!==importe||prev.actor!==actor.uid||prev.concepto!==concepto||prev.responsable!==responsable)
     error('referencia','La referencia ya corresponde a otro movimiento.');
    return {...prev,repetido:true};
   }
   if(tipo==='inicial'){
    if(anterior)error('inicializado','Esta caja de Romo ya tiene un saldo inicial.');
    if(turno&&(!scoped(turno)||turno.estado!=='cerrado'))error('turno','Cierra el turno abierto antes de establecer el saldo inicial.');
    if(turno?.cerradoMs>=ts)error('fecha','Vuelve a consultar la caja después del cierre.');
   }else if(!cuentaAcumuladaRomoValida(anterior))error('sin-inicio','Falta registrar el saldo inicial contado de Romo.');
   return escribir(tx,{anterior,id,tipo,importe,concepto,responsable,actor,ts});
  });
 }});
}
export function estadoAbonoRomo(cuenta,cierre){
 if(cierre?.diferencia!==0)return 'diferencia';
 if(!cuenta)return 'sin-inicio';
 if(!cuentaAcumuladaRomoValida(cuenta))return 'sin-confirmar';
 if(cierre.abiertoMs<=cuenta.inicioMs||cierre.cerradoMs<=cuenta.inicioMs)return 'anterior';
 if(!money(cierre.contado)||cuenta.saldo+cierre.contado>MAX)return 'sin-confirmar';
 return 'acreditable';
}
// Solo se usa al guardar el cierre original en la misma transacción. No importa cierres previos.
export function incorporarCierreNuevoRomo(tx,{cuenta,cierre,actor,responsable,ts}){
 owner(actor);
 const status=estadoAbonoRomo(cuenta,cierre);
 if(status!=='acreditable')return status;
 if(!scoped(cierre)||cierre.estado!=='cerrado'||cierre.cerradoPor!==actor.uid||
  cierre.cerradoMs!==ts||cierre.contado!==cierre.esperado||!uuid(cierre.id)||
  !text(responsable,2,80)||!stamp(ts))error('cierre','No se confirmó el cierre asociado.');
 escribir(tx,{anterior:cuenta,id:'c-'+cierre.id,tipo:'cierre',importe:cierre.contado,
  concepto:'Cierre definitivo '+cierre.fecha,responsable:responsable.trim(),actor,ts,turnoId:cierre.id});
 return 'acreditado';
}
