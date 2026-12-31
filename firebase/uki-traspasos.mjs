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
 exigir(!p.esPremio&&p.estado==='Pendiente'&&!p.ajusteCobroPendiente&&!p.recepcionCambioMedioV1?.fase)
 const fecha=reglas.fecha()
 if(e.tipo==='enviar'){
  const mp=!!(p.mpReference||p.mercadoPago||p.medio==='Mercado Pago'||p.nav24CobrosV1?.some(x=>x.method==='Mercado Pago'))
  exigir(!p.regaloCuentaPendienteV1&&!p.mpAceptacionPendienteV1)
  const tip=p.propina??0
  exigir(Number.isSafeInteger(tip)&&tip>=0&&(!tip||['Efectivo','Débito','Transferencia','Edenred','Otros'].includes(p.medioPropina||'Efectivo')))
  const gift=p.regaloPilotoV1||p.regaloCuentaConfirmadaV1?reglas.regalo?.(p):null
  if(p.regaloPilotoV1||p.regaloCuentaConfirmadaV1){
    exigir(gift&&p.productos.every(x=>Number.isSafeInteger(x.cantidad)&&x.cantidad>0&&Number.isSafeInteger(x.precioUnit)&&x.precioUnit>=0)&&p.productos.reduce((n,x)=>n+x.cantidad*x.precioUnit,0)-(gift.descuento||0)===p.subtotal,'Confirma el regalo y su importe en origen')
  }
  const qr=p.qrSolicitudes??[]
  exigir(Array.isArray(qr)&&(!qr.length||(p.modalidad==='Consumo en local'&&qr.every(x=>typeof x==='string'&&x.trim())&&new Set(qr).size===qr.length&&!a.pedidos.some(x=>x!==p&&x.estado!=='Cancelado'&&x.qrSolicitudes?.some(y=>qr.includes(y))))))
  let abono=0,anticipos=[]
  if(!mp&&p.nav24CobrosV1){
    const rows=reglas.ledger?.(p)
    exigir(rows?.length&&rows[0].kind==='abono'&&rows[0].method==='Transferencia'&&!tip,'Revisa el abono en origen')
    anticipos=rows.map(x=>({medio:x.method,monto:x.amount,tipo:x.kind,local:a.suc}))
    abono=anticipos.reduce((n,x)=>n+x.monto,0)
    exigir(p.pagado?abono===p.total:abono===Math.ceil(p.total/2)&&abono<p.total)
  }
  if(mp)exigir(p.pagado===true&&reglas.mpValido?.(a,p)===true,'Falta comprobar el pago de Mercado Pago')

  exigir(!p.pase&&(a.suc===U||p.marcaCarta==='romo')&&p.total===p.subtotal+(p.envio||0)+tip&&p.total>0&&!p.productosPagadosOtroLocal&&!p.envioPagadoOtroLocal&&!p.mpIngresoPendienteV1)
  exigir(Number.isSafeInteger(b.nextId)&&b.nextId>0&&!b.pedidos.some(x=>x.id===b.nextId))
  exigir(reglas.valido(a,p))
  const folio=reglas.folio(b);exigir(Number.isSafeInteger(folio.numero)&&folio.numero>0);const q={numeroTurno:folio.numero,turnoClave:folio.clave,registradoEn:Date.parse(fecha),suc:b.suc,id:b.nextId++,fechaISO:fecha,estado:'Pendiente',pagado:p.pagado===true,marcaCarta:b.suc===R?'romo':'uki'}
  for(const k of ['cliente','telefono','codigoCliente','direccion','referencia','modalidad','productos','subtotal','envio','total','textoOriginal','km','kmRecorrido','entregaContactoV1','observaciones','medio','medioEnvio','pagosProductos','pagosEnvio','codigoCarta','mesaReferencia','propina','medioPropina','reservaFecha','reservaHora','reserva','reservaRecepcionV1','reservaGeneralV1','reservaV1','fechaReserva','horaReserva'])if(p[k]!=null)q[k]=structuredClone(p[k])
  if(qr.length){q.mesaReferencia=p.mesaReferencia||'Mesa QR';q.observaciones=['Mesa QR · '+q.mesaReferencia,p.observaciones].filter(Boolean).join(' · ');delete q.codigoCarta}
  if(gift?.nombre)q.productos.push({nombre:'🎁 '+gift.nombre,cantidad:1,precioUnit:0,detalle:'Confirmado en origen'})
  if(gift?.descuento)q.observaciones=['Descuento ya aplicado $'+gift.descuento,q.observaciones].filter(Boolean).join(' · ')
  if(abono){
    const meta=reglas.reserva?.(p);exigir(meta?.fecha&&meta?.hora)
    q.reservaRecepcionV1={...meta,forma:'full'}
    delete q.textoOriginal
    if(!p.pagado){
      const aplicado=Math.min(abono,q.subtotal)
      q.subtotal-=aplicado;q.envio=(q.envio||0)-(abono-aplicado);q.total-=abono
      delete q.pagosProductos;delete q.pagosEnvio
      q.medio=q.medioEnvio='Efectivo'
    }
    q.observaciones=['Total $'+p.total+' · Recibido en origen $'+abono,q.observaciones].filter(Boolean).join(' · ')
  }
  if(mp){q.medio='Mercado Pago';if(q.envio)q.medioEnvio='Mercado Pago';delete q.pagosProductos;delete q.pagosEnvio}
  const info={uid:e.operacion,origen:a.suc,fase:'Nuevo',version:1,historial:[{operacion:e.operacion,firma:JSON.stringify(e),fecha}],cobros:p.pagado?(mp?[{tipo:"productos",monto:p.subtotal,medio:"Mercado Pago"},...(p.envio?[{tipo:"envio",monto:p.envio,medio:"Mercado Pago"}]:[])]:reglas.cobros(p)).map(x=>({...x,local:a.suc})):[]}
  if(qr.length)info.mesaQR=q.mesaReferencia
  if(gift?.descuento)info.descuento=gift.descuento
  if(gift)info.regalo=gift.nombre||'Descuento aplicado $'+gift.descuento
  if(tip){info.propina=tip;if(p.pagado)info.cobros.push({medio:p.medioPropina||'Efectivo',tipo:'propina',monto:tip,local:a.suc})}
  if(abono){info.envioOriginal=p.envio||0;info.abono=abono;info.receptorCompleto=p.pagado;info.totalOriginal=p.total;info.cobros=anticipos}
  exigir(info.cobros.every(l=>Number.isSafeInteger(l.monto)&&l.monto>0))
  exigir(info.cobros.reduce((t,x)=>t+x.monto,0)===(p.pagado?p.total:abono))
  p.pase={...structuredClone(info),turnoOtro:q.numeroTurno,otro:q.id,receptor:false}
  q.pase={...structuredClone(info),turnoOtro:p.numeroTurno||null,otro:p.id,receptor:true}
  if(p.pagado)externo(q,a.suc)
  b.pedidos.push(q)
  return {confirmar:true,id:q.id}
 }
 const t=p.pase
 exigir(t?.receptor&&t.uid===e.uid&&t.version===e.version)
 const q=b.pedidos.find(x=>x.id===t.otro&&x.suc===b.suc)
 exigir(q?.pase?.uid===t.uid&&!q.pase.receptor&&q.pase.otro===p.id&&q.pase.version===t.version&&q.estado==='Pendiente'&&q.pagado===p.pagado&&q.total===p.total+(t.abono&&!t.receptorCompleto?t.abono:0)&&JSON.stringify(t.cobros)===JSON.stringify(q.pase.cobros)&&reglas.valido(b,q)&&reglas.valido(a,p))
 let fase=t.fase
 if(e.tipo==='pagar'){
  exigir(!p.pagado&&t.cobros.reduce((n,l)=>n+l.monto,0)===(t.abono||0)&&fase!=='Nuevo'&&reglas.pagoValidado(a,p,e))
  const pagos=e.pagos
  exigir(Array.isArray(pagos)&&pagos.length&&pagos.every(x=>Number.isSafeInteger(x.monto)&&x.monto>0&&['productos','envio'].includes(x.tipo)&&reglas.medios.includes(x.medio)))
  for(const tipo of ['productos','envio']){
   const lineas=pagos.filter(x=>x.tipo===tipo)
   exigir(lineas.reduce((z,x)=>z+x.monto,0)===(tipo==='productos'?p.subtotal:p.envio||0))
   p[tipo==='productos'?'pagosProductos':'pagosEnvio']=structuredClone(lineas)
   p[tipo==='productos'?'medio':'medioEnvio']=lineas[0]?.medio||''
  }
  const cobros=[...t.cobros,...pagos.map(y=>({...y,local:a.suc}))]
  if(p.propina){
   exigir(p.propina===q.propina&&p.propina===t.propina&&!a.propinas?.some(l=>l.pedidoId===p.id&&l.suc===a.suc&&l.origen!=='manual'))
   const medio=p.medioPropina||'Efectivo'
   cobros.push({tipo:'propina',medio,monto:p.propina,local:a.suc})
   ;(a.propinas??=[]).push({id:Date.parse(fecha)+p.id,pedidoId:p.id,fechaISO:fecha,registradoEn:Date.parse(fecha),suc:a.suc,origen:'pedido',monto:p.propina,medio,concepto:'Propina del pedido #'+p.id})
  }
  exigir(cobros.reduce((n,l)=>n+l.monto,0)===q.total)
  p.pagado=q.pagado=true
  if(!t.abono)externo(q,a.suc)
  for(const x of [p,q])x.pase.cobros=structuredClone(cobros)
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
