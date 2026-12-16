'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'../api/uki-ingredientes-armado-live.js'),'utf8');
const origin='https://diannaleandra-art.github.io';
const classic={category:'proteina',name:'Cerdo',scope:'classic',surcharge:900,available:true,expected_version:0,action:'original-set'};
const raw={sku:'armado:proteina:abcdef12-3456',category:'proteina',name:'Cerdo',surcharge:700,surfaces:['classic','monthly'],available:true,version:1};
const copies=x=>JSON.parse(JSON.stringify(x));
function fixture(recargoError=null){
 const records={arica:[{...raw}],serena:[]},overrides={arica:[],serena:[]};
 async function query(q,p){
  const [branch,cat,n,scope]=p;
  if(q.startsWith('SELECT sku,category')){
   if(recargoError&&q.includes('uki_armado_recargos_original'))throw Object.assign(Error('fixture de migración'),{code:recargoError});
   return [...records[branch].map(x=>({...x,scope:null,active:null})),...(q.includes('UNION ALL')?overrides[branch].map(x=>({...x,sku:null,surfaces:[x.scope]})):[])];
  }
  if(q.startsWith('INSERT INTO public.uki_armado_recargos_original')){const existing=overrides[branch].find(x=>x.category===cat&&x.scope===scope&&x.name_key===n);if(existing)return [];overrides[branch].push({category:cat,name_key:n,scope,name:p[4],surcharge:p[5],available:p[6],active:true,version:1});return [{version:1}];}
  if(q.startsWith('UPDATE public.uki_armado_recargos_original')){const row=overrides[branch].find(x=>x.category===cat&&x.scope===scope&&x.name_key===n);if(!row)return [];const reset=q.includes('SET active=false'),rename=q.includes('SET name_key='),revive=q.includes('SET name=$5');
   const v=reset?p[4]:rename?p[8]:revive?p[7]:p[6];
   if(row.version!==v||((reset||rename)&&!row.active)||(revive&&row.active))return [];
   if(reset)row.active=false;else if(rename)Object.assign(row,{name_key:p[4],name:p[5],surcharge:p[6],available:p[7]});else if(revive)Object.assign(row,{name:p[4],surcharge:p[5],available:p[6],active:true});else Object.assign(row,{active:true,surcharge:p[4],available:p[5]});row.version++;return [{version:row.version}];}
  if(q.startsWith('DELETE FROM public.uki_armado_ingredientes')){const i=records[branch].findIndex(x=>x.sku===cat&&x.version===n);if(i<0)return [];return records[branch].splice(i,1);}
  throw Error('Unexpected SQL: '+q);
 }
 const module={exports:{}};
 vm.runInNewContext(source+'\n;userFromToken=async req=>req.headers.authorization==="Bearer fixture"?"test-admin":null;',{
 module,exports:module.exports,console,process:{env:{VERCEL_ENV:'production',UKI_INGREDIENTES_ARMADO_ENABLED:'true'}},
 require(name){if(name==='node:crypto')return {randomUUID:()=> 'abcdef12-3456-7890'};if(name.includes('uki-inventario-db-live'))return {url:()=> 'fixture/no-network'};if(name==='@neondatabase/serverless')return {neon:()=>({query})};throw Error(name);}
 });
 async function call(method,branch,body={},token='fixture',requestOrigin=origin){
  const result={};const res={setHeader(){},status(n){result.status=n;return this;},json(v){result.data=copies(v);return this;},end(){return this;}};
  await module.exports({method,headers:{origin:requestOrigin,'content-type':'application/json',authorization:'Bearer '+token},query:{branch,context:body.legacy?'':'1'},body:{branch,...body}},res);return result;
 }
 return {h:module.exports._test,call,records,overrides};
}
test('validación original: separa preparación, impide opciones estructurales y recargos inválidos',()=>{
 const {h}=fixture();
 a.equal(h.validateOriginal(classic).name,'Cerdo');
 for(const bad of [{name:'Mixta',category:'envoltura'},{scope:'gohan'},{scope:'__proto__',category:'__proto__'},{surcharge:-1},{surcharge:50001},{expected_version:-1}])a.equal(h.validateOriginal({...classic,...bad}),null);
 a.equal(h.validateOriginal({...classic,scope:'burgerExtraProtein'}).scope,'burgerExtraProtein');
 a.equal(h.validateOriginal({...classic,category:'vegetal',name:'Palta',scope:'burgerExtraVegetal'}).scope,'burgerExtraVegetal');
});
test('sin ajustes devuelve las mismas filas originales, y un ajuste no pisa las otras preparaciones',()=>{
 const {h}=fixture();a.deepEqual(copies(h.project([raw],[])),[raw]);
 const override={...classic,active:true,version:1};
 const result=copies(h.project([raw],[override]));
 a.equal(result.length,2);a.deepEqual(result[0].surfaces,['monthly']);a.equal(result[0].surcharge,700);
 a.deepEqual(result[1].surfaces,['classic']);a.equal(result[1].surcharge,900);a.equal(result[1].originalContext,true);
 a.deepEqual(copies(h.project([raw],[{...override,active:false}])),[raw]);
});
test('crear y editar contra versión, retirar y restaurar receta por preparación, sin cruzar sucursal',async()=>{
 const f=fixture(),get=b=>f.call('GET',b);
 a.deepEqual((await get('arica')).data.items,[raw]);a.deepEqual((await get('serena')).data.items,[]);
 a.equal((await f.call('POST','arica',classic)).status,200);
 a.equal((await f.call('GET','arica',{legacy:true})).status,409);
 a.equal((await f.call('GET','serena',{legacy:true})).status,200);
 a.equal((await f.call('POST','arica',classic)).status,409);
 let p=(await get('arica')).data.items;a.equal(p.find(x=>x.originalContext).surcharge,900);a.equal(p.find(x=>!x.originalContext).surcharge,700);
 a.deepEqual((await get('serena')).data.items,[]);
 a.equal((await f.call('POST','arica',{...classic,expected_version:1,available:false})).status,200);
 a.equal((await get('arica')).data.items.find(x=>x.originalContext).available,false);
 a.equal((await f.call('POST','arica',{...classic,action:'original-reset',expected_version:2})).status,200);
 a.deepEqual((await get('arica')).data.items,[raw]);
 const admin=(await f.call('POST','arica',{action:'listar'})).data;a.equal(admin.originalEditorVersion,1);a.equal(admin.overrides[0].version,3);a.equal(admin.overrides[0].active,false);
});
test('no autoriza carta pública ni usuarios no autorizados; eliminación usa sucursal y versión',async()=>{
 const f=fixture();
 a.equal((await f.call('POST','arica',classic,'invalid')).status,403);
 a.equal((await f.call('POST','arica',classic,'fixture','https://uki-sushi-pedidos.vercel.app')).status,403);
 const del={action:'eliminar',sku:raw.sku,expected_version:1};
 a.equal((await f.call('POST','serena',del)).status,409);
 a.equal((await f.call('POST','arica',{...del,expected_version:2})).status,409);
 a.equal((await f.call('POST','arica',del)).status,200);
 a.deepEqual((await f.call('GET','arica')).data.items,[]);
});

