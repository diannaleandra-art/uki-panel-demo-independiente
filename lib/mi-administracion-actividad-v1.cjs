'use strict';
// Fuentes existentes y segregadas. Este módulo no registra ni concilia movimientos.
const {entriesSql}=require('./mi-administracion-operacion-v1.cjs');
const branches=['arica','serena'];
const timezone='America/Santiago';
const dateCL=new Intl.DateTimeFormat('sv-SE',{timeZone:timezone,year:'numeric',month:'2-digit',day:'2-digit'});
const day=v=>dateCL.format(v);
const limit=250;
const detailsLimit=10;
const cashTypes=['gasto','entrada','traspaso_entrada','traspaso_salida'];
const cajaSql=`SELECT b.branch,
 (SELECT json_build_object('balance',a.balance::text,'initialized',a.initialized,'updated_at',a.updated_at)
  FROM public.uki_caja_acum_cuentas_live a WHERE a.branch=b.branch) AS cuenta,
 COALESCE((SELECT json_agg(m) FROM (
  SELECT tipo,monto::text,concepto,sucursal_destino,creado_en
  FROM public.uki_caja_acum_movimientos_live
  WHERE branch=b.branch AND tipo IN ('gasto','entrada','traspaso_entrada','traspaso_salida')
   AND creado_en >= ($2::date::timestamp AT TIME ZONE 'America/Santiago')
   AND creado_en < (($2::date+1)::timestamp AT TIME ZONE 'America/Santiago')
  ORDER BY creado_en DESC,id DESC LIMIT 251
 ) m),'[]'::json) AS movimientos FROM unnest($1::text[]) b(branch)`;
const transfersSql=`SELECT j.kind AS tipo,j.quantity::text AS cantidad,j.unit AS unidad,j.transfer_ref AS folio,
 j.counterparty AS contraparte,j.created_at AS fecha, COALESCE(i.name,e.name,j.sku) AS nombre
 FROM public.inventario_justificaciones_v1 j
 LEFT JOIN public.uki_inventario_items_live i ON i.branch=$1 AND i.sku=j.sku
 LEFT JOIN public.uki_inventario_extras_live e ON e.branch=$1 AND e.sku=j.sku
 WHERE j.store_id='uki:'||$1::text AND j.kind IN ('traspaso_entrada','traspaso_salida')
 AND j.created_at >= ($2::date::timestamp AT TIME ZONE 'America/Santiago')
 AND j.created_at < (($2::date+1)::timestamp AT TIME ZONE 'America/Santiago')
 ORDER BY j.created_at DESC,j.request_id DESC LIMIT 201`;
