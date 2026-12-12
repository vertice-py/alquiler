// Reglas de negocio de clientas/clientes (funciones puras, sin DOM: se pueden probar con node).
// Los demás módulos usan opActualizarHistorial() para sumar alquileres, atrasos o daños a la ficha
// dentro de su propio lote auditado.

export const HISTORIAL_VACIO = { alquileres: 0, compras: 0, atrasos: 0, diasAtraso: 0, danos: 0, noDevoluciones: 0, cancelaciones: 0, montoTotal: 0, ultimaVisita: "" };

/**
 * Score de 0 a 100 según el historial. 70 = clienta nueva sin antecedentes.
 * Suma por fidelidad (hasta +20), resta por atrasos, daños con cargo, cancelaciones y, sobre todo, no devoluciones.
 */
export function calcularScore(historial = {}, { listaNegra = false } = {}) {
  if (listaNegra) return 0;
  const h = { ...HISTORIAL_VACIO, ...historial };
  let s = 70;
  s += Math.min(20, (h.alquileres + h.compras) * 3);
  s -= h.atrasos * 6 + Math.min(20, h.diasAtraso);
  s -= h.danos * 10;
  s -= h.cancelaciones * 4;
  s -= h.noDevoluciones * 60;
  return Math.max(0, Math.min(100, Math.round(s)));
}

export function nivelScore(score) {
  if (score >= 80) return { nombre: "Excelente", tono: "ok" };
  if (score >= 60) return { nombre: "Buena", tono: "info" };
  if (score >= 40) return { nombre: "Regular", tono: "aviso" };
  return { nombre: "Riesgo", tono: "error" };
}

export function nombreCompleto(c) {
  return [c?.nombre, c?.apellido].filter(Boolean).join(" ").trim() || c?.razonSocialFactura || "(sin nombre)";
}

/** Motivos por los que esta persona no puede confirmar una reserva sin autorización. [] = puede. */
export function impedimentosParaReservar(cliente, politicas = {}) {
  const r = [];
  if (!cliente) return ["Falta elegir la clienta."];
  if (cliente.anulado) r.push("La ficha está anulada.");
  if (cliente.listaNegra) r.push(`Está en lista negra${cliente.motivoListaNegra ? `: ${cliente.motivoListaNegra}` : ""}.`);
  if (politicas.ciObligatoriaParaConfirmar && (!cliente.ciFrenteId || !cliente.ciDorsoId)) r.push("Falta la foto de la cédula (frente y dorso).");
  const score = calcularScore(cliente.historial, cliente);
  if (politicas.scoreMinimo && score < politicas.scoreMinimo) r.push(`Score ${score} por debajo del mínimo (${politicas.scoreMinimo}).`);
  return r;
}

/**
 * Operación para db.escribir que suma "delta" al historial de la clienta y recalcula el score.
 * delta: { alquileres?, compras?, atrasos?, diasAtraso?, danos?, noDevoluciones?, cancelaciones?, montoTotal? }
 * Ej.: ops.push(opActualizarHistorial(ctx, cliente, { alquileres: 1, montoTotal: 450000 }))
 */
export function opActualizarHistorial(ctx, cliente, delta, fecha = new Date().toISOString().slice(0, 10)) {
  const h = { ...HISTORIAL_VACIO, ...(cliente.historial || {}) };
  for (const [k, v] of Object.entries(delta)) if (typeof v === "number") h[k] = (Number(h[k]) || 0) + v;
  h.ultimaVisita = fecha;
  return { ruta: `empresas/${ctx.empresa.id}/clientes`, id: cliente.id, doc: { historial: h, score: calcularScore(h, cliente) } };
}

/** Documento de identidad: CI sólo números; RUC con DV. Devuelve "" si está bien o el mensaje de error. */
export function validarDocumento(tipo, numero) {
  const n = String(numero || "").trim();
  if (!n) return "";
  if (tipo === "ci" && !/^\d{4,10}$/.test(n)) return "La cédula lleva sólo números (sin puntos).";
  if (tipo === "ruc" && !/^\d{3,9}-?\d?$/.test(n)) return "RUC no válido. Ej.: 1234567-8";
  return "";
}

/** ¿Hay otra ficha (no anulada) con el mismo documento? */
export function duplicado(clientes, datos, idActual = null) {
  const doc = String(datos.documento || "").replace(/\D/g, "");
  if (!doc) return null;
  return clientes.find((c) => c.id !== idActual && !c.anulado && String(c.documento || "").replace(/\D/g, "") === doc) || null;
}

/** Talle aproximado de vestido (AR/PY) a partir de busto, cintura y cadera en cm. Orientativo. */
export function talleSugerido({ busto, cintura, cadera, pecho, cuerpo } = {}) {
  // Traje: el talle europeo de saco es la mitad del contorno de pecho, redondeado al número par (pecho 100 → 50).
  if (cuerpo === "caballero") {
    const p = Number(pecho) || 0;
    return p ? String(Math.round(p / 4) * 2) : "";
  }
  const tabla = [
    ["XS", 82, 64, 88], ["S", 88, 70, 94], ["M", 94, 76, 100], ["L", 100, 82, 106], ["XL", 106, 88, 112], ["XXL", 114, 96, 120], ["XXXL", 122, 104, 128],
  ];
  const b = Number(busto) || 0, c = Number(cintura) || 0, h = Number(cadera) || 0;
  if (!b && !c && !h) return "";
  for (const [t, tb, tc, th] of tabla) if ((!b || b <= tb) && (!c || c <= tc) && (!h || h <= th)) return t;
  return "XXXL+";
}
