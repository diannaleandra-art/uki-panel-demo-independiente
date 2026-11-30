'use strict';

const roles=['pedidos','caja','recepcion','inventario'];
const bad=(message,status=400)=>Object.assign(Error(message),{status});
const empty=()=>Object.fromEntries(roles.map(key=>[key,'']));
function readNames(input){
 if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).length!==roles.length||
    roles.some(key=>typeof input[key]!=='string'||input[key].length>80||/[\p{Cc}\p{Cf}]/u.test(input[key])))
  throw bad('Revisa los nombres de los responsables. Cada nombre puede tener hasta 80 caracteres.');
 return Object.fromEntries(roles.map(key=>[key,input[key].trim().replace(/ +/g,' ')]));
}
async function manage(sql,user,body,write){
 const site=String(body.sucursal_id||'');
 if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(site))
  throw bad('Selecciona un local válido.');
 if(write&&(!Number.isSafeInteger(body.version)||body.version<0||body.version>2147483646))
  throw bad('Vuelve a consultar el local antes de guardar.');
 const names=write?readNames(body.responsables):null;
 const active=await sql.query('SELECT id FROM public.fin_sucursales WHERE id=$1::uuid AND activo=true',[site]);
 if(!active.length)throw bad('El local ya no está disponible.',404);
 const fields='sucursal_id,version,responsables,actualizado_en';
 if(!write){
  const rows=await sql.query('SELECT '+fields+' FROM public.fin_responsables_local_v1 WHERE sucursal_id=$1::uuid',[site]);
  return rows[0]||{sucursal_id:site,version:0,responsables:empty(),actualizado_en:null};
 }
 const values=[site,JSON.stringify(names),user];
 const rows=body.version===0
  ?await sql.query('INSERT INTO public.fin_responsables_local_v1(sucursal_id,responsables,actualizado_por) VALUES($1::uuid,$2::jsonb,$3) ON CONFLICT(sucursal_id) DO NOTHING RETURNING '+fields,values)
  :await sql.query('UPDATE public.fin_responsables_local_v1 SET responsables=$2::jsonb,actualizado_por=$3,version=version+1,actualizado_en=now() WHERE sucursal_id=$1::uuid AND version=$4 RETURNING '+fields,[...values,body.version]);
 if(!rows.length)throw bad('Otra persona actualizó este local. Pulsa Recargar responsables antes de volver a guardar.',409);
 return rows[0];
}

module.exports={manage};
