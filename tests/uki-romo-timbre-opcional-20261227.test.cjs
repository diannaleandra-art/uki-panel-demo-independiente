const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const s=fs.readFileSync('firebase/uki-carta-remotas-panel.js','utf8');
test('Romo: el formulario ofrece timbre sin impedir cobrar y conserva validación bancaria e idempotencia',()=>{
 const ui=s.slice(s.indexOf('function ukiRomoTimbreFormulario('),s.indexOf('function ukiRomoAbrirTimbreFormulario('));
 assert.match(ui,/Guardar el pago no depende del envío/);
 const save=s.slice(s.indexOf('async function ukiRomoGuardarFormulario('),s.indexOf('async function ukiRomoRevisarEnSerena('));
 assert.doesNotMatch(save,/!data\.timbre/);
 assert.match(save,/p\.transferencia&&f\.pago\.firmaBanco!==p\.firma/);
 assert.match(save,/f\.reintento\.id/);
});
test('Romo: tras entrega puede enviarse el timbre, pero no cancelar ni reabrir el cobro por esa acción',()=>{
 const ui=s.slice(s.indexOf('const telefono=ukiNumeroTimbreWhatsApp(data.telefono);')-40,s.indexOf("  const acciones=el('div');acciones.className='order-actions';",s.indexOf('const telefono=ukiNumeroTimbreWhatsApp(data.telefono);')));
 assert.match(ui,/if\(!data\.cancelado\)\{/);
 assert.match(ui,/accionUi\('romo-cambiar',\{accion:'timbre'\}\)/);
 assert.match(ui,/if\(!data\.cobrado&&!data\.entregado\)/);
});
