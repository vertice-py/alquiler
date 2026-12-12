// Reglas de negocio de entregas (check-out) y devoluciones (check-in). Funciones puras, sin DOM ni db:
// se prueban con node (herramientas/pruebas-modulos-c.mjs).

/** Días calendario entre dos fechas ISO (YYYY-MM-DD). b − a. */
export function diasEntreISO(a, b) {
  if (!a || !b) return 0;
  const d1 = Date.UTC(+a.slice(0, 4), +a.slice(5, 7) - 1, +a.slice(8, 10));
  const d2 = Date.UTC(+b.slice(0, 4), +b.slice(5, 7) - 1, +b.slice(8, 10));
  return Math.round((d2 - d1) / 86400000);
}

export function sumarDiasISO(fecha, n) {
  const d = new Date(Date.UTC(+fecha.slice(0, 4), +fecha.slice(5, 7) - 1, +fecha.slice(8, 10)));
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/**
 * Días de atraso de una devolución.
 * vence: fecha límite (YYYY-MM-DD, se puede devolver hasta el fin de ese día);
 * devuelto: fecha-hora ISO local de la devolución ("2027-03-05T10:30");
 * toleranciaHoras: horas de gracia después de la medianoche del día siguiente al vencimiento.
 */
export function diasAtraso(vence, devuelto, toleranciaHoras = 0) {
  if (!vence || !devuelto) return 0;
  const fecha = devuelto.slice(0, 10);
  let dias = diasEntreISO(vence, fecha);
  if (dias <= 0) return 0;
  const hora = Number(devuelto.slice(11, 13) || 0) + Number(devuelto.slice(14, 16) || 0) / 60;
  if (dias === 1 && hora < Number(toleranciaHoras || 0)) return 0;
  return dias;
}

/** Multa por atraso: días × el mayor entre el monto fijo por día y el % del alquiler por día. */
export function multaAtraso(dias, penalidades = {}, montoAlquiler = 0) {
  if (!dias || dias <= 0) return 0;
  const fijo = Number(penalidades.atrasoPorDia) || 0;
  const pct = Math.round(((Number(penalidades.atrasoPctPorDia) || 0) / 100) * (Number(montoAlquiler) || 0));
  return dias * Math.max(fijo, pct);
}

/** Monto de un daño según la tabla: monto fijo o % del valor de reposición (se usa el mayor). */
export function montoDano(tipoDano, valorReposicion = 0) {
  if (!tipoDano) return 0;
  const fijo = Number(tipoDano.monto) || 0;
  const pct = Math.round(((Number(tipoDano.pctReposicion) || 0) / 100) * (Number(valorReposicion) || 0));
  return Math.max(fijo, pct);
}

/**
 * Totales de un check-in.
 * items: [{ estado: "ok"|"faltante"|"dañado", danos: [{ monto }], valorReposicion }]
 * Un faltante se cobra por su valor de reposición (si no se cargó un daño explícito).
 */
export function totalesDevolucion(items = [], { dias = 0, penalidades = {}, montoAlquiler = 0 } = {}) {
  let totalDanos = 0;
  let faltantes = 0;
  let danados = 0;
  for (const it of items) {
    const suma = (it.danos || []).reduce((s, d) => s + (Number(d.monto) || 0), 0);
    if (it.estado === "faltante") {
      faltantes++;
      totalDanos += suma || Number(it.valorReposicion) || 0;
    } else if (it.estado === "dañado") {
      danados++;
      totalDanos += suma;
    }
  }
  const multa = multaAtraso(dias, penalidades, montoAlquiler);
  return { totalDanos, multa, total: totalDanos + multa, faltantes, danados };
}

/** PIN numérico de n dígitos (por defecto 6), sin ceros a la izquierda perdidos. */
export function generarPin(n = 6, aleatorio = Math.random) {
  let s = "";
  for (let i = 0; i < n; i++) s += Math.floor(aleatorio() * 10);
  return s;
}

export function pinValido(esperado, ingresado) {
  return Boolean(esperado) && String(esperado).trim() === String(ingresado || "").replace(/\D/g, "");
}

/**
 * ¿Se puede entregar la reserva? Devuelve la lista de impedimentos ([] = sí).
 * unidades: docs de las unidades de la reserva; garantia: doc de garantía retenida (o null).
 */
export function impedimentosSalida(reserva, unidades = [], { politicas = {}, garantia = null, hoy = "" } = {}) {
  const r = [];
  if (!reserva) return ["No se encontró la reserva."];
  if (reserva.anulado || reserva.estado === "cancelada") r.push("La reserva está anulada o cancelada.");
  if (["retirada", "devuelta", "cerrada"].includes(reserva.estado)) r.push(`La reserva ya está ${reserva.estado}.`);
  for (const u of unidades) {
    if (!u) continue;
    if (u.estado !== "lista_retiro") r.push(`La prenda ${u.codigo} no está lista para retiro (estado: ${u.estado || "—"}).`);
  }
  if (politicas.saldoAntesDeRetiro !== false && Number(reserva.saldo) > 0) r.push(`Tiene saldo pendiente de Gs. ${Number(reserva.saldo).toLocaleString("es-PY")}.`);
  const g = Number(reserva.totales?.garantia) || 0;
  if (g > 0 && (!garantia || garantia.estado !== "retenida")) r.push("Falta cobrar la garantía (Caja → Garantías).");
  if (hoy && reserva.fechas?.retiro && hoy < reserva.fechas.retiro) r.push(`La fecha de retiro es el ${reserva.fechas.retiro}.`);
  return r;
}

/** Ítems del checklist a partir de las líneas de la reserva (una fila por pieza o accesorio). */
export function itemsDeReserva(reserva) {
  const items = [];
  for (const l of reserva?.lineas || []) {
    if (l.tipo === "unidad") items.push({ tipo: "unidad", unidadId: l.unidadId, codigo: l.codigo || "", descripcion: l.descripcion || "", cantidad: 1, escaneado: false, estado: "ok", danos: [] });
    else if (l.tipo === "producto") items.push({ tipo: "producto", productoId: l.productoId, codigo: l.codigo || "", descripcion: l.descripcion || "", cantidad: Number(l.cantidad) || 1, escaneado: false, estado: "ok", danos: [] });
    else if (l.tipo === "kit") {
      if (Array.isArray(l.items) && l.items.length) for (const k of l.items) items.push({ tipo: "producto", productoId: k.productoId, codigo: k.codigo || "", descripcion: k.descripcion || l.descripcion || "", cantidad: Number(k.cantidad) || 1, kit: l.descripcion || "", escaneado: false, estado: "ok", danos: [] });
      else items.push({ tipo: "kit", kitId: l.kitId || "", codigo: l.codigo || "", descripcion: l.descripcion || "Kit", cantidad: Number(l.cantidad) || 1, escaneado: false, estado: "ok", danos: [] });
    }
  }
  return items;
}

/** Marca como escaneado el ítem cuyo código coincide. Devuelve el índice o -1. */
export function marcarEscaneo(items, codigo) {
  const c = String(codigo || "").trim().toUpperCase();
  const i = items.findIndex((it) => !it.escaneado && String(it.codigo || "").toUpperCase() === c);
  if (i >= 0) items[i].escaneado = true;
  return i;
}

/**
 * Órdenes de taller que hay que abrir después de un check-in, por unidad.
 * - lavandería siempre;
 * - descostura si en la reserva hubo ajustes reversibles en esa prenda;
 * - reparación si volvió dañada.
 */
export function ordenesDespuesDeDevolucion(reserva, items = []) {
  const ordenes = [];
  for (const it of items.filter((x) => x.tipo === "unidad" && x.estado !== "faltante")) {
    const linea = (reserva?.lineas || []).find((l) => l.unidadId === it.unidadId) || {};
    const reversibles = (linea.ajustes || []).filter((a) => a.reversible !== false);
    if (reversibles.length) ordenes.push({ unidadId: it.unidadId, codigo: it.codigo, tipo: "descostura", descripcion: `Volver a la medida original: ${reversibles.map((a) => a.descripcion).join("; ")}` });
    if (it.estado === "dañado") ordenes.push({ unidadId: it.unidadId, codigo: it.codigo, tipo: "reparacion", descripcion: (it.danos || []).map((d) => d.descripcion || d.nombre).filter(Boolean).join("; ") || "Reparar daños de la devolución" });
    ordenes.push({ unidadId: it.unidadId, codigo: it.codigo, tipo: "lavanderia", descripcion: "Limpieza y planchado después del alquiler" });
  }
  return ordenes;
}

/**
 * Cascada de conflictos: reservas futuras afectadas por una unidad dañada, atrasada o perdida.
 * bloqueos: bloqueos activos de esa unidad. Devuelve los de otras reservas que empiezan desde hoy.
 */
export function reservasAfectadas(bloqueos = [], { unidadId, reservaActual, hoy }) {
  return bloqueos
    .filter((b) => b.unidadId === unidadId && b.activo !== false && b.reservaId !== reservaActual && String(b.hasta || "") >= hoy)
    .sort((a, b) => String(a.desde).localeCompare(String(b.desde)));
}

/**
 * Reemplazos posibles para una unidad en un rango: misma clase de prenda (modelo, o tipo + talle),
 * en un estado que permita alquilarla y sin bloqueos que se superpongan.
 */
export function sugerirReemplazosLocal(unidad, { desde, hasta }, unidades = [], bloqueos = []) {
  const NO = new Set(["baja", "vendida", "perdida", "en_reparacion", "outlet"]);
  const ocupada = (id) => bloqueos.some((b) => b.unidadId === id && b.activo !== false && !(b.hasta < desde || b.desde > hasta));
  const candidatas = unidades.filter((u) => u.id !== unidad.id && !u.anulado && !NO.has(u.estado) && !ocupada(u.id));
  const puntaje = (u) => (u.modeloId === unidad.modeloId ? 4 : 0) + (u.talle === unidad.talle ? 2 : 0) + (u.color && u.color === unidad.color ? 1 : 0) + (u.tipo === unidad.tipo ? 1 : 0);
  return candidatas
    .filter((u) => u.modeloId === unidad.modeloId || (u.tipo === unidad.tipo && u.talle === unidad.talle))
    .map((u) => ({ ...u, puntaje: puntaje(u) }))
    .sort((a, b) => b.puntaje - a.puntaje)
    .slice(0, 8);
}
