'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const core=require('../lib/uki-promo-armado-original-v1.cjs');
const source=fs.readFileSync(path.join(__dirname,'../api/uki-carta-precios-live.js'),'utf8');
const clone=x=>JSON.parse(JSON.stringify(x));
const sku='monthly:sesenta-ahorro';
const base=[{sku,kind:'monthly',group_key:'mensual',name:'Promo 60 piezas + 3 korokes',description:'',price:16000,config:{rollCount:5,piecesPerRoll:12,size:60,sauceCount:5,korokes:3,payments:['efectivo','transferencia'],promoType:'sushi'}},{sku:'monthly:handroll-individual',kind:'monthly',group_key:'mensual',name:'Handroll',price:3800,config:{rollCount:1,size:null,payments:['efectivo']}}];
const data={name:'Promo 40 piezas + 2 korokes + 3 salsas',description:'Proteína a elección',rollCount:4,piecesPerRoll:10,sauceCount:3,korokes:2,payments:['transferencia','debito']};
function fixture({enabled=true,missing=false}={}){
 const rows={arica:new Map(),serena:new Map()},calls=[],module={exports:{}};
 const env={VERCEL_ENV:'production',UKI_INVENTARIO_LIVE_ENABLED:'true',UKI_INGREDIENTES_ARMADO_ENABLED:'true',UKI_PROMOS_VISIBILIDAD_ENABLED:'true',UKI_ARMADO_PROMOS_ORIGINALES_ENABLED:enabled?'true':'false'};
 const sql={query:async(q,p)=>{
  calls.push([q,p]);const [branch,id]=p,map=rows[branch];
  if(q.includes('uki_carta_armado_original_v1')){
   if(missing)throw Object.assign(Error('missing'),{code:'42P01'});
   if(q.startsWith('SELECT'))return [...map.values()].map(clone);
   const old=map.get(id);
   if(q.startsWith('INSERT')){a.match(q,/ON CONFLICT\(branch,sku\) DO NOTHING/);if(old)return [];const r={sku:id,data:JSON.parse(p[2]),active:true,version:1};map.set(id,r);return [clone(r)];}
   if(q.startsWith('UPDATE')&&q.includes('SET active=false')){if(old?.version!==p[2]||!old.active)return [];old.active=false;old.version++;return [clone(old)];}
   if(q.startsWith('UPDATE')){if(old?.version!==p[3])return [];old.data=JSON.parse(p[2]);old.version++;old.active=true;return [clone(old)];}
  }
  if(q.includes('uki_carta_items_v1'))return [{sku,price:17000,available:false,version:3}];
  if(q.startsWith('SELECT'))return [];
  throw Error('SQL inesperado '+q);
 }};
 vm.runInNewContext(source+'\n;authorized=async req=>req.headers.authorization==="Bearer owner"?{uid:"owner-test"}:null;',{
  module,exports:module.exports,console,process:{env},require(name){
   if(name==='node:crypto')return {randomUUID:()=> 'aabbccdd-eeff'};
   if(name.includes('uki-inventario-db-live'))return {url:()=> 'fixture/no-network'};
   if(name.includes('uki-catalogo-v1'))return {baseItems:async()=>clone(base)};
   if(name.includes('uki-categorias-descuentos'))return {};
   if(name.includes('uki-promo-armado-original-v1'))return core;
   if(name==='@neondatabase/serverless')return {neon:()=>sql};
   throw Error(name);
  }
 });
 async function call(branch,body,token='owner'){
  const result={},res={setHeader(){},status(n){result.status=n;return this;},json(v){result.data=clone(v);return this;},end(){return this;}};
  await module.exports({method:'POST',headers:{authorization:'Bearer '+token,'content-type':'application/json',origin:'https://diannaleandra-art.github.io'},body:{branch,...body}},res);return result;
 }
 return {call,rows,calls};
}
const edit=(v,item=data)=>({action:'editar-armado-original',sku,expected_armado_version:v,item,fotoRevisada:true});
test('edita y restaura cada Uki con versiones propias; no toca precio, disponibilidad, identidad ni la otra sede',async()=>{
 for(const branch of ['arica','serena']){
  const f=fixture(),other=branch==='arica'?'serena':'arica';
  const before=(await f.call(branch,{action:'listar'})).data.items[0];
  a.equal(before.armadoEditable,true);a.equal(before.config.size,60);a.equal(before.armadoVersion,0);
  a.equal((await f.call(branch,edit(0))).status,200);
  const row=(await f.call(branch,{action:'listar'})).data.items[0];
  a.equal(row.name,data.name);a.equal(row.config.size,40);a.equal(row.config.korokes,2);a.equal(row.armadoRef,branch+':1');a.equal(row.price,17000);a.equal(row.available,false);a.equal(row.version,3);a.equal(row.sku,sku);a.equal(row.baseName,base[0].name);
  a.equal((await f.call(other,{action:'listar'})).data.items[0].config.size,60);
  a.equal((await f.call(branch,edit(0))).status,409);
  a.equal((await f.call(branch,edit(1,{...data,description:'Más rico'}))).status,200);
  a.equal((await f.call(branch,{action:'restaurar-armado-original',sku,expected_armado_version:2,fotoRevisada:true})).status,200);
  const restored=(await f.call(branch,{action:'listar'})).data.items[0];
  a.equal(restored.name,base[0].name);a.equal(restored.config.size,60);a.equal(restored.armadoRef,branch+':3');a.equal(restored.armadoOriginal,false);
  a.ok(f.calls.filter(([q])=>/^(INSERT|UPDATE|DELETE)/.test(q)).every(([q,p])=>q.includes('uki_carta_armado_original_v1')&&p[0]===branch));
 }
});
test('protección de foto, permisos, productos estructurales y configuración inválida',async()=>{
 const f=fixture();
 for(const item of [{...data,name:'Promo 60 piezas'},{...data,name:'Promo 40 piezas + 8 salsas'},{...data,rollCount:21},{...data,description:'9 rolls de 12 piezas'},{...data,payments:['credito']}])a.equal((await f.call('arica',edit(0,item))).status,400);
 a.equal((await f.call('arica',{...edit(0),fotoRevisada:false})).status,400);
 a.equal((await f.call('arica',{...edit(0),sku:'monthly:handroll-individual'})).status,400);
 a.equal((await f.call('arica',edit(0),'worker')).status,403);
 a.equal(f.calls.filter(([q])=>/^(INSERT|UPDATE|DELETE)/.test(q)).length,0);
});
test('flag apagado o tabla sin migrar conserva íntegro el catálogo anterior',async()=>{
 for(const option of [{enabled:false},{missing:true}]){
  const f=fixture(option),result=await f.call('serena',{action:'listar'});
  a.equal(result.status,200);a.equal(result.data.items[0].config.size,60);a.notEqual(result.data.items[0].armadoEditable,true);
  a.ok([400,503].includes((await f.call('serena',edit(0))).status));
  a.equal(f.calls.filter(([q])=>/^(INSERT|UPDATE|DELETE)/.test(q)).length,0);
 }
});

