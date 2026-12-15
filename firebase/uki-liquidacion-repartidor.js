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
const moneySigned=n=>(n<0?'− ':'+ ')+money(Math.abs(n));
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
 const vistos=new Set(),recibos=new Set(),items=[],alertas=[],porDia=Object.create(null);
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
  const cierre={ref,base:n(c.base),monto,nombre:c.repartidorNombre||'',orden:Number(c.fechaMs)||0};
  (porDia[dia]??=[]).push(cierre);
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
    monto:n(d.envio),repartidor:d.repartidor||p?.operacionCocinaDeliveryV1?.repartidor||'',cierreNombre:cierre.nombre});
  }
  if(monto>sumado)items.push({key:'cierre:'+ref,fecha:dia,folio:'Monto de Caja sin detalle individual',marca:'Caja',monto:monto-sumado,cierreNombre:cierre.nombre,agrupado:true});
 }
 return {total,items,alertas,porDia};
}
function idPorNombre(state,nombre){
 const n=norm(nombre),matches=n?state.perfiles.filter(p=>norm(p.nombre)===n):[];
 return matches.length===1?matches[0].id:'';
}
function responsableCaja(state,habitual){
 return state.perfiles.find(p=>p.id===state.responsableCierres)?.id||idPorNombre(state,habitual)||state.perfiles[0]?.id||'';
}
const montoEntregas=d=>d.entregas.reduce((a,i)=>a+i.monto,0);
const huellaRepartos=d=>JSON.stringify(d.entregas.filter(i=>!i.esAjuste).map(i=>[i.key,i.monto]).sort((a,b)=>a[0].localeCompare(b[0])));
const totalDia=(d,conceptos)=>d.base+montoEntregas(d)+(conceptos||[]).filter(c=>c.fecha===d.fecha&&conceptoDePago(c)).reduce((a,c)=>a+signoConcepto(c),0);
function calcular({sucursal,pedidos,cierres,state,perfil,fecha,hoy,repartidorHabitual,folio=p=>String(p.codigoCarta||p.id)}){
 const w=week(fecha);
 if(!w||!perfil)return null;
 const clave=weekKey(perfil.id,w.desde), s=state.semanas?.[clave]||{};
 const caja=Array.isArray(cierres)?fuenteCaja(cierres,sucursal,w,pedidos,folio):null;
 const responsable=responsableCaja(state,repartidorHabitual);
 const montoCajaDia=d=>(caja?.porDia[d]||[]).reduce((n,c)=>n+c.monto,0);
 const vistaCaja=caja?{totalCaja:caja.total,cajaAlertas:caja.alertas,responsableCierres:responsable}:{};
 const definitivo=pagoFinal(s);
 const asignado=({repartidor,cierreNombre,key})=>atribucion({operacionCocinaDeliveryV1:{repartidor}},state,key)||idPorNombre(state,cierreNombre)||responsable;
 if(definitivo?.resumen){
  const pagados=new Set(definitivo.resumen.dias.flatMap(d=>d.entregas.map(i=>i.key)));
  return {...definitivo.resumen,...vistaCaja,
   dias:definitivo.resumen.dias.map(d=>caja?{...d,totalCaja:montoCajaDia(d.fecha),tieneCierre:!!caja.porDia[d.fecha]?.length,
    detalleCaja:caja.items.filter(i=>i.fecha===d.fecha).map(i=>({...i,perfilId:pagados.has(i.key)?perfil.id:asignado(i),yaPagada:pagados.has(i.key)}))}:d),
   pagada:{fecha:definitivo.fecha,referencia:definitivo.referencia}};
 }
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
  const cierresDia=caja?.porDia[d]||[];
  const cierresPerfil=cierresDia.filter(c=>(idPorNombre(state,c.nombre)||responsable)===perfil.id);
  const estado=yaPagada?.estado||s.dias?.[d]||((i+1)%7===descanso?'descanso':caja&&!cierresPerfil.length?'no_trabajo':'trabajo');
  const baseIndividual=s.basesPorDia?.[d];
  const baseCierre=cierresPerfil.filter(c=>c.base!=null).sort((a,b)=>a.orden-b.orden).at(-1)?.base;
  const aplicaBase=estado==='trabajo'&&d<=hoy;
  const basePersonalizada=yaPagada?.basePersonalizada??(aplicaBase&&validMoney(baseIndividual));
  return {fecha:d,estado,base:yaPagada?.base??(aplicaBase?(basePersonalizada?baseIndividual:((s.baseManualSemana?s.base:baseCierre)??s.base??perfil.base)):0),basePersonalizada,baseLiquidada:!!yaPagada,
   ...(caja?{totalCaja:montoCajaDia(d),tieneCierre:cierresDia.length>0,baseCierre}:{}),entregas:pagadasPorDia.get(d)||[]};
 });
 const sinAsignar=[],conflictos=[],excluidas=[],seen=new Set();
 const exclusiones=new Set(Array.isArray(s.repartosExcluidos)?s.repartosExcluidos:[]);
 if(caja){
  const fechasConPagosPrevios=new Set();
  for(const v of Object.values(state.semanas||{})){
   const registros=[pagoFinal(v),...pagosParciales(v)].filter(Boolean);
   for(const pago of registros)for(const d of pago.resumen?.dias||pago.dias||[]){
    if(d.entregas?.some(i=>!i.esAjuste&&!i.agrupado))fechasConPagosPrevios.add(d.fecha);
   }
  }
  const porLiquidar=new Map();
  for(const {repartidor,cierreNombre,...item} of caja.items){
   const id=asignado({repartidor,cierreNombre,key:item.key});
   (porLiquidar.get(item.fecha)||porLiquidar.set(item.fecha,[]).get(item.fecha)).push({...item,perfilId:id,yaPagada:ocupados.has(item.key)});
   if(ocupados.has(item.key))continue;
   if(!id){sinAsignar.push(item);continue;}
   if(id!==perfil.id)continue;
   if(exclusiones.has(item.key)){excluidas.push(item);continue;}
   if(item.fecha>hoy||(item.agrupado&&fechasConPagosPrevios.has(item.fecha))){conflictos.push(item);continue;}
   dias[w.dias.indexOf(item.fecha)].entregas.push(item);
  }
  for(const d of dias){
   d.detalleCaja=porLiquidar.get(d.fecha)||[];
   const ajuste=s.deliveryDiaTotales?.[d.fecha], actual=montoEntregas(d);
   const key='ajuste-delivery:'+perfil.id+':'+d.fecha;
   if(validMoney(ajuste?.monto)&&d.tieneCierre&&d.fecha<=hoy&&!ocupados.has(key)&&!d.entregas.some(i=>i.liquidada)){
    if(ajuste.huella===huellaRepartos(d)&&ajuste.monto!==actual){
     d.entregas.push({key,fecha:d.fecha,folio:'Ajuste de la liquidación',marca:'Ajuste',monto:ajuste.monto-actual,esAjuste:true});
    }else if(ajuste.huella!==huellaRepartos(d))d.ajusteDesactualizado=true;
   }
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
  rendicion:porConcepto.recibido-porConcepto.rendido,nEntregas:entregas.filter(i=>!i.esAjuste).length,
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
 const total={desde,hasta,nombre:input.perfil.nombre,dias:[],conceptos:[],nDias:0,nEntregas:0,base:0,envio:0,neto:0,yaLiquidado:0,porConcepto:Object.fromEntries(Object.keys(CONCEPTOS).map(k=>[k,0]))};
 for(let f=week(desde).desde;f<=hasta;f=fechaMas(f,7)){
  const r=calcular({...input,fecha:f}),incluye=d=>d>=desde&&d<=hasta;
  const ds=r.dias.filter(d=>incluye(d.fecha)), cs=r.conceptos.filter(c=>incluye(c.fecha));
  const base=ds.reduce((n,d)=>n+d.base,0), env=ds.flatMap(d=>d.entregas), envio=env.reduce((n,p)=>n+p.monto,0);
  let neto=base+envio;
  for(const c of cs){if(c.tipo==='recibido'||c.tipo==='rendido')continue;total.porConcepto[c.tipo]+=c.monto;neto+=['ajuste','adelanto'].includes(c.tipo)?-c.monto:c.monto;}
  if(Array.isArray(input.cierres))total.totalCaja=(total.totalCaja||0)+ds.reduce((n,d)=>n+(d.totalCaja||0),0);
  total.dias.push(...ds);total.conceptos.push(...cs);total.nDias+=ds.filter(d=>d.estado==='trabajo').length;total.nEntregas+=env.filter(i=>!i.esAjuste).length;total.base+=base;total.envio+=envio;total.neto+=neto;
  if(r.pagada)total.yaLiquidado+=neto;
  else total.yaLiquidado+=montoParcial(ds.map(d=>({...d,base:d.baseLiquidada?d.base:0,entregas:d.entregas.filter(p=>p.liquidada)})),cs.filter(c=>c.liquidado&&conceptoDePago(c)));
 }
 return total;
}
function mensajeCompartible(r,rango=false){
 const f=x=>fechaISO(x)?x.split('-').reverse().join('/'):'';
 return r.desde===r.hasta?'Delivery '+f(r.desde):'Delivery '+(rango?'del ':'semana ')+f(r.desde)+' al '+f(r.hasta);
}
const formatosResumen={simple:'Liquidación sencilla',diario:'Liquidación detallada por día'};
function resumenPago(r){
 const pagado=r.pagada?r.neto:(r.yaLiquidado??r.totalParcial??0);
 const saldo=r.pagada?0:(r.saldo??(r.neto-pagado));
 return {pagado,saldo,liquidado:!!r.pagada||((r.yaLiquidado??0)!==0&&saldo===0)};
}
function lineasResumen(r,formato='simple',alcance='seleccion',hoy=fechaLocal()){
 const {pagado,saldo,liquidado}=resumenPago(r);
 const f=x=>fechaISO(x)?x.split('-').reverse().join('/'):'';
 const periodo=r.desde===r.hasta?f(r.desde):f(r.desde)+' al '+f(r.hasta);
 const nombre=text(r.nombre,80).replace(/\s+/g,' ');
 const fechaLiquidacion=f(r.pagada?.fecha)||f(hoy);
 const adelanto=Math.max(0,Number(r.porConcepto?.adelanto)||0);
 const conceptosNetos=r.neto-r.base-r.envio+adelanto;
 const lineas=['Liquidación de repartidor',
  'Nombre · '+nombre,
  (alcance==='semana'?'Semana · ':r.desde===r.hasta?'Fecha · ':'Período · ')+periodo,
  'Fecha de liquidación · '+fechaLiquidacion,
  '',
  'Base · '+money(r.base),
  'Concepto: repartos · '+money(r.envio)];
 if(conceptosNetos)lineas.push('Otros conceptos · '+moneySigned(conceptosNetos));
 if(adelanto)lineas.push('Adelanto · '+moneySigned(-adelanto));
 lineas.push('Total liquidación · '+money(r.neto));
 if(liquidado)lineas.push('Estado · Liquidación registrada');
 else if(pagado){lineas.push('Ya registrado · '+money(pagado),'Saldo pendiente · '+money(saldo));}
 else lineas.push(saldo<0?'Estado · Saldo negativo por revisar':'Estado · Pendiente de pago');
 if(formato==='diario'){
  lineas.push('','Detalle por día');
  for(const d of r.dias||[]){
   const envio=montoEntregas(d),total=totalDia(d,r.conceptos),ajuste=total-d.base-envio;
   lineas.push(fechaDia(d.fecha)+' · Total '+money(total),
    'Base '+money(d.base)+' · Repartos '+money(envio)+(ajuste?' · Otros conceptos '+moneySigned(ajuste):''));
  }
  const conceptos=['interlocal','bono','otro','ajuste','adelanto'].flatMap(tipo=>{
   const monto=r.porConcepto?.[tipo]||0;
   return monto?[CONCEPTOS[tipo]+' incluido · '+moneySigned(signoConcepto({tipo,monto}))]:[];
  });
  if(conceptos.length)lineas.push('','Conceptos incluidos',...conceptos);
 }
 return lineas;
}
const historial=s=>Array.isArray(s?.enviosWhatsApp)?s.enviosWhatsApp:[];
if(typeof module==='object'&&module.exports){module.exports={validMoney,fechaLocal,week,calcular,resumenCompartible,calcularRango,mensajeCompartible,lineasResumen,partePendiente,empty};return;}
let ctx=null,view={sucursal:'',open:false,perfil:'',fecha:'',alert:''},saving=false;
const checked=(a,b)=>a===b?' selected':'';
const attr=s=>esc(s);
const dato=(label,metodo,key)=>'<button type="button" class="sm" data-key="'+attr(key)+'" onclick="ukiLiquidacionRepartidor.'+metodo+'(this.dataset.key)">'+label+'</button>';
const mostrarFecha=f=>fechaISO(f)?f.split('-').reverse().join('/'):'';
const action=(label,js)=>'<button type="button" class="sm" onclick="ukiLiquidacionRepartidor.'+js+'">'+label+'</button>';
const row=(label,val)=>'<div class="row"><span>'+esc(label)+'</span><b>'+esc(val)+'</b></div>';
function current(){
 const S=ctx.get(),state=S.liquidacionRepartidorV1||empty(),hoy=fechaLocal();
 const perfil=state.perfiles.find(p=>p.id===view.perfil)||state.perfiles.find(p=>p.id===responsableCaja(state,S.repartidorHabitual));
 return {S,state,hoy,perfil,r:calcular({sucursal:S.suc,pedidos:S.pedidos,cierres:S.cierres||[],repartidorHabitual:S.repartidorHabitual,state,hoy,perfil,fecha:view.fecha||hoy,folio:ctx.folio})};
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
  }else if(ctx?.get()===x.S)alerta(x.preparado?'Después de enviar en WhatsApp, vuelve y marca el envío en el historial.':(x.aviso||'Cambios guardados en este equipo. La caja no cambió.'));
 }catch{
  if(ctx?.get()===x.S&&x.S.liquidacionRepartidorV1===x.state)x.S.liquidacionRepartidorV1=x.prev;
  if(ctx?.get()===x.S)alerta(x.envio||x.preparado?'No se pudo guardar el historial de WhatsApp.':'No se pudo guardar la liquidación. No se registró ningún pago.');
 }finally{saving=false;}
}
function semEdit(x,r,p){
 const id=weekKey(p.id,r.desde);
 return x.state.semanas[id]??={base:p.base,descanso:p.descanso,dias:{},conceptos:[]};
}
function fechaDia(f){
 return DIAS[new Date(f+'T12:00:00Z').getUTCDay()]+' '+f.slice(8)+'/'+f.slice(5,7);
}
function filaDia(d,r,perfil,hoy,estados,state,ed){
 const editaBase=!r.pagada&&!d.baseLiquidada&&d.estado==='trabajo'&&d.fecha<=hoy;
 const editaDelivery=!r.pagada&&d.tieneCierre&&d.fecha<=hoy&&!d.entregas.some(i=>i.liquidada)&&(perfil.id===r.responsableCierres||d.baseCierre!=null||d.detalleCaja?.some(i=>i.perfilId===perfil.id&&!i.yaPagada));
 const editando=editaBase&&view.editaBase?.fecha===d.fecha&&view.editaBase.semana===weekKey(perfil.id,r.desde);
 const identificador='ukiEditarBase-'+d.fecha, monto=montoEntregas(d), ajuste=ed.deliveryDiaTotales?.[d.fecha];
 const conceptos=r.conceptos.filter(c=>c.fecha===d.fecha&&conceptoDePago(c));
 let out='<section class="card" data-dia-liquidacion="'+d.fecha+'"><h4>'+esc(fechaDia(d.fecha))+'</h4>'+
 row('Base del día',money(d.base))+(d.baseCierre!=null&&d.base!==d.baseCierre?row('Base que figuraba en el cierre',money(d.baseCierre)):'')+row('Importe deliverys del cierre',d.tieneCierre?money(d.totalCaja):'Sin cierre')+
 (d.tieneCierre&&monto!==d.totalCaja?row('Delivery en esta liquidación',money(monto)):'')+
 conceptos.map(c=>row(CONCEPTOS[c.tipo]+(c.nota?' · '+c.nota:''),moneySigned(signoConcepto(c)))).join('')+row('Total del día',money(totalDia(d,r.conceptos)));
 const list=d.detalleCaja||d.entregas.filter(i=>!i.esAjuste);
 const excluidas=new Set((r.excluidas||[]).map(i=>i.key));
 if(list.length)out+='<details'+(view.detalleDia===d.fecha?' open':'')+' data-detalle-dia="'+d.fecha+'" ontoggle="ukiLiquidacionRepartidor.vistaDetalleDia(this)"><summary>Ver repartos del cierre · '+list.length+'</summary>'+list.map(i=>{
  const otro=!!(i.perfilId&&i.perfilId!==perfil.id), fuera=excluidas.has(i.key), pagado=i.yaPagada||i.liquidada;
  const info=pagado?' · Ya liquidado':otro?' · '+(state.perfiles.find(p=>p.id===i.perfilId)?.nombre||'Otro repartidor'):fuera?' · Quitado':'';
  return row(i.folio+' · '+i.marca+info,money(i.monto))+
   (!r.pagada&&!pagado&&!otro&&d.fecha<=hoy&&(fuera||d.entregas.some(x=>x.key===i.key))?
    dato(fuera?'Volver a incluir':'Quitar de esta liquidación','alternarReparto',i.key):'')+
   (!r.pagada&&!pagado&&!i.agrupado&&state.perfiles.length>1&&d.fecha<=hoy?'<label>Repartidor<select data-key="'+attr(i.key)+'" onchange="ukiLiquidacionRepartidor.moverReparto(this.dataset.key,this.value)">'+
    state.perfiles.map(p=>'<option value="'+attr(p.id)+'"'+checked(p.id,i.perfilId)+'>'+esc(p.nombre)+'</option>').join('')+'</select></label>':'');
 }).join('')+'</details>';
 if(r.pagada||d.fecha>hoy)return out+'</section>';
 out+='<details'+(editando||view.editaDia===d.fecha?' open':'')+' data-edicion-dia="'+d.fecha+'" ontoggle="ukiLiquidacionRepartidor.vistaDia(this)"><summary>Modificar este día</summary>';
 if(d.baseLiquidada)out+='<p class="muted">La base de este día ya fue liquidada.</p>';
 else out+='<label>Estado del '+esc(fechaDia(d.fecha))+'<select data-dia="'+d.fecha+'" onchange="ukiLiquidacionRepartidor.dia(this.dataset.dia,this.value)">'+
  values.map(k=>'<option value="'+k+'"'+checked(k,d.estado)+'>'+estados[k]+'</option>').join('')+'</select></label>'+
  (editaBase?dato('Editar base','abrirBaseDia',d.fecha):'');
 if(editando)out+='<form id="'+identificador+'" data-dia="'+d.fecha+'" onsubmit="ukiLiquidacionRepartidor.guardarBaseDia(event,this.dataset.dia)">'+
  '<label for="ukiMontoBaseDia">Base del día (pesos)</label><input id="ukiMontoBaseDia" name="baseDia" type="number" inputmode="numeric" min="0" max="100000000" step="1" required value="'+attr(d.base)+'">'+
  '<button type="submit" class="sm">Guardar base</button> '+(d.basePersonalizada?dato('Restaurar base original','quitarBaseDia',d.fecha):'')+action('Cancelar','cerrarBaseDia()')+'</form>';
 if(editaDelivery)out+=(d.ajusteDesactualizado?'<p class="muted">Cambió la lista de repartos. Se muestra su suma actual sin el ajuste anterior.</p>':'')+'<form data-dia="'+d.fecha+'" onsubmit="ukiLiquidacionRepartidor.guardarDeliveryDia(event,this.dataset.dia)">'+
  '<label>Delivery a liquidar (pesos)<input name="monto" type="number" inputmode="numeric" min="0" max="100000000" step="1" required value="'+attr(monto)+'"></label>'+
  '<button type="submit" class="sm">Guardar importe de liquidación</button>'+
  (validMoney(ajuste?.monto)?dato('Volver a la suma de repartos incluidos','restaurarDeliveryDia',d.fecha):'')+
  '<p class="muted">Esto no cambia el importe guardado en Caja.</p></form>';
 return out+'</details></section>';
}
function diaDeliveryEditable(fecha){
 if(!ctx||saving||!fechaISO(fecha))return null;
 const {r,perfil,hoy}=current();
 const d=r?.dias.find(d=>d.fecha===fecha);
 if(!d?.tieneCierre||r.pagada||fecha>hoy||d.entregas.some(i=>i.liquidada))return null;
 if(!(perfil.id===r.responsableCierres||d.baseCierre!=null||d.detalleCaja?.some(i=>i.perfilId===perfil.id&&!i.yaPagada)))return null;
 return {r,perfil,d};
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
 '<label>Descanso fijo</label><select name="descanso">'+[1,2,3,4,5,6,0].map(n=>'<option value="'+n+'"'+checked(n,perfil?.descanso)+'>'+DIAS[n]+'</option>').join('')+'</select><button type="submit" class="sm">Guardar repartidor</button></form>'+
 (state.perfiles.length>1?'<label>Repartidor para los cierres sin nombre reconocido<select onchange="ukiLiquidacionRepartidor.fijarResponsable(this.value)">'+
 state.perfiles.map(p=>'<option value="'+attr(p.id)+'"'+checked(p.id,r?.responsableCierres)+'>'+esc(p.nombre)+'</option>').join('')+'</select></label>':'')+'</details>';
 let out='<section class="card" data-uki-liquidacion-contexto="'+attr(JSON.stringify([suc,perfil?.id||'',r?.desde||'']))+'"><h2>Liquidación semanal del repartidor</h2><p class="muted">Corte lunes a domingo · Pago martes o miércoles. Registrar aquí no realiza transferencias ni registra un gasto en caja.</p>'+
 (view.alert?'<p role="status">'+esc(view.alert)+'</p>':'')+action('Cerrar vista','cerrar()');
 if(!r)return out+cfg+'<p>Agrega el repartidor, su base diaria y su descanso para empezar.</p></section>';
 out+='<label>Repartidor</label><select onchange="ukiLiquidacionRepartidor.seleccionar(this.value)">'+state.perfiles.map(p=>'<option value="'+attr(p.id)+'"'+checked(p.id,perfil.id)+'>'+esc(p.nombre)+'</option>').join('')+'</select>'+
 '<label>Fecha</label><input type="date" value="'+attr(view.fecha||hoy)+'" onchange="ukiLiquidacionRepartidor.semana(this.value)">'+
 '<div role="group" aria-label="Ver liquidación" style="display:flex;gap:.5rem;flex-wrap:wrap">'+
 '<button type="button" class="sm" aria-pressed="'+String(view.periodo!=='dia')+'" onclick="ukiLiquidacionRepartidor.periodo(this.dataset.periodo)" data-periodo="semana">Semana</button>'+
 '<button type="button" class="sm" aria-pressed="'+String(view.periodo==='dia')+'" onclick="ukiLiquidacionRepartidor.periodo(this.dataset.periodo)" data-periodo="dia">Solo este día</button></div>'+
 '<h3>'+esc(view.periodo==='dia'?fechaDia(view.fecha||hoy):(mostrarFecha(r.desde)+' al '+mostrarFecha(r.hasta)))+'</h3>'+
 (pay?'<p>Pagada el '+esc(pay.fecha)+(pay.referencia?' · Comprobante '+esc(pay.referencia):'')+'.</p>':'<p class="muted">La base y el importe del cierre se ven por día. Los cambios de la liquidación no modifican Caja.</p>');
 const estados={trabajo:'Trabajó',descanso:'Descanso',no_trabajo:'No trabajó'};
 const ed=state.semanas[weekKey(perfil.id,r.desde)]||{};
 const diaElegido=r.dias.find(d=>d.fecha===(view.fecha||hoy));
 const soloDia=view.periodo==='dia'&&!!diaElegido;
 const diasVisibles=soloDia?[diaElegido]:r.dias;
 if(!soloDia)out+='<section class="card"><h4>Total de la semana</h4>'+
 row('Base de la semana',money(r.base))+row('Importe deliverys de los cierres',money(r.totalCaja||0))+
 (r.envio!==r.totalCaja?row('Delivery en esta liquidación',money(r.envio)):'')+
 (r.conceptos.some(conceptoDePago)?row('Subtotal antes de conceptos',money(r.base+r.envio)):'')+
 ['interlocal','bono','otro','ajuste','adelanto'].map(tipo=>{
  const monto=r.porConcepto?.[tipo]||0;
  return monto?row(CONCEPTOS[tipo],moneySigned(signoConcepto({tipo,monto}))):'';
 }).join('')+
 row('Total de la semana, con conceptos',money(r.neto))+
 (r.totalParcial?row('Saldo después de pagos parciales',money(r.saldo)):'')+'</section>';
 const rCompartir=soloDia?proyectarPeriodo({state,hoy,perfil},diaElegido.fecha,diaElegido.fecha):r;
 if(rCompartir)out+=bloqueCompartir(rCompartir,'seleccion',soloDia?'dia':'semana');
 if(r.cajaAlertas?.length)out+='<p role="status">Hay cierres que requieren revisión antes de registrar el pago.</p>'+r.cajaAlertas.map(a=>'<p>'+esc(a)+'</p>').join('');
 out+=diasVisibles.map(d=>filaDia(d,r,perfil,hoy,estados,state,ed)).join('');
 if(r.conflictos?.length)out+='<p role="status">Hay montos de cierres sin detalle que podrían estar incluidos en pagos previos. Revisa esos pagos antes de liquidar nuevamente.</p>';
 out+=cfg;
 if(!pay)out+='<details><summary>Configurar base y descanso de esta semana</summary><form onsubmit="ukiLiquidacionRepartidor.reglas(event)"><label>Base diaria de la semana</label><input name="base" type="number" required min="0" max="100000000" step="1" value="'+attr(ed.base??perfil.base)+'"><label>Descanso de esta semana</label><select name="descanso">'+[1,2,3,4,5,6,0].map(n=>'<option value="'+n+'"'+checked(n,ed.descanso??perfil.descanso)+'>'+DIAS[n]+'</option>').join('')+'</select><button type="submit" class="sm">Guardar solo esta semana</button></form></details>';
 if(!pay)out+=panelLote(r,perfil,hoy);
 out+='<details'+(view.conceptosAbiertos?' open':'')+' ontoggle="ukiLiquidacionRepartidor.vistaConceptos(this)"><summary>Conceptos y rendición</summary>'+r.conceptos.map(c=>row(mostrarFecha(c.fecha)+' · '+CONCEPTOS[c.tipo]+(c.nota?' · '+c.nota:''),conceptoDePago(c)?moneySigned(signoConcepto(c)):money(c.monto)+' · Rendición')+
 (!pay&&!c.liquidado?dato('Quitar','quitar',c.id):'')).join('')+
 (!pay?'<form onsubmit="ukiLiquidacionRepartidor.concepto(event)"><label>Concepto</label><select name="tipo" required><option value="" selected disabled>Elige cómo afecta la liquidación</option>'+
 Object.entries(CONCEPTOS).map(([k,l])=>'<option value="'+k+'">'+l+(!conceptoDePago({tipo:k})?' · no cambia el total':signoConcepto({tipo:k,monto:1})<0?' · resta':' · suma')+'</option>').join('')+'</select>'+
 '<label>Fecha a la que corresponde</label><input name="fecha" required type="date" min="'+r.desde+'" max="'+r.hasta+'" value="'+attr(view.fecha||hoy)+'">'+
 '<label>Monto en pesos</label><input name="monto" required type="number" min="1" max="100000000" step="1"><label>Detalle (por ejemplo, origen y destino)</label><input name="nota" maxlength="160"><p class="muted">Agrega aquí solo viajes extra que no estén incluidos en el cierre.</p><button type="submit" class="sm">Agregar concepto</button></form>':'')+'</details>';
 const brief=resumenCompartible(r);
 out+=(pay?row('Total pagado',brief.total):'')+
 row('Rendición de efectivo separada · saldo',money(r.rendicion))+
 historialHtml(state,perfil);
 if(r.parciales?.length)out+='<details><summary>Pagos parciales registrados · '+r.parciales.length+'</summary>'+r.parciales.map(p=>row(p.fecha+' · Días '+p.fechas.map(f=>f.slice(8)+'/'+f.slice(5,7)).join(', ')+(p.referencia?' · Comprobante '+p.referencia:''),money(p.monto))).join('')+'</details>';
 const rango=verRango(), rangoDesde=view.rango?.desde||r.desde,rangoHasta=view.rango?.hasta||(r.hasta<hoy?r.hasta:hoy);
 out+='<details'+(rango?' open':'')+'><summary>Consultar por fechas</summary><p class="muted">Elige un período para consultar y compartir. Registra los pagos en la liquidación de cada semana.</p><form onsubmit="ukiLiquidacionRepartidor.rango(event)"><label>Desde</label><input name="desde" aria-label="Desde" type="date" required max="'+hoy+'" value="'+attr(rangoDesde<=hoy?rangoDesde:hoy)+'"><label>Hasta</label><input name="hasta" aria-label="Hasta" type="date" required max="'+hoy+'" value="'+attr(rangoHasta)+'"><button type="submit" class="sm">Ver período</button></form>'+(rango?'<h3>'+esc(rango.desde)+' — '+esc(rango.hasta)+'</h3>'+resumenCompartible(rango).items.map(([k,x])=>row(k,x)).join('')+(rango.totalCaja!==undefined?row('Importe deliverys de los cierres seleccionados',money(rango.totalCaja)):'')+row('Total del período',money(rango.neto))+row('Ya liquidado en este período',money(rango.yaLiquidado))+bloqueCompartir(rango,'rango','rango'):'')+'</details>';
 if(!pay&&ctx.sincronizado?.()!==true)out+='<p class="muted">Espera a que se sincronice la nube para registrar el pago.</p>';
 if(!pay&&!soloDia)out+='<form onsubmit="ukiLiquidacionRepartidor.pagar(event)"><label>'+(r.parciales.length&&r.saldo===0?'Fecha de cierre de la liquidación':'Fecha en que hiciste el pago')+'</label><input name="fechaPago" type="date" min="'+fechaMas(r.hasta,1)+'" max="'+hoy+'" value="'+hoy+'" required><label>Referencia del comprobante (opcional)</label><input name="referencia" maxlength="100"><button type="submit" class="sm"'+(hoy<=r.hasta||r.saldo<0||(r.conflictos.length||r.cajaAlertas?.length)||ctx.sincronizado?.()!==true?' disabled':'')+'>'+(!r.parciales.length?'Marcar como pagada':r.saldo===0?'Cerrar semana sin pagar otra vez':'Registrar saldo y cerrar semana')+'</button></form>';
 return out+'</section>';
}
function share(r,origen,alcance,formato){
 const data='data-origen="'+origen+'" data-formato="'+formato+'"';
 const mensaje=lineasResumen(r,formato,alcance).join('\n'),uri=encodeURIComponent(mensaje);
 return (uri.length<=5500?'<a class="sm" style="display:inline-block;margin:.25rem .5rem .25rem 0" href="https://wa.me/?text='+attr(uri)+
 '" target="_blank" rel="noopener noreferrer" '+data+
 ' onclick="return ukiLiquidacionRepartidor.prepararEnvio(this.dataset.origen,this.dataset.formato)">Compartir por WhatsApp</a>':
 '<button type="button" class="sm" '+data+' onclick="ukiLiquidacionRepartidor.copiarResumen(this.dataset.origen,this.dataset.formato)">Copiar para WhatsApp</button>')+
 '<button type="button" class="sm" '+data+' onclick="ukiLiquidacionRepartidor.imprimirResumen(this.dataset.origen,this.dataset.formato)">Guardar como PDF</button>';
}
const lineasHtml=lineas=>'<div style="white-space:pre-wrap;overflow-wrap:anywhere;margin:.5rem 0">'+esc(lineas.join('\n'))+'</div>';
function bloqueCompartir(r,origen,alcance){
 return '<section class="card" aria-label="Compartir liquidación"><h4>Compartir liquidación</h4>'+
 Object.entries(formatosResumen).map(([formato,nombre])=>'<details><summary>'+nombre+'</summary>'+
 lineasHtml(lineasResumen(r,formato,alcance))+share(r,origen,alcance,formato)+'</details>').join('')+
 '<details><summary>Concepto para la transferencia</summary><p>'+esc(mensajeCompartible(r,alcance!=='semana'))+'</p>'+
 dato('Copiar solo el concepto','copiarConcepto',origen)+'</details></section>';
}
function historialHtml(state,perfil){
 const registros=historial(state).filter(e=>e.perfilId===perfil.id).sort((a,b)=>String(b.enviadoEn||b.preparadoEn).localeCompare(String(a.enviadoEn||a.preparadoEn)));
 return '<details'+(view.historialAbierto?' open':'')+'><summary>Historial de WhatsApp · '+registros.filter(e=>e.enviadoEn).length+' enviados</summary>'+
 '<p class="muted">Después de enviar en WhatsApp, marca el envío aquí. Este historial empieza con los nuevos envíos.</p>'+
 (registros.length?registros.map(e=>{
  const etiqueta=e.enviadoEn?'Enviado · '+mostrarFecha(fechaLocal(e.enviadoEn)):'Pendiente de confirmar';
  return '<details><summary>'+esc((formatosResumen[e.formato]||'Concepto')+' · '+etiqueta)+'</summary>'+
   lineasHtml(String(e.mensaje||'').split('\n'))+'</details>'+(!e.enviadoEn?dato('Marcar como enviado','marcarEnviado',e.id):'');
 }).join(''):'<p>Todavía no hay registros de envío.</p>')+'</details>';
}
function proyectarPeriodo({state,hoy,perfil},desde,hasta){
 const S=ctx.get();
 return perfil?calcularRango({sucursal:S.suc,pedidos:S.pedidos,cierres:S.cierres||[],repartidorHabitual:S.repartidorHabitual,state,perfil,hoy,folio:ctx.folio},desde,hasta):null;
}
function verRango(){return view.rango?proyectarPeriodo(current(),view.rango.desde,view.rango.hasta):null;}
function periodoCompartir(origen){
 if(!['rango','seleccion'].includes(origen))return null;
 const datos=current(),{r,hoy}=datos;
 if(!r)return null;
 if(origen==='rango')return {r:verRango(),alcance:'rango',...{perfil:datos.perfil,state:datos.state}};
 if(view.periodo==='dia')return {r:proyectarPeriodo(datos,view.fecha||hoy,view.fecha||hoy),alcance:'dia',perfil:datos.perfil,state:datos.state};
 return {r,alcance:'semana',perfil:datos.perfil,state:datos.state};
}
function imprimirLineas(lineas,titulo){
 const w=root.open('','_blank');if(!w)return alerta('Permite abrir la vista de impresión para guardar el PDF.');
 w.opener=null;
 w.document.write('<!doctype html><html lang="es"><head><meta charset="utf-8"><title>'+esc(titulo)+'</title><style>body{font:16px system-ui;margin:32px;color:#1e1e1e}h1{font-size:22px}p{margin:.5em 0}@media print{button{display:none}}</style></head><body><h1>'+esc(lineas[0])+'</h1>'+
 lineas.slice(1).map(x=>x?'<p>'+esc(x)+'</p>':'<div style="height:.8em"></div>').join('')+'<button type="button" onclick="print()">Imprimir o guardar como PDF</button></body></html>');w.document.close();
}
async function copiarTexto(mensaje){
 try{await root.navigator.clipboard.writeText(mensaje);return true;}
 catch{return false;}
}
const api={html,reset(){root.ukiContinuidadOperativa?.limpiar();ctx=null;view={sucursal:'',open:false,perfil:'',fecha:'',alert:''};},abrir(){view.open=true;refrescar();},cerrar(){root.ukiContinuidadOperativa?.limpiar();view.open=false;view.editaBase=null;view.lote=null;refrescar();},seleccionar(id){view.perfil=id;view.editaBase=null;view.lote=null;view.alert='';refrescar();},
 semana(f){if(fechaISO(f)){view.fecha=f;view.editaBase=null;view.editaDia=null;view.detalleDia=null;view.lote=null;view.alert='';refrescar();}},
 periodo(v){if(!['dia','semana'].includes(v))return;view.periodo=v;view.alert='';refrescar();},
 vistaDia(el){if(!el?.isConnected)return;if(el.open)view.editaDia=el.dataset.edicionDia;else if(view.editaDia===el.dataset.edicionDia)view.editaDia=null;},
 vistaDetalleDia(el){if(!el?.isConnected)return;if(el.open)view.detalleDia=el.dataset.detalleDia;else if(view.detalleDia===el.dataset.detalleDia)view.detalleDia=null;},
 guardarDeliveryDia(e,fecha){
  e.preventDefault();const m=diaDeliveryEditable(fecha);if(!m)return;
  const monto=valueMoney(new FormData(e.currentTarget||e.target).get('monto'));
  if(monto===null)return alerta('Escribe un monto de delivery válido.');
  const x=begin(),s=semEdit(x,m.r,m.perfil);
  (s.deliveryDiaTotales??={})[fecha]={monto,huella:huellaRepartos(m.d)};view.editaDia=fecha;void save(x);
 },
 restaurarDeliveryDia(fecha){
  const m=diaDeliveryEditable(fecha);if(!m)return;
  const x=begin(),s=semEdit(x,m.r,m.perfil);
  if(s.deliveryDiaTotales)delete s.deliveryDiaTotales[fecha];
  view.editaDia=fecha;void save(x);
 },
 fijarResponsable(id){
  const {state}=current();if(saving||!state.perfiles.some(p=>p.id===id))return;
  const x=begin();x.state.responsableCierres=id;
  void save(x);
 },
 moverReparto(key,id){
  const {r,state,hoy}=current();
  const item=r?.dias.flatMap(d=>d.detalleCaja||[]).find(i=>i.key===key&&!i.yaPagada&&!i.agrupado&&i.fecha<=hoy);
  if(saving||!item||r.pagada||id===item.perfilId||!state.perfiles.some(p=>p.id===id))return;
  const x=begin();x.state.asignaciones[key]=id;
  for(const perfilId of [id,item.perfilId]){
   const s=x.state.semanas[weekKey(perfilId,r.desde)];
   if(s?.deliveryDiaTotales&&!pagoFinal(s))delete s.deliveryDiaTotales[item.fecha];
  }
  view.detalleDia=item.fecha;void save(x);
 },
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
  const x=begin(), s=semEdit(x,r,perfil);s.base=base;s.baseManualSemana=true;s.descanso=descanso;x.form=e.target;void save(x);},
 dia(d,k){const {perfil,r,hoy}=current();if(!r||r.pagada||!r.dias.some(y=>y.fecha===d&&!y.baseLiquidada)||d>hoy||!values.includes(k))return;
  if(view.editaBase?.fecha===d)view.editaBase=null;
  const x=begin();semEdit(x,r,perfil).dias[d]=k;void save(x);},
 asignar(encoded){let key;try{key=decodeURIComponent(encoded);}catch{return;}
  const {r,perfil}=current();if(!r||r.pagada||!r.sinAsignar.some(y=>y.key===key))return;
  const x=begin();x.state.asignaciones[key]=perfil.id;void save(x);},
 reasignar(encoded,id){let key;try{key=decodeURIComponent(encoded);}catch{return;}
  const {r,perfil,state}=current();if(!r||r.pagada||id===perfil.id||!state.perfiles.some(p=>p.id===id)||!r.conflictos.some(y=>y.key===key))return;
  const x=begin();x.state.asignaciones[key]=id;void save(x);},
 vistaConceptos(el){if(el?.isConnected)view.conceptosAbiertos=el.open;},
 concepto(e){e.preventDefault();const {r,perfil}=current();if(!r||r.pagada||saving)return;
  const d=new FormData(e.target),fecha=d.get('fecha'),tipo=d.get('tipo'),monto=valueMoney(d.get('monto')),nota=text(d.get('nota'),160);
  if(!r.dias.some(y=>y.fecha===fecha)||!Object.hasOwn(CONCEPTOS,tipo)||!monto)return alerta('Revisa el concepto, la fecha y el monto.');
  const x=begin();semEdit(x,r,perfil).conceptos.push({id:crypto.randomUUID(),fecha,tipo,monto,nota});x.form=e.target;view.conceptosAbiertos=true;
  const efecto=signoConcepto({tipo,monto});
  x.aviso=!conceptoDePago({tipo})?'Concepto guardado en rendición. No cambia el total.':
   (efecto<0?'Descuento aplicado · ':'Concepto sumado · ')+moneySigned(efecto)+' al total de la liquidación.';
  void save(x);},
 alternarReparto(key){
  const {r,perfil}=current();if(!r||r.pagada||saving)return;
  const dia=r.dias.find(d=>d.entregas.some(i=>i.key===key&&!i.liquidada&&!i.esAjuste));
  const excluida=r.excluidas?.find(i=>i.key===key);
  if(!dia&&!excluida)return;
  const fecha=dia?.fecha||excluida.fecha;
  const x=begin(),s=semEdit(x,r,perfil),keys=new Set(s.repartosExcluidos||[]);
  if(dia)keys.add(key);else keys.delete(key);
  if(s.deliveryDiaTotales)delete s.deliveryDiaTotales[fecha];
  s.repartosExcluidos=[...keys];view.detalleDia=fecha;void save(x);
 },
 prepararEnvio(origen,formato){
  if(saving||!Object.hasOwn(formatosResumen,formato))return false;
  const p=periodoCompartir(origen);
  if(!p?.r||!p.perfil)return false;
  const {r,perfil,state,alcance}=p,mensaje=lineasResumen(r,formato,alcance).join('\n');
  view.historialAbierto=true;
  if(historial(state).some(e=>e.perfilId===perfil.id&&e.formato===formato&&e.mensaje===mensaje&&!e.enviadoEn)){
   setTimeout(refrescar,0);return true;
  }
  const x=begin();x.preparado=true;
  x.state.enviosWhatsApp=[...historial(x.state),{id:crypto.randomUUID(),perfilId:perfil.id,desde:r.desde,hasta:r.hasta,formato,mensaje,preparadoEn:new Date().toISOString()}];
  void save(x);return true;
 },
 async copiarResumen(origen,formato){
  const p=periodoCompartir(origen);
  if(!p?.r||!Object.hasOwn(formatosResumen,formato))return;
  if(await copiarTexto(lineasResumen(p.r,formato,p.alcance).join('\n'))){
   api.prepararEnvio(origen,formato);
  }else alerta('Mantén pulsado el texto del resumen y elige Copiar, o guárdalo como PDF.');
 },
 async copiarConcepto(origen){
  const p=periodoCompartir(origen);if(!p?.r)return;
  const ok=await copiarTexto(mensajeCompartible(p.r,p.alcance!=='semana'));
  if(ok){
   // No cambiamos la vista ni cerramos la previsualización al copiar.
   view.alert='Concepto copiado.';
  }else alerta('Mantén pulsado el texto del concepto para copiarlo.');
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
 imprimir(){const {r}=current();if(r)imprimirLineas([mensajeCompartible(r)],'Concepto delivery');},
 imprimirResumen(origen,formato){
  const p=periodoCompartir(origen);
  if(p?.r&&Object.hasOwn(formatosResumen,formato))imprimirLineas(lineasResumen(p.r,formato,p.alcance),formatosResumen[formato]);
 }

};
root.ukiLiquidacionRepartidor=api;
})(typeof window!=='undefined'?window:globalThis);
