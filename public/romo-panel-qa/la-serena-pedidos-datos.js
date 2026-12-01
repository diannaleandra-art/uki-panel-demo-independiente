/* Presentación compartida. No consulta servicios ni modifica pedidos, caja o inventario. */
(function(){
 'use strict';
 const day=/^\d{4}-\d{2}-\d{2}$/;
 const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
 const idPedido=/^[1-9]\d{0,14}$/;
 const idWhatsApp=/^w-[a-z0-9]+-[a-z0-9]+$/i;
 const estados=new Set(['confirmar','cobrar','entregar','entregado','cancelado','rechazado']);
 const fechaCL=new Intl.DateTimeFormat('sv-SE',{year:'numeric',month:'2-digit',day:'2-digit',timeZone:'America/Santiago'});
 const codigo=x=>String(x??'').trim().slice(0,40).replace(/[^a-zA-Z0-9#./_-]/g,'');
 function fecha(ts){
  return Number.isFinite(ts)&&ts>0&&ts<=8640000000000000?fechaCL.format(ts):'';
 }
 function idValido(tipo,id){
  return typeof id==='string'&&(
   tipo==='pedido'?idPedido.test(id):tipo==='carta'?uuid.test(id):
   tipo==='whatsapp'?id.length<72&&idWhatsApp.test(id):false);
 }
 function modoEntrega(raw){
  const value=String(raw??'').trim().toLowerCase();
  if(/^delivery(?:[ \t]*[·–-][^\r\n]+)?$/.test(value))return 'Delivery';
  if(/^retiro(?:[ \t]*[·–-][^\r\n]+)?$/.test(value))return 'Retiro';
  if(/^consumo(?: en local)?(?:[ \t]*[·–-][^\r\n]+)?$/.test(value))return 'Consumo en local';
  return '';
 }
 function resumen(p){
  const mensaje=String(p?.mensaje||'');
  const entrega=mensaje.match(/^[ \t]*\*ENTREGA\*[ \t]*\r?\n[ \t]*([^\r\n]{1,220})/im)?.[1];
  const etiqueta=mensaje.match(/^[ \t]*(?:modalidad|tipo de entrega)[ \t]*:[ \t]*([^\r\n]{1,80})/im)?.[1];
  const modalidad=modoEntrega(p?.modalidad)||modoEntrega(p?.datos?.modalidad)||modoEntrega(entrega)||modoEntrega(etiqueta);
  const importe=p?.total??p?.total_indicado??null;
  const monto=importe===null||importe===''?null:Number(importe);
  return {cliente:String(p?.cliente??p?.datos?.cliente??'').replace(/[\u0000-\u001f\u007f]/g,' ').trim().slice(0,90),
   total:Number.isSafeInteger(monto)&&monto>=0&&monto<=100000000?monto:null,
   modalidad};
 }
 function crearFilas({pedidos,cartas,solicitudes,sucursal,dia='',ahora=Date.now(),ms,folioCarta,esDuplicadoCarta,tarjeta=false}){
  const hoy=fecha(ahora);
  const fechaElegida=day.test(dia)?dia:'';
  const filas=[], vinculadas=new Set(), whatsappRegistradas=new Set();
  const extras=p=>tarjeta?resumen(p):{};
  const visible=(ts,abierto)=>fechaElegida?fecha(ts)===fechaElegida:abierto||fecha(ts)===hoy;
  for(const p of (pedidos||[])){
   if(!p||p.suc!==sucursal)continue;
   if(p.cartaSolicitudRemotaId)vinculadas.add(p.cartaSolicitudRemotaId);
   if(p.solicitudWhatsAppId)whatsappRegistradas.add(p.solicitudWhatsAppId);
   const id=String(p.id??'');
   if(!idValido('pedido',id))continue;
   const ts=ms(p);
   const entregado=p.estado==='Entregado';
   const pagado=p.pagado===true;
   const estado=p.estado==='Cancelado'?'cancelado':!pagado&&!p.esPremio?'cobrar':entregado?'entregado':'entregar';
   if(visible(ts,estado==='cobrar'||estado==='entregar'))
    filas.push({...extras(p),tipo:'pedido',id,folio:codigo(p.numeroTurno)||id,codigo:codigo(folioCarta?.(p)??p.codigoCarta),ts,
     estado,sinCobro:p.esPremio===true,entregadoSinPago:entregado&&!pagado&&!p.esPremio,reservado:false});
  }
  for(const r of (cartas||[])){
   if(!r||r.branch!=='serena'||!idValido('carta',r.id)||!['pendiente','rechazada'].includes(r.estado)||
      vinculadas.has(r.id)||esDuplicadoCarta?.(r))continue;
   const ts=Date.parse(String(r.creado_en||''))||0;
   if(visible(ts,r.estado==='pendiente'))
    filas.push({...extras(r),tipo:'carta',id:r.id,folio:codigo(folioCarta?.(r)||r.codigo_pedido),codigo:'',ts,
     estado:r.estado==='pendiente'?'confirmar':'rechazado',reservado:r.en_reserva===true,entregadoSinPago:false});
  }
  for(const r of (solicitudes||[])){
   if(!r||r.suc!==sucursal||!idValido('whatsapp',r.id)||!['pendiente','rechazada'].includes(r.estado)||
      whatsappRegistradas.has(r.id))continue;
   const ts=Number(r.creadoEn)||Date.parse(String(r.fechaISO||''))||0;
   if(visible(ts,r.estado==='pendiente'))
    filas.push({...extras(r),tipo:'whatsapp',id:r.id,folio:codigo(r.codigoCarta),codigo:'',ts,
     estado:r.estado==='pendiente'?'confirmar':'rechazado',reservado:false,entregadoSinPago:false});
  }
  return filas;
 }
 function validar(fila){
  if(!fila||!idValido(fila.tipo,fila.id)||!estados.has(fila.estado))return null;
  if((fila.tipo==='pedido')===['confirmar','rechazado'].includes(fila.estado))return null;
  return {tipo:fila.tipo,id:fila.id,folio:codigo(fila.folio),codigo:codigo(fila.codigo),
   ts:fecha(fila.ts)?fila.ts:0,estado:fila.estado,reservado:fila.reservado===true,
   entregadoSinPago:fila.entregadoSinPago===true,sinCobro:fila.sinCobro===true,...resumen(fila)};
 }
 window.LaSerenaPedidosDatos=Object.freeze({idValido,crearFilas,validar,diaValido:x=>day.test(x),fecha});
})();
