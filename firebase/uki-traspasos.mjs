export const R='Uki La Serena'
export const U='Uki Regimiento Arica'
const exigir=(v,msg='Revisa el pedido antes de continuar')=>{if(!v)throw Error(msg)}
export function propuesta(estados,e,reglas){
 const a=estados.find(x=>x.suc===e.local),b=estados.find(x=>x!==a)
 exigir(a&&b&&new Set(estados.map(x=>x.suc)).size===2&&[a,b].every(x=>[U,R].includes(x.suc)))
 const p=a.pedidos.find(x=>x.suc===a.suc&&x.id===e.id)
 exigir(p&&e.operacion&&reglas.permitir(a,p,e))
 if(p.pase?.historial.some(x=>x.operacion===e.operacion)){
  exigir(p.pase.historial.some(x=>x.operacion===e.operacion&&x.firma===JSON.stringify(e)))
  return {repetido:true,id:p.pase.otro}
 }
 exigir(!p.esPremio&&p.estado==='Pendiente'&&!p.nav24CobrosV1&&!p.ajusteCobroPendiente&&!p.recepcionCambioMedioV1?.fase)
 const fecha=reglas.fecha()
 if(e.tipo==='enviar'){
  exigir(!p.pase&&(a.suc===U||p.marcaCarta==='romo')&&p.total===p.subtotal+(p.envio||0)&&p.total>0&&!p.productosPagadosOtroLocal&&!p.envioPagadoOtroLocal&&!p.qrSolicitudes?.length&&!p.mpIngresoPendienteV1&&!p.propina)
  exigir(Number.isSafeInteger(b.nextId)&&b.nextId>0&&!b.pedidos.some(x=>x.id===b.nextId))
  exigir(reglas.valido(a,p))
  const folio=reglas.folio(b);exigir(Number.isSafeInteger(folio.numero)&&folio.numero>0);const q={numeroTurno:folio.numero,turnoClave:folio.clave,registradoEn:Date.parse(fecha),suc:b.suc,id:b.nextId++,fechaISO:fecha,estado:'Pendiente',pagado:p.pagado===true,marcaCarta:b.suc===R?'romo':'uki'}
  for(const k of ['cliente','telefono','codigoCliente','direccion','referencia','modalidad','productos','subtotal','envio','total','textoOriginal','km','kmRecorrido','entregaContactoV1','observaciones','medio','medioEnvio','pagosProductos','pagosEnvio','codigoCarta','reservaFecha','reservaHora'])if(p[k]!=null)q[k]=structuredClone(p[k])
  const info={uid:e.operacion,origen:a.suc,fase:'Nuevo',version:1,historial:[{operacion:e.operacion,firma:JSON.stringify(e),fecha}],cobros:p.pagado?reglas.cobros(p).map(x=>({...x,local:a.suc})):[]}
  exigir(info.cobros.reduce((t,x)=>t+x.monto,0)===(p.pagado?p.total:0))
  p.pase={...structuredClone(info),turnoOtro:q.numeroTurno,otro:q.id,receptor:false}
  q.pase={...structuredClone(info),turnoOtro:p.numeroTurno||null,otro:p.id,receptor:true}
  if(p.pagado)externo(q,a.suc)
  b.pedidos.push(q)
  return {confirmar:true,id:q.id}
 }
 const t=p.pase
 exigir(t?.receptor&&t.uid===e.uid&&t.version===e.version)
 const q=b.pedidos.find(x=>x.id===t.otro&&x.suc===b.suc)
 exigir(q?.pase?.uid===t.uid&&!q.pase.receptor&&q.pase.otro===p.id&&q.pase.version===t.version&&q.estado==='Pendiente'&&q.pagado===p.pagado&&q.total===p.total&&reglas.valido(b,q)&&reglas.valido(a,p))
 let fase=t.fase
 if(e.tipo==='pagar'){
  exigir(!p.pagado&&!t.cobros.length&&fase!=='Nuevo'&&reglas.pagoValidado(a,p,e))
  const pagos=e.pagos
  exigir(Array.isArray(pagos)&&pagos.length&&pagos.every(x=>Number.isSafeInteger(x.monto)&&x.monto>0&&['productos','envio'].includes(x.tipo)&&reglas.medios.includes(x.medio)))
  for(const tipo of ['productos','envio']){
   const lineas=pagos.filter(x=>x.tipo===tipo)
   exigir(lineas.reduce((z,x)=>z+x.monto,0)===(tipo==='productos'?p.subtotal:p.envio||0))
   p[tipo==='productos'?'pagosProductos':'pagosEnvio']=structuredClone(lineas)
   p[tipo==='productos'?'medio':'medioEnvio']=lineas[0]?.medio||''
  }
  p.pagado=q.pagado=true;externo(q,a.suc)
  for(const x of [p,q])x.pase.cobros=pagos.map(y=>({...y,local:a.suc}))
  reglas.timbre(b,q,fecha)
 }else{
  exigir(e.tipo==='avanzar')
  const next={'Nuevo':'Aceptado','Aceptado':'En preparación','En preparación':'Listo','Listo':p.modalidad==='Delivery'?'En reparto':'Entregado','En reparto':'Entregado'}
  fase=next[fase];exigir(fase&&fase===e.a)
  if(fase==='Entregado'){
   exigir(p.pagado,'Falta confirmar el pago')
   for(const x of [p,q]){x.estado=fase;x.entregadoEn=fecha}
  }
 }
 for(const x of [p,q]){x.pase.fase=fase;x.pase.version++;x.pase.historial.push({operacion:e.operacion,firma:JSON.stringify(e),fecha})}
 return {confirmar:true,id:q.id}
}
function externo(p,suc){
 p.productosPagadosOtroLocal=true;p.montoProductosOtroLocal=p.subtotal;p.envioPagadoOtroLocal=!!p.envio;p.montoEnvioOtroLocal=p.envio||0;p.localPagoExterno=suc
}
