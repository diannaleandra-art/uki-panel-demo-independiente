'use strict';
const {autorizado,evento}=require('../lib/avisos-duenos-evento-v1.cjs');
const {entregar}=require('../lib/avisos-duenos-v1.cjs');
const {dbUrl}=require('./mi-administracion-live.js')._testing;
module.exports=async(req,res)=>{
 res.setHeader('Cache-Control','private,no-store');
 res.setHeader('X-Content-Type-Options','nosniff');
 const env=process.env,respond=(status,value)=>res.status(status).json(value);
 if(req.method!=='POST'||env.VERCEL_ENV!=='production'||env.AVISOS_DUENOS_ENABLED!=='true')return respond(404,{ok:false});
 if(!autorizado(req.headers?.['x-aviso-interno'],env.AVISOS_DUENOS_EVENT_SECRET))return respond(403,{ok:false});
 if(!/^application\/json\b/i.test(String(req.headers?.['content-type']||'')))return respond(415,{ok:false});
 const data=req.body;
 if(!data||typeof data!=='object'||Object.keys(data).sort().join('|')!=='recibo|store|tipo')return respond(400,{ok:false});
 const event=evento(data),db=dbUrl(env);
 if(!event)return respond(400,{ok:false});
 if(!db)return respond(503,{ok:false});
 try{
  const sql=require('@neondatabase/serverless').neon(db);
  const result=await entregar({db:sql,event,env});
  return respond(result.failed?503:200,{ok:!result.failed,sent:result.sent});
 }catch{return respond(503,{ok:false});}
};
