// Reglas del taller y la lavandería (puras, sin DOM ni db).

import { diasEntreISO, sumarDiasISO } from "../entregas/servicio.js";

export const TIPOS_ORDEN = [
  { value: "ajuste", label: "Ajuste para una reserva" },
  { value: "descostura", label: "Descostura (volver a la medida original)" },
  { value: "reparacion", label: "Reparación" },
  { value: "lavanderia", label: "Lavandería interna" },
  { value: "tintoreria_externa", label: "Tintorería externa" },
];

export const ESTADOS_ORDEN = {
  pendiente: { nombre: "Pendiente", tono: "neutro" },
  en_proceso: { nombre: "En proceso", tono: "info" },
  terminada: { nombre: "Terminada", tono: "ok" },
  cancelada: { nombre: "Cancelada", tono: "error" },
};

/** Estado de la unidad mientras se trabaja en una orden de este tipo. */
export function estadoDuranteOrden(tipo) {
  if (tipo === "ajuste") return "en_ajuste";
  if (tipo === "lavanderia" || tipo === "tintoreria_externa") return "en_lavanderia";
  return "en_reparacion";
}

/**
 * Pasos para ir de un estado a otro respetando la tabla de transiciones (directo o pasando por
 * "disponible" o "en_inspeccion"). Devuelve [estados intermedios…, destino] o null si no hay camino.
 */
export function rutaTransicion(transiciones = {}, de, a) {
  if (de === a) return [];
  const ok = (x, y) => (transiciones[x] || []).includes(y);
  if (ok(de, a)) return [a];
  for (const medio of ["disponible", "en_inspeccion", "en_lavanderia"]) if (ok(de, medio) && ok(medio, a)) return [medio, a];
  return null;
}

/**
 * Fecha límite de una orden: el primer día bloqueado por la próxima reserva de la prenda (el bloqueo ya
 * incluye los días de prueba y ajustes) menos el margen del taller. Sin próxima reserva: hoy + diasSinReserva.
 */
export function fechaLimite(bloqueosFuturos = [], { hoy, margenDias = 1, diasSinReserva = 7, excluirReserva = "" } = {}) {
  const prox = bloqueosFuturos
    .filter((b) => b.activo !== false && b.reservaId !== excluirReserva && String(b.desde) >= hoy)
    .sort((a, b) => String(a.desde).localeCompare(String(b.desde)))[0];
  if (!prox) return { fecha: sumarDiasISO(hoy, diasSinReserva), reservaId: "", motivo: "sin reserva próxima" };
  const f = sumarDiasISO(prox.desde, -margenDias);
  return { fecha: f < hoy ? hoy : f, reservaId: prox.reservaId, motivo: "próxima reserva" };
}

/** Urgencia para el tablero: vencida, hoy, mañana, semana, más adelante. */
export function urgencia(orden, hoy) {
  if (!orden.fechaLimite) return { clave: "sin", nombre: "Sin fecha", tono: "neutro", orden: 5 };
  const d = diasEntreISO(hoy, orden.fechaLimite);
  if (d < 0) return { clave: "vencida", nombre: `Vencida hace ${-d} d`, tono: "error", orden: 0 };
  if (d === 0) return { clave: "hoy", nombre: "Para hoy", tono: "error", orden: 1 };
  if (d === 1) return { clave: "manana", nombre: "Para mañana", tono: "aviso", orden: 2 };
  if (d <= 7) return { clave: "semana", nombre: `En ${d} días`, tono: "info", orden: 3 };
  return { clave: "despues", nombre: `En ${d} días`, tono: "neutro", orden: 4 };
}

/**
 * ¿Llega a tiempo? Con la fecha estimada de terminación (o, si no hay, hoy + duración típica del tipo).
 */
const DURACION = { ajuste: 2, descostura: 1, reparacion: 3, lavanderia: 1, tintoreria_externa: 4 };
export function noLlega(orden, hoy) {
  if (["terminada", "cancelada"].includes(orden.estado) || !orden.fechaLimite) return false;
  const estimada = orden.fechaEstimada || sumarDiasISO(hoy, orden.estado === "en_proceso" ? Math.ceil((DURACION[orden.tipo] || 2) / 2) : DURACION[orden.tipo] || 2);
  return estimada > orden.fechaLimite;
}

/**
 * Estado final de la unidad cuando se termina su última orden abierta: lista para retiro si la próxima
 * reserva retira en los próximos diasListo días; si no, disponible.
 */
export function estadoAlTerminar(proximoRetiro, hoy, diasListo = 2) {
  if (proximoRetiro && diasEntreISO(hoy, proximoRetiro) <= diasListo) return "lista_retiro";
  return "disponible";
}
