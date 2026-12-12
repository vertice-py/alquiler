// Reglas de caja, cobros y garantías (puras, sin DOM ni db).
// La garantía NO es ingreso: es un pasivo (plata de la clienta en custodia) con recibo no fiscal.
// Sólo la parte que se aplica a daños pasa a ser ingreso, y esa sí se factura.

export const CONCEPTOS_COBRO = [
  { value: "sena", label: "Seña" },
  { value: "saldo", label: "Saldo del alquiler" },
  { value: "extra", label: "Extra (día adicional, delivery, arreglo especial)" },
  { value: "multa", label: "Multa por atraso" },
  { value: "dano", label: "Cargo por daños" },
  { value: "venta", label: "Venta" },
];

export const MEDIOS_CAJA = ["efectivo", "transferencia", "tarjeta_debito", "tarjeta_credito", "qr"];

/** ¿Este cobro se factura ahora? Garantía nunca. Seña sólo si la política es facturar al cobrar. */
export function debeFacturar(concepto, politicas = {}) {
  if (concepto === "garantia") return false;
  if (concepto === "sena") return (politicas.facturarSena || "alCobrar") === "alCobrar";
  return true;
}

/** Nuevo pagado y saldo de la reserva después de cobrar monto (o de anular el cobro, con signo −). */
export function aplicarCobroAReserva(reserva, monto) {
  const pagado = (Number(reserva?.pagado) || 0) + monto;
  const saldo = Math.max(0, (Number(reserva?.saldo) || 0) - monto);
  return { pagado, saldo };
}

/** Validación de un cobro contra la reserva. Devuelve "" o el mensaje. */
export function validarCobro({ monto, concepto, medio }, reserva, { cajaAbierta = true } = {}) {
  const m = Number(monto) || 0;
  if (m <= 0) return "El monto tiene que ser mayor que cero.";
  if (!concepto) return "Elegí el concepto.";
  if (medio !== "garantia" && !cajaAbierta) return "No hay caja abierta en esta sucursal para hoy. Abrí la caja primero.";
  if (reserva && concepto !== "venta" && m > (Number(reserva.saldo) || 0) + 0.5) return `El monto supera el saldo pendiente de la reserva (Gs. ${(Number(reserva.saldo) || 0).toLocaleString("es-PY")}).`;
  return "";
}

/** Disponible de una garantía (lo que todavía se puede devolver o aplicar). */
export function disponibleGarantia(g) {
  const aplicado = (g?.aplicaciones || []).reduce((s, a) => s + (Number(a.monto) || 0), 0);
  return Math.max(0, (Number(g?.monto) || 0) - aplicado - (Number(g?.devueltoMonto) || 0));
}

/**
 * Aplica parte de la garantía a cargos (daños/multas). Devuelve el nuevo estado de la garantía.
 * Error si se aplica más de lo disponible.
 */
export function aplicarGarantia(g, monto, motivo = "", entregaId = "", fecha = "") {
  const m = Number(monto) || 0;
  const disp = disponibleGarantia(g);
  if (m <= 0) throw new Error("El monto a aplicar tiene que ser mayor que cero.");
  if (m > disp) throw new Error(`Sólo quedan Gs. ${disp.toLocaleString("es-PY")} de garantía disponibles.`);
  const aplicaciones = [...(g.aplicaciones || []), { monto: m, motivo, entregaId, fecha }];
  const nuevo = { ...g, aplicaciones };
  const resto = disponibleGarantia(nuevo);
  nuevo.estado = resto === 0 ? (Number(g.devueltoMonto) > 0 ? "parcial" : "aplicada") : "retenida";
  return nuevo;
}

/** Devuelve el resto de la garantía. Estado final: devuelta (nada aplicado), parcial o aplicada. */
export function devolverGarantia(g, monto = null) {
  const disp = disponibleGarantia(g);
  const m = monto === null ? disp : Number(monto) || 0;
  if (m < 0 || m > disp) throw new Error(`Se pueden devolver hasta Gs. ${disp.toLocaleString("es-PY")}.`);
  const devueltoMonto = (Number(g.devueltoMonto) || 0) + m;
  const nuevo = { ...g, devueltoMonto };
  const resto = disponibleGarantia(nuevo);
  const aplicado = (g.aplicaciones || []).reduce((s, a) => s + (Number(a.monto) || 0), 0);
  nuevo.estado = resto > 0 ? "retenida" : aplicado > 0 ? "parcial" : "devuelta";
  return nuevo;
}

/**
 * Totales de una caja a partir de sus movimientos.
 * movimientos: [{ tipo: "ingreso"|"egreso", medio, monto, anulado? }]
 * Devuelve { porMedio: { efectivo: { ingresos, egresos, neto } }, ingresos, egresos, efectivoEsperado }
 */
export function totalesCaja(caja, movimientos = []) {
  const porMedio = {};
  let ingresos = 0;
  let egresos = 0;
  for (const m of movimientos) {
    if (m.anulado) continue;
    const medio = m.medio || "efectivo";
    const t = (porMedio[medio] ||= { ingresos: 0, egresos: 0, neto: 0 });
    const v = Number(m.monto) || 0;
    if (m.tipo === "egreso") { t.egresos += v; egresos += v; } else { t.ingresos += v; ingresos += v; }
    t.neto = t.ingresos - t.egresos;
  }
  const efectivoEsperado = (Number(caja?.saldoInicial) || 0) + (porMedio.efectivo?.neto || 0);
  return { porMedio, ingresos, egresos, efectivoEsperado };
}

/**
 * Cierre: compara lo contado con lo esperado por medio. contado: { efectivo: n, tarjeta_debito: n, … }.
 * Para efectivo se espera saldoInicial + neto; para el resto, el neto del día.
 */
export function cierreCaja(caja, movimientos, contado = {}) {
  const t = totalesCaja(caja, movimientos);
  const medios = new Set([...Object.keys(t.porMedio), ...Object.keys(contado), "efectivo"]);
  const detalle = [];
  let diferencia = 0;
  for (const medio of medios) {
    const esperado = medio === "efectivo" ? t.efectivoEsperado : t.porMedio[medio]?.neto || 0;
    const real = Number(contado[medio]) || 0;
    detalle.push({ medio, esperado, contado: real, diferencia: real - esperado });
    diferencia += real - esperado;
  }
  return { ...t, detalle, diferencia };
}

/** Garantía sugerida para una reserva: % del valor de reposición con un mínimo. */
export function garantiaSugerida(valorReposicion, tarifas = {}) {
  const pct = Number(tarifas.garantiaPct ?? 50);
  return Math.max(Number(tarifas.garantiaMinima) || 0, Math.round(((Number(valorReposicion) || 0) * pct) / 100));
}
