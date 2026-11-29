/* Datos sintéticos del Preview. No se envían ni persisten. */
(()=>{
 const ymd=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Santiago',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
 const month=ymd().slice(0,7), businesses=[{id:'uki',nombre:'Uki Sushi'},{id:'romo',nombre:'Romo Sushi'}];
 const branches=[{id:'arica',negocio_id:'uki',nombre:'Regimiento Arica'},{id:'serena',negocio_id:'uki',nombre:'La Serena'},{id:'romo-local',negocio_id:'romo',nombre:'La Serena'}];
 const razones=[{id:'r-uki',nombre:'Razón social Uki · ejemplo'},{id:'r-romo',nombre:'Razón social Romo · ejemplo'}];
 const vinculos=[{negocio_id:'uki',razon_social_id:'r-uki'},{negocio_id:'romo',razon_social_id:'r-romo'}];
 const rows=[
  {id:'arriendo',negocio_id:'romo',sucursal_id:'romo-local',tipo:'gasto',monto:480000,concepto:'Arriendo',proveedor:'',estado:'pendiente',datos:{vence:month+'-05'}},
  {id:'insumos',negocio_id:'uki',sucursal_id:'arica',tipo:'compra',monto:65000,concepto:'Insumos',proveedor:'',estado:'pagado',datos:{fecha_pago:month+'-07'}},
  {id:'contabilidad',negocio_id:'romo',sucursal_id:null,tipo:'gasto',monto:90000,concepto:'Contabilidad',proveedor:'',estado:'pendiente',datos:{vence:month+'-10'}}
 ].map(x=>({...x,fecha:ymd(),medios:{},fuente:'manual',razon_social_id:'r-'+x.negocio_id,creado_en:new Date().toISOString()}));
 let id=0;
 const visible=(r,p)=>(!p.negocio_id||p.negocio_id===r.negocio_id)&&(!p.sucursal_id||p.sucursal_id===r.sucursal_id);
 window.ukiPlanillaDemo=async(action,p={})=>{
  if(action==='negocios')return {negocios:businesses,sucursales:branches};
  if(action==='razones_sociales')return {razones,vinculos};
  if(action==='listar_planilla'){
   const f=rows.filter(r=>r.fecha.startsWith(p.mes)&&(!p.estado||p.estado===r.estado)&&
    (!p.local||(p.local==='general'?!r.sucursal_id:r.sucursal_id===p.local)));
   f.sort((a,b)=>(a.datos?.vence||'9999').localeCompare(b.datos?.vence||'9999'));
   return {filas:f.map(r=>({...r,monto_visible:r.monto,destinos:[]})),limitado:false};
  }
  if(action==='resumen')return {resumen:[],pagos:[]};
  if(action==='listar_movimientos')return {movimientos:rows.filter(r=>visible(r,p)&&r.fecha>=p.desde&&r.fecha<=p.hasta)};
  if(action==='listar_pendientes'){
   const pendientes=rows.filter(r=>visible(r,p)&&r.estado==='pendiente');
   return {pendientes,cantidad:pendientes.length,total:pendientes.reduce((n,r)=>n+r.monto,0),limitado:false};
  }
  if(action==='guardar_movimiento'||action==='guardar_compra_factura'){
   const key='ejemplo-'+(++id);
   rows.push({...p,id:key,tipo:action==='guardar_compra_factura'?'compra':p.tipo,monto:Number(p.monto??p.total),fecha:p.fecha,
    concepto:p.concepto||p.referencia||'Factura',estado:p.pendiente?'pendiente':'pagado',fuente:action==='guardar_compra_factura'?'factura':'manual',
    datos:p.datos||{},creado_en:new Date().toISOString()});
   return {id:key,compra_id:key};
  }
  if(action==='marcar_pagado'){
   const row=rows.find(r=>r.id===p.id&&r.estado==='pendiente');
   if(!row)throw Error('Solo se puede registrar el pago de una cuenta pendiente.');
   row.estado='pagado';row.datos={...row.datos,fecha_pago:p.fecha_pago};
   return {pagado:true};
  }
  if(action==='documentos')return {documentos:[]};
  if(action==='auditoria_movimiento')return {eventos:[]};
  if(action==='resumen_compras'){
   const facturas=rows.filter(r=>r.fuente==='factura'&&visible(r,p)&&(!p.desde||r.fecha>=p.desde)&&(!p.hasta||r.fecha<=p.hasta));
   return {facturas,resumen:{facturas:facturas.length,compras:facturas.reduce((n,r)=>n+r.monto,0)},proveedores:[],productos:[],locales:[],razones:[]};
  }
  if(action==='detalle_compra'){
   const compra=rows.find(r=>r.id===p.id&&r.fuente==='factura');
   if(!compra)throw Error('No se encontró esa factura de ejemplo.');
   return {compra,articulos:compra.articulos||[],repartos:compra.destinos||[]};
  }
  throw Error('Función no conectada en esta copia de prueba.');
 };
})();
