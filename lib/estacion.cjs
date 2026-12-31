const groups={products:'Productos',extras:'Extras',salsa:'Salsas',relleno:'Rellenos',topping:'Toppings'};
const picks=['salsa','relleno','topping'];

const money=n=>'$'+Number(n).toLocaleString('es-CL');
const valid=(d)=>{for(const k of Object.keys(groups)){
 const names=new Set();for(const row of d[k]){
 let s=row.name.trim().toLowerCase();
 if(!s||names.has(s)||/[<>*]/.test(s))throw Error('Revisa los nombres en '+groups[k]+'. No pueden quedar vacíos o repetidos.');
 names.add(s);
 if('price' in row&&(!Number.isSafeInteger(row.price)||row.price<1||row.price>1000000||!row.group.trim()))throw Error('Revisa el precio y el grupo de '+row.name);
 }
 if(picks.includes(k)&&d.products.some(p=>p.active&&p.mode==='build')&&!d[k].some(o=>o.active))throw Error('Deja al menos una opción activa en '+groups[k]);
}return true};

function price(d,id,choice={},extra={}){
 const p=d.products.find(x=>x.id===id&&x.active);if(!p)throw Error('Producto no disponible');
 let value=p.price,parts=[];
 if(p.mode==='build')for(const k of picks){const option=d[k].find(o=>o.active&&o.id===choice[k]);if(!option)throw Error('Elige '+k);parts.push(k.charAt(0).toUpperCase()+k.slice(1)+': '+option.name)}
 if(Object.keys(extra).some(key=>!d.extras.some(e=>e.id===key)))throw Error('Extra no válido');
 for(const x of d.extras){const n=extra[x.id]??0;if(!n&&n===0)continue;
 if(!x.active||p.mode==='simple'||!Number.isInteger(n)||n<1||n>10)throw Error('Elige de 0 a 10 unidades por extra');
 value+=n*x.price;parts.push(n+' × '+x.name)}
 return {name:p.name,price:value,note:parts.join(' · ')}
}

function check(d){
 if(!Number.isSafeInteger(d.revision)||d.revision<1||Buffer.byteLength(JSON.stringify(d))>3000000)throw Error('Revisa el tamaño del catálogo');
 for(const k of Object.keys(groups)){
 const ids=new Set();
 if(!Array.isArray(d[k])||d[k].length>200)throw Error('Lista inválida');
 for(const x of d[k]){
 if(!/^[a-z0-9_-]{1,60}$/i.test(x.id)||ids.has(x.id)||typeof x.active!=='boolean'||typeof x.name!=='string'||x.name.length<2||x.name.length>70)throw Error('Datos inválidos');
 ids.add(x.id);
 for(const v of [x.name,x.description??'',x.group??''])if(typeof v!=='string'||v.length>400||/[<>\r\n*]/.test(v))throw Error('Texto inválido');
 if(!picks.includes(k)&&(!Number.isSafeInteger(x.price)||!x.group))throw Error('Falta precio o grupo');
 if(k==='products'&&!['simple','extra','build'].includes(x.mode))throw Error('Personalización inválida');
 if(x.image&&(!/^data:image\/(png|jpeg|webp);base64,[a-zA-Z0-9+/=]+$/.test(x.image)||x.image.length>246000))throw Error('Foto inválida');
 }}
 valid(d);return d
}
function rows(items,branch,d){
 const result=[],seen=new Set();
 for(const i of items){
 if(!i.sweet&&!String(i.productId).startsWith('estacion-'))continue;
 const s=i.sweet;
 if(branch!=='arica'||!d||!s||s.rev!==d.revision||i.kind!=='dish'||!/^estacion-[a-f0-9-]{36}$/.test(i.productId)||seen.has(i.productId)||!Number.isInteger(i.qty)||i.qty<1||i.qty>20)throw Error('Actualiza Estación Dulce');
 seen.add(i.productId);
 const q=price(d,s.id,s.choices,s.extras);
 if(q.note!==i.note||q.note.length>200||q.price>1000000)throw Error('Revisa los extras');
 result.push({sku:'dish:'+i.productId,kind:'dish',group:'entradas',group_key:'entradas',custom:true,name:q.name,description:'',price:q.price,visible:true,available:true});
 }return result
}
async function read(sql){
 const [row]=await sql.query("SELECT catalog FROM public.uki_estacion_v1 WHERE branch='arica'",[]);
 return check(row.catalog)
}
async function save(sql,d){
 check(d);const next={...d,revision:d.revision+1};
 const r=await sql.query("UPDATE public.uki_estacion_v1 SET catalog=$1::jsonb WHERE branch='arica' AND (catalog->>'revision')::int=$2 RETURNING branch",[JSON.stringify(next),d.revision]);
 if(!r.length)throw Error('La carta cambió. Recarga antes de guardar.');
 return next
}
function verifyKitchen(message,items){
 const kitchen=message.split('*COCINA*\n')[1]?.split('\n*ENTREGA*')[0];
 if(!kitchen)throw Error('Falta el detalle de cocina');
 const lines=kitchen.split('\n'), expected=items.filter(i=>i.sweet);
 const marked=lines.filter(line=>/^\*− \d+ × Estación Dulce · /.test(line));
 if(!expected.length||marked.length!==expected.length)throw Error('Revisa los postres');
 let index=-1;
 for(const i of expected){
  const line='*− '+i.qty+' × Estación Dulce · '+i.mesaLabel+' · $'+i.mesaPrecio+' c/u*';
  index=lines.indexOf(line,index+1);
  if(index<0||(i.note?lines[index+1]!=='Nota: '+i.note:lines[index+1]?.startsWith('Nota: ')))throw Error('Detalle de postre distinto');
 }
}
module.exports={check,rows,read,save,price,verifyKitchen};
