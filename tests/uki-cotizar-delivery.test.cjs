const test=require('node:test'),a=require('node:assert/strict');
const {routePath,resultOf,addressResults,searchURL}=require('../firebase/uki-cotizar-delivery.js');
test('usa el endpoint de la marca y solo una respuesta con tarifa confirmada',()=>{
 a.equal(routePath('uki'),'/api/uki-tarifa-uki');
 a.equal(routePath('romo'),'/api/uki-tarifa-romo');
 a.deepEqual(resultOf({status:'priced',km:4.5,fee:3050}),{status:'priced',km:4.5,fee:3050});
 a.equal(resultOf({status:'unavailable',fee:1000}).status,'error');
 a.equal(resultOf({status:'priced',km:10,fee:1000}).status,'error');
 a.equal(resultOf({status:'outside',km:10,fee:null}).status,'outside');
 a.equal(resultOf({status:'priced',km:1,fee:null}).status,'error');
});
test('busca direcciones de Chile, en la zona de servicio, sin datos ajenos',()=>{
 const feature=(countrycode,coordinates)=>({properties:{countrycode,street:'Calle',housenumber:'10'},geometry:{coordinates}});
 a.equal(addressResults({features:[feature('CL',[-71.2,-29.9]),feature('AR',[-71.2,-29.9]),feature('CL',[-72,-40])]}).length,1);
 a.equal(new URL(searchURL('Calle 10')).searchParams.get('q'),'Calle 10');
});
