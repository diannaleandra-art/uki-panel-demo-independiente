const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const cwd=path.join(__dirname,'..'),main=fs.existsSync(path.join(cwd,'firebase/uki-sushi-local.html'));
const src=fs.readFileSync(path.join(cwd,main?'firebase/uki-sushi-local.html':'public/romo-panel-qa/index.html'),'utf8');
const helper=src.slice(src.indexOf('async function ukiGuardarEImprimirNuevo()'),src.indexOf('async function ndGuardar(){'));
function fixture(suc){
 const logs=[],saved=[],elements=new Map();
 const el=()=>({children:[],appendChild(n){this.children.push(n)},prepend(n){this.children.unshift(n);elements.set(n.id,n)},remove(){elements.delete(this.id)},setAttribute(){}});
 const app=el(),guardar=el(),S={suc,vista:'nuevo'};
 elements.set('app',app);elements.set('ukiGuardarPedido',guardar);
 const document={getElementById:id=>elements.get(id),createElement:el};
 const window={ukiEstadoGuardadoPedido:{ocupado:()=>false}};
 const api=new Function('S','window','document','ndGuardar','aviso','ukiCodigoPanel','ukiImprimirComandaCocina',
 helper+'\nreturn {ukiGuardarEImprimirNuevo,ukiImprimirNuevoConfirmado};')(S,window,document,x=>saved.push(x),x=>logs.push(x),p=>String(p.id),id=>logs.push(id));
 return {S,guardar,window,app,saved,logs,api};
}
test('Guardar e imprimir llama una única vez al guardado existente y no imprime el borrador',async()=>{
 for(const suc of ['Uki Regimiento Arica','Uki La Serena','Romo’s Sushi La Serena']){
  const {api,saved,logs,guardar,window}=fixture(suc);
  await api.ukiGuardarEImprimirNuevo();
  assert.deepEqual(saved,[true]);assert.deepEqual(logs,[]);
  guardar.disabled=true;await api.ukiGuardarEImprimirNuevo();
  assert.deepEqual(saved,[true]);assert.match(logs[0],/confirmaciones obligatorias/);
  guardar.disabled=false;window.ukiEstadoGuardadoPedido.ocupado=()=>true;
  await api.ukiGuardarEImprimirNuevo();assert.deepEqual(saved,[true]);
 }
});
test('Sólo imprime pedido confirmado de esa sucursal; reimprimir no guarda otra vez',()=>{
 for(const suc of ['Uki Regimiento Arica','Uki La Serena','Romo’s Sushi La Serena']){
  const {api,S,app,saved,logs}=fixture(suc);
  const p={id:43,suc,estado:'Pendiente',pagado:false};
  api.ukiImprimirNuevoConfirmado(p);assert.deepEqual(logs,[]);
  S.vista='pedidos';
  api.ukiImprimirNuevoConfirmado({...p,suc:'otro'});
  api.ukiImprimirNuevoConfirmado({...p,estado:'Cancelado'});
  api.ukiImprimirNuevoConfirmado({...p,esPremio:true});
  assert.deepEqual(logs,[]);
  api.ukiImprimirNuevoConfirmado(p);assert.deepEqual(logs,[43]);
  app.children[0].children[0].onclick();assert.deepEqual(logs,[43,43]);
  S.suc='otro';app.children[0].children[0].onclick();assert.deepEqual(logs,[43,43]);
  assert.deepEqual(saved,[]);assert.equal(p.pagado,false);
 }
});
test('Impresión nueva no modifica el botón principal y aparece sólo en alta',()=>{
 assert.match(src,/id="ukiGuardarPedido" class="big" onclick="ndGuardar\(\)"/);
 assert.match(src,/\$\{!D.editando\?'[^']*ukiGuardarImprimirCocina/);
 assert.match(src,/function ukiImprimirComandaCocina\(id\)/);
 if(main){
  assert.match(src,/if\(imprimirCocina&&confirmada\)ukiImprimirNuevoConfirmado\(nuevoPedido\)/);
  assert.match(src,/if\(imprimirCocina&&ok&&!mensajeCarta\)ukiImprimirNuevoConfirmado/);
  assert.match(src,/if\(ok\)ukiImprimirNuevoConfirmado\(nuevoPedido\);\s*else if\(S.suc===suc\)aviso/);
 }else{
  assert.match(src,/saved\?\.changed!==true\|\|saved.revision!==expected.revision\+1[\s\S]{0,1500}if\(imprimirCocina\)ukiImprimirNuevoConfirmado\(pedido\)/);
  assert.match(src,/if\(result\?\.estado!=='aceptada'\)throw Error[^\n]*\n  if\(imprimirCocina\)ukiImprimirNuevoConfirmado/);
 }
});
if(main){
 const rem=fs.readFileSync(path.join(cwd,'firebase/uki-carta-remotas-panel.js'),'utf8');
 test('Romo compartido recupera exclusivamente la comanda del folio confirmado, sin precios',async()=>{
  const code=rem.slice(rem.indexOf('async function ukiRomoImprimirAltaConfirmada('),rem.indexOf('async function ukiRomoGuardarFormulario('));
  let data={folio:27,comanda:'2 × Handroll pollo $5.000',modalidad:'Retiro',origenManual:true},reads=0;
  const printed=[];
  const fn=new Function('S','ukiRomoSesionSerena','ukiMesaBranch','ukiRomoPedirCajaSerena','ukiMostrarImpresionNueva','ukiImprimirDocumentoPedido','aviso',code+'\nreturn ukiRomoImprimirAltaConfirmada;')({suc:'Uki La Serena'},1,()=> 'serena',async(action,id)=>{assert.equal(action,'romo-gestion');assert.equal(id,'abc');reads++;return data},(_s,_r,cb)=>cb(),(title,txt)=>printed.push([title,txt]),()=>{});
  await fn('abc',27,0);assert.equal(reads,0);
  await fn('abc',28,1);assert.equal(printed.length,0);
  await fn('abc',27,1);assert.equal(printed.length,1);
  assert.match(printed[0][1],/MODALIDAD: RETIRO[\s\S]*Pedido del panel: #27[\s\S]*2 × Handroll pollo/);
  assert.doesNotMatch(printed[0][1],/\$5\.000/);
  data={...data,cancelado:true};await fn('abc',27,1);assert.equal(printed.length,1);
 });
}
