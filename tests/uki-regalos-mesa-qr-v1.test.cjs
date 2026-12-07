'use strict';
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const assert=require('node:assert/strict'),test=require('node:test');
const ui=require('../firebase/uki-regalos-cocina-v1.js');
const src=fs.readFileSync(path.join(__dirname,'../firebase/uki-sushi-local.html'),'utf8');
const ctx={window:{UkiRegalosCocinaV1:ui},ukiDescuentoRegaloGuardado:p=>ui.confirmado(p)?.descuento||0};
vm.createContext(ctx);
vm.runInContext(src.slice(src.indexOf('function ukiMesaCobroCubreSubtotalCentral('),src.indexOf('let ukiMesasCerrando=')),ctx);
const p={suc:'Uki La Serena',modalidad:'Consumo en local',estado:'Pendiente',pagado:true,
 subtotal:18050,total:18550,envio:0,propina:500,productos:[{nombre:'Roll',cantidad:2,precioUnit:9500}],
 regaloPilotoV1:{version:1,tipo:'5-porciento',estado:'confirmado',descuento:950,regalo:null}};
test('una mesa pagada conserva el neto y acredita el bruto de todas las rondas',()=>{
 assert.equal(ctx.ukiMesaCobroCubreSubtotalCentral(p,19000),true);
 assert.equal(ctx.ukiMesaCobroCubreSubtotalCentral(p,20000),false);
 assert.equal(ctx.ukiMesaCobroCubreSubtotalCentral({...p,total:19000},19000),false);
 assert.equal(ctx.ukiMesaCobroCubreSubtotalCentral({...p,envio:1500},19000),false);
});
test('los QR existentes sin descuento conservan la comprobación habitual',()=>{
 assert.equal(ctx.ukiMesaCobroCubreSubtotalCentral({subtotal:20000},19000),true);
 assert.equal(ctx.ukiMesaCobroCubreSubtotalCentral({subtotal:18000},19000),false);
});
