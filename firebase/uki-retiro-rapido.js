/* Retiro de mostrador. Calcula sólo opciones identificadas; el pedido se guarda en el flujo habitual. */
(function(root){
'use strict';
const norm=s=>String(s??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim().replace(/\s+/g,' ');
const fija=[
 {id:'24',nombre:'24 piezas de retiro',precio:6000,piezasUnidad:24,rollsUnidad:2,opciones:['Pollo','Kanicama']},
 {id:'pizza',nombre:'Pizza de retiro',precio:6500,opciones:['Vegetariana','Napolitana']},
 {id:'gohan',nombre:'Gohan clásico de retiro',precio:6000,opciones:['Arroz, pollo, palta, cebollín y queso']}
];
const rol='(?:\\s+roll(?:s|es)?)?';
const num={un:1,uno:1,una:1,dos:2,tres:3,cuatro:4,cinco:5,seis:6};
const pBasic=['pollo','kanicama','berenjena crispy','cerdo','camaron','carne','salmon','pulpo'];
const wBasic=['tempura','panko','ciboulette','sesamo','merken','pepino','mixta','nori','queso','palta','queso mani','queso ciboulette','queso sesamo','queso panko','jamon serrano','palta queso','salmon ahumado','salmon palta'];
const monthly={
 'sesenta-ahorro':[3,5],'sesenta-edenred':[4,4],'ciento-ocho-mes':[3,8],
 'romo-72-clasicas':[0,5],'romo-24-junaeb':[0,1]
};
const pos=(v,max=1000000)=>Number.isSafeInteger(v)&&v>=1&&v<=max;
const retiro24={sku:'retiro:24',kind:'classic',nombre:'24 piezas · Retiro local',precio:6000,piezas:24,rolls:2,pagos:['efectivo','transferencia'],fijo:true};
function candidates(q,catalog){
 const s=norm(q);
 const pieces=s.match(/^(?:promo(?:cion)?\s+(?:del mes\s+)?)?(\d{2,3})\s*(?:piezas?|pcs?)(?:\s+(.*))?$/);
 if(pieces){
  const tail=pieces[2]||'', regular=/\bclasic[oa]s?\b/.test(tail),premium=/\bpremium\b/.test(tail);
  const mes=/\b(?:del mes|edenred|junaeb|korokes?)\b/.test(tail)||/^promo(?:cion)? del mes /.test(s);
  const match=catalog.filter(p=>p.piezas===Number(pieces[1])&&
   (premium?p.kind==='premium':regular?p.kind==='classic':mes?p.kind==='monthly':true)&&
   (!/\bedenred\b/.test(tail)||p.pagos.includes('edenred'))&&(!/\bjunaeb\b/.test(tail)||p.pagos.includes('junaeb')));
  const kor=tail.match(/(\d+)\s+korokes?/);
  if(Number(pieces[1])===24&&!regular&&!premium&&!mes)return [retiro24,...match];
  return kor?match.filter(p=>benefits(p,false).kor===Number(kor[1])):match;
 }
 const localPizza=s.match(/^pizza (?:de )?(vegetariana|napolitana)(?: de retiro| retiro local| promo)?$/);
 if(localPizza)return [{sku:'retiro:pizza-'+localPizza[1],kind:'pizza',nombre:'Pizza '+localPizza[1]+' · Retiro local',precio:6500,pagos:['efectivo','transferencia'],fijo:true}];
 if(/^gohan clasico(?: de retiro| retiro local| promo)?$/.test(s))return [{sku:'retiro:gohan',kind:'dish',nombre:fija[2].nombre,precio:6000,pagos:['efectivo','transferencia'],fijo:true,detalle:fija[2].opciones[0]}];
 const isPizza=s.startsWith('pizza ');
 const key=s.replace(/^pizza /,'');
 const exact=catalog.filter(p=>norm(p.nombre)===s||(isPizza&&p.kind==='pizza'&&norm(p.nombre).replace(/^pizza /,'')===key));
 return exact.length?exact:catalog.filter(p=>s.length>=3&&norm(p.nombre).includes(s));
}
function armado(raw){
 const t=norm(raw).replace(/^[-•–]+\s*/,'').replace(/[,/]+/g,' ').replace(/\bpanco\b/g,'panko').replace(/\s+/g,' ');
 const numbered=t.match(/^(?:roll\s+\d+\s*[:.)-]?\s*|(?:(\d{1,2})\s*(?:x|×)?\s+)?roll(?:s|es)?\s+(?:de |con )?)/);
 const multiple=!numbered&&t.match(/^(\d{1,2})\s*(?:x|×)\s*/);
 const start=t.slice(numbered?.[0].length||multiple?.[0].length||0);
 const n=Number(numbered?.[1]||multiple?.[1]||1);
 const prot=pBasic.find(x=>start===x||start.startsWith(x+' '));
 if(!prot||!pos(n,20))return null;
 let rest=start.slice(prot.length).trim().replace(/^con /,'');
 const flags=[];
 rest=rest.replace(/\bsin (queso(?: crema)?|nori|vegetal)\b/g,(_,x)=>{flags.push('sin '+x);return '';}).trim().replace(/\s+/g,' ');
 const wraps=[...wBasic].sort((a,b)=>b.length-a.length);
 // En una nota de cocina «palta env queso» distingue vegetal de envoltura.
 const explicita=rest.match(/(?:^|\s)(?:env\.?|envuelt[oa]s?|envoltura)\s+(?:(?:en|de)\s+)?(.+)$/);
 const wrap=explicita?explicita[1].replace(/^queso crema(?=\s|$)/,'queso'):
  wraps.find(x=>rest.endsWith(' '+x)||rest===x);
 const vegetables=explicita?rest.slice(0,explicita.index).trim():wrap?rest.slice(0,-wrap.length).trim():rest;
 // «pollo palta» normalmente es vegetal, no envoltura. Si no se indicó
 // envoltura no se traduce automáticamente a un ingrediente pagado.
 if(!numbered&&!rest&&!flags.length)return null;
 if(!numbered&&!wrap&&!flags.length)return null;
 const asVegetable=!explicita&&wrap==='palta'&&!vegetables;
 const veg=asVegetable?'palta':vegetables;
 return {n,prot,wrap:asVegetable?'':wrap||'',veg,flags};
}
function parse(note,catalog){
 const all=String(note||'').split(/\n+/).map(x=>x.trim()).filter(Boolean).slice(0,30).map(raw=>{
  const [head,...rest]=raw.split(/[,;]+/);
  const fixed=norm(head).match(/^(24 piezas)(?: de sushi| promo|(?: de)? retiro(?: local)?)?(?: (?:de )?(pollo|kanicama|carne))?$/);
  if(fixed)return {raw,q:fixed[1],det:rest.map(x=>x.trim()).filter(Boolean).join(', '),cant:1,options:candidates(fixed[1],catalog),rollLines:[],proteina:fixed[2]||''};
  const qty=head.match(/^(\d{1,2})\s*[x×]\s*(.+)$/i)||head.match(/^(\d{1,2})\s+(?=(?:pizza|gohan|handroll)\b)(.+)$/i);
  let q=(qty?qty[2]:head).trim(),det=rest.map(s=>s.trim()).filter(Boolean).join(', ');
  const onSame=q.match(/^((?:promo(?:ción)?\s+)?\d{2,3}\s+piezas?(?:\s+(?:promo(?: del mes)?|cl[aá]sicas?|premium))?)\s+(?=(?:\d+|un[oa]?|dos|tres)\s+(?:roll|con|extra|sin)\b)(.+)$/i);
  if(onSame){q=onSame[1];det=[onSame[2],det].filter(Boolean).join(', ');}
  const bare=norm(q).match(/^((?:promo(?:cion)? (?:del mes )?)?\d{2,3} piezas?)(?: (.*))?$/);
  if(bare?.[2]&&!/^(?:(?:promo(?: del mes)?|del mes|clasicos?|clasicas?|premium|edenred|junaeb|\+? ?\d+ (?:korokes?|salsas?))(?: |$| \+ ))+$/u.test(bare[2])){
   const first=bare[2].match(/^(promo(?: del mes)?|del mes|clasicos?|clasicas?|premium|edenred|junaeb) (.+)$/);
   det=[first?first[2]:bare[2],det].filter(Boolean).join(', ');
   q=bare[1]+(first?' '+first[1]:'');
  }
  return {raw,q,det,cant:qty?Number(qty[1]):1,options:candidates(q,catalog),rollLines:[]};
 });
 const out=[];
 for(const r of all){
  const prev=out.at(-1);
  const a=prev?.options.some(p=>p.rolls&&['classic','premium','monthly'].includes(p.kind))?armado(r.raw):null;
  if(a){prev.rollLines.push({raw:r.raw,...a});continue;}
  if(prev?.options.some(p=>p.rolls)&&/^extra(?: de)? (?:carne|cerdo|camar[oó]n|salm[oó]n|queso)$/i.test(r.raw)){
   prev.det=[prev.det,'1 '+r.raw].filter(Boolean).join(', ');continue;
  }
  out.push(r);
 }
 return out;
}
function quota(p,romo){
 if(p.kind==='premium')return {wrap:3,proteins:0,extra:{}};
 if(p.kind!=='classic')return {wrap:0,proteins:0,extra:{}};
 const n=p.piezas;
 if(!romo){const k=n>=60?2:n>=36?1:0;return {wrap:k,proteins:k,extra:{}};}
 return {wrap:n>=84?1:0,proteins:0,extra:n>=84?{cerdo:1,carne:1,camaron:1}:n>=60?{cerdo:1,carne:1}:n>=36?{cerdo:1}:{}};
}
function benefits(p,romo){
 const config=p.config||{},title=norm(p.nombre),standard=monthly[p.sku?.split(':')[1]];
 const k=quota(p,romo);
 const out={kor:0,sauces:0,info:[]};
 if(p.kind==='monthly'){
  out.kor=Number(config.korokes??standard?.[0]??title.match(/(\d+)\s+korokes?/)?.[1]??0);
  out.sauces=Number(config.sauceCount??standard?.[1]??title.match(/(\d+)\s+salsas?/)?.[1]??0);
 }else if(p.rolls>0&&['premium','classic'].includes(p.kind)){
  out.kor=!p.fijo&&!romo&&p.kind==='classic'&&p.piezas===24?2:0;
  out.sauces=p.kind==='premium'?p.rolls:Math.max(1,p.rolls-1);
 }
 if(out.kor)out.info.push(out.kor+' koroke(s)');
 if(out.sauces)out.info.push(out.sauces+' salsa(s)');
 if(p.kind==='premium')out.info.push('Proteína base incluida según carta');
 if(k.proteins)out.info.push('Hasta '+k.proteins+' proteínas de beneficio (cerdo, camarón o carne)');
 if(Object.keys(k.extra).length)out.info.push(Object.keys(k.extra).map(x=>'1 '+x+' adicional').join(', '));
 if(k.wrap)out.info.push('Hasta '+Math.min(p.rolls||k.wrap,k.wrap)+' envoltura(s) de beneficio'+(romo&&p.kind==='classic'?' (queso o palta)':''));
 return out;
}
function ingredient(k,category,name,romo,ctx,isExtra){
 const pi=pBasic.indexOf(name),wi=wBasic.indexOf(name);
 const proteins=romo?[0,0,0,0,800,1000,1500,2000]:[0,0,0,500,600,1000,1800,2000];
 const wraps=romo?[0,0,0,0,0,0,0,0,1000,1000,1500,null,null,2000,2000,2500,3000,3000]:[0,0,0,0,0,0,0,0,1000,1000,1300,1300,1300,1500,2000,2000,3000,2500];
 const group=category==='proteina'?(k==='monthly'&&isExtra?'proteinasExtra':'proteinas'):'envolturas';
 const match=romo?ctx?.[k]?.[group]?.find(x=>norm(x.name)===name):ctx?.find(x=>x.category===category&&x.surfaces?.includes(k)&&norm(x.name)===name);
 if(match)return {value:match.available===true?Number(romo?match.price:match.surcharge):null,custom:true};
 let value=category==='proteina'?proteins[pi]:wraps[wi];
 if(k==='premium'&&category==='proteina')value=pi>=0&&pi!==2?0:null;
 if(k==='premium'&&category==='envoltura'&&name==='pepino')value=null;
 if(k==='monthly'&&category==='proteina'&&pi===2)value=null;
 return {value:value??null,custom:false};
}
function detalleRolls(row){
 return [row.proteina&&!row.rollLines.length?'Proteína: '+row.proteina:'',...row.rollLines.map((a,i)=>(a.n===1?'Roll '+(1+row.rollLines.slice(0,i).reduce((n,x)=>n+x.n,0)):a.n+' rolls')+' · '+a.raw),row.det].filter(Boolean).join('\n');
}
function nombreSalsas(romo,ctx){
 const m=new Map([['soya','Soya'],['teriyaki','Teriyaki']]);
 if(romo)for(const s of ctx?.sauces?.salsas||[]){
  if(typeof s.name!=='string'||s.name.length>70)continue;
  if(s.available===true)m.set(norm(s.name),s.name);else m.delete(norm(s.name));
 }
 return [...m.values()];
}
function quoteRow(p,row,romo,ctx){
 if(!row.rollLines.length&&!row.proteina)return quote(p,row.det,romo,ctx);
 if(!row.rollLines.length)return quote(p,[p.rolls+' con '+row.proteina,row.det].filter(Boolean).join(', '),romo,ctx);
 const info=benefits(p,romo);
 if(row.rollLines.reduce((n,a)=>n+a.n,0)>p.rolls)return {total:null,info,invalid:true,ask:'Hay más rolls que los que trae esta promo. Corrige las cantidades.'};
 let clave=[];
 for(const a of row.rollLines){
  clave.push(a.n+' con '+a.prot);
  if(a.wrap)clave.push(a.n+' envoltura '+a.wrap);
  if(a.veg){
   const allowed=['palta','cebollin','ciboulette','pepino','pimenton','tomate','choclo','cilantro','zanahoria','champiñon','champinon','pina','mani'];
   const names=a.veg.split(/\s+y\s+|\s*\+\s*/);
   const hasPrice=names.some(x=>romo?ctx?.[p.kind]?.vegetales?.some(y=>norm(y.name)===x&&(!y.available||y.price>0)):ctx?.some(y=>y.category==='vegetal'&&y.surfaces?.includes(p.kind)&&norm(y.name)===x&&(!y.available||y.surcharge>0)));
   if(hasPrice||names.some(x=>!allowed.includes(x)))return {total:null,info,ask:'Revisa el vegetal o adicional anotado en «'+a.raw+'» y confirma el precio.'};
  }
 }
 return quote(p,[...clave,row.det].filter(Boolean).join(', '),romo,ctx);
}
function quote(p,det,romo=false,ctx=null){
 const info=benefits(p,romo), base=p.precio;
 if(!String(det||'').trim())return {total:base,info};
 if(!['premium','classic','monthly'].includes(p.kind)||!p.rolls)
  return {total:null,info,ask:'Confirma el precio de este producto con sus indicaciones.'};
 if(ctx===null)return {total:null,info,ask:'No se pudo verificar el catálogo de ingredientes. Confirma el precio antes de agregar.'};
 if(p.kind==='monthly'&&(p.custom||!monthly[p.sku?.split(':')[1]]))
  return {total:null,info,ask:'Esta promo tiene condiciones propias. Confirma su armado y su precio.'};
 let sum=base, countBase=0, countWrap=0, countExtra=0;
 const cargos=new Map();
 const limits=quota(p,romo), freeWrapBase=['queso','palta','queso panko','queso mani'];
 const ask=(s)=>({total:null,info,ask:s});
 for(const raw of String(det).split(/[,;]+/).filter(x=>x.trim())){
  const s=norm(raw).replace(/^y\s+/,'').replace(/[.]+$/,'');
  const m=s.match(new RegExp('^(?:(\\d+|uno?|una|dos|tres|cuatro|cinco|seis)'+rol+'\\s+)?(.+)$'));
  const n=m[1]?(Number(m[1])||num[m[1]]):null;
  const spec=m[2].replace(/^con\s+/,'');
  if(/^(?:sin queso(?: crema)?|sin nori|sin vegetal|bien cocido|salsa aparte)$/.test(spec))continue;
  const w=spec.match(/^(?:env\.?|envuelt[oa]s?(?: en)?|envoltura(?: de)?)\s+(.+)$/);
  const e=spec.match(/^extra\s+(?:de\s+)?(.+)$/);
  const name=(w||e)?.[1]||spec;
  if(e?.[1]==='queso'||(!w&&!e&&name==='queso'))
   return ask('¿El queso es una envoltura o un agregado aparte? Escribe «1 envoltura queso» o confirma el precio del agregado.');
  if(!n||!pos(n,p.rolls))return ask('Indica cuántos rolls llevan «'+name+'» o confirma el precio acordado.');
  if(e&&p.kind==='premium')return ask('En premium la proteína base está incluida. Si es una segunda proteína, confirma el precio.');
  if(e&&!romo&&p.kind==='classic'&&!p.fijo)return ask('Distingue la proteína base de una segunda proteína en el mismo roll y confirma su precio.');
  if(w){countWrap+=n;if(countWrap>p.rolls)return ask('Hay más envolturas que rolls. Revisa la cantidad.');}
  else if(e){countExtra+=n;if(countExtra>p.rolls)return ask('Hay más proteínas adicionales que rolls. Revisa la cantidad.');}
  else{countBase+=n;if(countBase>p.rolls)return ask('Hay más proteínas anotadas que rolls. Revisa la cantidad.');}
  const ing=p.fijo&&name==='carne'&&!w?{value:1000,custom:true}:ingredient(p.kind,w?'envoltura':'proteina',name,romo,ctx,!!e);
  if(!Number.isSafeInteger(ing.value)||ing.value<0)return ask('«'+name+'» no tiene un precio confirmado en esta configuración. Revísalo antes de agregar.');
  if(romo&&e&&p.kind==='classic'&&!p.fijo&&ing.value>0&&n>(limits.extra[name]||0))
   return ask('Parte de «'+name+'» queda fuera del beneficio. Confirma la proteína base de esos rolls o el precio acordado.');
  if(romo&&e&&p.kind==='classic'&&name==='cerdo'&&n>(limits.extra.cerdo||0))
   return ask('El cerdo adicional fuera del beneficio requiere confirmar precio.');
  for(let i=0;i<n;i++){
   const freeW=w&&!(ing.custom&&!romo&&ing.value>0)&&(p.kind==='premium'?[...freeWrapBase,'palta queso'].includes(name):romo?['queso','palta'].includes(name):freeWrapBase.includes(name))&&limits.wrap>0;
   const freeP=!w&&!e&&!romo&&!(ing.custom&&ing.value>0)&&['cerdo','camaron','carne'].includes(name)&&limits.proteins>0;
   const freeE=e&&romo&&(limits.extra[name]||0)>0;
   if(freeW)limits.wrap--;
   if(freeP)limits.proteins--;
   if(freeE)limits.extra[name]--;
   if(!freeW&&!freeP&&!freeE&&ing.value){
    sum+=ing.value;
    const label=name[0].toUpperCase()+name.slice(1);
    cargos.set(label,(cargos.get(label)||0)+ing.value);
   }
  }
 }
 return {total:sum,info,cargos:[...cargos]};
}
function salsasNota(raw,sabores,catalog){
 const extra=catalog.filter(p=>p.kind==='extra'), known=new Map(sabores.map(s=>[norm(s),s]));
 for(const p of extra){
  const nombre=p.nombre.replace(/\s+adicional(?:es)?$/i,'').replace(/^salsa(?: de)? /i,'');
  if(!known.has(norm(nombre)))known.set(norm(nombre),nombre);
 }
 let t=norm(raw).replace(/^[-•]\s*/,'');
 const explicita=/\b(?:extras?|adicional(?:es)?)\b/.test(t);
 const incluida=/\bincluid[oa]s?\b/.test(t);
 if(explicita&&incluida)return null;
 t=t.replace(/\b(?:extras?|adicional(?:es)?|salsas?|incluid[oa]s?)\b/g,' ').replace(/[:]/g,' ')
    .replace(/\s+/g,' ').trim().replace(/^de /,'');
 const m=t.match(/^(?:(\d{1,2}|un|una|dos|tres|cuatro|cinco|seis)\s*(?:x|×)?\s*(?:de\s+)?)?(.+?)(?:\s*[x×]\s*(\d{1,2}))?$/);
 if(!m||!known.has(m[2])||(m[1]&&m[3]))return null;
 const name=known.get(m[2]),cantidad=Number(m[1]||m[3]||1)||num[m[1]];
 if(!pos(cantidad,50))return null;
 const product=extra.find(p=>norm(p.nombre).replace(/\s+adicional(?:es)?$/,'').replace(/^salsa(?: de)? /,'')===m[2]);
 return {name,cantidad,extra:explicita||(!incluida&&!sabores.includes(name)),incluida,product};
}
function salsasEnLinea(raw,sabores,catalog){
 const direct=salsasNota(raw,sabores,catalog);
 if(direct)return [direct];
 const grupo=norm(raw).match(/^salsas?\s+(extras?|adicional(?:es)?|incluid[oa]s?)\s*:\s*(.+)$/);
 const partes=(grupo?grupo[2]:raw).split(/\s+y\s+|\s+[+·]\s+/i);
 if(partes.length===1)return null;
 const salsas=partes.map(p=>salsasNota(grupo?p+' '+grupo[1]:p,sabores,catalog));
 return salsas.every(Boolean)?salsas:null;
}
function distribuirSalsas(solicitadas,cupo,base={},pendiente=false){
 const seleccionadas=new Map(Object.entries(base).map(([name,n])=>[name,Number(n)]).filter(([,n])=>Number.isSafeInteger(n)&&n>0));
 const cobradas=new Map(),errores=[];
 let libre=Math.max(0,cupo-[...seleccionadas.values()].reduce((a,b)=>a+b,0));
 // Si falta confirmar una promoción, aún no sabemos cuántas salsas incluye.
 // No convertir en extras las salsas ordinarias antes de resolver el armado.
 const porResolver=pendiente&&solicitadas.some(a=>!a.extra);
 for(const a of [...solicitadas.filter(s=>s.incluida),...solicitadas.filter(s=>!s.incluida)]){
  if(!a.extra&&pendiente)continue;
  const incl=a.extra?0:Math.min(libre,a.cantidad);
  if(a.incluida&&incl<a.cantidad){
   errores.push('La cantidad de '+a.name+' marcada como incluida supera el cupo. Revisa la nota.');
   continue;
  }
  if(incl){seleccionadas.set(a.name,(seleccionadas.get(a.name)||0)+incl);libre-=incl;}
  const n=a.cantidad-incl;
  if(!n)continue;
  if(!a.product){errores.push('No hay precio de salsa adicional para '+a.name+'. Revisa la nota.');continue;}
  const item=cobradas.get(a.product.sku)||{nombre:a.product.nombre,cant:0,precio:a.product.precio,det:'',skuCarta:a.product.sku,rrNotaItem:true};
  item.cant+=n;cobradas.set(a.product.sku,item);
 }
 return {seleccionadas,cobradas,errores,libre,porResolver};
}
function minutes(value){
 if(value===''||value==null)return null;
 const n=Number(value);
 return Number.isInteger(n)&&n>=30&&n<=1440?n:NaN;
}
const sucZone=()=> 'America/Santiago';
const formatter=(s,day)=>new Intl.DateTimeFormat('es-CL',{timeZone:sucZone(s),hour:'2-digit',minute:'2-digit',hourCycle:'h23',...(day?{day:'2-digit',month:'2-digit',year:'numeric'}:{})});
function timestamp(p){
 const actual=Number(p.registradoEn);
 if(Number.isFinite(actual)&&actual>0)return actual;
 if(Number.isSafeInteger(p.id)&&p.id>1e12&&p.id<1e14)return p.id;
 const raw=String(p.fechaISO||'');
 if(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2})?$/.test(raw))return Date.parse(raw);
 const wall=Date.parse(raw+'Z'),f=new Intl.DateTimeFormat('sv-SE',{timeZone:sucZone(),year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
 let guess=wall;
 for(let i=0;i<3;i++)guess+=wall-Date.parse(f.format(guess).replace(' ','T')+'Z');
 return guess;
}
function eta(p){
 const t=timestamp(p),name=String(p.cliente||'').trim().replace(/\s+/g,' '),n=minutes(p.cocinaMinutos);
 const changed=Number(p.cocinaTiempoActualizadoEn);
 const verb=p.modalidad==='Delivery'?'Entrega estimada':p.modalidad==='Consumo en local'?'Lista estimada':'Retiro estimado';
 if(!Number.isFinite(t))return {name,ingreso:'Hora no registrada',estimada:'Sin estimación'};
 const full=formatter(p.suc,true),clock=formatter(p.suc,false), a=t+(n||30)*60000,b=t+(n||60)*60000;
 const fecha=new Intl.DateTimeFormat('es-CL',{timeZone:sucZone(p.suc),dateStyle:'short'});
 const f=v=>(fecha.format(v)===fecha.format(t)?clock:full).format(v);
 return {name,ingreso:full.format(t),estimada:verb+' '+(n?f(a)+' ('+n+' min)':f(a)+'–'+f(b)+' (30–60 min)'),changed:Number.isFinite(changed)&&changed>0?full.format(changed):''};
}
function adjust(items,target){
 const valid=items.filter(x=>x.nombre),units=valid.reduce((n,x)=>n+x.cant,0),sum=valid.reduce((n,x)=>n+x.cant*x.precio,0);
 if(!pos(target,50000000)||!units||target<units||valid.some(x=>!pos(x.cant,100)||!pos(x.precio)))return null;
 if(sum===target)return items;
 let left=target-units,weight=sum-units,remain=units;
 const result=[];
 for(const x of valid)for(let i=0;i<x.cant;i++){
  const w=x.precio-1,n=remain===1?left:weight?Math.floor(left*w/weight):Math.floor(left/remain);
  left-=n;weight-=w;remain--;
  if(!pos(1+n))return null;
  const prev=result.at(-1);
  const row={...x,cant:1,precio:1+n};
  if(prev&&prev.cant<100&&Object.keys(row).every(k=>k==='cant'||prev[k]===row[k]))prev.cant++;
  else result.push(row);
 }
 return result.length<=50?result:null;
}
root.UkiRetiroRapido=Object.freeze({norm,fija,parse,candidates,benefits,quote,quoteRow,detalleRolls,nombreSalsas,salsasNota,salsasEnLinea,distribuirSalsas,minutes,eta,adjust});
})(globalThis);