const iso=v=>v&&Number.isFinite(Date.parse(v))?new Date(v).toISOString():null;
const amount=v=>{
 if(typeof v!=='number'&&(typeof v!=='string'||!/^-?\d+$/.test(v)))return null;
 return Number.isSafeInteger(Number(v))?Number(v):null;
};
const string=(v,max=240)=>typeof v==='string'?v.slice(0,max):'';
const sinConsulta=store=>({store,saldo:{estado:'no_disponible'},movimientos:{estado:'no_disponible'}});
function projectCaja(store,account,rows,dia,{isRomo=false}={}){
 const balance=amount(account?.balance);
 const saldo=account?.initialized===true&&balance!==null?{estado:'confirmado',monto:balance,actualizado:iso(account.updated_at)}:
  !account||account.initialized===false?{estado:'sin_iniciar'}:{estado:'no_disponible'};
 if(!Array.isArray(rows))return {store,saldo,movimientos:{estado:'no_disponible'}};
 // El libro de Romo devuelve las últimas 250 operaciones de todos los tipos.
 // Si su límite cae dentro de hoy, no presentamos esos subtotales como completos.
 const fechas=rows.map(x=>iso(x?.creado_en));
 const completo=isRomo?rows.length<limit||Boolean(fechas.at(-1)&&day(new Date(fechas.at(-1)))<dia):rows.length<=limit;
 const grupos={gastos:[],entradas:[],traspasos:[]};
 let verificable=fechas.every(Boolean);
 for(let n=0;n<Math.min(rows.length,limit);n++){
  const x=rows[n],fecha=fechas[n];
  if(!fecha||day(new Date(fecha))!==dia||!cashTypes.includes(x.tipo))continue;
  const monto=amount(x.monto);
  if(monto===null||((x.tipo==='gasto'||x.tipo==='traspaso_salida')?monto>=0:monto<=0)){verificable=false;continue;}
  const key=x.tipo==='gasto'?'gastos':x.tipo==='entrada'?'entradas':'traspasos';
  grupos[key].push({tipo:x.tipo,monto,fecha,concepto:string(x.concepto),
   destino:branches.includes(x.sucursal_destino)?x.sucursal_destino:null});
 }
 const project=(files,{permite=true,transfer=false}={})=>{
  if(!permite)return {estado:'no_aplica'};
  const total=files.reduce((n,x)=>n+Math.abs(x.monto),0);
  const confirmado=completo&&verificable&&Number.isSafeInteger(total);
  const entrada=files.reduce((n,x)=>n+(x.monto>0?x.monto:0),0);
  return {estado:confirmado?'confirmado':'parcial',cantidad:files.length,
   ...(transfer?{entrada:confirmado?entrada:null,salida:confirmado?total-entrada:null}:{monto:confirmado?total:null}),
   filas:files.slice(0,detailsLimit)};
 };
 return {store,saldo,movimientos:{estado:completo&&verificable?'confirmado':'parcial',
  gastos:project(grupos.gastos),entradas:project(grupos.entradas),
  traspasos:project(grupos.traspasos,{transfer:true,permite:!isRomo||grupos.traspasos.length>0})}};
}
async function romoCaja(authorization,dia,fetcher){
 if(!/^Bearer [A-Za-z0-9_.-]+$/.test(String(authorization||'')))return sinConsulta('romo:serena');
 const origin='https://romos-sushi-panel.vercel.app';
 const r=await fetcher(origin+'/api/romo-caja-acumulada-qa',{method:'POST',cache:'no-store',redirect:'error',
  headers:{Origin:origin,Authorization:authorization,'Content-Type':'application/json',Accept:'application/json'},
  signal:AbortSignal.timeout(5500),body:JSON.stringify({action:'libro'})});
 if(!r.ok)throw Error('No se pudo verificar caja Romo');
 const raw=await r.text();
 if(raw.length>350000)throw Error('Libro demasiado grande');
 const data=JSON.parse(raw);
 if(data.ok!==true||data.storeId!=='romo:serena'||data.soloRomo!==true||
    data.cuenta?.store_id!=='romo:serena'||!Array.isArray(data.movimientos)||data.movimientos.length>limit)
  throw Error('Respuesta de Romo no verificable');
 return projectCaja('romo:serena',data.cuenta,data.movimientos,dia,{isRomo:true});
}
function projectBodega(result,project){
 if(result.status!=='fulfilled'||!Array.isArray(result.value))return {estado:'no_disponible'};
 const limitada=result.value.length>200;
 return {estado:limitada?'parcial':'confirmado',cantidad:Math.min(200,result.value.length),
  filas:result.value.slice(0,detailsLimit).map(project)};
}
async function bodega(db,branch,dia){
 const no={estado:'no_disponible'};
 if(!db)return {branch,entradas:no,traspasos:no};
 const [entradas,traspasos]=await Promise.allSettled([
  db.query(entriesSql,[branch,dia,dia]),db.query(transfersSql,[branch,dia])
 ]);
 const item=x=>({nombre:string(x.nombre,180)||'Insumo',cantidad:x.cantidad==null?null:Number(x.cantidad),
  unidad:string(x.unidad,20),fecha:iso(x.fecha)});
 return {branch,entradas:projectBodega(entradas,item),traspasos:projectBodega(traspasos,x=>({...item(x),
  tipo:x.tipo,folio:string(x.folio,40),contraparte:string(x.contraparte,30)}))};
}
async function actividadLocales(inventory,{shared=false,authorization='',now=new Date(),includeStock=true,fetcher=fetch}={}){
 const dia=day(now);
 const [uki,romo,bodegas]=await Promise.allSettled([
  inventory?inventory.query(cajaSql,[branches,dia]):Promise.resolve([]),
  romoCaja(authorization,dia,fetcher),
  includeStock?Promise.all(branches.map(b=>bodega(inventory,b,dia))):Promise.resolve([])
 ]);
 const cajas=branches.map(branch=>{
  const row=uki.status==='fulfilled'&&Array.isArray(uki.value)?uki.value.find(x=>x.branch===branch):null;
  return row?projectCaja('uki:'+branch,row.cuenta,row.movimientos,dia):sinConsulta('uki:'+branch);
 });
 cajas.push(romo.status==='fulfilled'?romo.value:sinConsulta('romo:serena'));
 return {dia,consultado:now.toISOString(),compartida:shared===true,soloLectura:true,
  cajas,bodegas:bodegas.status==='fulfilled'?bodegas.value:[]};
}
module.exports={actividadLocales,projectCaja};
