'use strict';
// Guardia no operativa: solo lee archivos y ejecuta pruebas locales.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const cp = require('node:child_process');
const root = path.resolve(__dirname, '..');
const manifest = require('./guardia-publicacion.json');
const gitBlob = b => crypto.createHash('sha1').update('blob '+b.length+'\0').update(b).digest('hex');
function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === 'object') return Object.fromEntries(Object.keys(value).sort().map(k=>[k,canonical(value[k])]));
  return value;
}
function verify(base, spec) {
  const failures=[];
  if (!spec || !Array.isArray(spec.tests) || !spec.tests.length || !spec.protected || Object.keys(spec.protected).length<10) throw Error('Manifiesto de estabilidad incompleto');
  for (const [file,expected] of Object.entries(spec.protected)) {
    if (path.isAbsolute(file)||file.split('/').includes('..')||!/^([a-f0-9]{40})$/.test(expected)) { failures.push('Entrada inválida: '+file);continue; }
    try { if (gitBlob(fs.readFileSync(path.join(base,file)))!==expected) failures.push('Cambio sin revisión: '+file); }
    catch(e) { failures.push('Falta o no se puede leer: '+file); }
  }
  try{
    const config=JSON.parse(fs.readFileSync(path.join(base,'vercel.json'),'utf8'));
    if(config.buildCommand!=='node scripts/guardia-publicacion.cjs') failures.push('Se eliminó el control de publicación');
    delete config.buildCommand;
    if(JSON.stringify(canonical(config))!==JSON.stringify(canonical(spec.vercel))) failures.push('Cambió la configuración de rutas, funciones o conexión');
  }catch(e){failures.push('Configuración de despliegue no válida');}
  for(const test of spec.tests) if(!Object.hasOwn(spec.protected,test)) failures.push('Prueba sin referencia aprobada: '+test);
  if(failures.length) throw Error('PUBLICACIÓN BLOQUEADA:\n'+failures.join('\n'));
}
function run() {
  verify(root,manifest);
  console.log('[GUARDIA] '+manifest.component+' — '+Object.keys(manifest.protected).length+' archivos, '+manifest.tests.length+' pruebas de regresión.');
  // No se pasan secretos ni variables de conexión reales a las pruebas.
  const env={PATH:process.env.PATH||'',HOME:process.env.HOME||'',TMPDIR:process.env.TMPDIR||'/tmp',CI:'true',NODE_ENV:'test',TZ:'America/Santiago'};
  const r=cp.spawnSync(process.execPath,['--test',...manifest.tests],{cwd:root,env,stdio:'inherit'});
  if(r.error||r.status!==0) throw Error('PUBLICACIÓN BLOQUEADA: una o más pruebas no pasaron.');
  console.log('[GUARDIA] Verificación local aprobada; aun requiere comprobación previa de los servicios y promoción explícita.');
}
if(require.main===module){try{run()}catch(e){console.error(e.message);process.exitCode=1;}}
module.exports={verify,gitBlob,canonical};
