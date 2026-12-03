import test from 'node:test';
import assert from 'node:assert/strict';
import {integrarLecturaRomo} from '../public/mi-administracion-romo-caja-v1.mjs';
import {conciliarCierresRomoResumenQA} from '../public/uki-duenos-romo-cierres-conciliados-qa.mjs';

const desde='2026-11-29',hasta='2026-12-03',fecha='2026-12-02',id='11111111-1111-4111-8111-111111111111';
const legacy=(fecha_operativa=fecha)=>{const turno_ref=fecha_operativa+'@1796212350000';return {
 source_key:'romo:serena|'+turno_ref,turno_ref,fecha_operativa,revision_neon:2,estado_contable:'pendiente_incorporacion',
 venta_total:7000,pedidos:1,gastos_cierre:500,delivery_por_pagar:900,propinas:0,medios:{Efectivo:7000}};};
const closed={...legacy(),source_key:legacy().source_key+'|'+id,fuente:'firebase',turno_id:id,revision_firebase:7,
 venta_total:12000,medios:{Efectivo:5000,Crédito:3000,'Uber Eats':4000},retiros:900,
 efectivo_contado:4100,efectivo_esperado:4100,diferencia_efectivo:0};
const payload={ok:true,storeId:'romo:serena',soloLectura:true,incluidoEnContabilidad:false,vista:'actual-v1',
 archivo:[legacy(),legacy(desde)],firebase:{cierres:[closed],turnoDisponible:true,turno:{estado:'abierto',fecha:hasta,
  venta:23000,base:10000,registrados:4,porCobrar:1,porEntregar:1,efectivoEsperado:12000,medios:{Efectivo:23000},movimientos:[]}}};
test('el turno abierto es informativo y no se mezcla con cierres ni duplica el archivo',()=>{
 const r=integrarLecturaRomo(payload,desde,hasta);
 assert.equal(r.turno.venta,23000);assert.equal(r.periodoDisponible,true);
 assert.equal(r.archivoSeparado.length,1);assert.deepEqual(r.cierres.map(c=>c.venta_total),[12000,7000]);
 const total=conciliarCierresRomoResumenQA({cierres:r.cierres,negocios:[{id:'r',nombre:'Romo Sushi'}],
  movimientos:[],sucursales:[],lecturaAutorizada:true,movimientosCompletos:true,desde,hasta});
 assert.equal(total.items.reduce((n,c)=>n+c.importe,0),19000);
 assert.equal(total.items[0].retiros,900);
});
test('un cierre manual coincidente no duplica la venta y una lectura incompleta no simula un cero',()=>{
 const r=integrarLecturaRomo(payload,desde,hasta);
 const total=conciliarCierresRomoResumenQA({cierres:r.cierres,negocios:[{id:'r',nombre:'Romo Sushi'}],
  movimientos:[{tipo:'venta',fecha,negocio_id:'r'}],sucursales:[],lecturaAutorizada:true,movimientosCompletos:true,desde,hasta});
 assert.equal(total.bloqueados,1);
 const sin=integrarLecturaRomo({...payload,firebase:null},desde,hasta);
 assert.equal(sin.periodoDisponible,false);assert.equal(sin.turnoDisponible,false);
 assert.equal(sin.archivoSeparado.length,2);assert.equal(sin.cierres.length,0);
 assert.throws(()=>integrarLecturaRomo({...payload,storeId:'uki:serena'},desde,hasta));
});
