import {initializeApp} from 'https://www.gstatic.com/firebasejs/13.1.0/firebase-app.js';
import {initializeAuth,browserPopupRedirectResolver,inMemoryPersistence,GoogleAuthProvider,signInWithPopup}
 from 'https://www.gstatic.com/firebasejs/13.1.0/firebase-auth.js';
import {prepararPaginaGoogleUki} from './uki-la-serena-google.mjs?v=20261129-google4';

const estado=document.getElementById('estado'),google=document.getElementById('google'),volver=document.getElementById('volver');
const auth=initializeAuth(initializeApp({
 apiKey:'AIzaSyCS05MCZdbCwN-PPg7eOSd43JIG-uWYIeA',
 authDomain:'uki-panel-f4909.firebaseapp.com',
 projectId:'uki-panel-f4909',
 appId:'1:1070481165758:web:b8f0f9ff40caf5b8ac7def'
},'uki-la-serena-google-paso'),{
 persistence:inMemoryPersistence,popupRedirectResolver:browserPopupRedirectResolver
});
let reconociendo=false;
const puente=prepararPaginaGoogleUki({
 win:window,nonce:location.hash.slice(1),
 onDisponible(){reconociendo=true;google.disabled=false;estado.textContent='Entra con la cuenta de Google de Uki.';},
 onConectada(){
  estado.textContent='Google conectado. Regresando a la bandeja de Romo…';
  window.close();
 },
 onFallo(){estado.textContent='No se completó el acceso. Vuelve a Romo y abre otra vez Conectar Uki.';}
});
if(!puente)estado.textContent='Esta pantalla se abre desde «Conectar Uki» en la bandeja de Romo.';
else setTimeout(()=>{
 if(!reconociendo)estado.textContent='No se encontró la bandeja que pidió el acceso. Vuelve a Romo y abre «Conectar Uki».';
},10000);
google.addEventListener('click',async()=>{
 if(!puente||google.disabled)return;
 google.disabled=true;
 estado.textContent='Completa el ingreso en la ventana de Google.';
 try{
  const proveedor=new GoogleAuthProvider();
  proveedor.setCustomParameters({prompt:'select_account'});
  const resultado=await signInWithPopup(auth,proveedor);
  const ticket=GoogleAuthProvider.credentialFromResult(resultado)?.idToken;
  if(!puente.entregar(ticket))throw Error('No se pudo volver a la bandeja.');
  estado.textContent='Google verificó tu cuenta. Si esta pantalla no se cierra sola, toca «Volver a Romo».';
 }catch(e){
  google.disabled=false;
  estado.textContent=e?.code==='auth/popup-blocked'?
   'Safari no abrió Google. Si estás en ChatGPT, abre el panel de Romo directamente en Safari.':
   'Google no completó el acceso. Puedes intentarlo aquí otra vez con la cuenta de Uki.';
 }
});
volver.addEventListener('click',()=>{
 puente?.cancelar();
 window.close();
 estado.textContent='Si esta ventana sigue aquí, cambia a la pestaña donde dejaste la bandeja de Romo.';
});
