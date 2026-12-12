// Reglas de negocio de reservas (funciones puras, sin DOM ni base de datos: se prueban con node).
// Disponibilidad por rangos con colchón (buffer), exclusividad por evento, totales, reemplazos,
// plan de pruebas de novias/quinceañeras, cambio de fecha y cancelación según las políticas.

import { BUFFERS_DEFECTO, TARIFAS_DEFECTO, POLITICAS_DEFECTO } from "../../config.js";

// ---------- Fechas (YYYY-MM-DD, sin zona horaria) ----------
const aFecha = (iso) => {
  const [a, m, d] = String(iso || "").slice(0, 10).split("-").map(Number);
  return a && m && d ? Date.UTC(a, m - 1, d) : NaN;
};
export function sumarDiasISO(iso, n) {
  const t = aFecha(iso);
  if (Number.isNaN(t)) return "";
  return new Date(t + Number(n || 0) * 86400000).toISOString().slice(0, 10);
}
export function diasEntreISO(desde, hasta) {
  const a = aFecha(desde), b = aFecha(hasta);
  return Number.isNaN(a) || Number.isNaN(b) ? 0 : Math.round((b - a) / 86400000);
}
const minISO = (...xs) => xs.filter(Boolean).sort()[0] || "";
const maxISO = (...xs) => xs.filter(Boolean).sort().slice(-1)[0] || "";

/** ¿Se superponen [a1,a2] y [b1,b2]? (fechas ISO, extremos incluidos) */
export function seSuperponen(a1, a2, b1, b2) {
  if (!a1 || !b1) return false;
  return a1 <= (b2 || b1) && b1 <= (a2 || a1);
}

// ---------- Bloqueos ----------
/**
 * Rango que la prenda queda ocupada.
 * desde = el menor entre el retiro y (evento − días "antes" del tipo de prenda: prueba final y ajustes)
 * hasta = (devolución o evento) + días "después" (inspección, tintorería, descostura)
 * Devuelve { desde, hasta, antes, despues }
 */
export function calcularBloqueo(params, tipoPrenda, fechaEvento, retiro, devolucion) {
  if (!fechaEvento) throw new Error("Falta la fecha del evento.");
  const tabla = params?.buffers || BUFFERS_DEFECTO;
  const b = tabla[tipoPrenda] || tabla.fiesta || BUFFERS_DEFECTO.fiesta;
  const antes = Number(b.antes) || 0;
  const despues = Number(b.despues) || 0;
  const desde = minISO(retiro, sumarDiasISO(fechaEvento, -antes), fechaEvento);
  const hasta = sumarDiasISO(maxISO(devolucion, fechaEvento), despues);
  return { desde, hasta, antes, despues };
}

/**
 * ¿La unidad está libre entre desde y hasta? Ignora bloqueos inactivos o anulados y los de la reserva excluida.
 * Devuelve { libre: bool, choques: [bloqueos que se superponen] }
 */
export function disponible(bloqueos, unidadId, desde, hasta, excluirReservaId = "") {
  const choques = (bloqueos || []).filter(
    (b) => b.unidadId === unidadId && b.activo !== false && !b.anulado && (!excluirReservaId || b.reservaId !== excluirReservaId) && seSuperponen(desde, hasta, b.desde, b.hasta)
  );
  return { libre: choques.length === 0, choques };
}

