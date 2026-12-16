'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'../api/uki-carta-config-v1.js'),'utf8');
const stores=['uki:arica','uki:serena','romo:serena'];
const origin='https://diannaleandra-art.github.io';
const id=n=>'a'+n.toString(16).padStart(32,'0');
const combo=(n=1,size=48,enabled=true)=>({id:id(n),name:'Combinación '+n,size,enabled,rolls:Array.from({length:size/12},()=>['Pollo','Palta','Panko'])});
function fixture(bannerEnabled=false){
 const configs=new Map(),pictures=new Map(),queries=[];let extraReady=true;
 const key=(store,preset)=>store+'|'+preset;
 async function query(q,params){
  queries.push([q,params]);const [store,preset]=params;const row=configs.get(store);
  if(q.includes("uki_armados_fotos_extra_v1")&&!extraReady)throw Object.assign(Error("Tabla no disponible"),{code:"42P01"});
  if(q.startsWith("SELECT config->'portadaPhoto'"))return row?[{photo:row.config.portadaPhoto,version:row.version}]:[];
  if(q.startsWith('SELECT config,version'))return row?[row]:[];
  if(q.startsWith('SELECT size,version'))return [];
  if(q.startsWith('SELECT preset_id,version'))return [...pictures.entries()].filter(([k])=>k.startsWith(store+'|')).map(([k,v])=>({preset_id:k.split('|')[1],version:v.version,visible:!!v.data_base64}));
  if(q.startsWith('SELECT f.mime')){const v=pictures.get(key(store,preset));return row?.config.customArmados.some(x=>x.id===preset)&&v?.data_base64?[v]:[];}
  if(q.startsWith('INSERT INTO public.uki_carta_config_v1')){if(row)return [];configs.set(store,{config:JSON.parse(params[1]),version:1});return [{version:1}];}
  if(q.startsWith('UPDATE public.uki_carta_config_v1')){if(row?.version!==params[3])return [];configs.set(store,{config:q.includes('config ||')?{...row.config,...JSON.parse(params[1])}:JSON.parse(params[1]),version:row.version+1});return [{version:row.version+1}];}
  if(q.includes('uki_armados_fotos_extra_v1')&&q.startsWith('INSERT')){if(!row?.config.customArmados.some(x=>x.id===preset)||pictures.has(key(store,preset)))return [];pictures.set(key(store,preset),{mime:params[2],data_base64:params[3],version:1});return [{version:1}];}
  if(q.includes('uki_armados_fotos_extra_v1')&&q.startsWith('UPDATE')){
   const v=pictures.get(key(store,preset));if(!row?.config.customArmados.some(x=>x.id===preset)||!v)return [];
   const reset=q.includes('mime=NULL'),expected=reset?params[2]:params[5];if(v.version!==expected)return [];
   v.mime=reset?null:params[2];v.data_base64=reset?null:params[3];v.version++;return [{version:v.version}];
  }
  throw Error('Consulta inesperada: '+q);
 }
 const module={exports:{}},ctx={module,exports:module.exports,Buffer,console,process:{env:{VERCEL_ENV:'production',UKI_PORTADA_EDITOR_ENABLED:bannerEnabled?'true':'false'}},require(p){if(p.includes('uki-regalos-config-panel-v1'))return require('../lib/uki-regalos-config-panel-v1.cjs');if(p.includes('uki-inventario-db-live'))return {url:()=> 'fixture://no-network'};if(p==='@neondatabase/serverless')return {neon:()=>({query})};throw Error(p);}};
 vm.runInNewContext(source+'\n;authorize=async req=>req.headers.authorization==="Bearer fixture"?"admin":null;',ctx);
 const handler=module.exports,helpers=handler._test;
 async function call(method,store,fields={},token='fixture',requestOrigin=origin){
  const result={headers:{}};const res={setHeader(k,v){result.headers[k]=v;},status(n){result.status=n;return this;},json(v){result.data=JSON.parse(JSON.stringify(v));return this;},end(v){result.body=v;return this;}};
  await handler({method,headers:{origin:requestOrigin,authorization:'Bearer '+token,'content-type':'application/json'},query:{store,manage:'1',...fields},body:{store,...fields}},res);return result;
 }
 return {helpers,call,queries,configs,pictures,setExtraReady:v=>extraReady=v};
}
test('configuraciones históricas sin cambios; versiones antiguas siguen siendo válidas',()=>{
 const {helpers:h}=fixture();const config=h.defaults();a.equal(h.validConfig(config,'uki:arica'),true);
 const clean=h.sanitize(config);a.deepEqual(JSON.parse(JSON.stringify(clean.armados)),JSON.parse(JSON.stringify(config.armados)));
 a.deepEqual(JSON.parse(JSON.stringify(clean.customArmados)),[]);
});
test('dos armados del mismo tamaño tienen identificadores independientes; cada carta define sus tamaños',()=>{
 const {helpers:h}=fixture();const c=h.defaults();c.customArmados=[combo(1,48),combo(2,48)];
 a.equal(h.validConfig(c,'uki:serena'),true);a.equal(h.validConfig(c,'romo:serena'),true);
 c.customArmados=[combo(1,108)];a.equal(h.validConfig(c,'uki:arica'),true);a.equal(h.validConfig(c,'romo:serena'),false);
});
test('rechaza identificadores duplicados, tamaños sin catálogo, nombres inválidos, exceso y rolls incoherentes',()=>{
 const {helpers:h}=fixture();const c=h.defaults();
 for(const variants of [[combo(),combo()],[combo(1,13)],[{...combo(),name:''}],[{...combo(),rolls:[]}],[{...combo(),rolls:[['desconocido','Palta','Panko']]}],Array.from({length:21},(_,i)=>combo(i))]){
  c.customArmados=variants;a.equal(h.validConfig(c,'uki:serena'),false);
 }
});
test('crear, editar, retirar y eliminar por carta sin cambiar las otras dos ni los armados originales',async()=>{
 const f=fixture();const v={};for(const store of stores){const d=(await f.call('GET',store)).data;v[store]=d.config;a.equal(d.version,0);a.equal(d.customEditorVersion,1);}
 for(const [i,store] of stores.entries()){const config={...v[store],customArmados:[combo(i+1,48,false)]};let r=await f.call('POST',store,{action:'config',expected_version:0,config});a.equal(r.status,200);}
 const store=stores[1],get=()=>f.call('GET',store);let c=(await get()).data;
 c.config.customArmados[0].enabled=true;c.config.customArmados[0].name='Especial';
 a.equal((await f.call('POST',store,{action:'config',expected_version:1,config:c.config})).status,200);
 a.equal((await f.call('POST',store,{action:'config',expected_version:1,config:c.config})).status,409);
 c=(await get()).data;a.equal(c.config.customArmados[0].name,'Especial');a.equal(c.config.customArmados[0].enabled,true);
 c.config.customArmados=[];a.equal((await f.call('POST',store,{action:'config',expected_version:2,config:c.config})).status,200);
 a.deepEqual((await get()).data.config.customArmados,[]);
 for(const other of [stores[0],stores[2]]){const d=(await f.call('GET',other)).data;a.equal(d.config.customArmados.length,1);a.equal(d.config.customArmados[0].enabled,false);a.deepEqual(d.config.armados,v[other].armados);}
 a.deepEqual((await get()).data.config.armados,v[store].armados);
});
test('fotos con versiones, aislamiento de sucursal y retiro de la ficha; edición requiere autorización',async()=>{
 const f=fixture(),store=stores[0];const c=(await f.call('GET',store)).data.config;c.customArmados=[combo()];
 a.equal((await f.call('POST',store,{action:'config',expected_version:0,config:c},'no')).status,403);
 a.equal((await f.call('POST',store,{action:'config',expected_version:0,config:c})).status,200);
 const buf=Buffer.alloc(105,0);buf[0]=255;buf[1]=216;buf[2]=255;
 const photo={action:'customPhoto',presetId:id(1),expected_version:0,mime:'image/jpeg',data_base64:buf.toString('base64')};
 a.equal((await f.call('POST',stores[1],photo)).status,409);
 a.equal((await f.call('POST',store,photo)).status,200);
 a.equal((await f.call('POST',store,photo)).status,409);
 a.equal((await f.call('GET',store)).data.customPhotos[id(1)],1);
 a.equal((await f.call('GET',stores[1],{preset:id(1)})).status,404);
 a.equal((await f.call('GET',store,{preset:id(1)})).status,200);
 a.equal((await f.call('POST',store,{action:'resetCustomPhoto',presetId:id(1),expected_version:1})).status,200);
 a.equal((await f.call('GET',store,{preset:id(1)})).status,404);
 a.equal((await f.call('POST',store,{...photo,expected_version:2})).status,200);
 c.customArmados=[];a.equal((await f.call('POST',store,{action:'config',expected_version:1,config:c})).status,200);
 a.equal((await f.call('GET',store,{preset:id(1)})).status,404);
 a.deepEqual((await f.call('GET',store)).data.customPhotos,{});
});
const banner=(title='Verano en Uki',imageMode='none')=>({visible:true,eyebrow:'Temporada',title,subtitle:'Comparte sushi',imageMode});
const bannerPhoto={mime:'image/jpeg',data_base64:Buffer.concat([Buffer.from([255,216,255]),Buffer.alloc(180)]).toString('base64')};
test('portada crea, modifica, oculta y restaura por local sin cambiar horarios y armados',async()=>{
 const f=fixture(true);const aStore=stores[0],bStore=stores[1],rStore=stores[2];
 const c=f.helpers.defaults();c.customArmados=[combo()];c.hours.weekdayClose='22:30';
 a.equal((await f.call('POST',aStore,{action:'config',expected_version:0,config:c})).status,200);
 a.equal((await f.call('POST',aStore,{action:'banner',expected_version:1,banner:banner('Regimiento')})).status,200);
 a.equal((await f.call('POST',bStore,{action:'banner',expected_version:0,banner:banner('La Serena')})).status,200);
 a.equal((await f.call('POST',rStore,{action:'banner',expected_version:0,banner:banner('Romo')})).status,200);
 a.equal((await f.call('GET',aStore)).data.banner.title,'Regimiento');
 a.equal((await f.call('GET',bStore)).data.banner.title,'La Serena');
 a.equal((await f.call('GET',rStore)).data.banner.title,'Romo');
 a.equal((await f.call('GET',aStore)).data.config.hours.weekdayClose,'22:30');a.equal((await f.call('GET',aStore)).data.config.customArmados.length,1);
 a.equal((await f.call('POST',aStore,{action:'banner',expected_version:2,banner:{...banner('Regimiento'),visible:false}})).status,200);
 a.equal((await f.call('GET',aStore)).data.banner.visible,false);
 c.hours.weekdayClose='22:00';a.equal((await f.call('POST',aStore,{action:'config',expected_version:3,config:c})).status,200);
 a.equal((await f.call('GET',aStore)).data.banner.visible,false);
 a.equal((await f.call('POST',aStore,{action:'banner',expected_version:4,banner:null})).status,200);
 a.equal((await f.call('GET',aStore)).data.banner,null);a.equal((await f.call('GET',aStore)).data.config.hours.weekdayClose,'22:00');
});
test('fotografía de portada versionada, reemplazo y eliminación; bytes no están en JSON público ni en otro local',async()=>{
 const f=fixture(true),store=stores[0],b=banner('Especial','custom');
 a.equal((await f.call('POST',store,{action:'banner',expected_version:0,banner:b,photo:bannerPhoto})).status,200);
 const response=(await f.call('GET',store)).data;a.equal(response.banner.photoVersion,1);a.ok(!JSON.stringify(response).includes(bannerPhoto.data_base64));
 const photo=await f.call('GET',store,{bannerPhoto:'1',v:'1'});a.equal(photo.status,200);a.equal(photo.headers['Content-Type'],'image/jpeg');a.equal(photo.body.toString('base64'),bannerPhoto.data_base64);
 a.equal((await f.call('GET',stores[1],{bannerPhoto:'1',v:'1'})).status,404);
 a.equal((await f.call('POST',store,{action:'banner',expected_version:1,banner:{...b,title:'Editada'}})).status,200);
 a.equal((await f.call('GET',store)).data.banner.photoVersion,2);a.equal((await f.call('GET',store,{bannerPhoto:'1',v:'1'})).status,404);
 a.equal((await f.call('POST',store,{action:'banner',expected_version:2,banner:banner('Sin foto')})).status,200);
 a.equal((await f.call('GET',store,{bannerPhoto:'1',v:'3'})).status,404);
});
test('bandera, permisos, revisión y datos de portada inválidos se rechazan',async()=>{
 const store=stores[0],f=fixture(true),b=banner();
 a.equal((await fixture(false).call('POST',store,{action:'banner',expected_version:0,banner:b})).status,503);
 a.equal((await f.call('POST',store,{action:'banner',expected_version:0,banner:b},'incorrecto')).status,403);
 for(const value of [{...b,title:''},{...b,title:'x\nzz'},{...b,imageMode:'url-remota'},{...b,imageMode:'custom'},{...b,visible:'true'},{...b,price:1}]){
  a.equal((await f.call('POST',store,{action:'banner',expected_version:0,banner:value})).status,400);
 }
 a.equal((await f.call('POST',store,{action:'banner',expected_version:0,banner:b})).status,200);
 a.equal((await f.call('POST',store,{action:'banner',expected_version:0,banner:b})).status,409);
 a.equal((await f.call('POST',store,{action:'banner',expected_version:2,banner:b})).status,409);
});

