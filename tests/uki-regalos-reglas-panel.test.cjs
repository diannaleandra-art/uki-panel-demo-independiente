'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const rules=require('../lib/uki-regalos-config-panel-v1.cjs'),d=rules.DEFAULTS;
const source=fs.readFileSync(path.join(__dirname,'../api/uki-carta-config-v1.js'),'utf8');
const origin='https://diannaleandra-art.github.io',romo='https://romos-sushi-panel.vercel.app';
function fixture(enabled=true,advanced=true,products=false){
 const rows=new Map(),audit=[],queries=[];
 const query=async(q,params)=>{
  queries.push([q,params]);const [scope,ver,b,uid]=params;
  if(q==='SELECT * FROM public.uki_regalos_reglas_v1($1)')return [{version:0,...d,products:[],...rows.get(scope)}];
  if(q.startsWith('SELECT version FROM public.uki_regalos_guardar')){
   const old=rows.get(scope)||{version:0,...d};
   if(old.version!==ver)return [];
   rows.set(scope,{...old,version:ver+1,...JSON.parse(b)});audit.push({scope,uid,b:JSON.parse(b)});return [{version:ver+1}];
  }
  if(q.startsWith('SELECT config,version')||q.startsWith('SELECT size,version'))return [];
  throw Error('Consulta fuera del fixture');
 };
 const mod={exports:{}};
 vm.runInNewContext(source+'\n;authorize=async(req)=>req.headers.authorization==="Bearer fixture"?"duena":null;',{
  module:mod,exports:mod.exports,Buffer,console,process:{env:{VERCEL_ENV:'production',UKI_REGALOS_PRODUCTOS_ENABLED:products?'true':'false',UKI_REGALOS_EDITOR_ENABLED:enabled?'true':'false',UKI_REGALOS_REGLAS_AVANZADAS_ENABLED:advanced?'true':'false'}},
  require:n=>n.includes('uki-inventario-db-live')?{url:()=> 'fixture://no-network'}:n.includes('uki-regalos-config-panel')?rules:n==='@neondatabase/serverless'?{neon:()=>({query})}:require(n)
 });
 async function call(method,store,body={},o=origin,token='fixture',gift=true){
  let status,ret,headers={};
  const res={setHeader:(k,v)=>headers[k]=v,status:n=>{status=n;return res},json:x=>{ret=JSON.parse(JSON.stringify(x));return res},end:()=>res};
  await mod.exports({method,headers:{origin:o,authorization:'Bearer '+token,'content-type':'application/json'},query:{store,...(gift?{regalos:'1'}:{})},body:{store,...body}},res);
  return {status,ret,headers};
 }
 const update=(store,changes,version=0,o=origin,token='fixture')=>call('POST',store,{action:'giftRules',expected_version:version,rules:{...d,...changes}},o,token);
 return {call,update,rows,audit,queries};
}
test('Valores por defecto coinciden con reglas verificadas: 20%, montos inclusivos y cupos 3/5/5/5',()=>a.deepEqual(d,{chance:20,discount:5,min12:30001,min2:20000,min5:18001,min1:11001,cap12:3,cap2:5,cap5:5,cap1:5}));
test('Sin valores vacíos ni montos menores a $100; porcentaje de descuento entre 1 y 50',()=>{
 for(const m of [{min12:99},{min2:99},{min5:99},{min1:99},{chance:101},{chance:-1},{chance:'20'},{cap12:-1},{cap2:1001},{cap5:2.5},{min1:3000001},{discount:51},{discount:0},{otro:10}]){
  a.equal(rules.validate({...d,...m}),false);
 }
 a.equal(rules.validate({...d,chance:0,cap12:0}),true);
 a.equal(rules.validate({...d,chance:100,min12:60000}),true);
 a.equal(rules.validate({...d,cap12:undefined}),false);
});
test('Lectura administrativa no aparece en el JSON público de la carta',async()=>{
 const f=fixture();const pub=await f.call('GET','uki:arica',{},origin,'',false);
 a.equal(pub.status,200);a.equal(pub.ret.rules,undefined);a.equal(f.queries.some(([q])=>q.includes('regalos_reglas')),false);
 const r=await f.call('GET','uki:arica');a.equal(r.status,200);a.deepEqual(r.ret.rules,d);a.equal(r.ret.version,0);
});
test('Feature flag apagado no permite lectura o escritura ni consulta SQL',async()=>{
 const f=fixture(false);a.equal((await f.call('GET','uki:serena')).status,503);a.equal((await f.update('uki:serena',{chance:30})).status,503);a.equal(f.queries.length,0);
});
test('Solo admin Google autorizado; origen Romo no puede cambiar Uki',async()=>{
 const f=fixture();a.equal((await f.call('GET','uki:arica',{},origin,'no')).status,403);
 a.equal((await f.update('uki:arica',{chance:30},0,origin,'no')).status,403);
 a.equal((await f.call('GET','uki:serena',{},romo)).status,403);
 a.equal((await f.update('uki:serena',{chance:25},0,romo)).status,403);
 a.equal((await f.call('GET','romo:serena',{},'https://ajeno.example')).status,403);
 a.equal(f.queries.length,0);
});
test('Reglas aisladas de los tres locales y auditadas en la misma operación',async()=>{
 const f=fixture();
 for(const [store,v,o] of [['uki:arica',25,origin],['uki:serena',35,origin],['romo:serena',45,romo]]){
  const r=await f.update(store,{chance:v,min12:40000,cap2:0},0,o);a.equal(r.status,200);a.equal(r.ret.auditado,true);a.equal(r.ret.version,1);
 }
 for(const [store,v] of [['uki:arica',25],['uki:serena',35],['romo:serena',45]])a.equal((await f.call('GET',store)).ret.rules.chance,v);
 a.equal(f.audit.length,3);a.deepEqual(f.audit.map(x=>x.scope),['arica','serena','romo']);
 a.ok(f.queries.every(([q])=>q.includes('regalos_')));
});
test('Dos ediciones concurrentes no sobrescriben silenciosamente la primera',async()=>{
 const f=fixture();a.equal((await f.update('uki:serena',{chance:40})).status,200);
 a.equal((await f.update('uki:serena',{chance:10})).status,409);
 a.equal((await f.call('GET','uki:serena')).ret.rules.chance,40);a.equal(f.audit.length,1);
 a.equal((await f.update('uki:serena',{chance:20},1)).status,200);
});
test('Guardar condiciones inválidas no ejecuta SQL',async()=>{
 const f=fixture();for(const v of [{min1:99},{chance:555},{cap1:1001},{cap1:'2'}])a.equal((await f.update('uki:arica',v)).status,400);
 a.equal(f.queries.length,0);
});
test('Pausa general o un solo beneficio; restauración conserva la versión de auditoría',async()=>{
 const f=fixture();a.equal((await f.update('romo:serena',{chance:0,cap1:0})).status,200);
 const r=(await f.call('GET','romo:serena')).ret;a.equal(r.rules.chance,0);a.equal(r.rules.cap1,0);a.equal(r.rules.cap12,3);
 const reset=await f.update('romo:serena',d,1);a.equal(reset.ret.version,2);a.deepEqual(reset.ret.rules,d);a.equal(f.audit.length,2);
});
test('Una respuesta no confirmada de la base no se presenta como guardado',async()=>{
 await a.rejects(()=>rules.save({query:async()=>[{version:8}]},'uki:arica',{store:'uki:arica',action:'giftRules',expected_version:0,rules:d},'dueña'),/Versión no confirmada/);
 await a.rejects(()=>rules.read({query:async()=>[{version:0,...d,chance:101}]},'uki:arica'),/Reglas no verificadas/);
});
const sql=fs.readFileSync(path.join(__dirname,'../migrations/uki-regalos-reglas-panel-v1.sql'),'utf8');
test('Migración conserva los cuatro contratos SQL, verifica versiones y se aplica atómicamente',()=>{
 a.match(sql,/BEGIN;\s*DO \$guard\$/);a.match(sql,/COMMIT;\s*$/);
 a.equal((sql.match(/md5\(pg_get_functiondef/g)||[]).length,8);
 for(const name of ['uki_confirmar_regalo_piloto_v1','uki_confirmar_regalo_sucursal_v2','uki_consultar_sorpresa_carrito_v1','uki_premio_carro_v1'])a.match(sql,new RegExp('CREATE OR REPLACE FUNCTION public\\.'+name+'\\('));
 a.doesNotMatch(sql,/DROP TABLE|DELETE FROM|TRUNCATE TABLE/);
});
test('Sorteos previos se devuelven antes de consultar la configuración nueva en ambos motores',()=>{
 for(const name of ['uki_confirmar_regalo_piloto_v1','uki_confirmar_regalo_sucursal_v2']){
  const block=sql.split('CREATE OR REPLACE FUNCTION public.'+name+'(')[1].split('$function$;')[0];
  a.ok(block.indexOf('RETURN QUERY SELECT previo.beneficio')<block.indexOf('SELECT * INTO reglas FROM public.uki_regalos_reglas_v1'));
  a.match(block,/random\(\)<reglas.chance::numeric\/100/);
  a.match(block,/p_elegible_5>=reglas.min5 AND n5<reglas.cap5/);
  a.match(block,/monto:=round\(p_elegible_5::numeric\*reglas.discount\/100\)/);
 }
});
test('La configuración y auditoría comparten bloqueo; carritos ya asignados conservan umbral original o histórico',()=>{
 a.match(sql,/uki-regalos-reglas-v1:'\|\|p_scope/);
 a.match(sql,/uki-regalos-reglas-v1:'\|\|p_sucursal/);
 a.match(sql,/INSERT INTO public.uki_regalos_reglas_auditoria_v1/);
 a.match(sql,/'minRequired',minimo,'rulesVersion',reglas.version/);
 for(const value of [30001,20000,18001,11001])a.match(sql,new RegExp('coalesce\\(\\(r->>\'minRequired\'\\)::integer,'+value+'\\)'));
});

test('Ajustes avanzados bloqueados hasta activar la compatibilidad de las tres cartas',async()=>{
 const f=fixture(true,false);const r=await f.call('GET','uki:arica');a.equal(r.ret.advanced,false);
 a.equal((await f.update('uki:arica',{discount:9})).status,503);
 a.equal((await f.update('uki:arica',{min1:1000})).status,503);
 a.equal((await f.update('uki:arica',{chance:30})).status,200);
});
test('Descuento y pisos se pueden editar independientemente en cada local avanzado',async()=>{
 const f=fixture();const r=await f.update('uki:arica',{min1:1200,min12:12000,discount:10});a.equal(r.status,200);
 a.equal(r.ret.rules.min1,1200);a.equal(r.ret.rules.discount,10);
 a.equal((await f.call('GET','uki:serena')).ret.rules.discount,5);
 a.equal((await f.call('GET','romo:serena')).ret.rules.min1,11001);
});
test('SQL conserva descuento del carrito y pisos históricos sin reescribir premios previos',()=>{
 a.match(sql,/'discountRate',CASE WHEN l.beneficio='5-porciento' THEN reglas.discount END/);
 a.match(sql,/coalesce\(\(r->>'discountRate'\)::integer,5\)\/100/);
 a.match(sql,/ever_min=LEAST\(uki_regalos_reglas_panel_v1.ever_min,EXCLUDED.ever_min\)/);
 a.match(sql,/base<100 OR base IS DISTINCT FROM/);
});

const product={sku:'dish:papitas',quantity:2,min:15000,cap:3};
test('Crear, editar y eliminar un regalo de producto exclusivamente en su local',async()=>{
 const f=fixture(true,true,true);
 const write=(store,version,products)=>f.call('POST',store,{action:'giftRules',expected_version:version,rules:d,products});
 for(const store of ['uki:arica','uki:serena','romo:serena']){
  const r=await write(store,0,[product]);a.equal(r.status,200);a.deepEqual(r.ret.products,[product]);
 }
 a.equal((await write('uki:serena',1,[{...product,quantity:3}])).status,200);
 a.equal((await write('uki:arica',1,[])).status,200);
 a.equal((await write('uki:serena',1,[])).status,409);
 a.deepEqual((await f.call('GET','uki:arica')).ret.products,[]);
 a.deepEqual((await f.call('GET','uki:serena')).ret.products,[{...product,quantity:3}]);
 a.deepEqual((await f.call('GET','romo:serena')).ret.products,[product]);
 a.equal((await f.update('romo:serena',{chance:30},1)).status,200);
 a.deepEqual((await f.call('GET','romo:serena')).ret.products,[product]);
});
test('Producto nuevo requiere compatibilidad habilitada, administrador y validación estricta',async()=>{
 for(const f of [fixture(),fixture(true,false,true)]){
  a.equal((await f.call('POST','uki:arica',{action:'giftRules',expected_version:0,rules:d,products:[product]})).status,503);
  a.equal(f.queries.length,0);
 }
 const f=fixture(true,true,true);
 for(const products of [[product,product],[{...product,sku:'dish:otro'}],[{...product,quantity:0}],[{...product,quantity:6}],[{...product,cap:-1}],[{...product,min:99}],[{...product,precio:0}]]){
  a.equal((await f.call('POST','uki:arica',{action:'giftRules',expected_version:0,rules:d,products})).status,400);
 }
 a.equal(f.queries.length,0);
 a.equal((await f.call('GET','uki:arica',{},origin,'',false)).ret.products,undefined);
});
test('Migración verifica las ocho firmas y conserva las asignaciones de productos',()=>{
 for(const fn of ['uki_confirmar_regalo_piloto_v1','uki_confirmar_regalo_sucursal_v2','uki_consultar_sorpresa_carrito_v1','uki_premio_carro_v1','uki_reservar_sorpresa_carta_v1','uki_preparar_regalo_caja_carta_v1','uki_preparar_regalo_caja_carta_v2','uki_vincular_sorpresa_carrito_v1'])
  a.ok(sql.includes("md5(pg_get_functiondef(to_regprocedure('public."+fn+"("),fn);
 a.match(sql,/producto_sorpresa jsonb/);a.match(sql,/uki_regalo_producto_confirmado_v1/);a.match(sql,/producto_sorpresa->>'sku'/);
});

test('El contexto Romo es sólo transaccional, sin espejo de stock ni reglas retroactivas',()=>{
 a.match(sql,/current_setting\('uki\.regalos_romostock',true\)/);
 a.match(sql,/set_config\('uki\.regalos_romostock',COALESCE\(array_to_string\(p_skus,','\),''\),true\)/);
 for(const f of ['uki_consultar_sorpresa_carrito_stock_v1','uki_reservar_sorpresa_carta_stock_v1','uki_confirmar_regalo_sucursal_stock_v2','uki_preparar_regalo_caja_carta_stock_v2']){
  a.match(sql,new RegExp('CREATE FUNCTION public\\.'+f+'\\('));
 }
 a.equal((sql.match(/set_config\('uki\.regalos_romostock','',true\)/g)||[]).length,4);
});
