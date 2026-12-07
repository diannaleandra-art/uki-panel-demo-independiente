const test=require('node:test');
const a=require('node:assert/strict');
test('panel cuenta un pedido por ID y marca sin alterar los datos',()=>{
 const {counts}=require('../firebase/uki-metricas-carta-v1.js');
 const sucursal='Uki La Serena', ms=+new Date('2026-12-06T13:40Z');
 const p={id:1,suc:sucursal,codigoCarta:'ABC',pagado:true,estado:'Entregado'};
 const data=[p,p,{...p,id:2,marcaCarta:'romo',pagado:false},{...p,id:3,codigoCarta:''},
   {...p,id:4,codigoCarta:'MESA-4'},{...p,id:5,estado:'Cancelado'},{...p,id:6,suc:'Uki Regimiento Arica'}];
 const snap=JSON.stringify(data);
 const c=counts(data,{sucursal,branch:'serena',inicio:'2026-12-06',fin:'2026-12-06',fecha:()=>ms});
 a.deepEqual(c.serena,{pedidos:1,pagados:1});a.deepEqual(c.romo,{pedidos:1,pagados:0});a.equal(JSON.stringify(data),snap);
});
