import {CAJA_ROMO, COLECCION, METODOS, folioValido, montoValido,
  prepararConciliacion, prepararPago, totalesDeVentas} from './caja-core.mjs';
import {cargarConfigCaja} from './caja-config.mjs';

const $ = id => document.getElementById(id);
const pesos = new Intl.NumberFormat('es-CL', {style: 'currency', currency: 'CLP'});
const hora = new Intl.DateTimeFormat('es-CL', {timeZone: 'America/Santiago', dateStyle: 'medium', timeStyle: 'short'});
const nosale = {retiro: 'Retiro', delivery: 'Delivery', local: 'Consumo local'};
const formVenta = $('nuevo'), formCobro = $('formCobro');
let firebaseDb, auth, docs, config, parada, turno, usuario, ventas = [], confirmado = false, operando = false, cobro, epoch = 0;
const estado = message => { $('estado').textContent = message; };
const abierta = () => confirmado && turno?.abierto === true && Date.now() >= turno.inicio.toMillis() && Date.now() < turno.fin.toMillis();
const refTurno = () => docs.doc(firebaseDb, COLECCION, config.fechaOperativa);
const refVenta = folio => docs.doc(firebaseDb, COLECCION, config.fechaOperativa, 'ventas', folio);
const snapshotOk = snap => !snap.metadata.fromCache && !snap.metadata.hasPendingWrites;
const procesarError = (error, alterno) => {
  if (error?.code === 'permission-denied') return 'Firebase no autorizó la operación. Revisa tu cuenta o si el turno sigue abierto.';
  if (error?.code === 'unavailable') return 'Sin conexión confirmada con Firebase. Revisa el registro antes de repetir.';
  return error?.code ? alterno : error?.message || alterno;
};

function pintar() {
  formVenta.querySelector('button').disabled = !abierta() || operando;
  $('exportar').disabled = !confirmado;
  if (!turno) return;
  $('turno').textContent = `Turno ${turno.fechaOperativa} · corte ${hora.format(turno.inicio.toDate())}`;
  const totales = totalesDeVentas(ventas);
  for (const id of ['ventas', 'pendiente', 'cobrado', 'efectivo']) $(id).textContent = confirmado ? pesos.format(totales[id]) : '—';
  const lista = $('lista');
  lista.replaceChildren();
  if (!confirmado || !ventas.length) {
    const vacio = document.createElement('p');
    vacio.textContent = confirmado ? 'Aún no hay ventas de este turno.' : 'Esperando confirmación de Firebase…';
    lista.append(vacio);
    return;
  }
  for (const venta of ventas) {
    const item = document.createElement('article'), detalles = document.createElement('div');
    item.className = 'venta';
    const titulo = document.createElement('strong'), subtitulo = document.createElement('p');
    titulo.textContent = `${venta.folio} · ${pesos.format(venta.monto)}`;
    subtitulo.textContent = `${nosale[venta.modalidad]} · ${venta.estado === 'pagado' ? 'Pagado' : 'Por cobrar'}`;
    detalles.append(titulo, subtitulo);
    item.append(detalles);
    if (abierta() && venta.estado === 'por_cobrar') {
      const button = document.createElement('button');
      button.textContent = 'Cobrar';
      button.disabled = operando;
      button.addEventListener('click', () => abrirCobro(venta));
      item.append(button);
    }
    lista.append(item);
  }
}

function abrirCobro(venta) {
  cobro = venta;
  formCobro.reset();
  $('cobroTitulo').textContent = `${venta.folio} · ${pesos.format(venta.monto)}`;
  $('errorCobro').textContent = '';
  $('cobro').showModal();
}

async function ocupando(run) {
  if (operando || !abierta() || !usuario) return;
  operando = true;
  pintar();
  formCobro.querySelector('button[type=submit]').disabled = true;
  try { await run(usuario.uid); }
  finally {
    operando = false;
    formCobro.querySelector('button[type=submit]').disabled = false;
    pintar();
  }
}

formVenta.addEventListener('submit', async event => {
  event.preventDefault();
  try {
    await ocupando(async uid => {
      const input = new FormData(formVenta);
      const folio = folioValido(input.get('folio')), monto = montoValido(input.get('monto'));
      const modalidad = input.get('modalidad'), ref = refVenta(folio);
      await firebaseDbTransaction(async t => {
        if ((await t.get(ref)).exists()) throw new Error('Ese folio ya está registrado. Búscalo en la lista.');
        t.set(ref, {folio, monto, modalidad, estado: 'por_cobrar', pago: null,
          registradaPor: uid, registradaEn: docs.serverTimestamp(), pagadaEn: null, pagadaPor: null});
      });
      formVenta.reset();
      estado(`Guardado en Romo · ${folio}`);
    });
  } catch (error) { estado(procesarError(error, 'Venta no confirmada. Revisa la lista antes de repetir.')); }
});

function firebaseDbTransaction(action) { return docs.runTransaction(firebaseDb, action); }

