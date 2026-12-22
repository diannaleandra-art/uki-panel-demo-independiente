// Additive module for the isolated review copy of the existing shared panel.
// Do not import automatically in the active panel.
const scopes={'Uki Regimiento Arica':'arica','Uki La Serena':'serena'};
const names={'uki:arica':'Uki Regimiento Arica','uki:serena':'Uki La Serena','romo:serena':"Romo's La Serena"};
const fmt=n=>n===null?'Pendiente':new Intl.NumberFormat('es-CL',{style:'currency',currency:'CLP'}).format(n);
export function buildClient({origin,endpoint,token,fetcher=fetch}){
 const source=new URL(origin),target=new URL(endpoint);
 if(source.protocol!=='https:'||!source.hostname.endsWith('.vercel.app')||target.protocol!=='https:'||!target.hostname.endsWith('.vercel.app')||!target.pathname.endsWith('/api/navidad-panel-reconciliation-preview')||source.username||target.username||target.search||target.hash)throw Error('Solo entorno privado de revisión');
 return async(body)=>{
  const jwt=await token();if(!jwt)throw Error('Inicia sesión de personal de prueba');
  const r=await fetcher(target.href,{method:'POST',headers:{Authorization:'Bearer '+jwt,'Content-Type':'application/json'},cache:'no-store',body:JSON.stringify(body)});
  const j=await r.json();if(!r.ok||j.ok!==true||j.mode!=='preview')throw Error(j.error||'No se pudo consultar Mercado Pago');return j;
 };
}
// This projection reads only confirmed Mercado Pago ledger receipts. It cannot
// create an order, record cash, or close a shift; those stay in the native panel.
export function projectMercadoPago(rows,scope){
 const allowed=scope==='arica'?['uki:arica']:scope==='serena'?['uki:serena','romo:serena']:null;
 if(!allowed||!Array.isArray(rows))throw Error('Sucursal inválida');
 const unique=new Set(),byStore=Object.fromEntries(allowed.map(store=>[store,{store,gross:0,fee:0,unknown:0,open:0,net:0}]));
 const verified=[];
 for(const r of rows){
  if(r?.method!=='Mercado Pago')continue;
  if(!allowed.includes(r.store)||!/^\d{1,24}$/.test(String(r.provider_id))||!Number.isSafeInteger(r.amount)||r.amount<=0||!r.approved_at||!Number.isFinite(Date.parse(r.approved_at))||unique.has(String(r.provider_id)))throw Error('Movimiento electrónico en revisión; no sumar');
  if(r.fee!==null&&r.fee!==undefined&&(!Number.isSafeInteger(r.fee)||r.fee<0||r.fee>r.amount))throw Error('Comisión en revisión');
  unique.add(String(r.provider_id));const b=byStore[r.store];b.gross+=r.amount;if(!r.closure_id)b.open+=r.amount;
  if(r.fee==null)b.unknown++;else b.fee+=r.fee;verified.push(r);
 }
 const stores=Object.values(byStore);
 for(const b of stores){b.net=b.unknown?null:b.gross-b.fee;b.fee=b.unknown?null:b.fee}
 const gross=stores.reduce((n,b)=>n+b.gross,0),unknown=stores.some(b=>b.unknown);
 return {stores,rows:verified,gross,fee:unknown?null:stores.reduce((n,b)=>n+b.fee,0),net:unknown?null:stores.reduce((n,b)=>n+b.net,0),open:stores.reduce((n,b)=>n+b.open,0),cash:0};
}
const mounts=new WeakMap();
export function mount({root,config,context=()=>window.ukiQAGet?.(),token=()=>window.ukiInventarioToken?.()}){
 if(!root||config?.enabled!==true||config?.previewOnly!==true||config.panelOrigin!==location.origin||!location.hostname.includes('-git-preview-'))return false;
 const target=new URL(config.endpoint);
 if(!target.hostname.includes('-git-preview-'))return false;
 const client=buildClient({origin:location.origin,endpoint:config.endpoint,token});
 const scope=()=>scopes[context()?.suc],node=(tag,t)=>{const x=document.createElement(tag);x.textContent=t;return x};
 mounts.get(root)?.();
 let epoch=0,stopped=false,timer;
 const stop=()=>{stopped=true;epoch++;clearTimeout(timer);document.removeEventListener('visibilitychange',wake);window.removeEventListener('online',wake)};
 const schedule=()=>{clearTimeout(timer);if(!root.isConnected){stop();return}if(!stopped)timer=setTimeout(()=>{if(document.hidden)schedule();else void refresh()},30000)};
 const wake=()=>{if(!document.hidden&&!stopped)void refresh()};
 const refresh=async()=>{
  if(stopped||!root.isConnected){stop();return;}clearTimeout(timer);const s=scope();if(!s){schedule();return;}
  const current=++epoch;root.replaceChildren(node('h3','Mercado Pago'),node('p','Consultando pagos electrónicos…'));
  try{
   const j=await client({action:'list',scope:s});if(current!==epoch||scope()!==s||!root.isConnected)return;
   const p=projectMercadoPago(j.rows,s);
   root.replaceChildren(node('h3','Mercado Pago'));
   for(const b of p.stores)root.append(node('p',names[b.store]+' · '+fmt(b.gross)));
   for(const [k,v] of [['Cobrado',p.gross],['Comisión',p.fee],['Neto',p.net]])root.append(node('p',k+' · '+fmt(v)));
   for(const row of p.rows)root.append(node('p',names[row.store]+' · Pedido '+(row.code||'')+' · '+fmt(row.amount)));
   for(const row of j.reviews||[])if(p.stores.some(b=>b.store===row.store))root.append(node('p','Pago en revisión · '+names[row.store]));
   for(const row of j.reservations||[])if(row.pending&&p.stores.some(b=>b.store===row.store))root.append(node('p','Pendiente · '+names[row.store]+' · Pedido '+(row.code||'')+' · '+fmt(row.total-row.paid)));
   const refreshButton=node('button','Actualizar');refreshButton.onclick=refresh;root.append(refreshButton);
  }catch(e){if(current===epoch&&root.isConnected)root.replaceChildren(node('p',e.message),Object.assign(node('button','Reintentar'),{onclick:refresh}))}
  finally{if(current===epoch)schedule()}
 };
 mounts.set(root,stop);document.addEventListener('visibilitychange',wake);window.addEventListener('online',wake);void refresh();return true;
}
