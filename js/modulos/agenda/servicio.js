// Reglas de la agenda (puras): horarios, capacidad por probador y recordatorios.

export const TIPOS_CITA = [
  { value: "medicion", label: "Medición" },
  { value: "prueba", label: "Prueba" },
  { value: "retiro", label: "Retiro" },
  { value: "devolucion", label: "Devolución" },
  { value: "otro", label: "Otro" },
];
export const ESTADOS_CITA = {
  pendiente: { nombre: "Pendiente", tono: "aviso" },
  confirmada: { nombre: "Confirmada", tono: "info" },
  hecha: { nombre: "Hecha", tono: "ok" },
  ausente: { nombre: "No vino", tono: "error" },
  cancelada: { nombre: "Cancelada", tono: "neutro" },
};
const ACTIVAS = ["pendiente", "confirmada"];

export const minutos = (hora) => {
  const [h, m] = String(hora || "").split(":").map(Number);
  return Number.isFinite(h) ? h * 60 + (Number(m) || 0) : null;
};

/** Citas activas del mismo día y probador que se superponen con [hora, hora+duración). */
export function superpuestas(citas, { fecha, hora, duracionMin = 45, probador = "", id = "" }) {
  const ini = minutos(hora);
  if (ini === null) return [];
  const fin = ini + (Number(duracionMin) || 45);
  return (citas || []).filter((c) => {
    if (c.id === id || c.fecha !== fecha || !ACTIVAS.includes(c.estado || "pendiente") || c.anulado) return false;
    const a = minutos(c.hora);
    if (a === null) return false;
    const b = a + (Number(c.duracionMin) || 45);
    return a < fin && ini < b && (!probador || !c.probador || String(c.probador) === String(probador));
  });
}

/**
 * ¿Hay lugar? Con probador elegido: no puede haber otra cita en ese probador al mismo tiempo.
 * Sin probador: el total de citas simultáneas no puede superar la cantidad de probadores.
 * Devuelve "" si hay lugar o el motivo.
 */
export function hayLugar(citas, cita, probadores = 2) {
  const sup = superpuestas(citas, { ...cita, probador: cita.probador });
  if (cita.probador && sup.some((c) => String(c.probador) === String(cita.probador))) return `El probador ${cita.probador} ya está ocupado a esa hora.`;
  const todas = superpuestas(citas, { ...cita, probador: "" });
  if (todas.length >= (Number(probadores) || 1)) return `A esa hora ya hay ${todas.length} cita(s) y la tienda tiene ${probadores} probador(es).`;
  return "";
}

/** Primer probador libre a esa hora ("" si ninguno). */
export function probadorLibre(citas, cita, probadores = 2) {
  for (let p = 1; p <= (Number(probadores) || 1); p++) if (!superpuestas(citas, { ...cita, probador: String(p) }).some((c) => String(c.probador) === String(p))) return String(p);
  return "";
}

/** Citas activas entre ahora y las próximas `horas` horas sin recordatorio enviado. ahora = Date. */
export function paraRecordar(citas, ahora = new Date(), horas = 48) {
  const limite = ahora.getTime() + horas * 3600000;
  return (citas || [])
    .filter((c) => ACTIVAS.includes(c.estado || "pendiente") && !c.anulado && !c.recordatorioEnviado)
    .filter((c) => {
      const t = new Date(`${c.fecha}T${c.hora || "09:00"}:00`).getTime();
      return t >= ahora.getTime() - 3600000 && t <= limite;
    })
    .sort((a, b) => `${a.fecha}${a.hora}`.localeCompare(`${b.fecha}${b.hora}`));
}

/** Lunes de la semana de una fecha ISO. */
export function lunesDe(iso) {
  const d = new Date(`${iso}T12:00:00`);
  const dia = (d.getDay() + 6) % 7;
  d.setDate(d.getDate() - dia);
  return d.toISOString().slice(0, 10);
}
