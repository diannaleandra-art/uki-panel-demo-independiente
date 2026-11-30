const fields={
 pedidos:'ownerTeamPedidos',caja:'ownerTeamCaja',
 recepcion:'ownerTeamRecepcion',inventario:'ownerTeamInventario'
};
export function crearVistaEquipo({$,api,getSession,option=(label,value)=>new Option(label,value)}){
 let generation=0,version=null;
 const picker=$('ownerTeamSite'),form=$('ownerTeamForm'),button=$('ownerTeamSave'),status=$('ownerTeamStatus');
 const reload=$('ownerTeamReload'),panel=$('ownerTeamPanel'),unavailable=$('ownerTeamUnavailable');
 const set=(msg)=>{status.textContent=msg;};
 function reset(){
  ++generation;version=null;form.hidden=true;button.disabled=true;reload.hidden=true;
  for(const id of Object.values(fields))$(id).value='';
 }
 async function load(){
  reset();
  const site=picker.value,session=getSession(),n=generation;
  if(!site||!session){set('Selecciona el local para ver y asignar responsables.');return;}
  set('Cargando responsables…');
  const current=()=>generation===n&&site===picker.value&&session===getSession();
  try{
   const r=await api('responsables_local',{sucursal_id:site});
   if(!current())return;
   if(r.sucursal_id!==site||!Number.isSafeInteger(r.version)||!r.responsables)
    throw Error('No se pudieron verificar los responsables del local.');
   version=r.version;
   for(const [key,id] of Object.entries(fields))$(id).value=r.responsables[key]||'';
   form.hidden=false;button.disabled=false;
   set(version?'Responsables de este local.':'Aún no se han asignado responsables en este local.');
  }catch(e){if(current()){set(e.message||'No se pudieron consultar los responsables.');reload.hidden=false;}}
 }
 async function open(sites){
  clear();
  const session=getSession(),n=generation;
  if(!session)return;
  const current=()=>generation===n&&session===getSession();
  let enabled=false;
  try{enabled=(await api('responsables_disponibilidad'))?.habilitado===true;}catch{}
  if(!current())return;
  unavailable.hidden=enabled;
  if(!enabled)return;
  panel.hidden=false;
  picker.replaceChildren(option('Seleccionar local',''),...sites.map(s=>option(s.nombre,s.id)));
  picker.value='';
  void load();
 }
 function clear(){reset();picker.value='';panel.hidden=true;unavailable.hidden=true;set('Selecciona el local para ver y asignar responsables.');}
 picker.onchange=load;reload.onclick=load;
 form.onsubmit=async e=>{
  e.preventDefault();
  const site=picker.value,session=getSession(),currentVersion=version,n=generation;
  if(!site||!session||currentVersion===null||button.disabled)return;
  button.disabled=true;
  const responsables=Object.fromEntries(Object.entries(fields).map(([key,id])=>[key,$(id).value.trim()]));
  const current=()=>generation===n&&site===picker.value&&session===getSession();
  try{
   const r=await api('guardar_responsables_local',{sucursal_id:site,version:currentVersion,responsables});
   if(!current())return;
   if(r.sucursal_id!==site||!Number.isSafeInteger(r.version)||r.version<=currentVersion)
    throw Error('No se confirmó el guardado. Selecciona el local de nuevo para comprobarlo.');
   version=r.version;reload.hidden=true;set('Responsables guardados.');
  }catch(e){if(current()){set(e.message||'No se pudieron guardar los responsables.');reload.hidden=false;}}
  finally{if(current())button.disabled=false;}
 };
 return {open,clear};
}
