// Disconnected from Uki's balance. Source: paid orders from Romo's own cash ledger.
const padre='romo_operacion_v1/serena';
const normalizar=valor=>{
 const n=String(valor||'').replace(/\D/g,'');
 if(/^09\d{8}$/.test(n))return '56'+n.slice(1);
 if(/^9\d{8}$/.test(n))return '56'+n;
 return /^569\d{8}$/.test(n)||(/^\+/.test(String(valor).trim())&&/^[1-9]\d{9,14}$/.test(n))?n:'';
};
export function claveTelefonoTimbreRomo(valor){return normalizar(valor)||null;}
function variantes(raw,n){
 const lista=new Set([String(raw).trim(),n,'+'+n]);
 if(/^569\d{8}$/.test(n)){
  const m=n.slice(2),a=m.slice(1,5),b=m.slice(5);
  for(const x of [m,'0'+m,'9 '+a+' '+b,'9'+a+'-'+b,'9-'+a+'-'+b,
   '+56 '+m,'56 '+m,'+56 9 '+a+' '+b,'56 9 '+a+' '+b,'+56 9'+a+' '+b,
   '+56-9-'+a+'-'+b,'+56 (9) '+a+' '+b,'569 '+a+' '+b])lista.add(x);
 }
 return [...lista];
}
function vigente(venta,dia){
 if(!Number.isSafeInteger(venta)||venta<1||venta>dia)return false;
 const d=new Date(venta);
 d.setUTCMonth(d.getUTCMonth()+3);
 return d.getTime()>dia;
}
export async function contarTimbresPedidoRomo(tx,pedido,dia){
 const n=normalizar(pedido.telefono);
 if(!n||pedido.cancelado||pedido.timbre||pedido.detalleCobro?.externo?.productos>0)return null;
 const select={fields:['id','marca','local','telefono','cobrado','cancelado','cobrarMs','detalleCobro','timbre'].map(fieldPath=>({fieldPath}))};
 const leer=(fieldPath,op,value)=>tx.query(padre,{from:[{collectionId:'pedidos'}],
  select,where:{fieldFilter:{field:{fieldPath},op,value}},limit:501});
 const [canon,legado]=await Promise.all([
  leer('telefonoTimbres','EQUAL',{stringValue:n}),
  leer('telefono','IN',{arrayValue:{values:variantes(pedido.telefono,n).map(stringValue=>({stringValue}))}})
 ]);
 const vigentes=new Map();
 for(const p of [...canon,...legado]){
  if(typeof p.id!=='string'||p.marca!=='romo'||p.local!=='serena'||normalizar(p.telefono)!==n||
     p.cobrado!==true||p.cancelado===true||p.detalleCobro?.externo?.productos>0&&!p.timbre||!vigente(p.cobrarMs,dia))continue;
  vigentes.set(p.id,true);
 }
 const proyectados=vigentes.size+(pedido.cobrado===true?0:1);
 // Never give a smaller balance if a history query was truncated.
 if((canon.length>500||legado.length>500)&&proyectados<10)return null;
 if(pedido.cobrado===true&&!vigentes.has(pedido.id))return null;
 return Math.min(10,proyectados);
}
