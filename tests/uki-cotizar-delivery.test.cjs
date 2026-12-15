const test=require('node:test'),a=require('node:assert/strict');
const {routePath,resultOf,addressResults,searchURL,cartaURL,permiteMarca}=require('../firebase/uki-cotizar-delivery.js');
test('usa el endpoint de la marca y solo una respuesta con tarifa confirmada',()=>{
 a.equal(routePath('uki'),'https://uki-sushi-inventario.vercel.app/api/uki-tarifa-uki');
 a.equal(routePath('romo'),'https://uki-sushi-inventario.vercel.app/api/uki-tarifa-romo');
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

test('Regimiento no puede elegir otras marcas; Serena compartida sí',()=>{a.equal(permiteMarca('arica',true),false);a.equal(permiteMarca('serena',true),true);a.equal(permiteMarca('serena',false),false);a.equal(cartaURL('romo'),'https://romos-sushi-serena.vercel.app/');a.equal(cartaURL('uki'),'https://uki-sushi-pedidos.vercel.app/');});
test('Romo consulta sobre 8 km, Uki consulta sobre 9',()=>{a.equal(resultOf({status:'outside',km:8.5},'romo').status,'outside');a.equal(resultOf({status:'priced',km:8.5,fee:3000},'romo').status,'error');a.equal(resultOf({status:'priced',km:8.5,fee:3900},'uki').status,'priced');});
