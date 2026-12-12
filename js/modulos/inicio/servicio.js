// Tablero del día: cálculos puros a partir de los datos de cada módulo (formas de MODELO.md).

const ACTIVAS = ["confirmada", "en_ajuste", "lista"];
const n = (v) => Math.round(Number(v) || 0);

export function sumarDias(iso, d) {
  const f = new Date(`${iso}T12:00:00`);
  f.setDate(f.getDate() + d);
  return f.toISOString().slice(0, 10);
}

export function diasEntre(a, b) {
  return Math.round((new Date(`${b}T12:00:00`) - new Date(`${a}T12:00:00`)) / 864e5);
}

const deSucursal = (suc) => (d) => !suc || !d.sucursalId || d.sucursalId === suc;
const vivo = (d) => !d.anulado;
const fechaDe = (d) => String(d.fecha || d._creadoEn || "").slice(0, 10);

/**
 * datos = { reservas, citas, ordenesTaller, solicitudes, garantias, cobros, unidades }
 * Devuelve listas y totales para el tablero.
 */
export function resumenDelDia(datos = {}, hoy, sucursalId = "") {
  const suc = deSucursal(sucursalId);
  const reservas = (datos.reservas || []).filter(vivo).filter(suc);
  const en7 = sumarDias(hoy, 7);
  const retiros = reservas.filter((r) => ACTIVAS.includes(r.estado) && r.fechas?.retiro === hoy);
  const devoluciones = reservas.filter((r) => r.estado === "retirada" && r.fechas?.devolucion === hoy);
  const atrasadas = reservas
    .filter((r) => r.estado === "retirada" && r.fechas?.devolucion && r.fechas.devolucion < hoy)
    .map((r) => ({ ...r, diasAtraso: diasEntre(r.fechas.devolucion, hoy) }))
    .sort((a, b) => b.diasAtraso - a.diasAtraso);
  const proximosRetiros = reservas.filter((r) => ACTIVAS.includes(r.estado) && r.fechas?.retiro > hoy && r.fechas.retiro <= en7).sort((a, b) => a.fechas.retiro.localeCompare(b.fechas.retiro));
  const retirosConSaldo = [...retiros, ...proximosRetiros].filter((r) => n(r.saldo) > 0);
  const citas = (datos.citas || []).filter(vivo).filter(suc).filter((c) => c.fecha === hoy && !["cancelada", "ausente"].includes(c.estado)).sort((a, b) => String(a.hora).localeCompare(String(b.hora)));
  const pruebasReserva = reservas.flatMap((r) => (r.pruebas || []).filter((p) => p.fecha === hoy && !p.hecha).map((p) => ({ reservaId: r.id, numero: r.numero, clienteNombre: r.clienteNombre, tipo: p.tipo })));
  const ordenes = (datos.ordenesTaller || []).filter(vivo).filter(suc).filter((o) => ["pendiente", "en_proceso"].includes(o.estado));
  const tallerEnRiesgo = ordenes
    .filter((o) => o.fechaLimite && o.fechaLimite <= sumarDias(hoy, 2))
    .map((o) => ({ ...o, vencida: o.fechaLimite < hoy }))
    .sort((a, b) => String(a.fechaLimite).localeCompare(String(b.fechaLimite)));
  const solicitudes = (datos.solicitudes || []).filter((s) => (s.estado || "nueva") === "nueva");
  // En custodia = lo que todavía no se aplicó ni se devolvió (una "parcial" ya liquidada no cuenta).
  const disponible = (g) => n(g.monto) - n(g.devueltoMonto) - (g.aplicaciones || []).reduce((x, ap) => x + n(ap.monto), 0);
  const garantias = (datos.garantias || []).filter(vivo).filter((g) => ["retenida", "parcial"].includes(g.estado || "retenida") && disponible(g) > 0);
  const garantiasMonto = garantias.reduce((a, g) => a + n(g.monto) - n(g.devueltoMonto) - (g.aplicaciones || []).reduce((x, ap) => x + n(ap.monto), 0), 0);
  const cobrosHoy = (datos.cobros || []).filter(vivo).filter((c) => c.estado !== "anulado").filter(suc).filter((c) => fechaDe(c) === hoy);
  const unidades = (datos.unidades || []).filter(vivo).filter((u) => !["vendida", "baja", "perdida"].includes(u.estado));
  const alquiladas = unidades.filter((u) => u.estado === "alquilada").length;
  const noDisponibles = unidades.filter((u) => ["en_reparacion", "en_lavanderia", "en_inspeccion"].includes(u.estado)).length;
  return {
    retiros, devoluciones, atrasadas, proximosRetiros, retirosConSaldo, citas, pruebasReserva, tallerEnRiesgo, solicitudes, garantias,
    kpis: {
      ingresosHoy: cobrosHoy.reduce((a, c) => a + n(c.monto), 0),
      cobrosHoy: cobrosHoy.length,
      garantiasMonto,
      garantiasCantidad: garantias.length,
      ocupacionAhora: unidades.length ? Math.round((alquiladas / unidades.length) * 100) : 0,
      alquiladas,
      unidadesActivas: unidades.length,
      enMantenimiento: noDisponibles,
      reservasProx7: proximosRetiros.length + retiros.length,
    },
  };
}
