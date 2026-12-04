'use strict';
const {createHash}=require('node:crypto');
const {actions,handleCuenta}=require('./cuentas-fondo.cjs');
const correcciones=require('./correcciones-fondo.cjs');
const STORES=new Set(['uki:arica','uki:serena','romo:serena']);
const uuid=/^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i;
const fields='id,fecha_entrega::text,hora_entrega,recibe,partidas,subtotal,delivery,creado_en,pagado_en,cliente_id,responsable';
const error=(status,message)=>Object.assign(new Error(message),{status});
const clean=(s,max)=>typeof s==='string'?s.trim().replace(/\s+/g,' ').slice(0,max+1):'';
const money=(n,min,max)=>Number.isSafeInteger(n)&&n>=min&&n<=max;
function date(s){
 if(typeof s!=='string'||!/^20\d{2}-\d{2}-\d{2}$/.test(s))return false;
 const d=new Date(s+'T12:00:00Z');return !isNaN(+d)&&d.toISOString().slice(0,10)===s;
}
function validate(body){
 const id=body.id,fecha=body.fecha,hora=body.hora,recibe=clean(body.recibe,100),delivery=body.delivery,partidas=body.partidas;
 if(typeof id!=='string'||!uuid.test(id)||!date(fecha)||typeof hora!=='string'||!/^([01]\d|2[0-3]):[0-5]\d$/.test(hora)||recibe.length<2||recibe.length>100)
  throw error(400,'Indica fecha, hora y nombre de quien recibe.');
 if(!Array.isArray(partidas)||!partidas.length||partidas.length>30||!money(delivery,0,1000000))
  throw error(400,'Completa al menos un producto y revisa el valor de delivery.');
 let subtotal=0;
 const items=partidas.map(x=>{
  const concepto=clean(x?.concepto,100),cantidad=x?.cantidad,unitario=x?.unitario;
  if(!concepto||concepto.length>100||!money(cantidad,1,10000)||!money(unitario,1,10000000))
   throw error(400,'Revisa el concepto, la cantidad y el precio de cada línea.');
  subtotal+=cantidad*unitario;return {concepto,cantidad,unitario};
 });
 if(subtotal>100000000)throw error(400,'Revisa el subtotal de productos.');
 const cliente_id=body.cliente_id||null,responsable=clean(body.responsable,100);
 if(cliente_id&&(typeof cliente_id!=='string'||!uuid.test(cliente_id)))throw error(400,'Selecciona un cliente válido.');
 if((body.responsable!==undefined&&(responsable.length<2||responsable.length>100))||(cliente_id&&!responsable))
  throw error(400,'Indica quién envía esta compra.');
 return {id,fecha,hora,recibe,partidas:items,subtotal,delivery,...(cliente_id?{cliente_id}:{}),...(responsable?{responsable}:{})};
}
const estadosHistorial=new Set(['','por_cobrar','pagado','en_cuenta']);
async function historialRango(sql,store,body){
 const desde=body.desde??'',hasta=body.hasta??'',estado=body.estado??'';
 const hora=/^([01]\d|2[0-3]):[0-5]\d$/;
 if((desde!==''&&!date(desde))||(hasta!==''&&!date(hasta))||(desde&&hasta&&desde>hasta)||!estadosHistorial.has(estado))
  throw error(400,'Revisa las fechas y el estado del historial.');
 const cursor=body.cursor??null;
 if(cursor!==null&&(!cursor||typeof cursor!=='object'||!date(cursor.fecha)||
   typeof cursor.hora!=='string'||!hora.test(cursor.hora)||typeof cursor.id!=='string'||!uuid.test(cursor.id)||
   (desde&&cursor.fecha<desde)||(hasta&&cursor.fecha>hasta)))
  throw error(400,'La página del historial no es válida. Actualiza la consulta.');
 const p=[store];
 const filtros=['v.sucursal=$1','v.anulado_en IS NULL'];
 if(desde){p.push(desde);filtros.push('v.fecha_entrega >= $'+p.length+'::date');}
 if(hasta){p.push(hasta);filtros.push('v.fecha_entrega <= $'+p.length+'::date');}
 if(estado==='en_cuenta')filtros.push('v.cliente_id IS NOT NULL');
 if(estado==='pagado')filtros.push('v.cliente_id IS NULL AND v.pagado_en IS NOT NULL');
 if(estado==='por_cobrar')filtros.push('v.cliente_id IS NULL AND v.pagado_en IS NULL');
 const where=' WHERE '+filtros.join(' AND ');
 const pageArgs=p.slice();
 const corte=cursor?' AND (v.fecha_entrega,v.hora_entrega,v.id) < ($'+(p.length+1)+'::date,$'+(p.length+2)+'::text,$'+(p.length+3)+'::uuid)':'';
 if(cursor)pageArgs.push(cursor.fecha,cursor.hora,cursor.id);
 const limite=120;
 const [pagina,tot]=await Promise.all([
  sql.query(`SELECT v.id,v.fecha_entrega::text,v.hora_entrega,v.recibe,v.partidas,v.subtotal,v.delivery,
    v.creado_en,v.pagado_en,v.cliente_id,v.responsable,c.nombre AS cliente_nombre
   FROM public.ventas_fondo_aparte_v1 v LEFT JOIN public.ventas_fondo_clientes_v1 c ON c.sucursal=v.sucursal AND c.id=v.cliente_id`+
   where+corte+' ORDER BY v.fecha_entrega DESC,v.hora_entrega DESC,v.id DESC LIMIT '+(limite+1),pageArgs),
  cursor?null:sql.query(`SELECT COUNT(*)::int AS cantidad,
    COALESCE(SUM(v.subtotal) FILTER (WHERE v.pagado_en IS NULL AND v.cliente_id IS NULL),0) AS por_cobrar,
    COALESCE(SUM(v.subtotal) FILTER (WHERE v.pagado_en IS NOT NULL AND v.cliente_id IS NULL),0) AS pagado,
    COALESCE(SUM(v.subtotal) FILTER (WHERE v.cliente_id IS NOT NULL),0) AS en_cuenta,
    COALESCE(SUM(v.subtotal+v.delivery) FILTER (WHERE v.pagado_en IS NULL AND v.cliente_id IS NULL),0) AS por_cobrar_total,
    COALESCE(SUM(v.subtotal+v.delivery) FILTER (WHERE v.pagado_en IS NOT NULL AND v.cliente_id IS NULL),0) AS pagado_total,
    COALESCE(SUM(v.subtotal+v.delivery) FILTER (WHERE v.cliente_id IS NOT NULL),0) AS en_cuenta_total,
    COALESCE(SUM(v.subtotal),0) AS productos, COALESCE(SUM(v.delivery),0) AS delivery
   FROM public.ventas_fondo_aparte_v1 v`+where,p)
 ]);
 const rows=pagina.slice(0,limite),ultimo=rows.at(-1);
 return {rows,totales:tot?.[0]??null,siguiente:pagina.length>limite?{fecha:ultimo.fecha_entrega,hora:ultimo.hora_entrega,id:ultimo.id}:null};
}
async function handle(sql,store,uid,body){
 if(!STORES.has(store)||!uid)throw error(403,'Sucursal o sesión no autorizada.');
 if(correcciones.actions.has(body.action))return corregirFondoActivo(sql,store,uid,body);
 if(actions.has(body.action))return handleCuenta(sql,store,uid,body,{date,uuid,error,clean,money,fields});
 if(body.action==='historial_rango')return historialRango(sql,store,body);
 if(body.action==='listar'){
  const month=body.mes;
  if(typeof month!=='string'||!date(month+'-01'))throw error(400,'Elige un mes válido.');
  const p=[store,month+'-01'];
  const where=" WHERE sucursal=$1 AND anulado_en IS NULL AND fecha_entrega >= $2::date AND fecha_entrega < $2::date+interval '1 month'";
  const [rows,tot]=await Promise.all([
   sql.query('SELECT '+fields+' FROM public.ventas_fondo_aparte_v1'+where+' ORDER BY fecha_entrega DESC,hora_entrega DESC,creado_en DESC,id LIMIT 200',p),
   sql.query('SELECT COUNT(*)::int AS cantidad,COALESCE(SUM(subtotal) FILTER(WHERE pagado_en IS NULL AND cliente_id IS NULL),0) AS por_cobrar,COALESCE(SUM(subtotal) FILTER(WHERE pagado_en IS NOT NULL AND cliente_id IS NULL),0) AS pagado FROM public.ventas_fondo_aparte_v1'+where,p)
  ]);
  return {rows,totales:tot[0],limitado:tot[0].cantidad>rows.length};
 }
 if(body.action==='guardar'){
  const r=validate(body);
  if(r.cliente_id){
   const [client]=await sql.query('SELECT id FROM public.ventas_fondo_clientes_v1 WHERE sucursal=$1 AND id=$2',[store,r.cliente_id]);
   if(!client)throw error(404,'El cliente no pertenece a este local.');
  }
  const fingerprint=createHash('sha256').update(JSON.stringify(r)).digest('hex');
  const saved=await sql.query('INSERT INTO public.ventas_fondo_aparte_v1(sucursal,id,fecha_entrega,hora_entrega,recibe,partidas,subtotal,delivery,creado_por,huella,cliente_id,responsable) VALUES($1,$2,$3,$4,$5,$6::jsonb,$7,$8,$9,$10,$11,$12) ON CONFLICT(sucursal,id) DO NOTHING RETURNING '+fields,
   [store,r.id,r.fecha,r.hora,r.recibe,JSON.stringify(r.partidas),r.subtotal,r.delivery,uid,fingerprint,r.cliente_id??null,r.responsable??null]);
  if(saved[0])return {venta:saved[0]};
  const rows=await sql.query('SELECT '+fields+',huella FROM public.ventas_fondo_aparte_v1 WHERE sucursal=$1 AND id=$2',[store,r.id]);
  if(rows[0]?.huella!==fingerprint)throw error(409,'Esa referencia ya existe con un detalle distinto. Revisa el historial antes de guardar otra.');
  const {huella,...venta}=rows[0];return {venta};
 }
 if(body.action==='pagar'){
  const id=body.id;
  if(typeof id!=='string'||!uuid.test(id))throw error(400,'Selecciona una venta del fondo.');
  const saved=await sql.query('UPDATE public.ventas_fondo_aparte_v1 SET pagado_en=now(),pagado_por=$3 WHERE sucursal=$1 AND id=$2 AND pagado_en IS NULL AND cliente_id IS NULL AND anulado_en IS NULL RETURNING '+fields,[store,id,uid]);
  if(saved[0])return {venta:saved[0]};
  const rows=await sql.query('SELECT '+fields+' FROM public.ventas_fondo_aparte_v1 WHERE sucursal=$1 AND id=$2',[store,id]);
  if(!rows[0])throw error(404,'No se encontró esta venta en el fondo de la sucursal.');
  if(rows[0].cliente_id)throw error(409,'Esta venta está en una cuenta de cliente. Registra el pago como abono en Clientes.');
  if(!rows[0].pagado_en)throw error(409,'El pago no se pudo confirmar.');
  return {venta:rows[0]};
 }
 throw error(400,'Acción no permitida.');
}
function corregirFondoActivo(sql,store,uid,body){
 return correcciones.corregir(sql,store,uid,body,{date,uuid,error,clean,money,validate});
}
module.exports={validate,handle};
