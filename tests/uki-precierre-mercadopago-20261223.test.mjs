import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const html=readFileSync(new URL('../firebase/uki-sushi-local.html',import.meta.url),'utf8');
const source=html.slice(html.indexOf('function ukiBasePrecierreMedios('),html.indexOf('function ukiNubeListaPrecierre('));
const MEDIOS=['Efectivo','Transferencia','Débito','Edenred','Mercado Pago','Otros','Uber Eats','PedidosYa','Rappi'];
const mp='Mercado Pago';
function setup(suc='Uki Regimiento Arica',entries=[]){
 const e=entries.map(x=>({...x,suc,method:mp,source:'mp-server-confirmed'}));
 const total=e.reduce((n,r)=>n+r.amount,0);
 const ctx={MEDIOS,S:{suc},corteDelDiaMs:()=>100,ukiNav24PagoCierre:()=>({entries:e,totals:{[mp]:total}})};
 vm.createContext(ctx);vm.runInContext(source,ctx);
 const old={venta:10000,pagados:2,delivery:0,gastos:0,pagoRepartidor:0,retiros:0,efectivoCaja:10000,propinas:0,propinasEfectivo:0,
  medios:Object.fromEntries(MEDIOS.filter(m=>m!==mp).map(m=>[m,m==='Efectivo'?10000:0]))};
 const fin={...old,venta:old.venta+total,medios:{...old.medios,[mp]:total}};
 return {ctx,old,fin,abierto:{base:old,inicioMs:200}};
}
for(const suc of ['Uki Regimiento Arica','Uki La Serena'])test(suc+' precierre de turno anterior a Mercado Pago',()=>{
 const {ctx,old,fin,abierto}=setup(suc,[{amount:2500,recordedAt:250},{amount:2500,recordedAt:300}]);
 const original=JSON.stringify(old),base=ctx.ukiBasePrecierreMedios(abierto,fin),diff=ctx.ukiDiferenciaPrecierre(base,fin);
 assert.equal(diff.medios[mp],5000);assert.equal(diff.venta,5000);assert.equal(JSON.stringify(old),original);assert.equal(diff.efectivoCaja,0);
});
test('no atribuir al trabajador pagos acreditados antes del inicio',()=>{
 const {ctx,fin,abierto}=setup(undefined,[{amount:2500,recordedAt:150},{amount:3000,recordedAt:250}]);
 const d=ctx.ukiDiferenciaPrecierre(ctx.ukiBasePrecierreMedios(abierto,fin),fin);
 assert.equal(d.medios[mp],3000);assert.equal(d.venta,3000);
});
test('sin movimientos permite medio nuevo en cero',()=>{
 const {ctx,fin,abierto}=setup();assert.equal(ctx.ukiBasePrecierreMedios(abierto,fin).medios[mp],0);
});
test('una base moderna no se reinterpreta y los valores inválidos aún bloquean',()=>{
 const {ctx,old,fin,abierto}=setup();
 abierto.base={...old,medios:{...old.medios,[mp]:0}};
 assert.equal(ctx.ukiBasePrecierreMedios(abierto,fin),abierto.base);
 abierto.base={...old,medios:{...old.medios,[mp]:'inválido'}};
 assert.throws(()=>ctx.ukiDiferenciaPrecierre(ctx.ukiBasePrecierreMedios(abierto,fin),fin),/medios de pago/);
});
test('monto no verificado, corte incompatible, otro medio ausente: bloquear sin alterar base',()=>{
 const {ctx,old,fin,abierto}=setup();
 assert.throws(()=>ctx.ukiBasePrecierreMedios(abierto,{...fin,medios:{...fin.medios,[mp]:5000}}),/comprobar la base/);
 assert.throws(()=>ctx.ukiBasePrecierreMedios({...abierto,inicioMs:100},fin),/comprobar la base/);
 delete old.medios.Transferencia;
 assert.throws(()=>ctx.ukiBasePrecierreMedios(abierto,fin),/comprobar la base/);
});
test('guardado real usa base comprobada y conserva el conteo físico',()=>{
 assert.match(html,/ukiDiferenciaPrecierre\(ukiBasePrecierreMedios\(abierto,fin\),fin\)/);
 assert.match(html,/Cuenta el efectivo físicamente/);
});
