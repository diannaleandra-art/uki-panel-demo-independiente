import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {verificarGuardadoUki,transferenciaManualMismoPedido} from '../firebase/uki-seguimiento-guardado-nube-v1.mjs';
const html=fs.readFileSync(new URL('../firebase/uki-sushi-local.html',import.meta.url),'utf8');
const code=html.slice(html.indexOf(' function ukiSeguimientoFirmaManualQA('),html.indexOf('\nasync function ukiMarcarPedidoEntregado'));
const id='aabbccdd-1234-4234-8234-123456789abc';
const importes=p=>({total:p.total,montoTransferencia:p.medio==='Transferencia'?p.total:0});
const orden=(suc)=>({suc,id:1324,estado:'Pendiente',pagado:false,modalidad:'Retiro',total:12000,subtotal:12000,envio:0,medio:'Transferencia',cartaSolicitudRemotaId:id,cliente:'Prueba ficticia',telefono:'56900000000'});
const signature=(p)=>({suc:p.suc,pedidoId:p.id,solicitudId:id,total:p.total,monto:p.total,cliente:p.cliente,telefono:p.telefono});
function setup(suc,fetcher=async()=>{throw Error('timeout simulado')}){
 const old=orden(suc),d={...old,pagado:true},S={suc,pedidos:[old],nextId:1325};
 const avisos=[];
 let calls=0;
 const ctx=vm.createContext({S,window:{ukiMesasQAToken:async()=> 'token-ficticio-12345678901234567890',ukiCancelacionNubeLista:()=>true,ukiTransferenciaManualMismoPedido:transferenciaManualMismoPedido},ukiSeguimientoImportesCajaQA:importes,ukiSeguimientoHayTransferenciaQA:p=>p.medio==='Transferencia',ukiTimbreResponsableActual:()=> 'Encargada prueba',aviso:m=>avisos.push(m),fetch:async(...args)=>{calls++;return fetcher(...args)},URLSearchParams,AbortSignal,AbortController,setTimeout,clearTimeout,JSON,Date,Number,Error});
 vm.runInContext(code,ctx);
 return {old,d,ctx,avisos,calls:()=>calls};
}
for(const suc of ['Uki Regimiento Arica','Uki La Serena']){
 test(suc+' · caída del seguimiento, comprobación manual exacta y respaldo sin otra consulta',async()=>{
  const u=setup(suc);
  assert.equal(await u.ctx.ukiSeguimientoPermitirCerrarQA(u.d,{revisionBancoMarcada:true}),true);
  assert.equal(u.d.transferenciaManualQA.modo,'contingencia');
  assert.equal(u.d.transferenciaManualQA.firma.pedidoId,1324);
  assert.equal(u.d.transferenciaManualQA.firma.monto,12000);
  assert.equal(u.old.pagado,false);
  let remote=0;
  const args={sucursal:suc,anterior:{suc,pedidos:[u.old]},nuevo:{suc,pedidos:[u.d]},importes,hayTransferencia:p=>p.medio==='Transferencia',manualValido:(p,m,id)=>u.ctx.ukiSeguimientoManualValidaQA(p,m,id),consultar:async()=>{remote++;throw Error('API caída')}};
  assert.deepEqual(await verificarGuardadoUki(args),{ok:true,checked:1});
  assert.equal(remote,0);
  // La misma constancia no puede usarse para un importe distinto.
  const altered={...u.d,total:14000,subtotal:14000};
  await assert.rejects(verificarGuardadoUki({...args,nuevo:{suc,pedidos:[altered]}}));
  assert.equal(remote,1);
 });
 test(suc+' · no confirmar sin casilla, otro importe, QR, sucursal o rechazo explícito',async()=>{
  const u=setup(suc);
  assert.equal(await u.ctx.ukiSeguimientoPermitirCerrarQA(u.d,{revisionBancoMarcada:false}),false);
  assert.equal(u.d.transferenciaManualQA,undefined);
  assert.equal(await u.ctx.ukiSeguimientoPermitirCerrarQA({...u.d,total:13000},{revisionBancoMarcada:true}),false);
  assert.equal(await u.ctx.ukiSeguimientoPermitirCerrarQA({...u.d,qrSolicitudes:['mesa-1']},{revisionBancoMarcada:true}),false);
  assert.equal(await u.ctx.ukiSeguimientoPermitirCerrarQA({...u.d,id:1325},{revisionBancoMarcada:true}),false);
  const authDenied=setup(suc,async()=>({ok:false,status:403,json:async()=>({ok:false,error:'Sin permiso'})}));
  assert.equal(await authDenied.ctx.ukiSeguimientoPermitirCerrarQA(authDenied.d,{revisionBancoMarcada:true}),false);
  assert.equal(authDenied.d.transferenciaManualQA,undefined);
  const noCloud=setup(suc);noCloud.ctx.window.ukiCancelacionNubeLista=()=>false;
  assert.equal(await noCloud.ctx.ukiSeguimientoPermitirCerrarQA(noCloud.d,{revisionBancoMarcada:true}),false);
 });
 test(suc+' · verificación sana sigue guardando una constancia exacta',async()=>{
  const shop=suc.includes('Arica')?'uki:arica':'uki:serena';
  const u=setup(suc,async()=>({ok:true,status:200,json:async()=>({ok:true,storeId:shop,orderId:id,permitido:true,total:12000,montoTransferencia:12000})}));
  assert.equal(await u.ctx.ukiSeguimientoPermitirCerrarQA(u.d,{revisionBancoMarcada:true}),true);
  assert.equal(u.d.transferenciaManualQA.modo,'servidor');
  assert.equal(u.calls(),1);
 });
}

test('Un vínculo pendiente o un importe contradictorio no se omiten por caída posterior',async()=>{
 const suc='Uki Regimiento Arica',shop='uki:arica';
 let count=0;
 const u=setup(suc,async()=>{if(count++)throw Error('caída posterior');return {ok:true,status:200,json:async()=>({ok:true,storeId:shop,orderId:id,codigo:'VINCULO_PENDIENTE',permitido:false})}});
 u.ctx.ukiCartaVincularDesdeCaja=async()=>true;
 assert.equal(await u.ctx.ukiSeguimientoPermitirCerrarQA(u.d,{revisionBancoMarcada:true}),false);
 assert.equal(u.d.transferenciaManualQA,undefined);
 count=0;
 const v=setup(suc,async()=>{if(count++)throw Error('caída posterior');return {ok:true,status:200,json:async()=>({ok:true,storeId:shop,orderId:id,permitido:true,total:13000,montoTransferencia:13000})}});
 v.ctx.window.ukiQASyncDistributionBeforePayment=async()=>true;
 assert.equal(await v.ctx.ukiSeguimientoPermitirCerrarQA(v.d,{revisionBancoMarcada:true}),false);
 assert.equal(v.d.transferenciaManualQA,undefined);
});
