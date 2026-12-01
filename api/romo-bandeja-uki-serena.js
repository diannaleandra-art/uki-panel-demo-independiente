'use strict';
module.exports=async function bandejaRomoParaUki(req,res){
 const {atenderRomoEnUki}=await import('../lib/romo-bandeja-uki-http.mjs');
 return atenderRomoEnUki(req,res,{privado:true});
};
