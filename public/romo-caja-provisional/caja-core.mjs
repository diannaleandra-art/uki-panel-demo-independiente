export const COLECCION = 'romo_caja_provisional_v1';
export const CAJA_ROMO = 'romo:serena';
export const MAX_VENTA = 1_000_000;
export const METODOS = Object.freeze(['efectivo', 'transferencia', 'tarjeta']);

export function folioValido(value) {
  const folio = String(value ?? '').trim().toUpperCase();
  if (!/^(CARTA|WA|LOCAL)-[A-Z0-9][A-Z0-9-]{0,22}$/.test(folio)) {
    throw new Error('Escribe un folio como CARTA-125, WA-001 o LOCAL-001.');
  }
  return folio;
}

export function montoValido(value) {
  if (!/^\d{1,7}$/.test(String(value))) throw new Error('Escribe el monto en pesos, sin puntos.');
  const monto = Number(value);
  if (!Number.isSafeInteger(monto) || monto < 1 || monto > MAX_VENTA) throw new Error('Revisa el monto de la venta.');
  return monto;
}

export function prepararPago(totales, monto, transferenciaConfirmada) {
  const pago = Object.fromEntries(METODOS.map(key => {
    const value = totales[key] === '' ? 0 : Number(totales[key]);
    if (!Number.isSafeInteger(value) || value < 0 || value > MAX_VENTA) throw new Error('Revisa los montos del pago.');
    return [key, value];
  }));
  if (METODOS.reduce((total, key) => total + pago[key], 0) !== monto) throw new Error('Los medios de pago deben sumar el total de la venta.');
  if (pago.transferencia > 0 && transferenciaConfirmada !== true) {
    throw new Error('Marca que revisaste la cuenta bancaria antes de confirmar.');
  }
  return {...pago, transferenciaVerificada: pago.transferencia > 0};
}

export function totalesDeVentas(ventas) {
  return ventas.reduce((s, venta) => {
    s.ventas += venta.monto;
    if (venta.estado === 'por_cobrar') s.pendiente += venta.monto;
    if (venta.estado === 'pagado') {
      s.cobrado += venta.monto;
      for (const key of METODOS) s[key] += venta.pago[key];
    }
    return s;
  }, {ventas: 0, pendiente: 0, cobrado: 0, efectivo: 0, transferencia: 0, tarjeta: 0});
}

export function prepararConciliacion(turno, ventas) {
  const iso = t => t.toDate().toISOString();
  return {
    formato: 'romo-caja-provisional-conciliacion-v1', caja: CAJA_ROMO, fecha: turno.fechaOperativa,
    inicioCorte: iso(turno.inicio), finCorte: iso(turno.fin), efectivoAnterior: null,
    inventarioBodega: 'serena', descuentoPorEstasVentas: false,
    totales: totalesDeVentas(ventas),
    ventas: ventas.map(({folio, modalidad, monto, estado, pago, registradaEn, pagadaEn}) => ({
      folio, modalidad, monto, estado, pago, registradaEn: iso(registradaEn), pagadaEn: pagadaEn ? iso(pagadaEn) : null
    }))
  };
}
