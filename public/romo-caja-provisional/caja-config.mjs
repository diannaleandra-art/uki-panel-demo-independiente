export const PROYECTO_PANEL = 'uki-panel-f4909';
export const CONFIG_CAJA_URL = '/romo-caja-provisional/config.json';

export function validarConfigCaja(config) {
  if (config?.habilitada !== true || config.projectId !== PROYECTO_PANEL ||
      config.authDomain !== `${PROYECTO_PANEL}.firebaseapp.com` ||
      !/^AIza[a-zA-Z0-9_-]{35}$/.test(config.apiKey ?? '') ||
      !/^1:1070481165758:web:[a-f0-9]+$/.test(config.appId ?? '') ||
      typeof config.fechaOperativa !== 'string' || !/^20\d\d-\d\d-\d\d$/.test(config.fechaOperativa)) {
    throw new Error('La caja provisional de Romo no está habilitada.');
  }
  return config;
}

export async function cargarConfigCaja(fetchFn = fetch) {
  const reply = await fetchFn(CONFIG_CAJA_URL, {cache: 'no-store', redirect: 'error'});
  if (!reply.ok) throw new Error('La caja provisional aún no está activada. No registres pedidos aquí.');
  return validarConfigCaja(await reply.json());
}
