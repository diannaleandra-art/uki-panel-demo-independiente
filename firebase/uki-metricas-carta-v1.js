(function(root){
 'use strict';
 const labels={arica:'Uki Regimiento Arica',serena:'Uki La Serena',romo:'Romo’s Sushi'};
 const periods={hoy:'Hoy',ayer:'Ayer','7dias':'Últimos 7 días'};
 const days=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Santiago',year:'numeric',month:'2-digit',day:'2-digit'});
 const fmt=new Intl.NumberFormat('es-CL');
 const endpoint='https://uki-sushi-pedidos.vercel.app/api/carta-metricas-v1';
 function counts(pedidos,{sucursal,branch,inicio,fin,fecha}){
  const result={arica:{pedidos:0,pagados:0},serena:{pedidos:0,pagados:0},romo:{pedidos:0,pagados:0}};
  const seen=new Set();
  for(const p of pedidos){
   if(!p||p.suc!==sucursal||p.esPremio||/cancelad|rechazad|anulad/i.test(String(p.estado||''))||
      !String(p.codigoCarta??'').trim()||/^MESA-/i.test(String(p.codigoCarta))||
      p.mesaReferencia||p.qrSolicitudes?.length||p.id==null)continue;
   const ms=fecha(p);
   if(!Number.isFinite(ms)||ms<=0)continue;
   const dia=days.format(new Date(ms));
   if(dia<inicio||dia>fin)continue;
   const key=p.marcaCarta==='romo'?'romo':branch;
   if(!result[key]||(branch==='arica'&&key==='romo'))continue;
   const id=key+':'+p.id;if(seen.has(id))continue;
   seen.add(id);result[key].pedidos++;if(p.pagado===true)result[key].pagados++;
  }
  return result;
 }
 if(typeof module==='object'&&module.exports){module.exports={counts};return;}
 let state={branch:'',period:'hoy',open:false,loading:false,data:null,error:'',request:0};
 let context;
 function html(ctx){
  context=ctx;
  if(!ctx||!labels[ctx.branch]||ctx.branch==='romo')return '';
  if(state.branch!==ctx.branch)state={branch:ctx.branch,period:'hoy',open:false,loading:false,data:null,error:'',request:state.request+1};
  const {open,period,loading,data,error}=state;
  if(!open)return '<div class="card"><button type="button" class="sm" onclick="ukiMetricasCarta.cargar(\'hoy\')">Ver visitas y pedidos de la carta</button></div>';
  let rows='';
  if(data){
   const {desde,inicio,fin,visitas}=data;
   const nums=counts(ctx.pedidos,{...ctx,inicio,fin});
   rows=(ctx.branch==='arica'?['arica']:['serena','romo']).map(key=>{
    const n=inicio>=desde?fmt.format(visitas[key]):'—';
    const p=nums[key];
    const tasa=inicio>=desde&&visitas[key]>0&&ctx.sincronizado?fmt.format(Math.round(1000*p.pedidos/visitas[key])/10)+' %':'—';
    return '<tr><th scope="row">'+labels[key]+'</th><td>'+n+'</td><td>'+fmt.format(p.pedidos)+'</td><td>'+fmt.format(p.pagados)+'</td><td>'+tasa+'</td></tr>';
   }).join('');
   rows='<div style="overflow-x:auto"><table style="text-align:left;width:100%;font-size:.9rem"><thead><tr><th>Carta</th><th>Visitas</th><th>Pedidos</th><th>Pagados</th><th>Pedidos / visitas</th></tr></thead><tbody>'+rows+'</tbody></table></div>'+
    (inicio<desde?'<p class="muted">La medición comenzó el '+desde+'. No hay visitas medidas para el período completo.</p>':
     '<p class="muted">Visitas en la carta de Uki sin sucursal elegida: '+fmt.format(visitas.sin_sucursal)+'.</p>')+
    (ctx.sincronizado?'<p class="muted">Pedidos registrados en tu panel, sin cancelados ni pedidos manuales. Las visitas son sesiones, no personas únicas. El porcentaje compara totales, no identifica qué visitas terminaron en pedido.</p>':
     '<p class="muted">El panel no confirma la sincronización. El recuento de pedidos puede estar incompleto.</p>');
  }
  return '<section class="card" aria-label="Visitas y pedidos de la carta"><h2>Visitas y pedidos de la carta</h2><div class="chips">'+
   Object.entries(periods).map(([k,label])=>'<button type="button" class="chip'+(k===period?' on':'')+'" aria-pressed="'+(k===period)+'" onclick="ukiMetricasCarta.cargar(\''+k+'\')">'+label+'</button>').join('')+
   '</div>'+(loading?'<p role="status">Consultando…</p>':error?'<p role="status">'+error+'</p>':rows)+'</section>';
 }
 async function cargar(period){
  if(!Object.hasOwn(periods,period)||!context?.branch)return;
  const id=state.request+1, ctx=context;
  state={...state,open:true,period,loading:true,error:'',data:null,request:id};
  ctx.refresh();
  try{
   const token=await ctx.token();
   if(!token)throw new Error('sesion');
   const q=new URLSearchParams({branch:ctx.branch,periodo:period});
   const response=await fetch(endpoint+'?'+q,{headers:{Authorization:'Bearer '+token},cache:'no-store',signal:AbortSignal.timeout(10000)});
   if(response.status===401||response.status===403)throw new Error('sesion');
   if(!response.ok)throw new Error('offline');
   const d=await response.json();
   if(!d.ok||!d.visitas||![d.desde,d.inicio,d.fin].every(s=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)))throw new Error('offline');
   if(state.request===id)state.data=d;
  }catch(e){
   if(state.request===id)state.error=e.message==='sesion'?'Abre una sesión autorizada para consultar esta sucursal.':'La medición de visitas no está disponible por ahora.';
  }finally{
   if(state.request===id){state.loading=false;ctx.refresh();}
  }
 }
 function reset(){context=null;state={branch:'',period:'hoy',open:false,loading:false,data:null,error:'',request:state.request+1};}
 root.ukiMetricasCarta={html,cargar,reset};
})(typeof window!=='undefined'?window:globalThis);