test('adicional de Burger: creación, aislamiento, edición, agotado, retiro y recreación',async()=>{
 const f=fixture(),body={action:'extra-save',category:'vegetal',name:'Repollo morado',surcharge:850,available:true,expected_version:0};
 a.equal((await f.call('POST','arica',body,'invalid')).status,403);
 a.equal((await f.call('POST','arica',body)).status,200);
 a.equal((await f.call('POST','arica',body)).status,409);
 a.deepEqual((await f.call('GET','serena')).data.items,[]);
 let row=(await f.call('GET','arica')).data.items.find(x=>x.name===body.name);
 a.deepEqual(row.surfaces,['burgerExtraVegetal']);a.equal(row.originalContext,false);a.equal(row.surcharge,850);
 a.equal((await f.call('POST','arica',{...body,action:'extra-save',previous_name:body.name,name:'Repollo crispy',surcharge:950,expected_version:1})).status,200);
 const edited={...body,name:'Repollo crispy',expected_version:2,available:false};
 a.equal((await f.call('POST','arica',edited)).status,200);
 a.equal((await f.call('GET','arica')).data.items.find(x=>x.name===edited.name).available,false);
 a.equal((await f.call('POST','arica',{...edited,action:'extra-delete',expected_version:3})).status,200);
 a.deepEqual((await f.call('GET','arica')).data.items,[raw]);
 a.equal((await f.call('POST','arica',{...edited,expected_version:0,available:true})).status,200);
 a.equal((await f.call('POST','arica',{...body,name:'Palta'})).status,400);
 a.equal((await f.call('POST','arica',{...body,category:'proteina',name:'Cerdo'})).status,400);
 a.equal((await f.call('POST','arica',{...body,category:'envoltura'})).status,400);
});

test('sin migración de recargos: conserva catálogo y editor anterior, deshabilita solo acciones nuevas',async()=>{
 const f=fixture('42P01');
 for(const branch of ['arica','serena']){
  const pub=await f.call('GET',branch);a.equal(pub.status,200);a.equal(pub.data.items.length,branch==='arica'?1:0);
  const admin=await f.call('POST',branch,{action:'listar'});a.equal(admin.status,200);a.equal(admin.data.recargosReady,false);a.equal(admin.data.originalEditorVersion,0);a.equal(admin.data.extraEditorVersion,0);
  a.equal((await f.call('POST',branch,classic)).status,503);
  a.equal((await f.call('POST',branch,{...classic,action:'original-reset',expected_version:1})).status,503);
  a.equal((await f.call('POST',branch,{action:'extra-save',category:'vegetal',name:'Tofu nuevo',surcharge:500,available:true,expected_version:0})).status,503);
  a.equal(f.overrides[branch].length,0);
 }
 const deletion=await f.call('POST','arica',{action:'eliminar',sku:raw.sku,expected_version:1});a.equal(deletion.status,200);
 a.equal((await f.call('GET','arica')).data.items.length,0);
});
test('un error de permisos/conexión no debe ocultarse bajo precios antiguos',async()=>{
 for(const code of ['42501','08006','42703']){
  const f=fixture(code);a.equal((await f.call('GET','arica')).status,503);
  a.equal((await f.call('POST','arica',{action:'listar'})).status,503);
 }
});
