const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const f=require('../lib/romo-fotos-productos-live.cjs');
const base={storeId:'romo:serena',readOnly:true,products:[{sku:'classic:48'},...Array.from({length:39},(_,i)=>({sku:'dish:test-'+i}))]},custom='extra:romoq-01234567-1234-1234-1234-123456789abc';
test('Solo catálogo aprobado de Romo; no otros locales ni fotos privadas de nuevas promos',()=>{assert.equal(f.productoPermitido(base,null,'classic:48'),true);assert.equal(f.productoPermitido({...base,storeId:'uki:serena'},null,'classic:48'),false);assert.equal(f.productoPermitido(base,null,'monthly:romoq-123'),false);assert.equal(f.productoPermitido(base,null,'dish:inventado'),false);});
test('Custom publicado es válido únicamente si existe en gestión',()=>{assert.equal(f.productoPermitido(base,{storeId:'romo:serena',gestion:{products:[{sku:custom}]}},custom),true);assert.equal(f.productoPermitido(base,{storeId:'romo:serena',gestion:{products:[]}},custom),false);});
test('JPEG válido y bytes inválidos',()=>{const b=Buffer.alloc(1500,7);b.set([255,216,255]);b.set([255,217],1498);assert.deepEqual(f.jpeg(b.toString('base64')),b);assert.equal(f.jpeg(Buffer.alloc(1500).toString('base64')),null);assert.equal(f.jpeg('xxx'),null);});
test('Versión y auditoría se escriben juntas, fotos privadas quedan intactas',()=>{assert.match(f.saveSql,/version=\$6/);assert.match(f.saveSql,/FROM changed RETURNING version/);assert.match(f.removeSql,/version=\$3/);assert.match(f.listSql,/archivedProducts/);assert.match(f.imageSql,/personalizado/);assert.doesNotMatch(f.saveSql,/romo_carta_fotos_qa/);});
const src=fs.readFileSync(path.join(__dirname,'../api/romo-fotos-productos-live.js'),'utf8');
let enabled=true,calls=0;
const mod={exports:{}},conf={panel:'https://romos-sushi-panel.vercel.app',carta:'https://romos-sushi-carta-qa.vercel.app',sharedRead:'https://diannaleandra-art.github.io',write:true,database:'mock'};
vm.runInNewContext(src,{module:mod,exports:mod.exports,require:n=>n.includes('productos-live.cjs')?f:n.includes('ediciones-seguras')?{_internalQA:{config:()=>conf}}:n.includes('entorno-gestion')?{escrituraGestionRomoAutorizada:()=>true}:n.includes('origen-seguro')?{resolverOrigenLecturaUnificadaRomoQA:req=>req.headers.origin===conf.sharedRead?{compartido:true}:req.headers.origin===conf.panel?{compartido:false}:null}:n.includes('neondatabase')?{neon:()=>({query:async(q,a)=>{calls++;assert.equal(a[0],'romo:serena');return [{sku:'classic:48',version:2}];}})}:require(n),get process(){return {env:{ROMO_FOTOS_PRODUCTOS_ENABLED:enabled?'true':'false'}}},console,Buffer});
async function query(method,origin,query={}){let status,body,headers={};const res={setHeader:(k,v)=>headers[k]=v,status:c=>{status=c;return res;},json:d=>body=d,end:()=>{},send:d=>body=d};await mod.exports({method,headers:{origin},query},res);return {status,body,headers};}
test('Publicación apagada por defecto no consulta base',async()=>{enabled=false;assert.equal((await query('GET',conf.carta)).status,503);assert.equal(calls,0);enabled=true;});
test('Origen de lectura compartida no puede publicar',async()=>{assert.equal((await query('POST',conf.sharedRead)).status,403);assert.equal(calls,0);});
test('Catálogo público devuelve solo SKU y versión',async()=>{const r=await query('GET',conf.carta);assert.equal(r.status,200);assert.equal(r.body.items[0].sku,'classic:48');assert.deepEqual(Object.keys(r.body.items[0]).sort(),['sku','version']);assert.equal(r.body.storeId,'romo:serena');});
test('Origen ajeno no accede al catálogo por CORS',async()=>{assert.equal((await query('GET','https://otro.example')).status,403);assert.equal(calls,1);});
test('Fotos de Romo: requiere tabla pública y auditoría para editar, sin bloquear catálogo',async()=>{
 let queries=0;
 const db=(photos,audit)=>({query:async(q,args)=>{
  queries++;assert.match(q,/to_regclass\('public.romo_fotos_productos_publicas_v1'\)/);
  assert.match(q,/to_regclass\('public.romo_fotos_productos_auditoria_v1'\)/);
  assert.doesNotMatch(q,/INSERT|UPDATE|DELETE|ALTER/i);assert.equal(args.length,0);
  return [{ready:photos&&audit}];
 }});
 assert.equal(await f.fotosGestionListas(db(true,true),false),false);assert.equal(queries,0);
 for(const [photos,audit,ready] of [[false,false,false],[true,false,false],[false,true,false],[true,true,true]]){
  assert.equal(await f.fotosGestionListas(db(photos,audit),true),ready);
 }
 assert.equal(await f.fotosGestionListas({query:async()=>{throw Error('sin acceso');}},true),false);
});
test('El permiso anunciado de modificación coincide con el permiso del origen autenticado',()=>{
 const source=fs.readFileSync(path.join(__dirname,'../api/romo-carta-ediciones-seguras-qa.js'),'utf8');
 assert.match(source,/method==='POST'&&acceso.compartido\)return fail\(res,403/);
 assert.match(source,/const puedeEditar=conf.write&&!acceso.compartido/);
 assert.match(source,/edicionHabilitada:puedeEditar/);
 assert.match(source,/fotosGestionListas\(db,puedeEditar&&/);
 assert.match(src,/method==='POST'&&!await fotosGestionListas\(db,true\)/);
});
test('Editor Romo distingue fotos en borrador de fotos públicas, sin cambiar ruta de promociones nuevas',()=>{
 const editor=fs.readFileSync(path.join(__dirname,'../public/romo-panel-qa/romo-carta-gestion-completa-qa.js'),'utf8');
 const i=editor.indexOf(' function fotoProductoOPrivada('),j=editor.indexOf(' function photoPanel(',i);
 assert.ok(i>=0&&j>i);
 const choose=vm.runInNewContext(editor.slice(i,j)+'\nfotoProductoOPrivada',{state:{base:{fotosProductosHabilitadas:false}},photoProductPanel:sku=>['public',sku],photoPanel:(sku,draft)=>[draft?'draft':'existing',sku]});
 assert.deepEqual(choose({_base:true,sku:'classic:48'}),['draft','classic:48']);
 assert.deepEqual(choose({_base:true,custom:true,sku:custom}),['draft',custom]);
 assert.deepEqual(choose({_base:false,sku:'promo:romoq-123'}),['existing','promo:romoq-123']);
 const chooseReady=vm.runInNewContext(editor.slice(i,j)+'\nfotoProductoOPrivada',{state:{base:{fotosProductosHabilitadas:true}},photoProductPanel:sku=>['public',sku],photoPanel:(sku,draft)=>[draft?'draft':'existing',sku]});
 assert.deepEqual(chooseReady({_base:true,sku:'classic:48'}),['public','classic:48']);
 assert.deepEqual(chooseReady({_base:true,custom:true,sku:custom}),['public',custom]);
 assert.deepEqual(chooseReady({_base:false,sku:'promo:romoq-123'}),['existing','promo:romoq-123']);
 assert.match(editor,/Foto privada · Borrador/);assert.match(editor,/Guardar foto como borrador/);
});