$('rapidos').addEventListener('click', event => {
  const metodo = event.target.dataset.metodo;
  if (!cobro || !METODOS.includes(metodo)) return;
  for (const key of METODOS) formCobro.elements[key].value = key === metodo ? cobro.monto : '';
});
$('cerrarCobro').addEventListener('click', () => { if (!operando) $('cobro').close(); });
formCobro.addEventListener('submit', async event => {
  event.preventDefault();
  const venta = cobro;
  if (!venta) return;
  try {
    await ocupando(async uid => {
      const input = new FormData(formCobro), ref = refVenta(venta.folio);
      const pago = prepararPago(Object.fromEntries(input), venta.monto, input.get('verificada') === 'on');
      await firebaseDbTransaction(async t => {
        const d = await t.get(ref);
        if (!d.exists() || d.data().estado !== 'por_cobrar' || d.data().monto !== venta.monto) {
          throw new Error('La venta cambió desde otro equipo. Revisa la lista.');
        }
        t.update(ref, {estado: 'pagado', pago, pagadaEn: docs.serverTimestamp(), pagadaPor: uid});
      });
      $('cobro').close();
      estado(`Cobro confirmado en Romo · ${venta.folio}`);
    });
  } catch (error) { $('errorCobro').textContent = procesarError(error, 'Cobro no confirmado. Revisa el estado antes de repetir.'); }
});

$('exportar').addEventListener('click', () => {
  if (!turno || !confirmado) return;
  const archivo = new Blob([JSON.stringify(prepararConciliacion(turno, ventas), null, 2)], {type: 'application/json'});
  const href = URL.createObjectURL(archivo), link = document.createElement('a');
  link.href = href;
  link.download = `Romo-caja-provisional-${turno.fechaOperativa}.json`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(href), 3000);
});

async function inicio() {
  config = await cargarConfigCaja();
  const base = 'https://www.gstatic.com/firebasejs/13.1.0';
  const [{initializeApp}, logins, store] = await Promise.all([
    import(`${base}/firebase-app.js`), import(`${base}/firebase-auth.js`), import(`${base}/firebase-firestore.js`)
  ]);
  docs = store;
  const {fechaOperativa, habilitada, ...opciones} = config;
  // Mismo proyecto y nombre [DEFAULT] que el panel original. Reutiliza su
  // sesión si se abre en el mismo dominio y navegador; otras webs no comparten sesión.
  const app = initializeApp(opciones);
  auth = logins.getAuth(app);
  firebaseDb = docs.getFirestore(app);
  const provider = new logins.GoogleAuthProvider();
  provider.setCustomParameters({prompt: 'select_account'});
  $('entrar').addEventListener('click', async () => {
    try { await logins.signInWithPopup(auth, provider); }
    catch { estado('No se pudo abrir Google. Abre el enlace directamente en Safari o Chrome y vuelve a intentar.'); }
  });
  $('salir').addEventListener('click', () => logins.signOut(auth));
  logins.onAuthStateChanged(auth, async user => {
    const version = ++epoch;
    parada?.(); parada = null;
    usuario = null; turno = null; ventas = []; confirmado = false;
    $('operacion').hidden = true;
    $('salir').hidden = !user;
    $('acceso').hidden = !!user;
    if (!user) { estado('Ingresa con la cuenta Google autorizada para Romo.'); return; }
    estado('Verificando acceso al turno de Romo…');
    try {
      const fila = await docs.getDocFromServer(refTurno());
      if (epoch !== version) return;
      const d = fila.data();
      if (d?.caja !== CAJA_ROMO || d?.fechaOperativa !== fechaOperativa || d?.efectivoAnterior !== null ||
          typeof d.inicio?.toMillis !== 'function' || typeof d.fin?.toMillis !== 'function') throw new Error('El turno provisional no fue configurado.');
      usuario = user;
      turno = d;
      $('operacion').hidden = false;
      pintar();
      const q = docs.query(docs.collection(refTurno(), 'ventas'), docs.orderBy('registradaEn', 'desc'));
      parada = docs.onSnapshot(q, {includeMetadataChanges: true}, snap => {
        if (epoch !== version) return;
        confirmado = snapshotOk(snap);
        if (confirmado) ventas = snap.docs.map(row => row.data());
        estado(confirmado ? (abierta() ? 'Caja provisional de Romo conectada.' : 'Turno disponible solo para consulta.') : 'Conexión sin confirmar. Registro de ventas pausado.');
        pintar();
      }, error => {
        if (epoch !== version) return;
        confirmado = false; pintar(); estado(procesarError(error, 'No se pudo conectar con la caja provisional.'));
      });
    } catch (error) {
      if (epoch === version) estado(procesarError(error, 'No se pudo comprobar el acceso a Romo.'));
    }
  });
  setInterval(pintar, 30000);
}

inicio().catch(error => estado(error?.message || 'No se pudo abrir la caja provisional.'));
