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
function atribucion(p,state,key){
 const manual=state.asignaciones?.[key];if(manual&&state.perfiles.some(x=>x.id===manual))return manual;
 const nombre=norm(p.operacionCocinaDeliveryV1?.repartidor);
 if(!nombre)return '';
 const matched=state.perfiles.filter(x=>norm(x.nombre)===nombre);
 return matched.length===1?matched[0].id:'';
}
function calcular({sucursal,pedidos,state,perfil,fecha,hoy,folio=p=>String(p.codigoCarta||p.id)}){
 const w=week(fecha);
 if(!w||!perfil)return null;
 const clave=weekKey(perfil.id,w.desde), s=state.semanas?.[clave]||{};
 if(s.pagada?.resumen)return {...s.pagada.resumen,pagada:{fecha:s.pagada.fecha,referencia:s.pagada.referencia}};
 const ocupados=new Set(Object.entries(state.semanas||{}).filter(([k,c])=>k!==clave&&c.pagada?.resumen).flatMap(([,c])=>c.pagada.resumen.dias.flatMap(d=>d.entregas.map(p=>p.key))));
 const dias=w.dias.map((d,i)=>{
  const descanso=s.descanso??perfil.descanso;
  const estado=s.dias?.[d]||((i+1)%7===descanso?'descanso':'trabajo');
  return {fecha:d,estado,base:estado==='trabajo'&&d<=hoy?(s.base??perfil.base):0,entregas:[]};
 });
 const sinAsignar=[],conflictos=[],seen=new Set();
 for(const p of pedidos||[]){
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
 const conceptos=Array.isArray(s.conceptos)?s.conceptos:[];
 const porConcepto=Object.fromEntries(Object.keys(CONCEPTOS).map(k=>[k,conceptos.filter(c=>c.tipo===k).reduce((a,c)=>a+c.monto,0)]));
 const base=dias.reduce((a,x)=>a+x.base,0), entregas=dias.flatMap(x=>x.entregas), envio=entregas.reduce((a,x)=>a+x.monto,0);
 const bruto=base+envio+porConcepto.interlocal+porConcepto.bono+porConcepto.otro-porConcepto.ajuste;
 const neto=bruto-porConcepto.adelanto;
 return {sucursal,nombre:perfil.nombre,...w,dias,conceptos,sinAsignar,conflictos,porConcepto,base,envio,bruto,neto,
  rendicion:porConcepto.recibido-porConcepto.rendido,nEntregas:entregas.length,
  nDias:dias.filter(x=>x.estado==='trabajo'&&x.fecha<=hoy).length};
}
function resumenCompartible(r){
 const items=[['Días trabajados',r.nDias],['Entregas',r.nEntregas],['Base',money(r.base)],['Pago por entregas',money(r.envio)]];
 for(const k of ['interlocal','bono','otro','ajuste','adelanto'])if(r.porConcepto[k])items.push([CONCEPTOS[k],(['ajuste','adelanto'].includes(k)?'− ':'')+money(r.porConcepto[k])]);
 return {nombre:r.nombre,periodo:r.desde+' al '+r.hasta,items,total:money(r.neto),pago:r.pagada?.fecha||''};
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
 }
 return total;
}
function mensajeCompartible(r,rango=false){
 const v=resumenCompartible(r);
 return [`*${rango?'Resumen por fechas':'Liquidación semanal'}*`,v.nombre,v.periodo,...v.items.map(([k,x])=>k+' · '+x),
  ...(rango?['*Total del período · '+v.total+'*','Ya liquidado en el período · '+money(r.yaLiquidado),'Consulta informativa. El pago se registra por semana.']:['*'+(v.pago?'Total pagado':'Saldo a pagar')+' · '+v.total+'*',...(v.pago?['Pagado el '+v.pago]:[])])].join('\n');
}
if(typeof module==='object'&&module.exports){module.exports={validMoney,fechaLocal,week,calcular,resumenCompartible,calcularRango,mensajeCompartible,empty};return;}
let ctx=null,view={sucursal:'',open:false,perfil:'',fecha:'',alert:''},saving=false;
const checked=(a,b)=>a===b?' selected':'';
const attr=s=>esc(s);
const action=(label,js)=>'<button type="button" class="sm" onclick="ukiLiquidacionRepartidor.'+js+'">'+label+'</button>';
const row=(label,val)=>'<div class="row"><span>'+esc(label)+'</span><b>'+esc(val)+'</b></div>';
function current(){
 const S=ctx.get(),state=S.liquidacionRepartidorV1||empty(),hoy=fechaLocal();
 const perfil=state.perfiles.find(p=>p.id===view.perfil)||state.perfiles[0];
 return {S,state,hoy,perfil,r:calcular({sucursal:S.suc,pedidos:S.pedidos,state,hoy,perfil,fecha:view.fecha||hoy,folio:ctx.folio})};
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
  if(x.pago){
   const okNube=await Promise.resolve().then(()=>ctx?.confirmar?.(x.S.suc,x.pago,JSON.stringify(x.state.semanas[x.pago].pagada))).catch(()=>false);
   if(ctx?.get()===x.S)alerta(okNube?'Liquidación pagada y respaldada. La caja no cambió.':'Pago registrado en este equipo, aún sin confirmar en la nube. No vuelvas a pagar.');
  }else if(ctx?.get()===x.S)alerta('Cambios guardados en este equipo. La caja no cambió.');
 }catch{
  if(ctx?.get()===x.S&&x.S.liquidacionRepartidorV1===x.state)x.S.liquidacionRepartidorV1=x.prev;
  if(ctx?.get()===x.S)alerta('No se pudo guardar la liquidación. No se registró ningún pago.');
 }finally{saving=false;}
}
function semEdit(x,r,p){
 const id=weekKey(p.id,r.desde);
 return x.state.semanas[id]??={base:p.base,descanso:p.descanso,dias:{},conceptos:[]};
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
 let out='<section class="card"><h2>Liquidación semanal del repartidor</h2><p class="muted">Corte lunes a domingo · Pago martes o miércoles. Registrar aquí no realiza transferencias ni registra un gasto en caja.</p>'+
 (view.alert?'<p role="status">'+esc(view.alert)+'</p>':'')+action('Cerrar vista','cerrar()')+cfg;
 if(!r)return out+'<p>Agrega el repartidor, su base diaria y su descanso para empezar.</p></section>';
 out+='<label>Repartidor</label><select onchange="ukiLiquidacionRepartidor.seleccionar(this.value)">'+state.perfiles.map(p=>'<option value="'+attr(p.id)+'"'+checked(p.id,perfil.id)+'>'+esc(p.nombre)+'</option>').join('')+'</select>'+
 '<label>Elegir una fecha de la semana</label><input type="date" value="'+attr(view.fecha||hoy)+'" onchange="ukiLiquidacionRepartidor.semana(this.value)">'+
 '<h3>'+esc(r.desde)+' — '+esc(r.hasta)+'</h3>'+
 (pay?'<p>Pagada el '+esc(pay.fecha)+(pay.referencia?' · Comprobante '+esc(pay.referencia):'')+'.</p>':'<p class="muted">Pendiente · puedes ajustar días, conceptos y asignaciones antes de registrar el pago.</p>');
 const estados={trabajo:'Trabajó',descanso:'Descanso',no_trabajo:'No trabajó'};
 const ed=state.semanas[weekKey(perfil.id,r.desde)]||{};
 if(!pay)out+='<details><summary>Editar base diaria y descanso de esta semana · '+money(ed.base??perfil.base)+'</summary><form onsubmit="ukiLiquidacionRepartidor.reglas(event)"><label>Base diaria de la semana</label><input name="base" type="number" required min="0" max="100000000" step="1" value="'+attr(ed.base??perfil.base)+'"><label>Descanso de esta semana</label><select name="descanso">'+[1,2,3,4,5,6,0].map(n=>'<option value="'+n+'"'+checked(n,ed.descanso??perfil.descanso)+'>'+DIAS[n]+'</option>').join('')+'</select><button type="submit" class="sm">Guardar solo esta semana</button></form></details>';
 if(!pay)out+='<p class="muted">Se proponen los días trabajados según el descanso configurado. Revisa ausencias o cambios antes de registrar el pago.</p>';

 out+='<div style="overflow:auto"><table style="width:100%;text-align:left"><thead><tr><th>Día</th><th>Estado</th><th>Base</th><th>Entregas</th></tr></thead><tbody>'+
 r.dias.map(d=>'<tr><th>'+esc(d.fecha)+'</th><td>'+(pay?estados[d.estado]:d.fecha>hoy?'Programado: '+estados[d.estado]:'<select aria-label="Estado del '+d.fecha+'" onchange="ukiLiquidacionRepartidor.dia(\''+d.fecha+'\',this.value)">'+values.map(k=>'<option value="'+k+'"'+checked(k,d.estado)+'>'+estados[k]+'</option>').join('')+'</select>')+'</td><td>'+money(d.base)+'</td><td>'+d.entregas.length+'</td></tr>').join('')+'</tbody></table></div>';
 const line=i=>row(i.fecha+' · '+i.folio+' · '+i.marca,validMoney(i.monto)?money(i.monto):'Monto por revisar');
 out+='<details><summary>Detalle interno de entregas · '+r.nEntregas+'</summary>'+r.dias.flatMap(d=>d.entregas).map(line).join('')+'</details>';
 if(!pay&&r.sinAsignar.length)out+='<details><summary>Pedidos entregados sin repartidor · '+r.sinAsignar.length+'</summary>'+r.sinAsignar.map(i=>line(i)+
 action('Asignar a '+esc(perfil.nombre),'asignar(\''+encodeURIComponent(i.key).replace(/'/g,'%27')+'\')')).join('')+'</details>';
 if(!pay&&r.conflictos.length)out+='<p role="status">Revisa entregas de este repartidor en días de descanso, no trabajados o con monto inválido antes de pagar.</p>'+r.conflictos.map(i=>line(i)+(state.perfiles.length>1?'<select aria-label="Reasignar entrega" onchange="ukiLiquidacionRepartidor.reasignar(\''+encodeURIComponent(i.key).replace(/'/g,'%27')+'\',this.value)"><option value="">Reasignar a otro repartidor</option>'+state.perfiles.filter(p=>p.id!==perfil.id).map(p=>'<option value="'+attr(p.id)+'">'+esc(p.nombre)+'</option>').join('')+'</select>':'')).join('');
 out+='<details><summary>Conceptos y rendición</summary>'+r.conceptos.map(c=>row(c.fecha+' · '+CONCEPTOS[c.tipo]+(c.nota?' · '+c.nota:''),money(c.monto))+
 (!pay?action('Quitar','quitar(\''+c.id+'\')'):'')).join('')+
 (!pay?'<form onsubmit="ukiLiquidacionRepartidor.concepto(event)"><label>Concepto</label><select name="tipo">'+Object.entries(CONCEPTOS).map(([k,l])=>'<option value="'+k+'">'+l+'</option>').join('')+'</select>'+
 '<label>Fecha</label><input name="fecha" required type="date" min="'+r.desde+'" max="'+r.hasta+'" value="'+(r.dias.some(d=>d.fecha===hoy)?hoy:r.hasta)+'">'+
 '<label>Monto en pesos</label><input name="monto" required type="number" min="1" max="100000000" step="1"><label>Detalle (por ejemplo, origen y destino)</label><input name="nota" maxlength="160"><button type="submit" class="sm">Agregar concepto</button></form>':'')+'</details>';
 const brief=resumenCompartible(r);
 out+=brief.items.map(([l,v])=>row(l,v)).join('')+row('Saldo a pagar',brief.total)+
 row('Rendición de efectivo separada · saldo',money(r.rendicion))+
 action('Resumen para el repartidor · Guardar como PDF','imprimir()')+share(r);
 const rango=verRango(), rangoDesde=view.rango?.desde||r.desde,rangoHasta=view.rango?.hasta||(r.hasta<hoy?r.hasta:hoy);
 out+='<details'+(rango?' open':'')+'><summary>Consultar por fechas</summary><p class="muted">Elige un período para consultar y compartir. Los pagos se registran por semana.</p><form onsubmit="ukiLiquidacionRepartidor.rango(event)"><label>Desde</label><input name="desde" aria-label="Desde" type="date" required max="'+hoy+'" value="'+attr(rangoDesde<=hoy?rangoDesde:hoy)+'"><label>Hasta</label><input name="hasta" aria-label="Hasta" type="date" required max="'+hoy+'" value="'+attr(rangoHasta)+'"><button type="submit" class="sm">Ver período</button></form>'+(rango?'<h3>'+esc(rango.desde)+' — '+esc(rango.hasta)+'</h3>'+resumenCompartible(rango).items.map(([k,x])=>row(k,x)).join('')+row('Total del período',money(rango.neto))+row('Ya liquidado en este período',money(rango.yaLiquidado))+share(rango,true):'')+'</details>';
 if(!pay&&ctx.sincronizado?.()!==true)out+='<p class="muted">Espera a que se sincronice la nube para registrar el pago.</p>';
 if(!pay)out+='<form onsubmit="ukiLiquidacionRepartidor.pagar(event)"><label>Fecha en que hiciste el pago</label><input name="fechaPago" type="date" min="'+fechaMas(r.hasta,1)+'" max="'+hoy+'" value="'+hoy+'" required><label>Referencia del comprobante (opcional)</label><input name="referencia" maxlength="100"><button type="submit" class="sm"'+(hoy<=r.hasta||r.neto<0||r.conflictos.length||ctx.sincronizado?.()!==true?' disabled':'')+'>Marcar como pagada</button></form>';
 return out+'</section>';
}
function share(r,rango=false){return '<a class="sm" href="https://wa.me/?text='+attr(encodeURIComponent(mensajeCompartible(r,rango)))+'" target="_blank" rel="noopener noreferrer">Compartir resumen'+(rango?' del período':'')+' por WhatsApp</a>';}
function verRango(){const {S,state,hoy,perfil}=current();return view.rango&&perfil?calcularRango({sucursal:S.suc,pedidos:S.pedidos,state,perfil,hoy,folio:ctx.folio},view.rango.desde,view.rango.hasta):null;}
const api={html,reset(){ctx=null;view={sucursal:'',open:false,perfil:'',fecha:'',alert:''};},abrir(){view.open=true;refrescar();},cerrar(){view.open=false;refrescar();},seleccionar(id){view.perfil=id;view.alert='';refrescar();},
 semana(f){if(fechaISO(f)){view.fecha=f;view.alert='';refrescar();}},
 rango(e){e.preventDefault();const d=new FormData(e.target),desde=d.get('desde'),hasta=d.get('hasta'),{hoy}=current();if(!fechaISO(desde)||!fechaISO(hasta)||desde>hasta||hasta>hoy||hasta>fechaMas(desde,365))return alerta('Elige fechas en orden, hasta hoy, para un período de máximo un año.');view.rango={desde,hasta};view.alert='';refrescar();},
 editarPerfil(f){const p=current().state.perfiles.find(p=>p.id===f.elements.id.value);f.elements.nombre.value=p?.nombre||'';f.elements.base.value=p?.base??'';f.elements.descanso.value=p?.descanso??1;},
 perfil(e){e.preventDefault();const d=new FormData(e.target),nombre=text(d.get('nombre'),80),base=valueMoney(d.get('base')),descanso=Number(d.get('descanso')),id=String(d.get('id')||'');const x=begin();
  if(!nombre||base===null||!Number.isInteger(descanso)||descanso<0||descanso>6||x.state.perfiles.some(p=>p.id!==id&&norm(p.nombre)===norm(nombre)))return alerta('Revisa nombre, base y descanso. Cada repartidor debe tener un nombre distinto.');
  const a=x.state.perfiles.find(p=>p.id===id);
  if(a&&norm(a.nombre)!==norm(nombre))return alerta('Conserva el nombre de las asignaciones ya registradas. Para otro repartidor, crea un perfil nuevo.');
  const p={id:a?.id||crypto.randomUUID(),nombre,base,descanso};
  if(a)Object.assign(a,p);else x.state.perfiles.push(p);
  view.perfil=p.id;void save(x);
 },
 reglas(e){e.preventDefault();const {r,perfil}=current();if(!r||r.pagada)return;
  const d=new FormData(e.target),base=valueMoney(d.get('base')),descanso=Number(d.get('descanso'));
  if(base===null||!Number.isInteger(descanso)||descanso<0||descanso>6)return alerta('Revisa la base y el día de descanso.');
  const x=begin(), s=semEdit(x,r,perfil);s.base=base;s.descanso=descanso;void save(x);},
 dia(d,k){const {perfil,r,hoy}=current();if(!r||r.pagada||!r.dias.some(y=>y.fecha===d)||d>hoy||!values.includes(k))return;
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
  const x=begin();semEdit(x,r,perfil).conceptos.push({id:crypto.randomUUID(),fecha,tipo,monto,nota});void save(x);},
 quitar(id){const {r,perfil}=current();if(!r||r.pagada||!r.conceptos.some(c=>c.id===id)||!root.confirm('¿Quitar este concepto de la liquidación?'))return;
  const x=begin(),s=semEdit(x,r,perfil);s.conceptos=s.conceptos.filter(y=>y.id!==id);void save(x);},
 pagar(e){e.preventDefault();const {r,perfil,hoy}=current();if(!r||r.pagada||hoy<=r.hasta||r.neto<0||r.conflictos.length||ctx.sincronizado?.()!==true)return;
  const d=new FormData(e.target),fecha=d.get('fechaPago');if(!fechaISO(fecha)||fecha<=r.hasta||fecha>hoy)return alerta('Elige la fecha real del pago, después del cierre semanal.');
  if(!root.confirm('¿Registrar como pagada la liquidación por '+money(r.neto)+'? No se realiza un pago ni se modifica la caja.'+(r.sinAsignar.length?' Hay '+r.sinAsignar.length+' entregas sin asignar que no se incluyen.':'')))return;
  const x=begin(),s=semEdit(x,r,perfil);
  x.pago=weekKey(perfil.id,r.desde);s.pagada={fecha,referencia:text(d.get('referencia'),100),resumen:{...r,sinAsignar:[],conflictos:[]}};void save(x);},
 imprimir(){const {r}=current();if(!r)return;
  const v=resumenCompartible(r),w=root.open('','_blank');if(!w)return alerta('Permite abrir la vista de impresión para guardar el PDF.');
  w.opener=null;
  w.document.write('<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Resumen semanal del repartidor</title><style>body{font:16px system-ui;margin:32px;max-width:600px}table{width:100%;border-collapse:collapse}th,td{padding:8px;text-align:left;border-bottom:1px solid #ddd}@media print{button{display:none}}</style></head><body><h1>Resumen semanal del repartidor</h1><p>'+esc(v.nombre)+' · '+esc(v.periodo)+'</p><table>'+
   v.items.map(([l,m])=>'<tr><th scope="row">'+esc(l)+'</th><td>'+esc(m)+'</td></tr>').join('')+'</table><h2>Saldo a pagar '+esc(v.total)+'</h2>'+
   (v.pago?'<p>Pagado el '+esc(v.pago)+'</p>':'')+'<button type="button" onclick="print()">Imprimir o guardar como PDF</button></body></html>');w.document.close();}
};
root.ukiLiquidacionRepartidor=api;
})(typeof window!=='undefined'?window:globalThis);
