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
export function mount({root,config,context=()=>window.ukiQAGet?.(),token=()=>window.ukiInventarioToken?.()}){
 if(!root||config?.enabled!==true||config.panelOrigin!==location.origin||location.hostname==='diannaleandra-art.github.io')return false;
 const client=buildClient({origin:location.origin,endpoint:config.endpoint,token});
 const scope=()=>scopes[context()?.suc],node=(tag,t)=>{const x=document.createElement(tag);x.textContent=t;return x};
 let epoch=0,busy=false,pendingId=null;
 const refresh=async()=>{
  const s=scope();if(!s||busy)return;
  const current=++epoch;root.replaceChildren(node('h3','Mercado Pago · Revisión privada'),node('p','Consultando abonos electrónicos…'));
  try{
   const j=await client({action:'list',scope:s});if(current!==epoch||scope()!==s)return;
   root.replaceChildren(node('h3','Mercado Pago · Revisión privada'),node('p','Ingresos electrónicos, no dinero físico de caja.'));
   for(const [k,v] of [['Bruto',j.totals.gross],['Comisión',j.totals.fee],['Neto',j.totals.net],['Sin cerrar',j.totals.open]])root.append(node('p',k+' · '+fmt(v)));
   for(const row of j.rows)root.append(node('p',(names[row.store]||'Sucursal')+' · '+(row.code||'Reserva')+' · '+fmt(row.amount)+(row.closure_id?' · Cerrado':' · Pendiente de cierre')));
   for(const row of j.reviews)root.append(node('p','Revisión requerida · '+(row.code||names[row.store])));
   for(const c of j.closures)root.append(node('p','Cierre · '+new Date(c.closed_at).toLocaleString('es-CL')+' · '+fmt(c.gross)));
   const refreshButton=node('button','Actualizar');refreshButton.onclick=refresh;root.append(refreshButton);
   const close=node('button','Cerrar movimientos electrónicos de prueba');close.disabled=!j.totals.open||!!j.reviews.length;root.append(close);
   close.onclick=async()=>{
    if(busy||scope()!==s||!window.confirm('Cerrar únicamente movimientos electrónicos del entorno de prueba. ¿Confirmar?'))return;
    busy=true;close.disabled=true;const k='nav24-preview-close-'+s;
    try{pendingId=sessionStorage.getItem(k)||crypto.randomUUID();sessionStorage.setItem(k,pendingId);await client({action:'close',scope:s,closureId:pendingId,confirm:true});sessionStorage.removeItem(k);pendingId=null}
    catch(e){root.append(node('p',e.message+' · Consulta antes de volver a cerrar.'));return}
    finally{busy=false;close.disabled=false}
    if(scope()===s)await refresh();
   };
  }catch(e){if(current===epoch)root.replaceChildren(node('p',e.message),Object.assign(node('button','Reintentar'),{onclick:refresh}))}
 };
 void refresh();return true;
}
