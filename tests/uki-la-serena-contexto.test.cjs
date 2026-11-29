'use strict';
const {readFileSync}=require('node:fs');
const vm=require('node:vm');
const assert=require('node:assert/strict');
const test=require('node:test');
const uki=readFileSync(require('node:path').join(__dirname,'../firebase/uki-la-serena-contexto.js'),'utf8');
const romoOrigin='https://romos-sushi-panel.vercel.app';
function child({search='',referrer='',frame=true,deep=false,blockedStorage=false}={}){
 const calls=[],events={};
 const parent={postMessage:(data,origin)=>calls.push({data,origin})};
 const window={addEventListener:(name,fn)=>events[name]=fn};
 window.parent=frame?parent:window;window.top=deep?{}:window.parent;
 const document={referrer,documentElement:{hidden:false,classList:{add(){}}}};
 const location={search,replace(url){calls.push({replace:url})}};
 const localStorage={get length(){if(blockedStorage)throw Error('Denied');return 0;}};
 vm.runInNewContext(uki,{window,document,location,localStorage,URL,URLSearchParams});
 events.DOMContentLoaded?.();
 return {data:window.UkiContextoSerena,calls,document};
}
test('Uki conserva el modo habitual y en Romo queda fijado a La Serena',()=>{
 const regular=child({frame:false});
 assert.equal(regular.data.enabled,false);
 assert.equal(regular.data.permite('Uki Regimiento Arica'),true);
 const selected=child({search:'?modo=romo-la-serena&sucursal=regimiento',referrer:romoOrigin});
 assert.equal(selected.data.inicio,'Uki La Serena');
 assert.equal(selected.data.permite('Uki La Serena'),true);
 assert.equal(selected.data.permite('Uki Regimiento Arica'),false);
 assert.equal(selected.data.permite('Romo La Serena'),false);
 assert.deepEqual(JSON.parse(JSON.stringify(selected.calls)),[{data:{type:'uki-serena-vista',estado:'lista'},origin:romoOrigin}]);
});
test('el modo especial no arranca en dominios ajenos ni marcos anidados',()=>{
 for(const opts of [{referrer:'https://otra.com/'},{frame:false,referrer:romoOrigin},{deep:true,referrer:romoOrigin},{referrer:''}]){
  const x=child({search:'?modo=romo-la-serena',...opts});
  assert.equal(x.data.permite('Uki La Serena'),false);
  assert.equal(x.document.documentElement.hidden,true);
  assert.deepEqual(x.calls,[{replace:'about:blank'}]);
 }
});
test('un navegador sin almacenamiento ofrece el mensaje de alternativa sin guardar',()=>{
 const x=child({search:'?modo=romo-la-serena',referrer:romoOrigin,blockedStorage:true});
 assert.equal(x.calls[0].data.estado,'almacenamiento');
});
