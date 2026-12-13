(function(root){
'use strict';
const CL=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Santiago',year:'numeric',month:'2-digit',day:'2-digit'});
const CLP=new Intl.NumberFormat('es-CL');
const DIAS=['Domingo','Lunes','Martes','Miércoles','Jueves','Viernes','Sábado'];
const CONCEPTOS={interlocal:'Viaje entre locales',bono:'Bono',otro:'Otro pago',ajuste:'Descuento o ajuste',adelanto:'Adelanto ya pagado',recibido:'Efectivo recibido del cliente',rendido:'Efectivo rendido al local'};
const values=['trabajo','descanso','no_trabajo'];
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const norm=v=>String(v||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toLowerCase().replace(/\s+/g,' ');
const text=(v,len=120)=>String(v??'').trim().slice(0,len);
const money=n=>'$'+CLP.format(n);
const validMoney=n=>typeof n==='number'&&Number.isSafeInteger(n)&&n>=0&&n<=100000000;
const valueMoney=v=>/^\d+$/.test(String(v))&&validMoney(Number(v))?Number(v):null;
const empty=()=>({perfiles:[],semanas:{},asignaciones:{}});
function fechaLocal(d=new Date()){
 if(!Number.isFinite(new Date(d).getTime()))return '';
 const f=Object.fromEntries(CL.formatToParts(new Date(d)).map(p=>[p.type,p.value]));
 return f.year+'-'+f.month+'-'+f.day;
}
function fechaISO(s){
 if(typeof s!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(s))return false;
 const d=new Date(s+'T12:00:00Z');
 return Number.isFinite(+d)&&d.toISOString().slice(0,10)===s;
}
function fechaMas(s,n){const d=new Date(s+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10);}
function week(s){
 if(!fechaISO(s))return null;
 const wd=new Date(s+'T12:00:00Z').getUTCDay();
 const desde=fechaMas(s,-((wd+6)%7));
 return {desde,hasta:fechaMas(desde,6),dias:Array.from({length:7},(_,i)=>fechaMas(desde,i))};
}
const weekKey=(id,desde)=>id+'|'+desde;
const pagosParciales=s=>Array.isArray(s?.pagosParciales)?s.pagosParciales:[];
const tipoGuardiaParcial='bloqueo-version-anterior-por-parciales';
const pagoFinal=s=>s?.pagada?.tipo===tipoGuardiaParcial?null:s?.pagada;
const conceptoDePago=c=>!['recibido','rendido'].includes(c.tipo);
const signoConcepto=c=>['ajuste','adelanto'].includes(c.tipo)?-c.monto:c.monto;
function montoParcial(dias,conceptos){
 return dias.reduce((a,d)=>a+d.base+d.entregas.reduce((n,p)=>n+p.monto,0),0)+
  conceptos.reduce((a,c)=>a+signoConcepto(c),0);
}
function partePendiente(r,fechas,hoy){
 const incluidas=new Set(fechas);
 const cc=r.conceptos.filter(c=>incluidas.has(c.fecha)&&c.fecha<=hoy&&!c.liquidado&&conceptoDePago(c));
 const dias=r.dias.filter(d=>incluidas.has(d.fecha)&&d.fecha<=hoy).map(d=>{
  const baseLiquidada=d.estado==='trabajo'&&!d.baseLiquidada;
  return {fecha:d.fecha,estado:d.estado,base:baseLiquidada?d.base:0,baseLiquidada,basePersonalizada:baseLiquidada&&d.basePersonalizada,entregas:d.entregas.filter(p=>!p.liquidada)};
 }).filter(d=>d.baseLiquidada||d.entregas.length||cc.some(c=>c.fecha===d.fecha));
 return {dias,conceptos:cc,neto:montoParcial(dias,cc)};
}
// Un teléfono con el módulo viejo ignora pagosParciales. El estado compatible lo deja en
// solo lectura para esa semana y le muestra únicamente lo ya pagado, nunca un saldo falso.
function guardiaPanelAnterior(r,s,fecha){
 const lista=pagosParciales(s),porFecha=new Map(r.dias.map(d=>[d.fecha,{fecha:d.fecha,estado:'no_trabajo',base:0,entregas:[]}]));
 const conceptos=lista.flatMap(p=>p.conceptos);
 for(const p of lista)for(const d of p.dias){
  const guardado=porFecha.get(d.fecha);if(!guardado)continue;
  if(d.baseLiquidada){guardado.base=d.base;guardado.estado=d.estado;}
  guardado.entregas.push(...d.entregas);
 }
 const dias=[...porFecha.values()],base=dias.reduce((a,d)=>a+d.base,0),entregas=dias.flatMap(d=>d.entregas);
 const porConcepto=Object.fromEntries(Object.keys(CONCEPTOS).map(k=>[k,conceptos.filter(c=>c.tipo===k).reduce((a,c)=>a+c.monto,0)]));
 return {tipo:tipoGuardiaParcial,fecha,referencia:'Pago parcial. Recarga el panel para ver el saldo y seguir editando.',
  resumen:{sucursal:r.sucursal,nombre:r.nombre+' · Solo parciales pagados',desde:r.desde,hasta:r.hasta,dias,conceptos,porConcepto,base,
   envio:entregas.reduce((a,p)=>a+p.monto,0),neto:montoParcial(dias,conceptos),rendicion:0,nEntregas:entregas.length,
   nDias:dias.filter(d=>d.estado==='trabajo').length,sinAsignar:[],conflictos:[]}};
}
function atribucion(p,state,key){
 const manual=state.asignaciones?.[key];if(manual&&state.perfiles.some(x=>x.id===manual))return manual;
 const nombre=norm(p.operacionCocinaDeliveryV1?.repartidor);
 if(!nombre)return '';
 const matched=state.perfiles.filter(x=>norm(x.nombre)===nombre);
 return matched.length===1?matched[0].id:'';
}
// Caja es la fuente del monto y de la fecha operativa. El pedido vivo solo completa etiquetas.
function fuenteCaja(cierres,sucursal,w,pedidos,folio){
 const porPedido=new Map((pedidos||[]).filter(p=>p?.suc===sucursal).map(p=>[String(p.id),p]));
 const vistos=new Set(),recibos=new Set(),items=[],alertas=[];
 let total=0;
 for(const c of cierres||[]){
  if(c?.suc!==sucursal)continue;
  const iso=String(c.fechaISO||'').slice(0,10);
  const dia=fechaISO(c.fechaOperativa)?c.fechaOperativa:fechaISO(iso)?iso:fechaLocal(c.fechaMs??NaN);
  if(!w.dias.includes(dia))continue;
  const ref=String(c.operacionCierreId||c.fechaMs||c.fechaISO||c.fecha||dia);
  if(recibos.has(ref)){alertas.push(dia+' · Cierre repetido');continue;}
  recibos.add(ref);
  const detalles=Array.isArray(c.dels)?c.dels:[];
  const n=v=>v==null?null:valueMoney(v);
  const sumado=detalles.reduce((a,i)=>a+(n(i?.envio)??0),0);
  const pedidosCaja=n(c.enviosPedidos),manualesCaja=n(c.enviosManuales);
  const partes=pedidosCaja!=null&&manualesCaja!=null?pedidosCaja+manualesCaja:null;
  const monto=n(c.envios)??partes??sumado;
  total+=monto;
  if((c.envios!=null&&n(c.envios)==null)||sumado>monto||detalles.some(d=>d?.id==null||String(d.id)===''||n(d.envio)==null)){
   alertas.push(dia+' · El detalle no coincide con el total guardado');
   continue;
  }
  for(const d of detalles){
   const id=String(d.id),manual=id.startsWith('M');
   const key=manual?'manual:'+id.slice(1):'pedido:'+id;
   if(vistos.has(key)){alertas.push(dia+' · Un reparto figura en más de un cierre');continue;}
   vistos.add(key);
   const p=manual?null:porPedido.get(id);
   items.push({key,fecha:dia,folio:text(d.folio||(p&&folio(p))||(manual?'Manual #'+id.slice(1):'#'+id),100),
    marca:manual?'Manual':(d.marcaCarta||p?.marcaCarta)==='romo'?'Romo’s Sushi':'Uki Sushi',
    monto:n(d.envio),repartidor:d.repartidor||p?.operacionCocinaDeliveryV1?.repartidor||c.repartidorNombre||''});
  }
  if(monto>sumado)items.push({key:'cierre:'+ref,fecha:dia,folio:'Monto de Caja sin detalle individual',marca:'Caja',monto:monto-sumado,repartidor:c.repartidorNombre||'',agrupado:true});
 }
 return {total,items,alertas};
}
function calcular({sucursal,pedidos,cierres,state,perfil,fecha,hoy,folio=p=>String(p.codigoCarta||p.id)}){
 const w=week(fecha);
 if(!w||!perfil)return null;
 const clave=weekKey(perfil.id,w.desde), s=state.semanas?.[clave]||{};
 const caja=Array.isArray(cierres)?fuenteCaja(cierres,sucursal,w,pedidos,folio):null;
 const vistaCaja=caja?{totalCaja:caja.total,cajaAlertas:caja.alertas}:{};
 const definitivo=pagoFinal(s);
 if(definitivo?.resumen)return {...definitivo.resumen,...vistaCaja,pagada:{fecha:definitivo.fecha,referencia:definitivo.referencia}};
 const parciales=pagosParciales(s);
 const basesPagadas=new Map(),conceptosPagados=new Map(),pagadasPorDia=new Map(),ocupados=new Set();
 for(const [k,c] of Object.entries(state.semanas||{})){
  for(const d of pagoFinal(c)?.resumen?.dias||[])for(const p of d.entregas)ocupados.add(p.key);
  for(const pago of pagosParciales(c)){
   for(const d of pago.dias){
    if(k===clave&&d.baseLiquidada)basesPagadas.set(d.fecha,d);
    for(const p of d.entregas){
     ocupados.add(p.key);
     if(k===clave){if(!pagadasPorDia.has(d.fecha))pagadasPorDia.set(d.fecha,[]);pagadasPorDia.get(d.fecha).push({...p,liquidada:true});}
    }
   }
   if(k===clave)for(const item of pago.conceptos)conceptosPagados.set(item.id,{...item,liquidado:true});
  }
 }
 const dias=w.dias.map((d,i)=>{
  const descanso=s.descanso??perfil.descanso;
  const yaPagada=basesPagadas.get(d);
  const estado=yaPagada?.estado||s.dias?.[d]||((i+1)%7===descanso?'descanso':'trabajo');
  const baseIndividual=s.basesPorDia?.[d];
  const aplicaBase=estado==='trabajo'&&d<=hoy;
  const basePersonalizada=yaPagada?.basePersonalizada??(aplicaBase&&validMoney(baseIndividual));
  return {fecha:d,estado,base:yaPagada?.base??(aplicaBase?(basePersonalizada?baseIndividual:(s.base??perfil.base)):0),basePersonalizada,baseLiquidada:!!yaPagada,entregas:pagadasPorDia.get(d)||[]};
 });
 const sinAsignar=[],conflictos=[],excluidas=[],seen=new Set();
 const exclusiones=new Set(Array.isArray(s.repartosExcluidos)?s.repartosExcluidos:[]);
 if(caja){
  const semanaConPagos=Object.entries(state.semanas||{}).some(([k,v])=>k.endsWith('|'+w.desde)&&(pagoFinal(v)||pagosParciales(v).length));
  for(const {repartidor,...item} of caja.items){
   if(ocupados.has(item.key))continue;
   const id=atribucion({operacionCocinaDeliveryV1:{repartidor}},state,item.key)||
    (!norm(repartidor)&&state.perfiles.length===1?perfil.id:'');
   if(!id){sinAsignar.push(item);continue;}
   if(id!==perfil.id)continue;
   if(exclusiones.has(item.key)){excluidas.push(item);continue;}
   if(item.fecha>hoy||(item.agrupado&&semanaConPagos)){conflictos.push(item);continue;}
   dias[w.dias.indexOf(item.fecha)].entregas.push(item);
  }
 }else for(const p of pedidos||[]){
  if(!p||p.suc!==sucursal||p.estado!=='Entregado'||p.modalidad!=='Delivery'||p.esPremio||p.id==null)continue;
  const dia=p.entregadoEn?fechaLocal(p.entregadoEn):'';
  if(!w.dias.includes(dia))continue;
  const key='pedido:'+String(p.id);if(seen.has(key)||ocupados.has(key))continue;seen.add(key);
  const monto=p.envio===null||String(p.envio??'').trim()===''?NaN:Number(p.envio);
  const item={key,fecha:dia,folio:text(folio(p),100),marca:p.marcaCarta==='romo'?'Romo’s Sushi':'Uki Sushi',monto};
  const id=atribucion(p,state,key);
  if(!id){sinAsignar.push(item);continue;}
  if(id!==perfil.id)continue;
  const d=dias[w.dias.indexOf(dia)];
  if(d.estado!=='trabajo'||dia>hoy||!validMoney(monto)){conflictos.push(item);continue;}
  d.entregas.push(item);
 }
 const conceptos=[...conceptosPagados.values(),...(Array.isArray(s.conceptos)?s.conceptos:[]).filter(c=>!conceptosPagados.has(c.id))];
 const porConcepto=Object.fromEntries(Object.keys(CONCEPTOS).map(k=>[k,conceptos.filter(c=>c.tipo===k).reduce((a,c)=>a+c.monto,0)]));
 const base=dias.reduce((a,x)=>a+x.base,0), entregas=dias.flatMap(x=>x.entregas), envio=entregas.reduce((a,x)=>a+x.monto,0);
 const bruto=base+envio+porConcepto.interlocal+porConcepto.bono+porConcepto.otro-porConcepto.ajuste;
 const neto=bruto-porConcepto.adelanto;
 const totalParcial=parciales.reduce((a,p)=>a+p.monto,0);
 return {sucursal,nombre:perfil.nombre,...w,...vistaCaja,dias,conceptos,sinAsignar,conflictos,excluidas,porConcepto,base,envio,bruto,neto,
  totalParcial,saldo:neto-totalParcial,parciales:parciales.map(p=>({id:p.id,fecha:p.fecha,referencia:p.referencia,monto:p.monto,fechas:p.dias.map(d=>d.fecha)})),
  rendicion:porConcepto.recibido-porConcepto.rendido,nEntregas:entregas.length,
  nDias:dias.filter(x=>x.estado==='trabajo'&&x.fecha<=hoy).length};
}
function resumenCompartible(r){
 const items=[['Días trabajados',r.nDias],['Entregas',r.nEntregas],['Base',money(r.base)],['Pago por entregas',money(r.envio)]];
 for(const k of ['interlocal','bono','otro','ajuste','adelanto'])if(r.porConcepto[k])items.push([CONCEPTOS[k],(['ajuste','adelanto'].includes(k)?'− ':'')+money(r.porConcepto[k])]);
 if(r.totalParcial)items.push(['Total de la semana',money(r.neto)],['Ya pagado en parciales',money(r.totalParcial)]);
 return {nombre:r.nombre,periodo:r.desde+' al '+r.hasta,items,total:money(r.pagada?r.neto:(r.saldo??r.neto)),pago:r.pagada?.fecha||''};
}
function calcularRango(input,desde,hasta){
 if(!fechaISO(desde)||!fechaISO(hasta)||desde>hasta||hasta>input.hoy||hasta>fechaMas(desde,365))return null;
 const total={desde,hasta,nombre:input.perfil.nombre,dias:[],nDias:0,nEntregas:0,base:0,envio:0,neto:0,yaLiquidado:0,porConcepto:Object.fromEntries(Object.keys(CONCEPTOS).map(k=>[k,0]))};
 for(let f=week(desde).desde;f<=hasta;f=fechaMas(f,7)){
  const r=calcular({...input,fecha:f}),incluye=d=>d>=desde&&d<=hasta;
  const ds=r.dias.filter(d=>incluye(d.fecha)), cs=r.conceptos.filter(c=>incluye(c.fecha));
  const base=ds.reduce((n,d)=>n+d.base,0), env=ds.flatMap(d=>d.entregas), envio=env.reduce((n,p)=>n+p.monto,0);
  let neto=base+envio;
  for(const c of cs){if(c.tipo==='recibido'||c.tipo==='rendido')continue;total.porConcepto[c.tipo]+=c.monto;neto+=['ajuste','adelanto'].includes(c.tipo)?-c.monto:c.monto;}
  total.dias.push(...ds);total.nDias+=ds.filter(d=>d.estado==='trabajo').length;total.nEntregas+=env.length;total.base+=base;total.envio+=envio;total.neto+=neto;
  if(r.pagada)total.yaLiquidado+=neto;
  else total.yaLiquidado+=montoParcial(ds.map(d=>({...d,base:d.baseLiquidada?d.base:0,entregas:d.entregas.filter(p=>p.liquidada)})),cs.filter(c=>c.liquidado&&conceptoDePago(c)));
 }
 return total;
}
function mensajeCompartible(r,rango=false){
 const f=x=>fechaISO(x)?x.split('-').reverse().join('/'):'';
 return 'Delivery '+(rango?'del ':'semana ')+f(r.desde)+' al '+f(r.hasta);
}
const historial=s=>Array.isArray(s?.enviosWhatsApp)?s.enviosWhatsApp:[];
if(typeof module==='object'&&module.exports){module.exports={validMoney,fechaLocal,week,calcular,resumenCompartible,calcularRango,mensajeCompartible,partePendiente,empty};return;}
let ctx=null,view={sucursal:'',open:false,perfil:'',fecha:'',alert:''},saving=false;
const checked=(a,b)=>a===b?' selected':'';
const attr=s=>esc(s);
const dato=(label,metodo,key)=>'<button type="button" class="sm" data-key="'+attr(key)+'" onclick="ukiLiquidacionRepartidor.'+metodo+'(this.dataset.key)">'+label+'</button>';
const mostrarFecha=f=>fechaISO(f)?f.split('-').reverse().join('/'):'';
const action=(label,js)=>'<button type="button" class="sm" onclick="ukiLiquidacionRepartidor.'+js+'">'+label+'</button>';
const row=(label,val)=>'<div class="row"><span>'+esc(label)+'</span><b>'+esc(val)+'</b></div>';
function current(){
 const S=ctx.get(),state=S.liquidacionRepartidorV1||empty(),hoy=fechaLocal();
 const perfil=state.perfiles.find(p=>p.id===view.perfil)||state.perfiles[0];
 return {S,state,hoy,perfil,r:calcular({sucursal:S.suc,pedidos:S.pedidos,cierres:S.cierres||[],state,hoy,perfil,fecha:view.fecha||hoy,folio:ctx.folio})};
}
function refrescar(){ctx?.render();}
function alerta(s){view.alert=s;refrescar();}
function begin(){
 const {S,state}=current();
 return {S,state:JSON.parse(JSON.stringify(state)),prev:S.liquidacionRepartidorV1};
}
async function save(x){
 if(saving||ctx?.get()!==x.S)return;
 saving=true;x.S.liquidacionRepartidorV1=x.state;
 try{
  const ok=await ctx.save();
  if(ok!==true)throw Error();
  root.ukiContinuidadOperativa?.limpiarFormulario(x.form);
  if(x.pago){
   const registro=x.parcial||x.state.semanas[x.pago].pagada;
   const okNube=await Promise.resolve().then(()=>ctx?.confirmar?.(x.S.suc,x.pago,JSON.stringify(registro),x.parcial?.id)).catch(()=>false);
   if(ctx?.get()===x.S)alerta(okNube?(x.parcial?'Pago parcial registrado y respaldado. El resto sigue pendiente.':'Liquidación pagada y respaldada. La caja no cambió.'):'Pago registrado en este equipo, aún sin confirmar en la nube. No vuelvas a pagar.');
  }else if(x.envio){
   const okNube=await Promise.resolve().then(()=>ctx?.confirmarEnvio?.(x.S.suc,x.envio.id,JSON.stringify(x.envio))).catch(()=>false);
   if(ctx?.get()===x.S)alerta(okNube?'Envío marcado y guardado en el historial.':'Envío marcado en este equipo. Aún no se confirmó en la nube.');
  }else if(ctx?.get()===x.S)alerta(x.preparado?'Después de enviar en WhatsApp, vuelve y marca el envío en el historial.':'Cambios guardados en este equipo. La caja no cambió.');
 }catch{
  if(ctx?.get()===x.S&&x.S.liquidacionRepartidorV1===x.state)x.S.liquidacionRepartidorV1=x.prev;
  if(ctx?.get()===x.S)alerta(x.envio||x.preparado?'No se pudo guardar el historial de WhatsApp.':'No se pudo guardar la liquidación. No se registró ningún pago.');
 }finally{saving=false;}
}
function semEdit(x,r,p){
 const id=weekKey(p.id,r.desde);
 return x.state.semanas[id]??={base:p.base,descanso:p.descanso,dias:{},conceptos:[]};
}
function filaDia(d,r,perfil,hoy,estados){
 const editaBase=!r.pagada&&!d.baseLiquidada&&d.estado==='trabajo'&&d.fecha<=hoy;
 const editando=editaBase&&view.editaBase?.fecha===d.fecha&&view.editaBase.semana===weekKey(perfil.id,r.desde);
 const identificador='ukiEditarBase-'+d.fecha;
 const baseVisible=money(d.base)+(!r.pagada&&d.baseLiquidada?'<div class="muted" style="font-size:.85em">Base pagada</div>':!r.pagada&&d.basePersonalizada?'<div class="muted" style="font-size:.85em">Personalizada</div>':'');
 const boton=editaBase?'<div><button type="button" class="sm" aria-label="Editar base del '+d.fecha+'" aria-expanded="'+Boolean(editando)+'"'+(editando?' aria-controls="'+identificador+'"':'')+' onclick="ukiLiquidacionRepartidor.abrirBaseDia(\''+d.fecha+'\')">Editar</button></div>':'';
 const editor=editando?'<tr><td colspan="4"><form id="'+identificador+'" onsubmit="ukiLiquidacionRepartidor.guardarBaseDia(event,\''+d.fecha+'\')" style="padding:.6rem 0">'+
  '<label for="ukiMontoBaseDia">Base del '+d.fecha+' (pesos)</label><input id="ukiMontoBaseDia" name="baseDia" type="number" inputmode="numeric" min="0" max="100000000" step="1" required value="'+attr(d.base)+'">'+
  '<button type="submit" class="sm">Guardar solo este día</button> '+
  (d.basePersonalizada?action('Volver a la base de la semana','quitarBaseDia(\''+d.fecha+'\')')+' ':'')+
  action('Cancelar','cerrarBaseDia()')+'</form></td></tr>':'';
 return '<tr><th scope="row">'+esc(d.fecha)+'</th><td>'+(r.pagada||d.baseLiquidada?estados[d.estado]:d.fecha>hoy?'Programado: '+estados[d.estado]:'<select aria-label="Estado del '+d.fecha+'" onchange="ukiLiquidacionRepartidor.dia(\''+d.fecha+'\',this.value)">'+values.map(k=>'<option value="'+k+'"'+checked(k,d.estado)+'>'+estados[k]+'</option>').join('')+'</select>')+'</td><td>'+baseVisible+boton+'</td><td>'+d.entregas.length+'</td></tr>'+editor;
}
function baseDiaEditable(fecha,requiereEditor=false){
 if(!ctx||saving||!fechaISO(fecha))return null;
 const {r,perfil,hoy}=current();
 if(!r||r.pagada||fecha>hoy||!r.dias.some(d=>d.fecha===fecha&&d.estado==='trabajo'&&!d.baseLiquidada))return null;
 if(requiereEditor&&(view.editaBase?.fecha!==fecha||view.editaBase?.semana!==weekKey(perfil.id,r.desde)))return null;
 return {r,perfil};
}
function fechasLote(r,perfil,hoy){
 const clave=weekKey(perfil.id,r.desde);
 return view.lote?.clave===clave?r.dias.filter(d=>d.fecha<=hoy&&view.lote.fechas.includes(d.fecha)).map(d=>d.fecha):[];
}
function contextoLote(){
 if(!ctx||saving)return null;
 const {r,perfil,hoy}=current();
 if(!r||r.pagada)return null;
 return {r,perfil,hoy,fechas:fechasLote(r,perfil,hoy),clave:weekKey(perfil.id,r.desde)};
}
function panelLote(r,perfil,hoy){
 const disponibles=r.dias.filter(d=>d.fecha<=hoy);
 if(!disponibles.length)return '';
 const fechas=fechasLote(r,perfil,hoy),max=disponibles.at(-1).fecha;
 const parte=partePendiente(r,fechas,hoy),alguna=fechas.length>0;
 const editable=d=>d.estado==='trabajo'&&!d.baseLiquidada;
 const todosEditables=alguna&&r.dias.filter(d=>fechas.includes(d.fecha)).every(editable);
 const hayConflicto=r.cajaAlertas?.length||r.conflictos.some(x=>fechas.includes(x.fecha));
 let out='<details'+(view.lote?.abierto?' open':'')+' ontoggle="ukiLiquidacionRepartidor.vistaLote(this)"><summary>Elegir varios días</summary>'+
 '<form onsubmit="ukiLiquidacionRepartidor.rangoDias(event)"><label for="rrDiaDesde">Desde</label><input id="rrDiaDesde" type="date" name="desde" min="'+r.desde+'" max="'+max+'" value="'+(fechas[0]||r.desde)+'" required>'+
 '<label for="rrDiaHasta">Hasta</label><input id="rrDiaHasta" type="date" name="hasta" min="'+r.desde+'" max="'+max+'" value="'+(fechas.at(-1)||max)+'" required><button type="submit" class="sm">Seleccionar rango</button></form>'+
 '<fieldset style="margin:.75rem 0;padding:.6rem;min-inline-size:0"><legend>O marca días sueltos</legend>'+
 disponibles.map(d=>{const nombre=DIAS[new Date(d.fecha+'T12:00:00Z').getUTCDay()]+' '+d.fecha.slice(8)+'/'+d.fecha.slice(5,7);
  return '<label style="display:flex;align-items:center;gap:.55em;padding:.35em 0"><input type="checkbox" style="width:auto;flex:none"'+(fechas.includes(d.fecha)?' checked':'')+' onchange="ukiLiquidacionRepartidor.marcarDiaLote(\''+d.fecha+'\',this.checked)"> '+nombre+(d.baseLiquidada?' · base pagada':'')+'</label>';}).join('')+'</fieldset>';
 if(!alguna)return out+'<p class="muted">Elige al menos un día.</p></details>';
 out+=row('Días seleccionados',fechas.length)+'<p class="muted">Al contar solo los seleccionados, los otros días ya transcurridos no sumarán base, salvo los que ya estén pagados.</p>'+
 action('Contar solo los días seleccionados','soloDiasLote()')+
 '<form onsubmit="ukiLiquidacionRepartidor.baseLote(event)"><label for="rrBaseVarios">Base por cada día seleccionado</label><input id="rrBaseVarios" name="baseLote" type="number" inputmode="numeric" step="1" min="0" max="100000000" required'+(todosEditables?'':' disabled')+'><button type="submit" class="sm"'+(todosEditables?'':' disabled')+'>Guardar base de los seleccionados</button></form>'+
 (todosEditables?'':'<p class="muted">Puedes cambiar la base de los días trabajados que aún no estén pagados.</p>');
 out+=row('Pendiente en la selección',money(parte.neto));
 if(hayConflicto)out+='<p class="muted">Revisa las entregas de los días seleccionados antes de registrar el pago.</p>';
 if(parte.neto>r.saldo)out+='<p class="muted">La selección supera el saldo de la semana. Revisa los descuentos o adelantos pendientes.</p>';
 const pagoDisponible=!hayConflicto&&parte.neto>0&&parte.neto<=r.saldo&&ctx.sincronizado?.()===true;
 if(pagoDisponible)out+='<form onsubmit="ukiLiquidacionRepartidor.pagarParcial(event)"><p class="muted">Registra un pago ya hecho. No transfiere dinero ni modifica Caja.</p><label for="rrPagoParcial">Fecha del pago parcial</label><input id="rrPagoParcial" name="fechaPago" type="date" min="'+(parte.dias.at(-1)?.fecha||r.desde)+'" max="'+hoy+'" value="'+hoy+'" required><label for="rrRefParcial">Comprobante (opcional)</label><input id="rrRefParcial" name="referencia" maxlength="100"><button type="submit" class="sm">Registrar pago parcial</button></form>';
 return out+'</details>';
}
function html(opts){
 ctx=opts;
 const suc=ctx.get().suc;
 if(!suc)return '';
 if(view.sucursal!==suc)view={sucursal:suc,open:false,perfil:'',fecha:'',alert:''};
 if(!view.open)return '<div class="card"><h2>Liquidación semanal del repartidor</h2><p class="muted">Corte de lunes a domingo.</p>'+action('Abrir liquidaciones','abrir()')+'</div>';
 const {state,hoy,perfil,r}=current();
 const pay=r?.pagada;
 const cfg='<details><summary>'+(perfil?'Configurar o agregar repartidor':'Agregar repartidor')+'</summary>'+
 '<form onsubmit="ukiLiquidacionRepartidor.perfil(event)"><label>Repartidor a configurar</label><select name="id" onchange="ukiLiquidacionRepartidor.editarPerfil(this.form)"><option value="">Nuevo repartidor</option>'+
 state.perfiles.map(p=>'<option value="'+attr(p.id)+'"'+checked(p.id,perfil?.id)+'>'+esc(p.nombre)+'</option>').join('')+'</select>'+
 '<label>Nombre (igual al asignado en Delivery)</label><input name="nombre" required maxlength="80" value="'+attr(perfil?.nombre)+'"><label>Base diaria en pesos</label><input name="base" required type="number" min="0" max="100000000" step="1" value="'+attr(perfil?.base)+'">'+
 '<label>Descanso fijo</label><select name="descanso">'+[1,2,3,4,5,6,0].map(n=>'<option value="'+n+'"'+checked(n,perfil?.descanso)+'>'+DIAS[n]+'</option>').join('')+'</select><button type="submit" class="sm">Guardar repartidor</button></form></details>';
 let out='<section class="card" data-uki-liquidacion-contexto="'+attr(JSON.stringify([suc,perfil?.id||'',r?.desde||'']))+'"><h2>Liquidación semanal del repartidor</h2><p class="muted">Corte lunes a domingo · Pago martes o miércoles. Registrar aquí no realiza transferencias ni registra un gasto en caja.</p>'+
 (view.alert?'<p role="status">'+esc(view.alert)+'</p>':'')+action('Cerrar vista','cerrar()')+cfg;
 if(!r)return out+'<p>Agrega el repartidor, su base diaria y su descanso para empezar.</p></section>';
 out+='<label>Repartidor</label><select onchange="ukiLiquidacionRepartidor.seleccionar(this.value)">'+state.perfiles.map(p=>'<option value="'+attr(p.id)+'"'+checked(p.id,perfil.id)+'>'+esc(p.nombre)+'</option>').join('')+'</select>'+
 '<label>Elegir una fecha de la semana</label><input type="date" value="'+attr(view.fecha||hoy)+'" onchange="ukiLiquidacionRepartidor.semana(this.value)">'+
 '<h3>'+esc(r.desde)+' — '+esc(r.hasta)+'</h3>'+
 (pay?'<p>Pagada el '+esc(pay.fecha)+(pay.referencia?' · Comprobante '+esc(pay.referencia):'')+'.</p>':'<p class="muted">Pendiente · puedes ajustar días, conceptos y asignaciones antes de registrar el pago.</p>');
 if(r.totalCaja!==undefined)out+='<div class="card">'+row('Total de delivery de la semana según Caja',money(r.totalCaja))+
 '<p class="muted">Suma los cierres del período, incluidos los repartos manuales. No incluye la base ni los turnos todavía abiertos.</p>'+
 (!pay&&r.excluidas?.length?row('Repartos quitados de esta liquidación',money(r.excluidas.reduce((n,p)=>n+p.monto,0))):'')+'</div>';
 if(r.cajaAlertas?.length)out+='<p role="status">Hay cierres que requieren revisión antes de registrar el pago.</p>'+r.cajaAlertas.map(a=>'<p>'+esc(a)+'</p>').join('');
 const estados={trabajo:'Trabajó',descanso:'Descanso',no_trabajo:'No trabajó'};
 const ed=state.semanas[weekKey(perfil.id,r.desde)]||{};
 if(!pay)out+='<details><summary>Editar base diaria y descanso de esta semana · '+money(ed.base??perfil.base)+'</summary><form onsubmit="ukiLiquidacionRepartidor.reglas(event)"><label>Base diaria de la semana</label><input name="base" type="number" required min="0" max="100000000" step="1" value="'+attr(ed.base??perfil.base)+'"><label>Descanso de esta semana</label><select name="descanso">'+[1,2,3,4,5,6,0].map(n=>'<option value="'+n+'"'+checked(n,ed.descanso??perfil.descanso)+'>'+DIAS[n]+'</option>').join('')+'</select><button type="submit" class="sm">Guardar solo esta semana</button></form></details>';
 if(!pay)out+='<p class="muted">Se proponen los días trabajados según el descanso configurado. Si un día tiene otra base, toca Editar en esa fila. Los demás días mantienen la base de la semana.</p>';
 if(!pay)out+=panelLote(r,perfil,hoy);

 out+='<div style="overflow:auto"><table style="width:100%;text-align:left"><thead><tr><th>Día</th><th>Estado</th><th>Base</th><th>Entregas</th></tr></thead><tbody>'+
 r.dias.map(d=>filaDia(d,r,perfil,hoy,estados)).join('')+'</tbody></table></div>';
 const line=i=>row(i.fecha+' · '+i.folio+' · '+i.marca+(i.liquidada?' · Pagada':''),validMoney(i.monto)?money(i.monto):'Monto por revisar');
 out+='<details><summary>Detalle interno de entregas · '+r.nEntregas+'</summary>'+r.dias.flatMap(d=>d.entregas).map(i=>line(i)+(!pay&&!i.liquidada&&r.totalCaja!==undefined?dato(i.agrupado?'Quitar este monto':'Quitar de esta liquidación','alternarReparto',i.key):'')).join('')+
 (!pay&&r.excluidas?.length?'<h4>Quitados de esta liquidación</h4>'+r.excluidas.map(i=>line(i)+dato('Volver a incluir','alternarReparto',i.key)).join(''):'')+'</details>';
 if(!pay&&r.sinAsignar.length)out+='<details><summary>Repartos de Caja sin asignar · '+r.sinAsignar.length+'</summary>'+r.sinAsignar.map(i=>line(i)+
 action('Asignar a '+esc(perfil.nombre),'asignar(\''+encodeURIComponent(i.key).replace(/'/g,'%27')+'\')')).join('')+'</details>';
 if(!pay&&r.conflictos.length)out+='<p role="status">Revisa estos montos de Caja antes de pagar. Si un cierre viejo no tiene detalle y ya hubo pagos, no se vuelve a sumar ese monto sin revisar.</p>'+r.conflictos.map(i=>line(i)+(state.perfiles.length>1?'<select aria-label="Reasignar entrega" onchange="ukiLiquidacionRepartidor.reasignar(\''+encodeURIComponent(i.key).replace(/'/g,'%27')+'\',this.value)"><option value="">Reasignar a otro repartidor</option>'+state.perfiles.filter(p=>p.id!==perfil.id).map(p=>'<option value="'+attr(p.id)+'">'+esc(p.nombre)+'</option>').join('')+'</select>':'')).join('');
 out+='<details><summary>Conceptos y rendición</summary>'+r.conceptos.map(c=>row(c.fecha+' · '+CONCEPTOS[c.tipo]+(c.nota?' · '+c.nota:''),money(c.monto))+
 (!pay&&!c.liquidado?action('Quitar','quitar(\''+c.id+'\')'):'')).join('')+
 (!pay?'<form onsubmit="ukiLiquidacionRepartidor.concepto(event)"><label>Concepto</label><select name="tipo">'+Object.entries(CONCEPTOS).map(([k,l])=>'<option value="'+k+'">'+l+'</option>').join('')+'</select>'+
 '<label>Fecha</label><input name="fecha" required type="date" min="'+r.desde+'" max="'+r.hasta+'" value="'+(r.dias.some(d=>d.fecha===hoy)?hoy:r.hasta)+'">'+
 '<label>Monto en pesos</label><input name="monto" required type="number" min="1" max="100000000" step="1"><label>Detalle (por ejemplo, origen y destino)</label><input name="nota" maxlength="160"><button type="submit" class="sm">Agregar concepto</button></form>':'')+'</details>';
 const brief=resumenCompartible(r);
 out+=brief.items.map(([l,v])=>row(l,v)).join('')+row(pay?'Total pagado':'Saldo a pagar',brief.total)+
 row('Rendición de efectivo separada · saldo',money(r.rendicion))+
 action('Concepto para el repartidor · Guardar como PDF','imprimir()')+share(r)+historialHtml(state,perfil);
 if(r.parciales?.length)out+='<details><summary>Pagos parciales registrados · '+r.parciales.length+'</summary>'+r.parciales.map(p=>row(p.fecha+' · Días '+p.fechas.map(f=>f.slice(8)+'/'+f.slice(5,7)).join(', ')+(p.referencia?' · Comprobante '+p.referencia:''),money(p.monto))).join('')+'</details>';
 const rango=verRango(), rangoDesde=view.rango?.desde||r.desde,rangoHasta=view.rango?.hasta||(r.hasta<hoy?r.hasta:hoy);
 out+='<details'+(rango?' open':'')+'><summary>Consultar por fechas</summary><p class="muted">Elige un período para consultar y compartir. Registra los pagos en la liquidación de cada semana.</p><form onsubmit="ukiLiquidacionRepartidor.rango(event)"><label>Desde</label><input name="desde" aria-label="Desde" type="date" required max="'+hoy+'" value="'+attr(rangoDesde<=hoy?rangoDesde:hoy)+'"><label>Hasta</label><input name="hasta" aria-label="Hasta" type="date" required max="'+hoy+'" value="'+attr(rangoHasta)+'"><button type="submit" class="sm">Ver período</button></form>'+(rango?'<h3>'+esc(rango.desde)+' — '+esc(rango.hasta)+'</h3>'+resumenCompartible(rango).items.map(([k,x])=>row(k,x)).join('')+row('Total del período',money(rango.neto))+row('Ya liquidado en este período',money(rango.yaLiquidado))+share(rango,true):'')+'</details>';
 if(!pay&&ctx.sincronizado?.()!==true)out+='<p class="muted">Espera a que se sincronice la nube para registrar el pago.</p>';
 if(!pay)out+='<form onsubmit="ukiLiquidacionRepartidor.pagar(event)"><label>'+(r.parciales.length&&r.saldo===0?'Fecha de cierre de la liquidación':'Fecha en que hiciste el pago')+'</label><input name="fechaPago" type="date" min="'+fechaMas(r.hasta,1)+'" max="'+hoy+'" value="'+hoy+'" required><label>Referencia del comprobante (opcional)</label><input name="referencia" maxlength="100"><button type="submit" class="sm"'+(hoy<=r.hasta||r.saldo<0||(r.conflictos.length||r.cajaAlertas?.length)||ctx.sincronizado?.()!==true?' disabled':'')+'>'+(!r.parciales.length?'Marcar como pagada':r.saldo===0?'Cerrar semana sin pagar otra vez':'Registrar saldo y cerrar semana')+'</button></form>';
 return out+'</section>';
}
function share(r,rango=false){
 return '<a class="sm" href="https://wa.me/?text='+attr(encodeURIComponent(mensajeCompartible(r,rango)))+
 '" target="_blank" rel="noopener noreferrer" data-rango="'+(rango?'1':'0')+
 '" onclick="return ukiLiquidacionRepartidor.prepararEnvio(this.dataset.rango===\'1\')">Compartir concepto por WhatsApp</a>';
}
function historialHtml(state,perfil){
 const registros=historial(state).filter(e=>e.perfilId===perfil.id).sort((a,b)=>String(b.enviadoEn||b.preparadoEn).localeCompare(String(a.enviadoEn||a.preparadoEn)));
 return '<details'+(view.historialAbierto?' open':'')+'><summary>Historial de WhatsApp · '+registros.filter(e=>e.enviadoEn).length+' enviados</summary>'+
 '<p class="muted">Después de enviar en WhatsApp, marca el envío aquí. Este historial empieza con los nuevos envíos.</p>'+
 (registros.length?registros.map(e=>row(e.mensaje,e.enviadoEn?'Enviado · '+mostrarFecha(fechaLocal(e.enviadoEn)):'Pendiente de confirmar')+
 (!e.enviadoEn?dato('Marcar como enviado','marcarEnviado',e.id):'')).join(''):'<p>Todavía no hay registros de envío.</p>')+'</details>';
}
function verRango(){const {S,state,hoy,perfil}=current();return view.rango&&perfil?calcularRango({sucursal:S.suc,pedidos:S.pedidos,cierres:S.cierres||[],state,perfil,hoy,folio:ctx.folio},view.rango.desde,view.rango.hasta):null;}
const api={html,reset(){root.ukiContinuidadOperativa?.limpiar();ctx=null;view={sucursal:'',open:false,perfil:'',fecha:'',alert:''};},abrir(){view.open=true;refrescar();},cerrar(){root.ukiContinuidadOperativa?.limpiar();view.open=false;view.editaBase=null;view.lote=null;refrescar();},seleccionar(id){view.perfil=id;view.editaBase=null;view.lote=null;view.alert='';refrescar();},
 semana(f){if(fechaISO(f)){view.fecha=f;view.editaBase=null;view.lote=null;view.alert='';refrescar();}},
 abrirBaseDia(f){const m=baseDiaEditable(f);if(!m)return;
  const semana=weekKey(m.perfil.id,m.r.desde);
  view.editaBase=view.editaBase?.fecha===f&&view.editaBase?.semana===semana?null:{fecha:f,semana};refrescar();},
 cerrarBaseDia(){view.editaBase=null;refrescar();},
 guardarBaseDia(e,f){e.preventDefault();const m=baseDiaEditable(f,true);if(!m)return;
  const valor=valueMoney(new FormData(e.target).get('baseDia'));
  if(valor===null)return alerta('Escribe un monto válido en pesos, sin decimales.');
  const x=begin(),id=weekKey(m.perfil.id,m.r.desde);
  const s=x.state.semanas[id]??={dias:{},conceptos:[]};(s.basesPorDia??={})[f]=valor;
  x.form=e.target;view.editaBase=null;return save(x);},
 quitarBaseDia(f){const m=baseDiaEditable(f,true);if(!m)return;
  const x=begin(),s=semEdit(x,m.r,m.perfil);
  if(!s.basesPorDia||!Object.hasOwn(s.basesPorDia,f))return;
  delete s.basesPorDia[f];view.editaBase=null;return save(x);},
 vistaLote(el){const m=contextoLote();if(m&&el?.isConnected)view.lote={clave:m.clave,fechas:m.fechas,abierto:el.open};},
 rangoDias(e){e.preventDefault();const m=contextoLote();if(!m)return;
  const d=new FormData(e.target),desde=d.get('desde'),hasta=d.get('hasta');
  if(!fechaISO(desde)||!fechaISO(hasta)||desde>hasta||desde<m.r.desde||hasta>m.r.hasta||hasta>m.hoy)
   return alerta('Elige un rango dentro de esta semana y sin fechas futuras.');
  view.lote={clave:m.clave,abierto:true,fechas:m.r.dias.filter(x=>x.fecha>=desde&&x.fecha<=hasta).map(x=>x.fecha)};
  view.alert='';refrescar();},
 marcarDiaLote(f,incluir){const m=contextoLote();if(!m||f>m.hoy||!m.r.dias.some(x=>x.fecha===f))return;
  const fechas=new Set(m.fechas);if(incluir)fechas.add(f);else fechas.delete(f);
  view.lote={clave:m.clave,abierto:true,fechas:[...fechas].sort()};view.alert='';refrescar();},
 soloDiasLote(){const m=contextoLote();if(!m||!m.fechas.length)return;
  const seleccionados=new Set(m.fechas);
  const changes=m.r.dias.filter(d=>d.fecha<=m.hoy&&!d.baseLiquidada&&
    (seleccionados.has(d.fecha)?d.estado!=='trabajo':d.estado==='trabajo'));
  if(!changes.length)return alerta('Los días ya coinciden con esta selección.');
  const x=begin(),s=x.state.semanas[m.clave]??={dias:{},conceptos:[]};
  for(const d of changes)(s.dias??={})[d.fecha]=seleccionados.has(d.fecha)?'trabajo':'no_trabajo';
  view.editaBase=null;return save(x);},
 baseLote(e){e.preventDefault();const m=contextoLote();if(!m||!m.fechas.length)return;
  if(m.r.dias.some(d=>m.fechas.includes(d.fecha)&&(d.estado!=='trabajo'||d.baseLiquidada)))
   return alerta('Solo puedes cambiar la base de días trabajados que aún no estén pagados.');
  const valor=valueMoney(new FormData(e.target).get('baseLote'));
  if(valor===null)return alerta('Escribe un monto válido en pesos, sin decimales.');
  const x=begin(),s=x.state.semanas[m.clave]??={dias:{},conceptos:[]};
  for(const f of m.fechas)(s.basesPorDia??={})[f]=valor;
  x.form=e.target;view.editaBase=null;return save(x);},
 pagarParcial(e){e.preventDefault();const m=contextoLote();if(!m||!m.fechas.length)return;
  if(ctx.sincronizado?.()!==true)return alerta('Espera a que se sincronice la nube para registrar el parcial.');
  if(m.r.cajaAlertas?.length||m.r.conflictos.some(x=>m.fechas.includes(x.fecha)))return alerta('Revisa las entregas pendientes de los días seleccionados.');
  const parte=partePendiente(m.r,m.fechas,m.hoy);
  if(parte.neto<=0||parte.neto>m.r.saldo)return alerta('La selección no tiene saldo positivo disponible para pagar.');
  const datos=new FormData(e.target),fecha=datos.get('fechaPago');
  if(!fechaISO(fecha)||fecha>m.hoy||fecha<parte.dias.at(-1).fecha)return alerta('Indica la fecha real del pago, sin anticipar los días seleccionados.');
  if(!root.confirm('¿Registrar '+money(parte.neto)+' ya pagados por '+parte.dias.length+' día(s)? No se transfiere dinero ni se modifica Caja.'+(m.r.sinAsignar.some(x=>m.fechas.includes(x.fecha))?' Hay entregas sin asignar que no se incluyen.':'')))return;
  const x=begin(),s=x.state.semanas[m.clave]??={dias:{},conceptos:[]};
  x.pago=m.clave;x.parcial={id:crypto.randomUUID(),fecha,referencia:text(datos.get('referencia'),100),monto:parte.neto,dias:parte.dias,conceptos:parte.conceptos};
  (s.pagosParciales??=[]).push(x.parcial);s.pagada=guardiaPanelAnterior(m.r,s,fecha);
  x.form=e.target;view.editaBase=null;return save(x);},
 rango(e){e.preventDefault();const d=new FormData(e.target),desde=d.get('desde'),hasta=d.get('hasta'),{hoy}=current();if(!fechaISO(desde)||!fechaISO(hasta)||desde>hasta||hasta>hoy||hasta>fechaMas(desde,365))return alerta('Elige fechas en orden, hasta hoy, para un período de máximo un año.');view.rango={desde,hasta};view.alert='';refrescar();},
 editarPerfil(f){const p=current().state.perfiles.find(p=>p.id===f.elements.id.value);f.elements.nombre.value=p?.nombre||'';f.elements.base.value=p?.base??'';f.elements.descanso.value=p?.descanso??1;},
 perfil(e){e.preventDefault();const d=new FormData(e.target),nombre=text(d.get('nombre'),80),base=valueMoney(d.get('base')),descanso=Number(d.get('descanso')),id=String(d.get('id')||'');const x=begin();
  if(!nombre||base===null||!Number.isInteger(descanso)||descanso<0||descanso>6||x.state.perfiles.some(p=>p.id!==id&&norm(p.nombre)===norm(nombre)))return alerta('Revisa nombre, base y descanso. Cada repartidor debe tener un nombre distinto.');
  const a=x.state.perfiles.find(p=>p.id===id);
  if(a&&norm(a.nombre)!==norm(nombre))return alerta('Conserva el nombre de las asignaciones ya registradas. Para otro repartidor, crea un perfil nuevo.');
  const p={id:a?.id||crypto.randomUUID(),nombre,base,descanso};
  if(a)Object.assign(a,p);else x.state.perfiles.push(p);
  x.form=e.target;view.perfil=p.id;void save(x);
 },
 reglas(e){e.preventDefault();const {r,perfil}=current();if(!r||r.pagada)return;
  const d=new FormData(e.target),base=valueMoney(d.get('base')),descanso=Number(d.get('descanso'));
  if(base===null||!Number.isInteger(descanso)||descanso<0||descanso>6)return alerta('Revisa la base y el día de descanso.');
  const x=begin(), s=semEdit(x,r,perfil);s.base=base;s.descanso=descanso;x.form=e.target;void save(x);},
 dia(d,k){const {perfil,r,hoy}=current();if(!r||r.pagada||!r.dias.some(y=>y.fecha===d&&!y.baseLiquidada)||d>hoy||!values.includes(k))return;
  if(view.editaBase?.fecha===d)view.editaBase=null;
  const x=begin();semEdit(x,r,perfil).dias[d]=k;void save(x);},
 asignar(encoded){let key;try{key=decodeURIComponent(encoded);}catch{return;}
  const {r,perfil}=current();if(!r||r.pagada||!r.sinAsignar.some(y=>y.key===key))return;
  const x=begin();x.state.asignaciones[key]=perfil.id;void save(x);},
 reasignar(encoded,id){let key;try{key=decodeURIComponent(encoded);}catch{return;}
  const {r,perfil,state}=current();if(!r||r.pagada||id===perfil.id||!state.perfiles.some(p=>p.id===id)||!r.conflictos.some(y=>y.key===key))return;
  const x=begin();x.state.asignaciones[key]=id;void save(x);},
 concepto(e){e.preventDefault();const {r,perfil}=current();if(!r||r.pagada)return;
  const d=new FormData(e.target),fecha=d.get('fecha'),tipo=d.get('tipo'),monto=valueMoney(d.get('monto')),nota=text(d.get('nota'),160);
  if(!r.dias.some(y=>y.fecha===fecha)||!Object.hasOwn(CONCEPTOS,tipo)||!monto)return alerta('Revisa el concepto, la fecha y el monto.');
  const x=begin();semEdit(x,r,perfil).conceptos.push({id:crypto.randomUUID(),fecha,tipo,monto,nota});x.form=e.target;void save(x);},
 alternarReparto(key){
  const {r,perfil}=current();if(!r||r.pagada||saving)return;
  const quitar=r.dias.some(d=>d.entregas.some(i=>i.key===key&&!i.liquidada));
  if(!quitar&&!r.excluidas?.some(i=>i.key===key))return;
  const x=begin(),s=semEdit(x,r,perfil),keys=new Set(s.repartosExcluidos||[]);
  if(quitar)keys.add(key);else keys.delete(key);
  s.repartosExcluidos=[...keys];void save(x);
 },
 prepararEnvio(rango){
  if(saving)return false;
  const {perfil,r:semana,state}=current(),r=rango?verRango():semana;
  if(!r||!perfil)return false;
  const mensaje=mensajeCompartible(r,rango);
  view.historialAbierto=true;
  if(historial(state).some(e=>e.perfilId===perfil.id&&e.mensaje===mensaje&&!e.enviadoEn)){
   setTimeout(refrescar,0);return true;
  }
  const x=begin();x.preparado=true;
  x.state.enviosWhatsApp=[...historial(x.state),{id:crypto.randomUUID(),perfilId:perfil.id,desde:r.desde,hasta:r.hasta,mensaje,preparadoEn:new Date().toISOString()}];
  void save(x);return true;
 },
 marcarEnviado(id){
  const {perfil}=current();if(!perfil||saving)return;
  const x=begin(),e=historial(x.state).find(e=>e.id===id&&e.perfilId===perfil.id&&!e.enviadoEn);
  if(!e)return;
  view.historialAbierto=true;
  e.enviadoEn=new Date().toISOString();x.envio=e;void save(x);
 },
 quitar(id){const {r,perfil}=current();if(!r||r.pagada||!r.conceptos.some(c=>c.id===id&&!c.liquidado)||!root.confirm('¿Quitar este concepto de la liquidación?'))return;
  const x=begin(),s=semEdit(x,r,perfil);s.conceptos=s.conceptos.filter(y=>y.id!==id);void save(x);},
 pagar(e){e.preventDefault();const {r,perfil,hoy}=current();if(!r||r.pagada||saving||hoy<=r.hasta||r.saldo<0||(r.conflictos.length||r.cajaAlertas?.length)||ctx.sincronizado?.()!==true)return;
  const d=new FormData(e.target),fecha=d.get('fechaPago');if(!fechaISO(fecha)||fecha<=r.hasta||fecha>hoy)return alerta('Elige la fecha real del pago, después del cierre semanal.');
  const pregunta=r.parciales.length?(r.saldo===0?'¿Cerrar la semana sin registrar otro pago?':'¿Registrar el saldo de '+money(r.saldo)+' y cerrar la semana?'):'¿Registrar como pagada la liquidación por '+money(r.saldo)+'?';
  if(!root.confirm(pregunta+' No se realiza un pago ni se modifica la caja.'+(r.sinAsignar.length?' Hay '+r.sinAsignar.length+' entregas sin asignar que no se incluyen.':'')))return;
  const x=begin(),s=semEdit(x,r,perfil);
  x.pago=weekKey(perfil.id,r.desde);s.pagada={fecha,montoFinal:r.saldo,referencia:text(d.get('referencia'),100),resumen:{...r,sinAsignar:[],conflictos:[]}};x.form=e.target;return save(x);},
 imprimir(){const {r}=current();if(!r)return;
  const w=root.open('','_blank');if(!w)return alerta('Permite abrir la vista de impresión para guardar el PDF.');
  w.opener=null;
  w.document.write('<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Concepto delivery</title><style>body{font:16px system-ui;margin:32px}@media print{button{display:none}}</style></head><body><h1>'+esc(mensajeCompartible(r))+'</h1><button type="button" onclick="print()">Imprimir o guardar como PDF</button></body></html>');w.document.close();}

};
root.ukiLiquidacionRepartidor=api;
})(typeof window!=='undefined'?window:globalThis);
