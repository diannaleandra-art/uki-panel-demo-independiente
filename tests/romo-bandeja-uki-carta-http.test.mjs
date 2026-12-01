import test from 'node:test';
import assert from 'node:assert/strict';
import {createHmac,randomBytes} from 'node:crypto';
import {atenderRomoEnUki,avisarNuevoRomoEnUki} from '../lib/romo-bandeja-uki-http.mjs';

const host='romos-sushi-panel.vercel.app';
const carta='https://romos-sushi-serena.vercel.app';
const clave=randomBytes(48).toString('base64url');
const env={VERCEL_ENV:'production',VERCEL_GIT_COMMIT_REF:'release/romos-panel-v816',
 ROMO_PANEL_PRODUCTION_ENABLED:'true',ROMO_PANEL_ISOLATED_PROJECT:'romos-sushi-panel',
 ROMO_PANEL_ALLOWED_ORIGIN:'https://'+host,ROMO_EN_UKI_BACKEND:'true',ROMO_EN_UKI_CLAVE:clave};
function response(){
 return {headers:{},setHeader(k,v){this.headers[k]=v;},status(n){this.code=n;return this;},
  json(body){this.body=body;return this;},end(){return this;}};
}

test('la carta conserva su origen y verifica el preflight sin crear solicitudes',async()=>{
 const r=response();
 await atenderRomoEnUki({method:'OPTIONS',headers:{host,origin:carta}},r,{env});
 assert.equal(r.code,204);
 assert.equal(r.headers['Access-Control-Allow-Origin'],carta);
 assert.equal(r.headers.Vary,'Origin');
 assert.equal(r.body,undefined);
});

test('un fallo de configuración llega al navegador sin cambiar al otro receptor',async()=>{
 const r=response();
 await atenderRomoEnUki({method:'GET',headers:{host,origin:carta}},r,{env});
 assert.equal(r.code,503);
 assert.equal(r.headers['Access-Control-Allow-Origin'],carta);
 assert.equal(r.body.storeId,'romo:serena');
});

test('no concede permisos cruzados a otros sitios ni a la ruta firmada',async()=>{
 const r=response();
 await atenderRomoEnUki({method:'OPTIONS',headers:{host,origin:'https://uki-sushi-pedidos.vercel.app'}},r,{env});
 assert.equal(r.code,403);
 assert.equal(r.headers['Access-Control-Allow-Origin'],undefined);
 const privado=response();
 await atenderRomoEnUki({method:'OPTIONS',headers:{host,origin:carta}},privado,{env,privado:true});
 assert.equal(privado.code,405);
 assert.equal(privado.headers['Access-Control-Allow-Origin'],undefined);
});

test('el emisor de Romo usa el túnel de avisos de Uki y manda solo su identificador',async()=>{
 const t=1796155200000;
 const id='49688ebf-e744-4070-9b37-e73c54dcd8d9';
 await avisarNuevoRomoEnUki(id,clave,{ahora:()=>t,fetchFn:async(url,request)=>{
  assert.equal(url,'https://uki-sushi-pedidos.vercel.app/api/carta-solicitudes-live');
  assert.equal(request.method,'PATCH');
  assert.deepEqual(JSON.parse(request.body),{action:'romo-aviso-nuevo',branch:'serena',storeId:'romo:serena',id});
  assert.equal(request.headers['x-romo-aviso-tiempo'],String(t));
  assert.equal(request.headers['x-romo-aviso-firma'],createHmac('sha256',clave)
   .update('romo-aviso-uki:v1\n'+t+'\n'+request.body).digest('hex'));
  return {status:202};
 }});
});