test('sin la tabla opcional la carta original y sus horarios permanecen editables; nuevas fichas no se guardan',async()=>{
 const f=fixture(),store=stores[0],c=f.helpers.defaults();
 f.setExtraReady(false);
 const got=await f.call('GET',store);a.equal(got.status,200);a.equal(got.data.customEditorVersion,0);a.deepEqual(got.data.config.armados,JSON.parse(JSON.stringify(c.armados)));
 const legacy=JSON.parse(JSON.stringify(got.data.config));delete legacy.customArmados;legacy.hours.weekdayClose='22:15';
 a.equal((await f.call('POST',store,{action:'config',expected_version:0,config:legacy})).status,200);
 a.equal((await f.call('GET',store)).data.config.hours.weekdayClose,'22:15');
 const newConfig={...legacy,customArmados:[combo()]};
 a.equal((await f.call('POST',store,{action:'config',expected_version:1,config:newConfig})).status,503);
 a.equal(f.configs.get(store).version,1);
 f.setExtraReady(true);
 a.equal((await f.call('POST',store,{action:'config',expected_version:1,config:newConfig})).status,200);
 a.equal((await f.call('GET',store)).data.customEditorVersion,1);
});
test('un panel anterior que guarda horarios no borra fichas nuevas; ausencia de fotos no tumba ninguna carta',async()=>{
 const f=fixture();for(const [i,store] of stores.entries()){
  const c=f.helpers.defaults();c.customArmados=[combo(i+1)];
  a.equal((await f.call('POST',store,{action:'config',expected_version:0,config:c})).status,200);
 }
 f.setExtraReady(false);
 for(const [i,store] of stores.entries()){
  const got=await f.call('GET',store);a.equal(got.status,200);a.equal(got.data.customEditorVersion,0);a.deepEqual(got.data.customPhotos,{});
  a.equal(got.data.config.customArmados[0].id,id(i+1));
  const patch=f.helpers.defaults();patch.hours.weekdayOpen='12:30';
  a.equal((await f.call('POST',store,{action:'config',expected_version:1,config:patch})).status,200);
  a.equal(f.configs.get(store).config.customArmados[0].id,id(i+1));
 }
 f.setExtraReady(true);
 for(const [i,store] of stores.entries()){const got=await f.call('GET',store);a.equal(got.data.customEditorVersion,1);a.equal(got.data.config.customArmados[0].id,id(i+1));a.equal(got.data.config.hours.weekdayOpen,'12:30');}
});
test('datos corruptos de fichas adicionales no ocultan armados originales ni sobrescriben el dato almacenado',async()=>{
 const f=fixture(),store=stores[1],config=f.helpers.defaults();
 f.configs.set(store,{config:{...config,customArmados:[{id:'invalido'}]},version:3});
 const d=await f.call('GET',store);
 a.equal(d.status,200);a.equal(d.data.customEditorVersion,0);a.deepEqual(d.data.config.customArmados,[]);
 a.deepEqual(d.data.config.armados,JSON.parse(JSON.stringify(config.armados)));
 a.deepEqual(f.configs.get(store).config.customArmados,[{id:'invalido'}]);
 const patch={...config,hours:{...config.hours,weekdayClose:'22:20'}};
 a.equal((await f.call('POST',store,{action:'config',expected_version:3,config:patch})).status,200);
 a.deepEqual(f.configs.get(store).config.customArmados,[{id:'invalido'}]);
});

test('panel ya abierto puede reenviar la lista sin modificarla si la tabla opcional falla; se conserva y compite por versión',async()=>{
 const f=fixture(),store=stores[2],c=f.helpers.defaults();c.customArmados=[combo(3)];
 a.equal((await f.call('POST',store,{action:'config',expected_version:0,config:c})).status,200);
 const open=(await f.call('GET',store)).data.config;
 f.setExtraReady(false);open.hours.weekdayClose='22:40';
 a.equal((await f.call('POST',store,{action:'config',expected_version:1,config:open})).status,200);
 a.equal(f.configs.get(store).config.customArmados[0].id,id(3));a.equal(f.configs.get(store).config.hours.weekdayClose,'22:40');
 open.customArmados=[];a.equal((await f.call('POST',store,{action:'config',expected_version:2,config:open})).status,503);
 a.equal(f.configs.get(store).config.customArmados.length,1);
 a.equal((await f.call('POST',store,{action:'config',expected_version:1,config:open})).status,409);
});
