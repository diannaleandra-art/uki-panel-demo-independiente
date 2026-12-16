const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
const script='public/romo-panel-qa/uki-continuidad-operativa.js';
const code=fs.readFileSync(path.resolve(script),'utf8');
function fixture(){
 const events=()=>{const m=new Map();return {addEventListener:(k,f)=>m.set(k,f),fire:k=>m.get(k)?.()}};
 const classes=new Set(),raf=new Map();let seq=0,editor=false,reloads=0;
 const doc={...events(),hidden:false,activeElement:{matches:()=>editor},
 documentElement:{classList:{toggle:(c,val)=>val?classes.add(c):classes.delete(c)}}};
 const vp={...events(),height:800,scale:1};
 const win={...events(),document:doc,visualViewport:vp,innerHeight:800,
 navigator:{userAgent:'iPhone',platform:'iPhone',maxTouchPoints:5},
 requestAnimationFrame:f=>{raf.set(++seq,f);return seq},
 cancelAnimationFrame:i=>raf.delete(i),setTimeout(){},location:{reload(){reloads++}}};
 vm.runInNewContext(code,{window:win,Date});
 return {win,doc,vp,raf,editor(v){editor=v},flush(){const a=[...raf.values()];raf.clear();for(const f of a)f()},
 hidden(){return classes.has('uki-teclado-visible')},reloads:()=>reloads};
}
test('al volver al panel, una medición congelada no deja la barra oculta',()=>{
 const f=fixture();f.flush();assert.equal(f.hidden(),false);
 f.editor(true);f.vp.height=440;f.vp.fire('resize');f.flush();assert.equal(f.hidden(),true);
 f.doc.hidden=true;f.doc.fire('visibilitychange');f.vp.fire('scroll');
 f.editor(false);f.vp.height=800;f.doc.hidden=false;
 f.doc.fire('visibilitychange');assert.equal(f.raf.size,1);f.flush();
 assert.equal(f.hidden(),false);assert.equal(f.reloads(),0);
});
test('desplazar el viewport sin resize vuelve a medir; no altera una vista normal',()=>{
 const f=fixture();f.flush();f.editor(true);f.vp.height=450;
 f.vp.fire('scroll');assert.equal(f.raf.size,1);f.flush();assert.equal(f.hidden(),true);
 f.editor(false);f.vp.height=800;f.vp.fire('scroll');f.flush();assert.equal(f.hidden(),false);
 assert.equal(f.reloads(),0);
});
test('con teclado visible y zoom se mantiene oculta; sin editor ni teclado vuelve a aparecer',()=>{
 const m={exports:{}};vm.runInNewContext(code,{module:m});
 const medir=m.exports.medirBarra;
 assert.equal(medir({alto:800,visible:800,enEditor:true,ios:true}),true);
 assert.equal(medir({alto:800,visible:450,antes:true}),true);
 assert.equal(medir({alto:800,visible:800,antes:true}),false);
 assert.equal(medir({alto:800,visible:800,escala:1.3}),true);
});
