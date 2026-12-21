import {test} from 'node:test';
import assert from 'node:assert/strict';
import {verificarGuardadoUki} from '../firebase/uki-seguimiento-guardado-nube-v1.mjs';
const id='a4123456-1234-4234-9234-123456789abc';
for(const [suc,marca,storeId] of [['Uki Regimiento Arica','uki','uki:arica'],['Uki La Serena','uki','uki:serena'],['Uki La Serena','romo','uki:serena']]){
 test(suc+' '+marca+': rebaja/cambio a efectivo sin abono; no falsear pago ni identidad',async()=>{
  const prev={id:519,suc,marcaCarta:marca,pagado:false,estado:'Pendiente',modalidad:'Retiro',subtotal:10000,total:10000,envio:0,medio:'Transferencia',cartaSolicitudRemotaId:id};
  const importes=p=>({total:p.total,montoTransferencia:p.medio==='Transferencia'?p.total:0});
  for(const [medio,total] of [['Transferencia',8000],['Efectivo',8000],['Efectivo',10000],['Efectivo',12000]]){
   const p={...prev,medio,subtotal:total,total};
   const m=importes(p);
   const proof={ok:true,storeId,orderId:id,pedidoInterno:'519',permitido:medio==='Efectivo',total,montoTransferencia:m.montoTransferencia,edicionImporte:{pedidoInterno:'519',sinAbonoConfirmado:true,totalAnterior:10000,totalNuevo:total,montoTransferenciaAnterior:10000,distribucion:{montoTransferencia:m.montoTransferencia}}};
   const run=(next=p,r=proof,old=prev)=>verificarGuardadoUki({anterior:{suc,pedidos:[old]},nuevo:{suc,pedidos:[next]},sucursal:suc,importes,hayTransferencia:x=>x.medio==='Transferencia',manualValido:()=>false,consultar:async()=>r});
   assert.equal((await run()).ok,true);
   await assert.rejects(()=>run(p,{...proof,edicionImporte:{...proof.edicionImporte,totalAnterior:9999}}),/corrección autorizada/);
   await assert.rejects(()=>run(p,{...proof,storeId:'otra'}),/corrección autorizada/);
   await assert.rejects(()=>run(p,{...proof,edicionImporte:null}),/corrección autorizada/);
   await assert.rejects(()=>run(p,proof,{...prev,transferenciaManualQA:{monto:10000}}),/corrección autorizada/);
   if(medio==='Transferencia')await assert.rejects(()=>run({...p,pagado:true}),/Transferencia pendiente/);
   assert.equal((await run({...p,pagado:true},{...proof,permitido:true})).ok,true);
  }
 });
}
