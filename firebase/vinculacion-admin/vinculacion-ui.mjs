import {crearComprobador,esCorreoAdmin} from './vinculacion.mjs';
const $=id=>document.getElementById(id);
const forms=[...document.querySelectorAll('form')];
const status=$('authStatus');
const messages={'acceso':'Acceso administrativo no autorizado.','clave-o-bloque':'No se pudo verificar la clave o el bloque. No repitas automáticamente.','revision-cambio':'La caja cambió durante la prueba. No se modificó ningún registro.','en-curso':'Ya existe una comprobación en curso.','sesion':'La sesión se cerró.','entrada':'Revisa la clave.','permission-denied':'Firebase no autorizó la lectura.','resource-exhausted':'Firebase alcanzó un límite. Detén las pruebas.'};
function showError(el,e){el.textContent=messages[e?.code]||'No se confirmó la comprobación. No se modificaron datos.'}
if(location.origin!=='https://diannaleandra-art.github.io'){status.textContent='Candidato desactivado en este alojamiento. No ingreses claves reales.'}
else{
 try{
  const [{initializeApp},{initializeAuth,inMemoryPersistence,browserPopupRedirectResolver,GoogleAuthProvider,signInWithPopup,onAuthStateChanged,signOut},{getFirestore,doc,getDocFromServer}]=await Promise.all([
    import('https://www.gstatic.com/firebasejs/13.1.0/firebase-app.js'),
    import('https://www.gstatic.com/firebasejs/13.1.0/firebase-auth.js'),
    import('https://www.gstatic.com/firebasejs/13.1.0/firebase-firestore.js')
  ]);
  const config={apiKey:'AIzaSyCS05MCZdbCwN-PPg7eOSd43JIG-uWYIeA',authDomain:'uki-panel-f4909.firebaseapp.com',projectId:'uki-panel-f4909',appId:'1:1070481165758:web:b8f0f9ff40caf5b8ac7def'};
  const app=initializeApp(config,'uki-admin-readonly');
  const auth=initializeAuth(app,{persistence:inMemoryPersistence,popupRedirectResolver:browserPopupRedirectResolver});
  const db=getFirestore(app);
  const checker=crearComprobador({projectId:config.projectId,auth,leer:async path=>{
   const snap=await getDocFromServer(doc(db,...path));
   if(snap.metadata.fromCache||snap.metadata.hasPendingWrites)throw Error('No confirmado');
   return snap.exists()?snap.data():null;
  }});
  let active=false,allowed=false;
  function update(){for(const f of forms)for(const el of f.querySelectorAll('input,button'))el.disabled=!allowed||active}
  onAuthStateChanged(auth,async user=>{
   allowed=false;update();
   const eligible=!!user&&user.emailVerified===true&&await esCorreoAdmin(user.email);
   if(auth.currentUser?.uid!==user?.uid)return;
   allowed=eligible;
   $('login').disabled=!!user; $('logout').hidden=!user;
   for(const f of forms){f.querySelector('input').value='';f.querySelector('output').textContent=''}
   status.textContent=allowed?'Google conectado. Comprueba las claves de ambos locales.':user?'Cuenta no autorizada. Cierra sesión.':'Ingresa con la cuenta administrativa de Uki.';
   update();
  });
  $('login').addEventListener('click',async()=>{try{$('login').disabled=true;await signInWithPopup(auth,new GoogleAuthProvider())}catch(e){showError(status,e);$('login').disabled=false}});
  $('logout').addEventListener('click',async()=>{try{await signOut(auth)}catch(e){showError(status,e)}});
  for(const f of forms)f.addEventListener('submit',async e=>{
   e.preventDefault();if(active||!allowed)return;
   const out=f.querySelector('output'),input=f.querySelector('input');let key=input.value;input.value='';
   active=true;update();out.textContent='Comprobando sin guardar…';
   try{const r=await checker.comprobar(f.dataset.branch,key);out.textContent='✓ Clave y respaldo compatibles. Revisión '+r.revision+' · '+r.lecturas+' lecturas · 0 escrituras. Conexión operativa aún no activada.'}
   catch(e){showError(out,e)}finally{key=undefined;active=false;update()}
  });
 }catch(e){status.textContent='No se pudo iniciar el acceso seguro. No ingreses claves.'}
}
