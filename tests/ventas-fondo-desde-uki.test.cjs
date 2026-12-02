'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const handler=require('../api/ventas-fondo-aparte.js');
function enviar({origin='https://diannaleandra-art.github.io',method='OPTIONS',store='romo:serena'}={}){
 const res={code:0,headers:{},
  setHeader(k,v){this.headers[k]=v;},status(code){this.code=code;return this;},
  end(){return this;},json(body){this.body=body;return this;}};
 return handler({method,headers:{origin,'content-type':'application/json'},body:{store}},res).then(()=>res);
}
test('el fondo de Romo abre desde el dominio oficial de Uki pero mantiene sucursal y autorización',async()=>{
 const preflight=await enviar();
 assert.equal(preflight.code,204);
 assert.equal(preflight.headers['Access-Control-Allow-Origin'],'https://diannaleandra-art.github.io');
 assert.equal((await enviar({method:'POST'})).code,403);
 assert.equal((await enviar({method:'POST',store:'uki:serena'})).code,400);
 assert.equal((await enviar({origin:'https://otro.example'})).code,403);
});
