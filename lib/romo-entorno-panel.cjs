'use strict';

// La publicación no activa operaciones por sí sola. Se mantienen además
// las banderas de cada servicio, identidad, origen y aislamiento de la BD.
function entornoPanelRomoAutorizado(env={}){
 // Se conserva el Preview antiguo, sin autorizar la rama main de Uki.
 if(env.VERCEL_ENV==='preview'&&
    env.VERCEL_GIT_COMMIT_REF==='preparacion/uki-romo-sobre-main-20261114')
  return true;
 // Un Preview de la entrega sólo se permite en el proyecto independiente
 // de Romo. Las banderas de pedidos, caja y edición siguen apagadas aparte.
 const previewEntrega=env.VERCEL_ENV==='preview'&&
   ['release/romos-panel-v816','qa/romos-panel-v816',
    'preparacion/romo-seguimiento-transferencia-20261124'].includes(env.VERCEL_GIT_COMMIT_REF)&&
   env.ROMO_PANEL_ISOLATED_PROJECT==='romos-sushi-panel';
 // La operación comercial de Romo nunca debe depender del proyecto
 // oficial Uki ni reutilizar su dominio. Requiere proyecto exclusivo,
 // dominio explícito y habilitación separada después de prueba manual.
 if(!previewEntrega&&(env.VERCEL_ENV!=='production'||
    // Un release de Romo separado: jamás usar main de Uki ni la rama QA.
    env.VERCEL_GIT_COMMIT_REF!=='release/romos-panel-v816'||
    env.ROMO_PANEL_PRODUCTION_ENABLED!=='true'||
    env.ROMO_PANEL_ISOLATED_PROJECT!=='romos-sushi-panel'))
   return false;
 let own;
 try{own=new URL(String(env.ROMO_PANEL_ALLOWED_ORIGIN||''));}
 catch{return false;}
 if(own.protocol!=='https:'||own.username||own.password||
    own.pathname!=='/'||own.search||own.hash||own.port)
   return false;
 const host=own.hostname.toLowerCase();
 return /^(?:romo|romos)-[a-z0-9-]+(?:\.vercel\.app|\.[a-z0-9.-]+)$/.test(host)&&
    !host.includes('uki-sushi')&&!host.includes('inventario');
}
// Lectura comercial pública únicamente. Las puertas de escritura, caja,
// inventario y pagos conservan la función anterior y su rama histórica.
function entornoPanelRomoLecturaCatalogo(env={}){
 if(entornoPanelRomoAutorizado(env))return true;
 const proyecto='romos-sushi-panel',id='prj_5VHLcRLvLuPdaSX4ED4peRVCU2LU';
 if(env.ROMO_PANEL_ISOLATED_PROJECT!==proyecto||(env.VERCEL_PROJECT_ID&&env.VERCEL_PROJECT_ID!==id))return false;
 const host=String(env.VERCEL_URL||'');
 if(!/^romos-sushi-panel-[a-z0-9-]+-diannaleandra-7046\.vercel\.app$/.test(host))return false;
 if(env.VERCEL_ENV==='production')
   return env.ROMO_PANEL_PRODUCTION_ENABLED==='true'&&/^release\/[a-z0-9-]+$/.test(env.VERCEL_GIT_COMMIT_REF||'')&&
     env.ROMO_PANEL_ALLOWED_ORIGIN==='https://romos-sushi-panel.vercel.app';
 return env.VERCEL_ENV==='preview'&&env.VERCEL_GIT_COMMIT_REF==='preview/romo-panel-catalogo-v51-20261219'&&
   env.ROMO_LECTURA_CATALOGO_PREVIEW_ENABLED==='true'&&
   env.ROMO_PANEL_ALLOWED_ORIGIN==='https://romos-sushi-panel.vercel.app';
}
// Sólo cotización firmada en el receptor de la caja compartida YA habilitada.
 // No concede acceso a caja antigua, administración, aceptación ni otros POST.
function entornoPanelRomoRecepcionCajaUnica(env={}){
 return env.VERCEL_ENV==='production'&&env.ROMO_PANEL_ISOLATED_PROJECT==='romos-sushi-panel'&&
  (!env.VERCEL_PROJECT_ID||env.VERCEL_PROJECT_ID==='prj_5VHLcRLvLuPdaSX4ED4peRVCU2LU')&&
  /^romos-sushi-panel-[a-z0-9-]+-diannaleandra-7046\.vercel\.app$/.test(String(env.VERCEL_URL||''))&&
  /^release\/[a-z0-9-]+$/.test(env.VERCEL_GIT_COMMIT_REF||'')&&
  env.ROMO_PANEL_PRODUCTION_ENABLED==='true'&&
  env.ROMO_PANEL_ALLOWED_ORIGIN==='https://romos-sushi-panel.vercel.app'&&
  env.ROMO_EN_UKI_RUTA==='true'&&env.ROMO_EN_UKI_CARTA==='true'&&
  env.ROMO_EN_UKI_PRECIOS==='true'&&env.ROMO_CAJA_UNICA_UKI==='true'&&
  /^\d{13}$/.test(env.ROMO_CAJA_UNICA_UKI_DESDE_MS||'')&&Date.now()>=Number(env.ROMO_CAJA_UNICA_UKI_DESDE_MS);
}
module.exports={entornoPanelRomoAutorizado,entornoPanelRomoLecturaCatalogo,entornoPanelRomoRecepcionCajaUnica};
