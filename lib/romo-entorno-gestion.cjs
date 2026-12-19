'use strict';
const {entornoPanelRomoAutorizado}=require('./romo-entorno-panel.cjs');
const PROJECT='romos-sushi-panel';
const PROJECT_ID='prj_5VHLcRLvLuPdaSX4ED4peRVCU2LU';
const PANEL_ORIGIN='https://romos-sushi-panel.vercel.app';
const PREVIEW='preview/romo-gestion-catalogo-v52-20261219';

function proyectoGestionRomo(env){
 return env.ROMO_PANEL_ISOLATED_PROJECT===PROJECT&&
  (!env.VERCEL_PROJECT_ID||env.VERCEL_PROJECT_ID===PROJECT_ID)&&
  /^romos-sushi-panel-[a-z0-9-]+-diannaleandra-7046\.vercel\.app$/.test(String(env.VERCEL_URL||''))&&
  env.ROMO_PANEL_ALLOWED_ORIGIN===PANEL_ORIGIN;
}

// Gestión comercial exclusivamente en el proyecto servidor de Romo.
// El panel visual sigue embebido en Uki La Serena. No se amplía CORS,
// ni se concede identidad, autorización de dueños, caja o pedidos.
function entornoGestionRomoAutorizado(env={}){
 if(env.VERCEL_ENV==='preview'){
  if(env.VERCEL_GIT_COMMIT_REF==='qa/romos-panel-v816'&&entornoPanelRomoAutorizado(env))return true;
  return env.VERCEL_GIT_COMMIT_REF===PREVIEW&&proyectoGestionRomo(env)&&
   env.ROMO_ADMIN_CATALOGO_PREVIEW_ENABLED==='true';
 }
 return env.VERCEL_ENV==='production'&&proyectoGestionRomo(env)&&
  /^release\/[a-z0-9-]+$/.test(String(env.VERCEL_GIT_COMMIT_REF||''))&&
  env.ROMO_PANEL_PRODUCTION_ENABLED==='true'&&
  env.ROMO_ADMIN_PRODUCTION_ENABLED==='true';
}
function escrituraGestionRomoAutorizada(env={}){
 if(!entornoGestionRomoAutorizado(env))return false;
 if(env.VERCEL_ENV==='preview')
  return env.VERCEL_GIT_COMMIT_REF==='qa/romos-panel-v816'&&env.ROMO_CARTA_ADMIN_ESCRITURA_QA_ENABLED==='true';
 return env.ROMO_ADMIN_PRODUCTION_WRITE_ENABLED==='true';
}
module.exports={entornoGestionRomoAutorizado,escrituraGestionRomoAutorizada,proyectoGestionRomo};
