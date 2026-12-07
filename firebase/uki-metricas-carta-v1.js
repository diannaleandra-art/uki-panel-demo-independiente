(function(root){
 'use strict';
 const labels={arica:'Uki Regimiento Arica',serena:'Uki La Serena',romo:'Romo’s Sushi'};
 const periods={hoy:'Hoy',ayer:'Ayer','7dias':'Últimos 7 días'};
 const days=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Santiago',year:'numeric',month:'2-digit',day:'2-digit'});
 const fmt=new Intl.NumberFormat('es-CL');
 const endpoint='https://uki-sushi-pedidos.vercel.app/api/carta-metricas-v1';

 function day(date){
  const p=Object.fromEntries(days.formatToParts(date).filter(x=>x.type!=='literal').map(x=>[x.type,x.value]));
  return p.year+'-'+p.month+'-'+p.day;
 }
 function rango(period,now=new Date()){
  const today=day(now), date=new Date(today+'T12:00:00Z');
  const shift=n=>{const d=new Date(date);d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10);};
  return period==='ayer'?{inicio:shift(-1),fin:shift(-1)}:{inicio:period==='7dias'?shift(-6):today,fin:today};
 }
 async function leer(ctx,period){
  const q=new URLSearchParams({branch:ctx.branch,periodo:period});
  const seen=new Set();
  for(const get of [ctx.token,ctx.tokenEquipo]){
   let token;try{token=await get?.();}catch{continue;}
   if(typeof token!=='string'||!token||seen.has(token))continue;
   seen.add(token);
   const controller=new AbortController(), timer=setTimeout(()=>controller.abort(),14000);
   let d;
   try{
    const response=await fetch(endpoint+'?'+q,{headers:{Authorization:'Bearer '+token},cache:'no-store',signal:controller.signal});
    if(response.status===401||response.status===403)continue;
    if(!response.ok)throw new Error('offline');
    d=await response.json();
   }finally{clearTimeout(timer);}
   if(!d?.ok||!d.visitas||![d.desde,d.inicio,d.fin].every(s=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)))throw new Error('offline');
   return d;
  }
  throw new Error('sesion');
 }

 function counts(pedidos,{sucursal,branch,inicio,fin,fecha}){
  const result={arica:{pedidos:0,pagados:0},serena:{pedidos:0,pagados:0},romo:{pedidos:0,pagados:0}};
  const seen=new Set();
  for(const p of pedidos){
   if(!p||p.suc!==sucursal||p.esPremio||/cancelad|rechazad|anulad/i.test(String(p.estado||''))||
      !String(p.codigoCarta??'').trim()||/^MESA-/i.test(String(p.codigoCarta))||
      p.mesaReferencia||p.qrSolicitudes?.length||p.id==null)continue;
   const ms=fecha(p);
   if(!Number.isFinite(ms)||ms<=0)continue;
   const dia=day(new Date(ms));
   if(dia<inicio||dia>fin)continue;
   const key=p.marcaCarta==='romo'?'romo':branch;
   if(!result[key]||(branch==='arica'&&key==='romo'))continue;
   const id=key+':'+p.id;if(seen.has(id))continue;
   seen.add(id);result[key].pedidos++;if(p.pagado===true)result[key].pagados++;
  }
  return result;
 }
 if(typeof module==='object'&&module.exports){module.exports={counts,rango,leer};return;}
 let state={branch:'',period:'hoy',open:false,loading:false,data:null,error:'',request:0};
 let context;
 function html(ctx){
  context=ctx;
  if(!ctx||!labels[ctx.branch]||ctx.branch==='romo')return '';
  if(state.branch!==ctx.branch)state={branch:ctx.branch,period:'hoy',open:false,loading:false,data:null,error:'',request:state.request+1};
  const {open,period,loading,data,error}=state;
  if(!open)return '<section class="card" aria-label="Reportes"><button type="button" class="sm" aria-expanded="false" onclick="ukiMetricasCarta.cargar(\'hoy\')">Reportes · Visitas y pedidos de la carta</button></section>';
  const {inicio,fin}=data||rango(period);
  const nums=counts(ctx.pedidos,{...ctx,inicio,fin});
  const rows=(ctx.branch==='arica'?['arica']:['serena','romo']).map(key=>{
   const n=data&&inicio>=data.desde?fmt.format(data.visitas[key]):'—';
   const p=nums[key];
   const tasa=data&&inicio>=data.desde&&data.visitas[key]>0&&ctx.sincronizado?fmt.format(Math.round(1000*p.pedidos/data.visitas[key])/10)+' %':'—';
   return '<tr><th scope="row">'+labels[key]+'</th><td>'+n+'</td><td>'+fmt.format(p.pedidos)+'</td><td>'+fmt.format(p.pagados)+'</td><td>'+tasa+'</td></tr>';
  }).join('');
  return '<section class="card" aria-label="Reportes de la carta"><h2>Reportes · Visitas y pedidos de la carta</h2><button type="button" class="sm" aria-expanded="true" onclick="ukiMetricasCarta.cerrar()">Ocultar reporte</button><div class="chips">'+
   Object.entries(periods).map(([k,label])=>'<button type="button" class="chip'+(k===period?' on':'')+'" aria-pressed="'+(k===period)+'" onclick="ukiMetricasCarta.cargar(\''+k+'\')">'+label+'</button>').join('')+
   '</div><div style="overflow-x:auto"><table style="text-align:left;width:100%;font-size:.9rem"><thead><tr><th>Carta</th><th>Visitas</th><th>Pedidos</th><th>Pagados</th><th>Pedidos / visitas</th></tr></thead><tbody>'+rows+'</tbody></table></div>'+
   (loading?'<p role="status">Consultando visitas…</p>':error?'<p role="status">'+error+'</p>':data&&inicio<data.desde?'<p class="muted">La medición empezó el '+data.desde+'. No hay datos de visitas para el período completo.</p>':data?'<p class="muted">Visitas en la carta de Uki sin sucursal elegida: '+fmt.format(data.visitas.sin_sucursal)+'.</p>':'')+
   (ctx.sincronizado?'<p class="muted">Los pedidos y pagos se cuentan desde los registros de esta sucursal. El porcentaje compara totales.</p>':'<p class="muted">El panel no confirma la sincronización. El recuento puede estar incompleto.</p>')+
   '</section>';
 }

 async function cargar(period){
  if(!Object.hasOwn(periods,period)||!context?.branch)return;
  const id=state.request+1, ctx=context;
  state={...state,open:true,period,loading:true,error:'',data:null,request:id};
  ctx.refresh();
  try{
   const d=await leer(ctx,period);
   if(state.request===id)state.data=d;
  }catch(e){
   if(state.request===id)state.error=e.message==='sesion'?'No se pudieron consultar las visitas. Si no has iniciado sesión con Google, conéctate y vuelve a intentar. Los pedidos y pagos se muestran igualmente.':'No pudimos cargar las visitas. Los pedidos y pagos de esta sucursal se muestran igualmente.';
  }finally{
   if(state.request===id){state.loading=false;ctx.refresh();}
  }
 }
 function reset(){context=null;state={branch:'',period:'hoy',open:false,loading:false,data:null,error:'',request:state.request+1};}
 function cerrar(){state={...state,open:false,loading:false,request:state.request+1};context?.refresh();}
 root.ukiMetricasCarta={html,cargar,reset,cerrar};
})(typeof window!=='undefined'?window:globalThis);
