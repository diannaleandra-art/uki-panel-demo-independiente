'use strict';
// Tests execute selected functions in VM contexts, so import their real
// dependencies from the same panel sources, not surrogate implementations.
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
function slice(source,start,end){
 const i=source.indexOf(start),j=source.indexOf(end,i+start.length);
 assert.ok(i>=0&&j>i,'Dependency missing: '+start);return source.slice(i,j);
}
function loadBrand(ctx,html,folder='firebase'){
 // The standalone legacy Romo panel may not have the shared-brand helpers.
 if(!html.includes('function ukiMarcaPedidoRomo(p){'))return;
 const source=fs.readFileSync(folder+'/uki-carta-remotas-panel.js','utf8');
 const constant=source.match(/^const UKI_ROMO_MARCA_TIMBRE=.*;$/m);
 assert.ok(constant,'Actual Romo stamp brand constant required');
 vm.runInContext(constant[0]+'\n'+slice(html,'function ukiMarcaPedidoRomo(p){','function ukiCartaCoincideConCaja(d){')+
 slice(html,'function ukiTimbreMarcaPedido(p){','// La carta puede escribir el tipo de entrega'),ctx);
}
function loadGiftGuard(ctx,html){
 vm.runInContext(slice(html,'let ukiRegaloCuentaEnCursoV1=null;','function ukiPisoPedidoRegaloV2(p){'),ctx);
}
module.exports={loadBrand,loadGiftGuard,slice};
