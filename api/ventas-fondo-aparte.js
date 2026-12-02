'use strict';
const {handle}=require('../lib/ventas-fondo-aparte.cjs');
const {config}=require('./romo-estado-cifrado-panel-qa.js')._internalQA;
const origin='https://romos-sushi-panel.vercel.app',panel='https://diannaleandra-art.github.io',store='romo:serena';
module.exports=async(req,res)=>{
 res.setHeader('Cache-Control','private, no-store');
 res.setHeader('Vary','Origin');
 const fail=(s,error)=>res.status(s).json({ok:false,error});
 const from=req.headers?.origin;
 if(from!==origin&&from!==panel)return fail(403,'Abre el panel operativo de Romo.');
 res.setHeader('Access-Control-Allow-Origin',from);
 res.setHeader('Access-Control-Allow-Headers','Authorization, Content-Type');
 res.setHeader('Access-Control-Allow-Methods','POST, OPTIONS');
 if(req.method==='OPTIONS')return res.status(204).end();
 if(req.method!=='POST')return fail(405,'Método no permitido.');
 if(String(req.headers?.['content-type']||'').split(';')[0]!=='application/json')return fail(415,'Solicitud no válida.');
 const body=req.body;
 if(!body||typeof body!=='object'||Array.isArray(body)||JSON.stringify(body).length>13000||body.store!==store)
  return fail(400,'Solicitud o sucursal no válida.');
 if(!req.headers?.authorization)return fail(403,'Abre el panel con una cuenta Google autorizada.');
 const conf=process.env.VERCEL_ENV==='production'&&config(process.env);
 if(!conf?.writer||conf.origin!==origin)return fail(503,'El fondo de Romo no está disponible.');
 try{
  const sql=require('@neondatabase/serverless').neon(conf.writer);
  const auth=await import('../lib/romo-identidad-servidor-qa.mjs');
  const identity=await auth.resolveRomoIdentity({authorization:req.headers.authorization,db:sql,verifyToken:auth.verifyFirebaseGoogleToken});
  if(!identity||!['duenos','agendador'].includes(identity.role))return fail(403,'La sesión no tiene permiso de agendador en Romo.');
  return res.status(200).json({ok:true,store,...await handle(sql,store,identity.userId,body)});
 }catch(e){return e.status?fail(e.status,e.message):fail(503,'No se pudo confirmar la operación. Revisa el historial antes de volver a guardar.');}
};
