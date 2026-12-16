// Contrato idéntico para panel, carta y cotizador. Sin efectos externos.
const ids=new Set(['sesenta-ahorro','sesenta-edenred','ciento-ocho-mes']);
const allowedPayments=new Set(['efectivo','transferencia','debito','edenred']);
const isOriginalPromo=sku=>typeof sku==='string'&&sku.startsWith('monthly:')&&ids.has(sku.slice(8));
const validText=(v,min,max)=>typeof v==='string'&&v.trim().length>=min&&v.trim().length<=max&&!/[\u0000-\u001f*]/.test(v);
function validarArmadoOriginal(input){
 if(!input||typeof input!=='object'||!validText(input.name,2,90)||!validText(input.description,0,500))return null;
 const {rollCount,piecesPerRoll,sauceCount,korokes}=input;
 if(!Number.isSafeInteger(rollCount)||rollCount<1||rollCount>20||![10,12].includes(piecesPerRoll)||
    !Number.isSafeInteger(sauceCount)||sauceCount<0||sauceCount>20||!Number.isSafeInteger(korokes)||korokes<0||korokes>30)return null;
 const size=rollCount*piecesPerRoll,name=input.name.trim(),description=input.description.trim();
 // El título es la referencia de producción que se conserva en la venta.
 const pieces=[...name.matchAll(/\b(\d{1,3})\s*piezas\b/gi)];
 if(pieces.length!==1||Number(pieces[0][1])!==size)return null;
 for(const [re,expected] of [[/\b(\d{1,3})\s*rolls?\b/gi,rollCount],[/\b(\d{1,3})\s*korokes?\b/gi,korokes],[/\b(\d{1,3})\s*salsas?\b/gi,sauceCount]])
  if([...name.matchAll(re)].some(m=>Number(m[1])!==expected))return null;
 // Las cantidades se generan por separado para que una descripción anterior
 // no pueda anunciar otra composición al cambiar los rolls.
 if(/\b\d+\s*(?:piezas|pzas|rolls?|korokes?|salsas?)\b/i.test(description))return null;
 if(!Array.isArray(input.payments)||!input.payments.length||input.payments.length>4||
    new Set(input.payments).size!==input.payments.length||input.payments.some(p=>!allowedPayments.has(p)))return null;
 return {name,description,rollCount,piecesPerRoll,size,sauceCount,korokes,payments:[...input.payments]};
}
function leerArmadoOriginal(row,branch){
 if(!row||!isOriginalPromo(row.sku)||!['arica','serena'].includes(branch))return null;
 const version=Number(row.version),data=validarArmadoOriginal(row.data);
 if(!Number.isSafeInteger(version)||version<1||typeof row.active!=='boolean'||!data)return null;
 return {sku:row.sku,version,ref:branch+':'+version,active:row.active,data};
}
function resumenArmadoOriginal(config){
 return 'Armado confirmado: '+config.rollCount+' rolls de '+config.piecesPerRoll+' piezas ('+config.size+' piezas) · '+config.sauceCount+' salsas · '+config.korokes+' korokes por promoción.';
}
module.exports={isOriginalPromo,validarArmadoOriginal,leerArmadoOriginal,resumenArmadoOriginal};