// ---------- Exclusividad por evento ----------
const PALABRAS_VACIAS = new Set(["de", "del", "la", "el", "los", "las", "y", "e", "en", "a", "al", "fiesta", "evento"]);
const sinTildes = (t) => String(t || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** Clave del evento: fecha + palabras significativas ordenadas ("Boda de Ana y Juan" = "boda juan ana"). */
export function normalizarEvento(nombre, fecha) {
  const palabras = sinTildes(nombre).replace(/[^a-z0-9ñ ]+/g, " ").split(/\s+/).filter((p) => p && !PALABRAS_VACIAS.has(p));
  const unicas = [...new Set(palabras)].sort();
  return `${String(fecha || "").slice(0, 10)}|${unicas.join(" ")}`;
}

/** ¿Dos claves de evento son el mismo evento? Misma fecha y todas las palabras de la más corta están en la otra. */
export function mismoEvento(claveA, claveB) {
  if (!claveA || !claveB) return false;
  const [fa, pa = ""] = claveA.split("|");
  const [fb, pb = ""] = claveB.split("|");
  if (fa !== fb) return false;
  const A = pa.split(" ").filter(Boolean), B = pb.split(" ").filter(Boolean);
  if (!A.length || !B.length) return false;
  const [corta, larga] = A.length <= B.length ? [A, new Set(B)] : [B, new Set(A)];
  return corta.every((p) => larga.has(p));
}

/**
 * Bloqueos de OTRAS reservas para el mismo evento con el mismo modelo (y color, si modo = "modelo_color").
 * modo: "modelo" | "modelo_color" | "desactivada" (politicas.exclusividadPorEvento)
 */
export function conflictoExclusividad(bloqueos, eventoClave, modeloId, color = "", { modo = "modelo", excluirReservaId = "" } = {}) {
  if (modo === "desactivada" || !eventoClave || !modeloId) return [];
  const c = sinTildes(color).trim();
  return (bloqueos || []).filter((b) => {
    if (b.activo === false || b.anulado) return false;
    if (excluirReservaId && b.reservaId === excluirReservaId) return false;
    if (b.modeloId !== modeloId) return false;
    if (!mismoEvento(b.eventoClave, eventoClave)) return false;
    if (modo === "modelo_color") return sinTildes(b.color).trim() === c;
    return true;
  });
}

// ---------- Totales ----------
/**
 * lineas: [{ precio, cantidad?, tipo, garantia? }]
 * opciones: { retiro, devolucion, extras, descuento, garantia (manual), politicas, recargoPct (temporada: para líneas con precioBase y sin precio) }
 * El precio por evento incluye `tarifas.diasIncluidos` días entre retiro y devolución; cada día extra suma recargoDiaExtraPct del alquiler.
 * Devuelve { alquiler, diasExtra, recargoDias, extras, descuento, total, iva10, sena, garantia }
 */
export function calcularTotales(params, lineas = [], opciones = {}) {
  const tarifas = { ...TARIFAS_DEFECTO, ...(params?.tarifas || {}) };
  const politicas = { ...POLITICAS_DEFECTO, ...(params?.politicas || {}), ...(opciones.politicas || {}) };
  const recargoPct = Number(opciones.recargoPct) || 0;
  const precioDe = (l) => {
    if (l.precio !== undefined && l.precio !== null && l.precio !== "") return Number(l.precio) || 0;
    return Math.round((Number(l.precioBase) || 0) * (1 + recargoPct / 100));
  };
  const alquiler = (lineas || []).reduce((s, l) => s + precioDe(l) * (Number(l.cantidad) || 1), 0);
  const dias = opciones.retiro && opciones.devolucion ? diasEntreISO(opciones.retiro, opciones.devolucion) : 0;
  const diasExtra = Math.max(0, dias - (Number(tarifas.diasIncluidos) || 0));
  const recargoDias = Math.round(alquiler * diasExtra * (Number(tarifas.recargoDiaExtraPct) || 0) / 100);
  const extras = Math.round(Number(opciones.extras) || 0);
  const descuento = Math.min(Math.round(Number(opciones.descuento) || 0), alquiler + recargoDias + extras);
  const total = alquiler + recargoDias + extras - descuento;
  const iva10 = Math.round(total / 11);
  const sena = Math.round((total * (Number(politicas.senaPct) || 0)) / 100);
  const garantiaLineas = (lineas || []).reduce((s, l) => s + (Number(l.garantia) || 0) * (Number(l.cantidad) || 1), 0);
  const garantia = opciones.garantia !== undefined && opciones.garantia !== null && opciones.garantia !== ""
    ? Math.round(Number(opciones.garantia) || 0)
    : Math.max(garantiaLineas ? Number(tarifas.garantiaMinima) || 0 : 0, garantiaLineas);
  return { alquiler, diasExtra, recargoDias, extras, descuento, total, iva10, sena, garantia };
}

// ---------- Reemplazos ----------
const ESTADOS_NO_ALQUILABLES = ["vendida", "baja", "perdida", "outlet", "en_reparacion"];
/**
 * Unidades libres entre desde y hasta que pueden reemplazar a unidadOriginal, de mejor a peor:
 * mismo modelo (+50), mismo talle (+25), mismo color (+15), mismo tipo (obligatorio), estado disponible (+5).
 * Devuelve [{ unidad, puntaje, motivo }]
 */
export function sugerirReemplazos(unidades, bloqueos, unidadOriginal, desde, hasta, { limite = 8 } = {}) {
  if (!unidadOriginal) return [];
  const t = (x) => sinTildes(x).trim();
  return (unidades || [])
    .filter((u) => u.id !== unidadOriginal.id && !u.anulado && !ESTADOS_NO_ALQUILABLES.includes(u.estado))
    .filter((u) => (u.tipo || "") === (unidadOriginal.tipo || "") && (u.rolComponente || "") === (unidadOriginal.rolComponente || ""))
    .filter((u) => disponible(bloqueos, u.id, desde, hasta).libre)
    .map((u) => {
      let puntaje = 0;
      const motivo = [];
      if (u.modeloId && u.modeloId === unidadOriginal.modeloId) { puntaje += 50; motivo.push("mismo modelo"); }
      if (t(u.talle) && t(u.talle) === t(unidadOriginal.talle)) { puntaje += 25; motivo.push("mismo talle"); }
      if (t(u.color) && (t(u.color).includes(t(unidadOriginal.color)) || t(unidadOriginal.color).includes(t(u.color)))) { puntaje += 15; motivo.push("color parecido"); }
      if ((u.estado || "disponible") === "disponible") puntaje += 5;
      return { unidad: u, puntaje, motivo: motivo.join(", ") || "mismo tipo" };
    })
    .sort((a, b) => b.puntaje - a.puntaje)
    .slice(0, limite);
}

// ---------- Confección (novias y quinceañeras) ----------
export const ETAPAS_PRUEBA = [
  { tipo: "diseno", nombre: "Diseño y medición", diasAntes: 90 },
  { tipo: "primera", nombre: "Primera prueba", diasAntes: 60 },
  { tipo: "ajuste", nombre: "Prueba de ajuste", diasAntes: 30 },
  { tipo: "final", nombre: "Prueba final", diasAntes: 7 },
];
/** Plan de pruebas escalonadas hacia atrás desde el evento. Las que caerían antes de hoy se corren a hoy+1, +2… */
export function planPruebas(fechaEvento, hoy) {
  let siguiente = sumarDiasISO(hoy, 1);
  return ETAPAS_PRUEBA.map((e) => {
    let fecha = sumarDiasISO(fechaEvento, -e.diasAntes);
    if (fecha < siguiente) fecha = siguiente;
    if (fecha >= fechaEvento) fecha = sumarDiasISO(fechaEvento, -1);
    siguiente = sumarDiasISO(fecha, 1);
    return { tipo: e.tipo, nombre: e.nombre, fecha, hecha: false };
  });
}

// ---------- Ajustes ----------
/** ¿Hay ajustes NO reversibles sin autorizar? */
export function ajustesPendientes(reserva) {
  return (reserva?.lineas || []).flatMap((l, i) => (l.ajustes || []).map((a, j) => ({ ...a, linea: i, indice: j }))).filter((a) => a.reversible === false && !a.aprobadoPor);
}

// ---------- Políticas: cambio de fecha y cancelación ----------
/** Devuelve "" si se puede cambiar la fecha, o el motivo por el que no. */
export function puedeCambiarFecha(reserva, politicas, hoy) {
  const p = { ...POLITICAS_DEFECTO.cambioFecha, ...(politicas?.cambioFecha || {}) };
  if (!p.permitido) return "La política de la tienda no permite cambios de fecha.";
  if (!["presupuesto", "confirmada", "en_ajuste", "lista"].includes(reserva?.estado)) return "Sólo se puede cambiar la fecha antes del retiro.";
  const veces = Number(reserva.cambiosFecha || 0);
  if (p.vecesMax && veces >= Number(p.vecesMax)) return `Ya se cambió la fecha ${veces} vez/veces (máximo ${p.vecesMax}).`;
  const faltan = diasEntreISO(hoy, reserva.fechas?.evento);
  if (p.diasMinimos && faltan < Number(p.diasMinimos)) return `Faltan ${faltan} días para el evento; el cambio se pide con al menos ${p.diasMinimos}.`;
  return "";
}

/**
 * Cuánto de lo pagado se devuelve al cancelar.
 * Si faltan al menos `diasParaDevolverSena` días: se devuelve `devolucionPct` % de lo pagado. Si no, nada.
 * Devuelve { diasAntes, devolver, retener, texto }
 */
export function calcularCancelacion(reserva, politicas, hoy) {
  const p = { ...POLITICAS_DEFECTO.cancelacion, ...(politicas?.cancelacion || {}) };
  const pagado = Number(reserva?.pagado) || 0;
  const diasAntes = diasEntreISO(hoy, reserva?.fechas?.evento);
  const devolver = diasAntes >= Number(p.diasParaDevolverSena || 0) ? Math.round((pagado * (Number(p.devolucionPct) || 0)) / 100) : 0;
  return { diasAntes, devolver, retener: pagado - devolver, texto: p.texto || "" };
}

// ---------- Estados de la reserva ----------
export const ESTADOS_RESERVA = {
  presupuesto: { nombre: "Presupuesto", tono: "neutro" },
  confirmada: { nombre: "Confirmada", tono: "info" },
  en_ajuste: { nombre: "En ajuste", tono: "aviso" },
  lista: { nombre: "Lista para retiro", tono: "acento" },
  retirada: { nombre: "Retirada", tono: "info" },
  devuelta: { nombre: "Devuelta", tono: "ok" },
  cerrada: { nombre: "Cerrada", tono: "ok" },
  cancelada: { nombre: "Cancelada", tono: "error" },
};
export const ESTADOS_ACTIVOS = ["presupuesto", "confirmada", "en_ajuste", "lista", "retirada"];

/** Código de seguimiento de 10 caracteres sin letras confusas (0/O, 1/I). */
export function codigoSeguimiento(aleatorio = Math.random) {
  const abc = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let s = "";
  for (let i = 0; i < 10; i++) s += abc[Math.floor(aleatorio() * abc.length)];
  return s;
}
/** Id del documento público de seguimiento: código + últimos 4 dígitos de la CI. */
export function idSeguimiento(codigo, ci) {
  const d = String(ci || "").replace(/\D/g, "");
  return `${String(codigo || "").toUpperCase()}${d.slice(-4).padStart(4, "0")}`;
}

/** Datos públicos de una reserva para el seguimiento (sin nombres, sin montos, sin prendas). */
export function datosSeguimiento(reserva) {
  const f = reserva?.fechas || {};
  return {
    estado: reserva?.estado || "",
    estadoNombre: ESTADOS_RESERVA[reserva?.estado]?.nombre || "",
    fechas: { prueba: f.prueba || "", retiro: f.retiro || "", evento: f.evento || "", devolucion: f.devolucion || "" },
    pruebas: (reserva?.pruebas || []).map((p) => ({ nombre: p.nombre || p.tipo || "", fecha: p.fecha || "", hecha: Boolean(p.hecha) })),
    actualizado: new Date().toISOString().slice(0, 10),
  };
}

/**
 * Bloqueos públicos de un modelo (para publico/{e}/catalogo): sólo fechas, talle y un id opaco de unidad.
 * También cuenta las unidades por talle para que el catálogo sepa si quedan libres.
 */
export function bloqueosPublicos(bloqueos, unidades, modeloId, hoy) {
  const propias = (unidades || []).filter((u) => u.modeloId === modeloId && !u.anulado && !ESTADOS_NO_ALQUILABLES.includes(u.estado));
  const talleDe = Object.fromEntries((unidades || []).map((u) => [u.id, u.talle || ""]));
  const unidadesPorTalle = {};
  for (const u of propias) unidadesPorTalle[u.talle || "único"] = (unidadesPorTalle[u.talle || "único"] || 0) + 1;
  const lista = (bloqueos || [])
    .filter((b) => b.modeloId === modeloId && b.activo !== false && !b.anulado && (!hoy || (b.hasta || "") >= hoy))
    .map((b) => ({ desde: b.desde, hasta: b.hasta, talle: talleDe[b.unidadId] || b.talle || "", unidad: String(b.unidadId || "").slice(-6) }))
    .sort((a, b) => a.desde.localeCompare(b.desde))
    .slice(0, 300);
  return { bloqueos: lista, unidadesPorTalle };
}
