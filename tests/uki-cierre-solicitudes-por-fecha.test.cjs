'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const path=require('node:path');
const panel=readFileSync(path.join(__dirname,'../firebase/uki-sushi-local.html'),'utf8');
const remotas=readFileSync(path.join(__dirname,'../firebase/uki-carta-remotas-panel.js'),'utf8');
function desde(src,inicio,fin){
 const a=src.indexOf(inicio),b=src.indexOf(fin,a+1);
 assert.ok(a>=0&&b>a,inicio);
 return src.slice(a,b);
}
const fecha=desde(panel,'function ukiFechaCalendarioChile(','function ukiFechaTimbreCalendario(');
const filtros=desde(panel,'function ukiSolicitudesLocalesCierre(','function vCierre(){');
const cierre=desde(panel,'let ukiCierreComprobandoSolicitudes=false;','function descargarTextoArchivo(');
const verificar=desde(remotas,'async function ukiCartaRemotasVerificarCierre(){','function ukiCartaRemotaFicha(');
const turno='2026-12-03';
const ayer={codigo:'ayer',recibido:'2026-12-04T01:13:08Z'};
const hoy={codigo:'hoy',recibido:'2026-12-04T03:00:00Z'};
const vieja={codigo:'más antigua',recibido:'2026-12-03T02:59:59Z'};

test('cierre de Serena conserva pendientes de su día y anteriores con hora de Chile',()=>{
 const clasificar=new Function(fecha+filtros+'return ukiClasificarSolicitudesCierre;')();
 const localesHoy={codigo:'manual hoy',recibido:Date.parse(hoy.recibido)};
 const sinFecha={codigo:'sin fecha'}, fechaMala={recibido:'fecha inválida'};
 const sinZona={recibido:'2026-12-04T13:50:00'}, cero={recibido:0};
 const pendientes=[ayer,hoy,vieja,localesHoy,sinFecha,fechaMala,sinZona,cero];
 const copia=structuredClone(pendientes);
 assert.deepEqual(clasificar(pendientes,turno,true),{
  bloquean:[ayer,vieja,sinFecha,fechaMala,sinZona,cero],posteriores:[hoy,localesHoy]
 });
 assert.deepEqual(clasificar(pendientes,'2026-12-04',true),{bloquean:pendientes,posteriores:[]});
 assert.deepEqual(clasificar(pendientes,'',true),{bloquean:pendientes,posteriores:[]});
 assert.deepEqual(clasificar(pendientes,turno,false),{bloquean:pendientes,posteriores:[]});
 assert.deepEqual(pendientes,copia);
});

test('la verificación en línea entrega la fecha original de la solicitud pendiente',async()=>{
 const S={suc:'Uki La Serena'},estado={};
 const datos=[{id:'a',branch:'serena',estado:'pendiente',codigo_pedido:'hoy',creado_en:hoy.recibido},
  {id:'b',branch:'serena',estado:'aceptada'},{id:'c',branch:'regimiento',estado:'pendiente'}];
 const ejecutar=new Function('S','ukiMesaBranch','ukiCartaApiSesion','fetch',
  'UKI_CARTA_REMOTAS_API','ukiCartaRemotas',verificar+'return ukiCartaRemotasVerificarCierre;')(
  S,()=> 'serena',async()=> 'token-ficticio',async()=>({ok:true,json:async()=>({ok:true,orders:datos})}),
  '/mock',estado);
 const resultado=await ejecutar();
 assert.deepEqual(resultado,[{id:'a',codigo:'hoy',cliente:'',recibido:hoy.recibido}]);
 assert.deepEqual(estado.rows,datos.slice(0,2));
});

test('cierre no bloquea por pendientes del siguiente día y comprueba las de ayer en vivo',async()=>{
 async function simular({remotas=[hoy],locales=[],error=false,diaDespues=turno,suc='Uki La Serena',compartida=true}={}){
  const S={suc,busy:false,confirmCierre:false,solicitudesWhatsApp:locales},avisos=[];
  let dia=turno,consultas=0;
  const ejecutar=new Function('S','fechaOperativaActual','ukiRomoCajaUnicaActiva',
   'ukiCartaRemotasVerificarCierre','aviso','$','cierreDraft',fecha+filtros+cierre+'return cerrar;')(
   S,()=>dia,compartida,async()=>{consultas++;dia=diaDespues;if(error)throw Error('sin conexión');return remotas;},
   x=>avisos.push(x),()=>null,{resp:''});
  await ejecutar();
  return {mensaje:avisos[0],consultas};
 }
 const manual={suc:'Uki La Serena',estado:'pendiente',creadoEn:Date.parse(hoy.recibido)};
 const ok=await simular({locales:[manual]});
 assert.equal(ok.consultas,1);
 assert.match(ok.mensaje,/Escribe quién cierra/);
 assert.match((await simular({remotas:[ayer,hoy]})).mensaje,/1 solicitud.*del 2026-12-03/);
 assert.match((await simular({remotas:[{codigo:'sin fecha'},hoy]})).mensaje,/1 solicitud/);
 assert.match((await simular({locales:[{...manual,creadoEn:Date.parse(ayer.recibido)}]})).mensaje,/WhatsApp/);
 assert.match((await simular({error:true})).mensaje,/no se pudo verificar/);
 assert.match((await simular({diaDespues:'2026-12-04'})).mensaje,/Cambió el turno/);
 assert.match((await simular({compartida:false})).mensaje,/1 solicitud/);
 assert.match((await simular({suc:'Uki Regimiento'})).mensaje,/1 solicitud/);
});

test('la vista usa el mismo filtro, muestra las que quedan y conserva ambas marcas en Pedidos',()=>{
 const vista=desde(panel,'function vCierre(){','// Fechas independientes');
 assert.match(vista,/ukiClasificarSolicitudesCierre\(/);
 assert.match(vista,/recibido:x\.creado_en/);
 assert.match(vista,/Quedan pendientes en Pedidos y no se suman a este cierre/);
 assert.match(vista,/ukiRomoCajaUnicaActiva\?'todas':'uki'/);
});
