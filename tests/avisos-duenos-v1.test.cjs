'use strict';
const assert=require('node:assert/strict');
const test=require('node:test');
const {createECDH,randomBytes}=require('node:crypto');
const {readFileSync}=require('node:fs');
const vm=require('node:vm');
const owner=require('../lib/avisos-duenos-v1.cjs');
const events=require('../lib/avisos-duenos-evento-v1.cjs');
const resolve=p=>readFileSync(require('node:path').join(__dirname,'..',p),'utf8');
function pair(){
 const p=createECDH('prime256v1');p.generateKeys();
 return {publicKey:p.getPublicKey().toString('base64url'),
  privateKey:Buffer.concat([Buffer.alloc(32-p.getPrivateKey().length),p.getPrivateKey()]).toString('base64url')};
}
const kp=pair(),env={VERCEL_ENV:'production',AVISOS_DUENOS_ENABLED:'true',
 AVISOS_DUENOS_PUBLIC_KEY:kp.publicKey,AVISOS_DUENOS_PRIVATE_KEY:kp.privateKey,AVISOS_DUENOS_EVENT_SECRET:'a'.repeat(64)};
const endpoint='https://api.push.apple.com/web-push/test';
const sub={endpoint,keys:{p256dh:pair().publicKey,auth:randomBytes(16).toString('base64url')}};
const c={tipo:'cierre',store:'uki:serena',recibo:'uno'};
function db(){
 const subs=new Map(),outbox=new Set();
 const conn={query:async(q,args)=>{
  const [a,b,d]=args;
  if(q.startsWith('INSERT INTO public.fin_avisos_dispositivos')){
   if(subs.has(a)&&subs.get(a).principal_hash!==b)return [];
   subs.set(a,{endpoint_hash:a,principal_hash:b,subscription:JSON.parse(d)});
   return [{endpoint_hash:a}];
  }
  if(q.startsWith('SELECT 1 FROM public.fin_avisos_dispositivos'))return subs.get(a)?.principal_hash===b?[{x:1}]:[];
  if(q.startsWith('UPDATE public.fin_avisos_dispositivos')){
   const row=subs.get(a);if(row?.principal_hash!==b||row.last_test_at)return [];
   row.last_test_at=true;return [row];
  }
  if(q.startsWith('SELECT endpoint_hash'))return [...subs.values()];
  if(q.startsWith('DELETE FROM public.fin_avisos_dispositivos')){
   if(subs.get(a)?.principal_hash===b)subs.delete(a);return [];
  }
  if(q.startsWith('INSERT INTO public.fin_avisos_entregas')){
   const key=a+b;if(outbox.has(key))return [];
   outbox.add(key);return [{event_hash:a}];
  }
  if(q.startsWith('DELETE FROM public.fin_avisos_entregas')){
   outbox.delete(a+b);return [];
  }
  throw Error('SQL no prevista');
 }};
 return {conn,subs,outbox};
}
test('activar, consultar, enviar prueba y retirar requieren la misma identidad',async()=>{
 const d=db(); const call=(uid,operacion,extra={})=>owner.gestionar({db:d.conn,uid,body:{operacion,endpoint,...extra},env,send:async(s,p)=>{
  assert.equal(s.endpoint,endpoint);assert.equal(p.tag,'duenos-prueba');
 }});
 assert.equal((await call('dueña','config')).publicKey,kp.publicKey);
 assert.equal((await call('dueña','activar',{subscription:sub})).active,true);
 await assert.rejects(()=>call('ajeno','activar',{subscription:sub}),{status:409});
 assert.equal((await call('ajeno','estado')).active,false);
 await assert.rejects(()=>call('ajeno','prueba'),{status:429});
 assert.equal((await call('dueña','prueba')).sent,true);
 await assert.rejects(()=>call('dueña','prueba'),{status:429});
 await call('ajeno','desactivar');
 assert.equal((await call('dueña','estado')).active,true);
 await call('dueña','desactivar');
 assert.equal(d.subs.size,0);
});
test('solo un envío por recibo y dispositivo, con separación de marcas y sin montos',async()=>{
 const d=db(); await owner.gestionar({db:d.conn,uid:'dueña',body:{operacion:'activar',subscription:sub},env});
 const delivered=[]; const send=async(s,p)=>delivered.push(p);
 const publish=(event)=>owner.entregar({db:d.conn,env,send,event});
 await Promise.all([publish(c),publish(c)]);
 await publish({...c,store:'romo:serena'});
 await publish({tipo:'inventario',store:'uki:serena',recibo:'i1'});
 await publish({tipo:'inventario',store:'uki:arica',recibo:'i1'});
 assert.deepEqual(delivered.map(p=>p.title),['Uki La Serena','Romo La Serena','La Serena · Bodega compartida','Uki Regimiento Arica']);
 assert.deepEqual(delivered.map(p=>p.section),['cierres','cierres','inventario','inventario']);
 assert.ok(delivered.every(p=>Object.keys(p).sort().join('|')==='body|section|tag|title'));
});
test('rechazo explícito permite reintento y suscripción caduca se retira',async()=>{
 const d=db();await owner.gestionar({db:d.conn,uid:'dueña',body:{operacion:'activar',subscription:sub},env});
 const send=async()=>{throw Object.assign(Error('sin servicio'),{statusCode:503});};
 assert.equal((await owner.entregar({db:d.conn,event:c,env,send})).failed,1);
 assert.equal(d.outbox.size,0);
 assert.equal((await owner.entregar({db:d.conn,event:c,env,send:async()=>{}})).sent,1);
 await owner.entregar({db:d.conn,event:{...c,recibo:'dos'},env,send:async()=>{
  throw Object.assign(Error('vencido'),{statusCode:410});
 }});
 assert.equal(d.subs.size,0);
});
test('el puente no envía desde Preview ni a destinos ajenos y rechaza recibos incorrectos',async()=>{
 const sent=[];const request=async(url,opts)=>{
  sent.push({url,body:JSON.parse(opts.body)});
  assert.equal(opts.redirect,'error');return {ok:sent.length===2,status:sent.length===2?200:503};
 };
 assert.equal(await events.enviar(c,{env:{...env,VERCEL_ENV:'preview'},request}),false);
 assert.equal(await events.enviar({...c,store:'regimiento-test'},{env,request}),false);
 assert.equal(await events.enviar({...c,recibo:'https://sitio.test'},{env,request}),false);
 assert.equal(await events.enviar(c,{env,request}),true);
 assert.deepEqual(sent,[1,2].map(()=>({url:'https://uki-sushi-inventario.vercel.app/api/avisos-duenos-evento',body:c})));
 assert.equal(events.autorizado('a'.repeat(64),env.AVISOS_DUENOS_EVENT_SECRET),true);
 assert.equal(events.autorizado('b'.repeat(64),env.AVISOS_DUENOS_EVENT_SECRET),false);
});
test('el servidor conserva Google + PIN y emite solo después de persistir el recibo',()=>{
 const admin=resolve('api/mi-administracion-live.js');
 assert.match(admin,/if\(!await authorized\(sql,req,who\)\).*\n  if\(action==='avisos_duenos'\)/);
 const cash=resolve('api/uki-duenos-cierres-live.js');
 assert.match(cash,/DO NOTHING RETURNING branch,source_key[\s\S]+if\(rows.length\)\{[\s\S]+if\(avisos\.cierreVigente\(close\.fecha_cierre_ms\)\)avisos\.avisar\(\{tipo:'cierre'/);
 const inv=resolve('api/inventario-turno-live.js');
 assert.match(inv,/INSERT INTO public.uki_inventario_revisiones_live[\s\S]+if\(created.length\)require[^\n]+avisar\(\{tipo:'inventario'/);
});
test('tocar un aviso lleva exclusivamente a la sección privada de Mi Administración',async()=>{
 const listeners={},notifications=[],urls=[];
 vm.runInNewContext(resolve('public/mi-administracion-avisos-sw.js'),{URL,self:{
  location:{origin:'https://uki-sushi-inventario.vercel.app'},
  addEventListener:(name,fn)=>listeners[name]=fn,
  registration:{showNotification:async(title,opts)=>notifications.push([title,opts])},
  clients:{matchAll:async()=>[],openWindow:async(url)=>urls.push(url)}
 }});
 let wait;
 listeners.push({data:{json:()=>({title:'Uki La Serena',body:'Cierre de caja recibido',section:'cierres',tag:'duenos-'+'a'.repeat(24)})},waitUntil:p=>wait=p});await wait;
 listeners.notificationclick({notification:{close(){},data:notifications[0][1].data},waitUntil:p=>wait=p});await wait;
 listeners.notificationclick({notification:{close(){},data:{section:'https://otro.test'}},waitUntil:p=>wait=p});await wait;
 assert.deepEqual(urls,['https://uki-sushi-inventario.vercel.app/mi-administracion-duenos.html?aviso=cierres',
  'https://uki-sushi-inventario.vercel.app/mi-administracion-duenos.html?aviso=inicio']);
});

test('la importación histórica de cierres Uki no dispara avisos',()=>{
 const now=Date.parse('2026-11-29T16:00:00Z');
 assert.equal(events.cierreVigente(now-60*60000,{},now),false);
 assert.equal(events.cierreVigente(now-5*60000,{},now),true);
 const cut={AVISOS_DUENOS_ALERTAR_DESDE:'2026-11-29T12:00:00Z'};
 assert.equal(events.cierreVigente(now-60*60000,cut,now),true);
 assert.equal(events.cierreVigente(now-5*60*60000,cut,now),false);
});