test('el selector manual y reporte histórico usan cantidades confirmadas, no el catálogo actual',()=>{
 const html=fs.readFileSync(path.join(__dirname,'../firebase/uki-sushi-local.html'),'utf8'),ctx={S:{suc:'Uki La Serena'}};
 vm.createContext(ctx);
 vm.runInContext(html.slice(html.indexOf('function ukiFichaCatalogoManual('),html.indexOf('function ukiResumenPiezasSeleccionManual(')),ctx);
 vm.runInContext(html.slice(html.indexOf('function ukiNombreStats('),html.indexOf('function ukiStatsProductosUI(')),ctx);
 const catalog=ctx.ukiFichaCatalogoManual({sku,kind:'monthly',name:data.name,available:true,visible:true,price:16000,armadoOriginal:true,config:{...data,size:40,promoType:'sushi'}});
 a.equal(catalog.piezas,40);a.equal(catalog.rolls,4);a.equal(catalog.config.korokes,2);
 const meta=ctx.ukiDatosCatalogoItem({skuCarta:sku,piezasUnidad:40,rollsUnidad:4});a.equal(meta.piezasUnidad,40);a.equal(meta.rollsUnidad,4);
 const order={pagado:true,estado:'Entregado',productos:[{nombre:'Promo 40 piezas',cantidad:1,precioUnit:16000,...meta}]};
 const old={pagado:true,estado:'Entregado',productos:[{nombre:'Promo 60 piezas',cantidad:1,piezasUnidad:60,rollsUnidad:5,precioUnit:16000}]};
 const report=ctx.ukiStatsVentas([order,old]);a.equal(report.piezas,100);a.equal(report.rolls,9);
 const text=['*UKI SUSHI*','N.º de pedido: 123','*COCINA*','*− 1 × Promo clásica 40 piezas*','Armado confirmado: 4 rolls de 10 piezas (40 piezas) · 3 salsas · 2 korokes por promoción.',...Array.from({length:4},(_,i)=>'Roll '+(i+1)+': Pollo / Palta / Panko'),'*ENTREGA*','RETIRO','*PAGO*','Total productos: $16.000'].join('\n');
 const digital=ctx.ukiStatsVentas([{pagado:true,estado:'Entregado',codigoCarta:'123',textoOriginal:text,productos:[{nombre:'Productos de carta digital (ver detalle)',cantidad:1,precioUnit:16000}]}]);
 a.equal(digital.piezas,40);a.equal(digital.rolls,4);a.equal(digital.rollsIdentificados,4);
});
