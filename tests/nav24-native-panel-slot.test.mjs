import assert from 'node:assert/strict';import test from 'node:test';import fs from 'node:fs';import vm from 'node:vm';
const html=fs.readFileSync(new URL('../firebase/uki-sushi-local.html',import.meta.url),'utf8');
const code=html.slice(html.indexOf('const ukiNav24CajaReview='),html.indexOf('function vCaja(){'));
function slot(host,search){return vm.runInNewContext(code+'\nukiNav24CajaSlot()', {location:{protocol:'https:',hostname:host,search},URLSearchParams})}
test('native Caja: one opt-in read-only slot for both panels, no changed production view',()=>{
 assert.equal(slot('diannaleandra-art.github.io','?mercadoPagoRevision=1'),'');assert.equal(slot('uki-panel-git-preview-example.vercel.app',''),'');
 for(const host of ['uki-panel-git-preview-arica.vercel.app','uki-panel-git-preview-serena.vercel.app']){const s=slot(host,'?mercadoPagoRevision=1');assert.match(s,/Mercado Pago · revisión/);assert.match(s,/no suman a la caja activa/);assert.match(s,/Consultar pagos de prueba/)}
 assert.match(html,/\['resumen','cierre'\]\.includes\(active\[0\]\)\?ukiNav24CajaSlot\(\)/);
});
