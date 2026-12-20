const test=require('node:test'),a=require('node:assert/strict');
const {routePath,resultOf,addressResults,searchURL,cartaURL,permiteMarca,locationPoint,shortMapsURL,inRouteArea}=require('../firebase/uki-cotizar-delivery.js');
test('usa el endpoint de la marca y solo una respuesta con tarifa confirmada',()=>{
 a.equal(routePath('uki'),'https://uki-sushi-inventario.vercel.app/api/uki-tarifa-uki');
 a.equal(routePath('romo'),'https://uki-sushi-inventario.vercel.app/api/uki-tarifa-romo');
 a.deepEqual(resultOf({status:'priced',km:4.5,fee:3050}),{status:'priced',km:4.5,fee:3050});
 a.equal(resultOf({status:'unavailable',fee:1000}).status,'error');
 a.equal(resultOf({status:'priced',km:10,fee:1000}).status,'error');
 a.deepEqual(resultOf({status:'outside',km:10,fee:null}),{status:'priced',km:10,fee:4400});
 a.equal(resultOf({status:'priced',km:1,fee:null}).status,'error');
});
test('busca direcciones de Chile, en la zona de servicio, sin datos ajenos',()=>{
 const feature=(countrycode,coordinates)=>({properties:{countrycode,street:'Calle',housenumber:'10'},geometry:{coordinates}});
 a.equal(addressResults({features:[feature('CL',[-71.2,-29.9]),feature('AR',[-71.2,-29.9]),feature('CL',[-72,-40])]}).length,1);
 a.equal(new URL(searchURL('Calle 10')).searchParams.get('q'),'Calle 10');
});

test('Regimiento no puede elegir otras marcas; Serena compartida sí',()=>{a.equal(permiteMarca('arica',true),false);a.equal(permiteMarca('serena',true),true);a.equal(permiteMarca('serena',false),false);a.equal(cartaURL('romo'),'https://romos-sushi-serena.vercel.app/');a.equal(cartaURL('uki'),'https://uki-sushi-pedidos.vercel.app/');});
test('Romo y Uki continúan la tarifa interna hasta 14 km, sin aceptar respuestas inconsistentes',()=>{for(const marca of ['romo','uki']){for(const [km,fee] of [[9.01,4300],[9.5,4300],[10,4400],[11,4600],[12,4800],[13,5000],[14,5200]])a.deepEqual(resultOf({status:'outside',km,fee:null},marca),{status:'priced',km,fee});a.equal(resultOf({status:'outside',km:14.01,fee:null},marca).status,'outside');a.equal(resultOf({status:'outside',km:8.5,fee:null},marca).status,'error');a.equal(resultOf({status:'outside',km:10,fee:3000},marca).status,'error');a.equal(resultOf({status:'priced',km:8.5,fee:4100},marca).status,'priced');a.equal(resultOf({status:'priced',km:9.5,fee:4100},marca).status,'error');}});

test('ubicaciones compartidas y coordenadas, sin requerir dirección escrita',()=>{
 const p={lat:-29.948,lng:-71.269};
 for(const url of ['https://maps.google.com/?q=-29.948,-71.269','Ubicación: https://maps.google.com/maps?q=loc:-29.948%2C-71.269','https://www.google.com/maps/place/Punto/data=!3d-29.948!4d-71.269','https://www.google.com/maps/@-29.948,-71.269,17z','https://maps.apple.com/?ll=-29.948,-71.269','https://www.openstreetmap.org/?mlat=-29.948&mlon=-71.269','-29.948, -71.269','geo:-29.948,-71.269'])a.deepEqual(locationPoint(url),p,url);
 a.equal(locationPoint('https://example.com/?q=-29.948,-71.269'),null);
 a.equal(locationPoint('https://maps.google.com.evil.test/?q=-29.948,-71.269'),null);
 a.equal(locationPoint('https://maps.google.com/?q=900,-71.269'),null);
 a.equal(inRouteArea({lat:-33,lng:-71}),false);
 a.equal(shortMapsURL('https://maps.app.goo.gl/AbCd123')?.hostname,'maps.app.goo.gl');
 a.equal(shortMapsURL('https://goo.gl/maps/ABC123')?.hostname,'goo.gl');
 a.equal(shortMapsURL('https://maps.app.goo.gl.evil.test/ABC123'),null);
});
test('resuelve redireccionamiento corto sin abrir destinos ajenos',async()=>{
 const {resolveShort}=require('../api/uki-resolver-ubicacion.js')._test;
 let calls=[];
 const mocked=async url=>{calls.push(url);return {status:302,headers:{get:()=> 'https://www.google.com/maps?q=-29.948,-71.269'}}};
 a.deepEqual(await resolveShort('https://maps.app.goo.gl/ABC',mocked),{lat:-29.948,lng:-71.269});
 a.equal(calls.length,1);
 calls=[];
 const malicious=async url=>{calls.push(url);return {status:302,headers:{get:()=> 'https://127.0.0.1/secret'}}};
 a.equal(await resolveShort('https://maps.app.goo.gl/ABC',malicious),null);
 a.equal(calls.length,1);
 a.equal(await resolveShort('https://example.com/ABC',mocked),null);
});
