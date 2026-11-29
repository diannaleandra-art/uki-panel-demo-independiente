'use strict';
const {createHash}=require('node:crypto');
const origin='https://uki-sushi-inventario.vercel.app';
const base=require('./avisos-pedidos-push-v1.cjs');
const {STORES,evento}=require('./avisos-duenos-evento-v1.cjs');
const hash=x=>createHash('sha256').update(x).digest('hex');
const fail=(status,message)=>Object.assign(Error(message),{status});
function config(env){
 const cfg=base.config({VERCEL_ENV:env.VERCEL_ENV,AVISOS_PEDIDOS_PUSH_ENABLED:env.AVISOS_DUENOS_ENABLED,
  AVISOS_PEDIDOS_PUSH_PUBLIC_KEY:env.AVISOS_DUENOS_PUBLIC_KEY,AVISOS_PEDIDOS_PUSH_PRIVATE_KEY:env.AVISOS_DUENOS_PRIVATE_KEY});
 return cfg&&{...cfg,subject:origin};
}
function mensaje(ev){
 const e=evento(ev);
 if(!e)throw fail(400,'Aviso inválido.');
 const warehouse=e.tipo==='inventario'&&e.store==='uki:serena';
 return {title:warehouse?'La Serena · Bodega compartida':STORES[e.store],
  body:e.tipo==='cierre'?'Cierre de caja recibido':'Inventario recibido',
  section:e.tipo==='cierre'?'cierres':'inventario',tag:'duenos-'+hash([e.tipo,e.store,e.recibo].join('|')).slice(0,24)};
}
async function gestionar({db,uid,body,env=process.env,send=base.send}){
 const cfg=config(env);
 if(!cfg)throw fail(503,'Los avisos de dueños todavía no están activados.');
 if(typeof uid!=='string'||!uid||uid.length>220)throw fail(403,'Requiere acceso privado de dueños.');
 const principal=hash(uid),op=body.operacion;
 if(op==='config')return {publicKey:cfg.publicKey};
 if(op==='activar'){
  const sub=base.subscription(body.subscription);
  const endpoint=hash(sub.endpoint);
  const rows=await db.query(`INSERT INTO public.fin_avisos_dispositivos_v1 (endpoint_hash,principal_hash,subscription)
    VALUES($1,$2,$3::jsonb) ON CONFLICT(endpoint_hash) DO UPDATE SET subscription=EXCLUDED.subscription,updated_at=now()
    WHERE fin_avisos_dispositivos_v1.principal_hash=EXCLUDED.principal_hash RETURNING endpoint_hash`,
    [endpoint,principal,JSON.stringify(sub)]);
  if(rows.length!==1)throw fail(409,'Este dispositivo ya está activado por otra sesión.');
  return {active:true};
 }
 if(!['estado','desactivar','prueba'].includes(op))throw fail(400,'Acción de avisos inválida.');
 const endpoint=hash(base.endpoint(body.endpoint));
 if(op==='estado'){
  const rows=await db.query('SELECT 1 FROM public.fin_avisos_dispositivos_v1 WHERE endpoint_hash=$1 AND principal_hash=$2 LIMIT 1',[endpoint,principal]);
  return {active:rows.length===1};
 }
 if(op==='desactivar'){
  await eliminar(db,endpoint,principal);
  return {active:false};
 }
 const [row]=await db.query(`UPDATE public.fin_avisos_dispositivos_v1 SET last_test_at=now()
   WHERE endpoint_hash=$1 AND principal_hash=$2
   AND (last_test_at IS NULL OR last_test_at<now()-interval '15 seconds') RETURNING subscription`,[endpoint,principal]);
 if(!row)throw fail(429,'Activa los avisos en este equipo o espera 15 segundos para otra prueba.');
 try{await send(base.subscription(row.subscription),
  {title:'Mi Administración',body:'Aviso de prueba de cierres e inventario',section:'inicio',tag:'duenos-prueba'},cfg);}
 catch(e){
  if([404,410].includes(e?.statusCode)){
   await eliminar(db,endpoint,principal);
   throw fail(409,'La suscripción venció. Desactiva y vuelve a activar los avisos.');
  }
  throw fail(502,'No se confirmó el envío del aviso de prueba.');
 }
 return {sent:true};
}
function eliminar(db,endpoint,principal){
 return db.query('DELETE FROM public.fin_avisos_dispositivos_v1 WHERE endpoint_hash=$1 AND principal_hash=$2',[endpoint,principal]);
}
async function entregar({db,event,env=process.env,send=base.send}){
 const cfg=config(env),parsed=evento(event);
 if(!cfg||!parsed)throw fail(503,'El servicio de avisos no está disponible.');
 const msg=mensaje(parsed),key=hash([parsed.tipo,parsed.store,parsed.recibo].join('|'));
 const devices=await db.query(`SELECT endpoint_hash,principal_hash,subscription FROM public.fin_avisos_dispositivos_v1
   ORDER BY updated_at DESC LIMIT 40`,[]);
 let sent=0,failed=0;
 // Cada dispositivo se reclama en la base antes de enviar, incluso si coinciden dos peticiones.
 for(let i=0;i<devices.length;i+=8){
  const tasks=devices.slice(i,i+8).map(async d=>{
   const [claim]=await db.query(`INSERT INTO public.fin_avisos_entregas_v1(event_hash,endpoint_hash)
    VALUES($1,$2) ON CONFLICT DO NOTHING RETURNING event_hash`,[key,d.endpoint_hash]);
   if(!claim)return;
   try{await send(base.subscription(d.subscription),msg,cfg);sent++;}
   catch(e){
    if([404,410].includes(e?.statusCode)){await eliminar(db,d.endpoint_hash,d.principal_hash);return;}
    // Tras un rechazo explícito del proveedor se permite el reintento. Si no se
    // recibió respuesta, conservar la marca evita duplicar un aviso quizá entregado.
    if(e?.statusCode===429||e?.statusCode>=500){
     await db.query('DELETE FROM public.fin_avisos_entregas_v1 WHERE event_hash=$1 AND endpoint_hash=$2',[key,d.endpoint_hash]);
     failed++;
    }
   }
  });
  const results=await Promise.allSettled(tasks);
  failed+=results.filter(r=>r.status==='rejected').length;
 }
 return {sent,failed};
}
module.exports={config,mensaje,gestionar,entregar};
