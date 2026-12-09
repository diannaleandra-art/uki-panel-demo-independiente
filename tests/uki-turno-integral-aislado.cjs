/* QA aislado. No escribir en Google, Firebase, Vercel ni otras cuentas reales. */
const fs=require('node:fs/promises'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium,webkit,devices}=require('playwright');
const root=path.resolve(__dirname,'..');
const ORIGIN='http://127.0.0.1:19177';
const compartida=process.argv.includes('--serena-romo');
const SUC=compartida?'Uki La Serena':'Uki Regimiento Arica';
const panel='/firebase/uki-sushi-local.html?sucursal='+(compartida?'la-serena':'regimiento');
const primerCierre=compartida?18000:12500;
let perderConfirmacion=false;
const password='laboratorio-uki-a1';
const cloud=new Map();
const trace={transacciones:0,publicadas:[],rechazadas:0,externas:0,carta:0};
const links={desktop:{firestore:true,carta:true},mobile:{firestore:true,carta:true}};
const authStub=`
 const u={uid:'qa-aislado',email:'qa@example.invalid',emailVerified:true,getIdToken:async()=> 'qa-sin-token-real'};
 const a={currentUser:u,app:{name:'qa'}};
 export const getAuth=()=>a,initializeAuth=getAuth,browserSessionPersistence={},inMemoryPersistence={};
 export class GoogleAuthProvider{static credential(x){return x;} setCustomParameters(){}}
 export const signInWithPopup=async()=>({user:u}),signInWithCredential=signInWithPopup;
 export const onAuthStateChanged=(a,cb)=>{queueMicrotask(()=>cb(u));return ()=>{};};
`;
const firestoreStub=`
 const cache=new Map();
 async function request(body){
  const r=await fetch('/__lab/db',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)});
  if(!r.ok)throw Error('Conexión simulada no disponible');
  return r.json();
 }
 const snap=(x,fromCache=false)=>({exists:()=>x!==null&&x!==undefined,data:()=>structuredClone(x),metadata:{fromCache,hasPendingWrites:false}});
 export const getFirestore=()=>({}),doc=(db,...parts)=>parts.join('/');
 export async function getDocFromServer(ref){
   const {value}=await request({op:'read',ref}); cache.set(ref,value);return snap(value);
 }
 export const getDocFromCache=async ref=>snap(cache.get(ref),true);
 export function writeBatch(){
  const docs=[];return {set:(ref,value)=>docs.push([ref,value]),commit:()=>request({op:'batch',docs})};
 }
 export async function runTransaction(db,action){
  for(let retries=0;retries<3;retries++){
   const seen=[],docs=[];
   const val=await action({get:async ref=>{const s=await getDocFromServer(ref);seen.push([ref,s.data()?.rev??0]);return s;},set:(ref,value)=>docs.push([ref,value])});
   const result=await request({op:'commit',seen,docs});
   if(!result.conflict)return val;
  }
  throw Error('Conflicto de transacción simulado');
 }
 export function onSnapshot(ref,opts,fn,err){
  let last=null,stopped=false,busy=false;
  async function poll(){if(stopped||busy)return;busy=true;try{const s=await getDocFromServer(ref);const v=s.data()?.rev??0;if(v!==last&&!stopped){last=v;fn(s);}}catch{}finally{busy=false;}}
  poll();const timer=setInterval(poll,160);
  return ()=>{stopped=true;clearInterval(timer);};
 }
`;
const types={'.html':'text/html; charset=utf-8','.js':'application/javascript','.mjs':'application/javascript','.css':'text/css','.json':'application/json','.png':'image/png','.svg':'image/svg+xml'};
const prod=path.join(root,'firebase/uki-sushi-local.html');
const sleep=(ms)=>new Promise(r=>setTimeout(r,ms));
const check=async (label,fn)=>{try{const result=await fn();console.log('OK',label,typeof result==='string'?result:'');return result;}catch(e){console.error('ERROR',label,e.message);throw e;}};
const qaState=p=>p.evaluate(()=>{const s=window.ukiQAGet()?.estado;return {pedidos:s?.pedidos??[],cierres:s?.cierres??[],dia:s?.fechaOperativa};});
const cloudStatus=p=>p.locator('#ukiEstadoOperativo').textContent();
const row=async(p,name)=>{const s=await qaState(p);const pedido=s.pedidos.find(x=>x.cliente===name);assert(pedido);return p.locator('details[data-uki-pedido-id="'+pedido.id+'"]');};
async function install(ctx,device){
 await ctx.route('**/*',async route=>{
  try{
   const req=route.request(),u=new URL(req.url());
   const js=body=>route.fulfill({status:200,contentType:'application/javascript',headers:{'access-control-allow-origin':'*'},body});
   const json=(value,status=200)=>route.fulfill({status,json:value,headers:{'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'GET,POST,OPTIONS'}});
   if(u.origin==='https://www.gstatic.com'&&u.pathname.includes('/firebasejs/')){
    if(u.pathname.endsWith('/firebase-app.js'))return js('export const initializeApp=()=>({name:"qa"});');
    if(u.pathname.endsWith('/firebase-auth.js'))return js(authStub);
    if(u.pathname.endsWith('/firebase-firestore.js'))return js(firestoreStub);
    return route.abort();
   }
   if(u.origin!==ORIGIN){
    trace.externas++;
    if(u.pathname==='/api/carta-solicitudes-live'&&req.method()==='OPTIONS')return json({});
    if(u.pathname==='/api/carta-solicitudes-live'&&req.method()==='GET'){
     trace.carta++;return links[device].carta?json({ok:true,orders:[],branch:u.searchParams.get("branch"),romoCajaUnica:compartida,ahoraServidor:new Date().toISOString()}):json({ok:false,error:'Sin conexión de prueba'},503);
    }
    return route.abort();
   }
   if(u.pathname==='/__lab/db'){
    const d=req.postDataJSON();
    if(!links[device].firestore){if(d.op!=='read')trace.rechazadas++;return json({},503);}
    if(d.op==='read')return json({value:cloud.get(d.ref)??null});
    if(d.op==='batch'){for(const [k,v] of d.docs)cloud.set(k,v);return json({ok:true});}
    if(d.op==='commit'){
     trace.transacciones++;
     if(d.seen.some(([k,v])=>(cloud.get(k)?.rev??0)!==v))return json({conflict:true});
     for(const [k,v] of d.docs){cloud.set(k,v);trace.publicadas.push([device,k,v.rev]);}
     if(perderConfirmacion){perderConfirmacion=false;return json({},503);}
     return json({ok:true});
    }
    return json({},400);
   }
   const file=path.resolve(root,'.'+decodeURIComponent(u.pathname));
   if(!file.startsWith(root+path.sep))return route.abort();
   let body=await fs.readFile(file);
   if(file===prod){
    const html=body.toString();
    const host="const UKI_OPERACION_HABILITADA=location.hostname==='diannaleandra-art.github.io';";
    assert(html.includes(host));
    body=html.replace(host,"const UKI_OPERACION_HABILITADA=location.hostname==='127.0.0.1';");
   }
   return route.fulfill({status:200,contentType:types[path.extname(file)]||'application/octet-stream',body});
  }catch(e){try{await route.fulfill({status:e.code==='ENOENT'?404:500,body:String(e.message)});}catch{}}
 });
}
async function boot(ctx,{cargar=true}={}){
 const p=await ctx.newPage();
 p.setDefaultTimeout(7000);
 p.on('dialog',async d=>{
  if(d.type()==='confirm'&&d.message().includes('sustituye SOLO los registros locales'))await d.accept();
  else{console.log('Diálogo',d.type(),d.message());await d.dismiss();}
 });
 p.on('pageerror',e=>console.log('Excepción de cliente',e.message));
 await p.goto(ORIGIN+panel);
 await p.locator('#ukiAccesoClave').fill(password);
 if(await p.locator('#ukiAccesoConfirmar').count())await p.locator('#ukiAccesoConfirmar').fill(password);
 await p.locator('button[onclick="entrarSuc()"]').click();
 await p.waitForFunction(suc=>window.ukiQAGet?.()?.suc===suc,SUC);
 if(cargar)await conectar(p);
 return p;
}
async function conectar(p){
 if(!(await p.locator('#ukiCloudPass').isVisible()))await p.locator('#ukiMostrarConfig').click();
 await p.locator('#ukiCloudPass').fill(password);
 await p.locator('#ukiLoadQA').click();
 await p.waitForFunction(()=>document.querySelector('#ukiEstadoOperativo').textContent.includes('Nube: sincronizado'),null,{timeout:9000});
}
async function cambiarVista(p,id){await p.locator('[data-uki-nav="'+id+'"]').click();}
async function pedido(p,name,value,marca){
 await cambiarVista(p,'nuevo');
 await p.getByRole('button',{name:'Manual',exact:true}).click();
 // El formulario y sus guardados son de producción. Se inyectan solo valores de prueba.
 await p.evaluate(({name,value,marca})=>{
  Object.assign(D,{cliente:name,marcaCarta:marca||'uki',telefono:'',items:[{nombre:'Producto de prueba',cant:1,precio:value,det:''}],modalidad:'Retiro',medio:'Efectivo',pagado:false});render();
 },{name,value,marca});
 await p.locator('#ukiGuardarPedido').click();
 await p.waitForFunction(n=>window.ukiQAGet()?.estado?.pedidos.some(x=>x.cliente===n),name);
}
async function editar(p,name,newName){
 const card=await row(p,name);
 if(!(await card.count()))console.log('Diagnóstico pedidos',await p.evaluate(()=>({vista:S.vista,filtro:filtroCategoriaPedidos,n:S.pedidos.length,fecha:fechaOperativaActual(),corte:corteDelDiaMs(),primero:S.pedidos[0]?.registradoEn,cola:document.querySelector('#app').innerText.slice(0,600)})));
 await card.locator('summary').first().click();
 await card.getByRole('button',{name:'Editar',exact:true}).click();
 await p.evaluate(name=>{D.cliente=name;},newName);
 await p.locator('#ukiResponsableEdicion').fill('QA aislado');
 await p.locator('#ukiGuardarPedido').click();
 await p.waitForFunction(n=>window.ukiQAGet()?.estado?.pedidos.some(x=>x.cliente===n),newName);
}
async function pagar(p,name){
 const card=await row(p,name);
 if(!(await card.getAttribute('open'))&&!(await card.getByRole('button',{name:'Marcar pagado',exact:true}).isVisible()))await card.locator('summary').first().click();
 await card.getByRole('button',{name:'Marcar pagado',exact:true}).click();
 await p.locator('#ukiResponsableEdicion').fill('QA aislado');
 await p.locator('#ukiGuardarPedido').click();
}
async function confirmarPantallaCierre(p){
 await cambiarVista(p,'caja');
 await p.getByRole('button',{name:'Cierre definitivo',exact:true}).first().click();
 const contado=await p.evaluate(()=>totales().efectivoCaja);
 await p.locator('input[oninput="actualizarConteoEfectivo(this.value)"]').fill(String(contado));
 await p.locator('#resp').fill('QA aislado');
 await p.locator('button[onclick="cerrar()"]').click();
 await p.locator('#ukiConfirmarCierreDefinitivo').check();
}
async function esperarNube(p){
 await p.waitForFunction(()=>window.ukiCancelacionNubeLista?.()===true,null,{timeout:12000});
}
async function estadoAparece(p,lista,campo,valor){
 await p.waitForFunction(({lista,campo,valor})=>window.ukiQAGet().estado[lista].some(x=>x[campo]===valor),{lista,campo,valor},{timeout:12000});
}
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.UKI_QA_CHROME||'/usr/bin/chromium',headless:true,args:['--no-sandbox','--disable-background-networking','--no-proxy-server']});
 let mobileBrowser=browser;
 try{
  if(process.env.UKI_QA_WEBKIT)mobileBrowser=await webkit.launch({headless:true,executablePath:process.env.UKI_QA_WEBKIT});
  const desktop=await browser.newContext({viewport:{width:1350,height:850},timezoneId:'America/Santiago',serviceWorkers:'block'});
  const mobile=await mobileBrowser.newContext({...devices['iPhone 13'],timezoneId:'America/Santiago',serviceWorkers:'block'});
  await install(desktop,'desktop');await install(mobile,'mobile');
  const a=await check('abrir navegador escritorio',()=>boot(desktop));
  await check('crear el pedido en el panel y guardar en la nube simulada',async()=>{await pedido(a,'QA Turno A',12500);await esperarNube(a);assert.equal((await qaState(a)).pedidos.length,1);});
  const b=await check('abrir segundo equipo en pantalla móvil '+(mobileBrowser===browser?'(Chromium emulado)':'(WebKit emulado)'),()=>boot(mobile));
  await check('el segundo equipo ve exactamente un pedido de 12.500',async()=>{const s=await qaState(b); assert.equal(s.pedidos.length,1);assert.equal(s.pedidos[0].total,12500);});
  await check('editar desde el equipo móvil y comprobar el mismo folio en escritorio',async()=>{
   await cambiarVista(b,'pedidos');await editar(b,'QA Turno A','QA Turno A editado');
   await esperarNube(b);await estadoAparece(a,'pedidos','cliente','QA Turno A editado');
   assert.equal((await qaState(a)).pedidos.length,1);
  });
  await check('marcar pagado en escritorio, verificar confirmación y propagación única',async()=>{
   await cambiarVista(a,'pedidos');await pagar(a,'QA Turno A editado');
   await estadoAparece(b,'pedidos','pagado',true);await esperarNube(a);
   const s=await qaState(b);assert.equal(s.pedidos.length,1);assert.equal(s.pedidos[0].total,12500);
  });
  if(compartida)await check('ingresar además un pedido Romo en la misma caja',async()=>{
   await a.evaluate(()=>ukiCartaRemotasActualizar());
   await a.waitForFunction(()=>ukiRomoCajaUnicaActiva===true);
   await pedido(a,'QA Romo',5500,'romo');await esperarNube(a);
   await cambiarVista(a,'pedidos');await pagar(a,'QA Romo');await esperarNube(a);
   const s=await qaState(a);assert.equal(s.pedidos.length,2);
   assert.equal(s.pedidos.find(p=>p.marcaCarta==='romo')?.total,5500);
  });
  await check('cerrar caja con conectividad, comprobar total e historial en ambos equipos',async()=>{
   await confirmarPantallaCierre(a);
   await a.locator('button[onclick="cerrar()"]').click();
   await a.getByRole('heading',{name:/Cierre guardado/}).waitFor();
   await esperarNube(a);await estadoAparece(b,'cierres','venta',primerCierre);
   await cambiarVista(b,'caja');await b.getByRole('button',{name:'Historial',exact:true}).click();
   const s=await qaState(b);assert.equal(s.cierres.length,1);assert.equal(s.cierres[0].medios.Efectivo,primerCierre);
   if(compartida){const marcas=s.cierres[0].ventasPorMarca;assert.equal(marcas.uki.cobrado,12500);assert.equal(marcas.romo.cobrado,5500);}
   else assert.equal(s.cierres[0].ventasPorMarca,undefined);
  });
  await check('volver a abrir desde cero y verificar cierre recuperado sin duplicarse',async()=>{
   const z=await boot(desktop);const s=await qaState(z);
   assert.equal(s.cierres.length,1);assert.equal(s.cierres[0].venta,primerCierre);
   await z.close();
  });
  await check('corte antes de enviar, conservar pendiente y no anunciar cierre guardado',async()=>{
   await pedido(a,'QA Turno B',8000);await esperarNube(a);
   await cambiarVista(a,'pedidos');await pagar(a,'QA Turno B');await esperarNube(a);
   await confirmarPantallaCierre(a);
   links.desktop.carta=false;links.desktop.firestore=false;
   await a.locator('button[onclick="cerrar()"]').click();
   await a.locator('#ukiCierreNubePendiente').filter({hasText:'$8.000'}).waitFor();
   assert.equal((await qaState(a)).cierres.length,1);
   assert.equal((await qaState(b)).cierres.length,1);
   assert.equal(await a.locator('section[role=status]').filter({hasText:'Cierre guardado'}).filter({hasText:'$8.000'}).count(),0);
  });
  await check('reabrir con el cierre cifrado pendiente y reconectar sin volver a cerrar',async()=>{
   await a.close();
   const z=await boot(desktop,{cargar:false});
   await z.locator('#ukiCierreNubePendiente').filter({hasText:'$8.000'}).waitFor();
   assert.equal((await qaState(z)).cierres.length,1);
   await z.locator('#ukiCloudPass').fill(password);
   await z.locator('#ukiLoadQA').click();
   perderConfirmacion=compartida;
   links.desktop.carta=true;links.desktop.firestore=true;
   await z.evaluate(()=>window.dispatchEvent(new Event('online')));
   await z.locator('section[role=status]').filter({hasText:'Cierre guardado'}).filter({hasText:'$8.000'}).waitFor({timeout:16000});
   try{await estadoAparece(b,'cierres','venta',8000);}
   catch(e){console.log('Diagnóstico segundo equipo', await b.evaluate(()=>({estado:document.querySelector('#ukiEstadoOperativo').innerText,vista:S.vista,cajaTab,n:S.cierres.length})),JSON.stringify(trace));throw e;}
   const luego=await qaState(z);assert.equal(luego.cierres.length,2);
   assert.equal(luego.cierres.filter(c=>c.venta===8000).length,1);
   assert.equal(await z.locator('#ukiCierreNubePendiente').isVisible(),false);
   await z.close();
  });
  console.log('TRAZA',JSON.stringify(trace));
 }finally{if(mobileBrowser!==browser)await mobileBrowser.close();await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
