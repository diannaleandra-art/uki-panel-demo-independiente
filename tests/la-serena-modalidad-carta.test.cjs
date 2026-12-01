'use strict';
const {readFileSync,existsSync}=require('node:fs');
const path=require('node:path'),test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm');
const root=path.join(__dirname,'..');
const relative=['public/romo-panel-qa/la-serena-pedidos-datos.js','firebase/la-serena-pedidos-datos.js'].find(p=>existsSync(path.join(root,p)));
const ctx=vm.createContext({window:{}});
vm.runInContext(readFileSync(path.join(root,relative),'utf8'),ctx);
const core=ctx.window.LaSerenaPedidosDatos,at=Date.parse('2026-11-30T20:00:00-03:00');
const id='0cc54d42-f534-4beb-8f88-3d0c4a409aad';
const mode=p=>{
 const row=core.crearFilas({tarjeta:true,ahora:at,sucursal:'La Serena de prueba',dia:'2026-11-30',
  cartas:[{id,branch:'serena',estado:'pendiente',creado_en:new Date(at).toISOString(),...p}]})[0];
 return core.validar(row).modalidad;
};
test('recupera la modalidad del bloque ENTREGA de las cartas Uki y Romo sin compartir su contenido',()=>{
 for(const [line,want] of [
  ['RETIRO · Romo’s Sushi La Serena','Retiro'],
  ['Delivery','Delivery'],
  ['CONSUMO · Uki La Serena','Consumo en local'],
  ['Punto de encuentro por confirmar','']]){
  const mensaje='*COCINA*\r\n2 rolls\r\n\r\n*ENTREGA*\r\n'+line+'\r\nDirección: PRIVADA\r\n\r\n*PAGO*';
  assert.equal(mode({mensaje}),want);
  const filas=core.crearFilas({tarjeta:true,ahora:at,dia:'2026-11-30',
   cartas:[{id,branch:'serena',estado:'pendiente',creado_en:new Date(at).toISOString(),mensaje}]});
  assert.doesNotMatch(JSON.stringify(filas),/PRIVADA|mensaje|Dirección/);
 }
});
test('una modalidad estructurada válida prevalece y se conservan los formatos anteriores',()=>{
 assert.equal(mode({datos:{modalidad:'retiro'},mensaje:'*ENTREGA*\nDelivery\n'}),'Retiro');
 assert.equal(mode({mensaje:'Tipo de entrega: Delivery'}),'Delivery');
 assert.equal(mode({mensaje:'Modalidad: Retiro · La Serena'}),'Retiro');
 assert.equal(mode({mensaje:'Cliente pidió comparar delivery o retiro'}),'');
});
