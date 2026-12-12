// Reportes y análisis: cálculos puros (se prueban con node). Cada función recibe los datos ya leídos y los
// filtros { desde, hasta, sucursalId } y devuelve { filas, kpis, grafico } listos para pintar o exportar.

import { roiUnidad } from "../catalogo/servicio.js";

const n = (v) => Math.round(Number(v) || 0);
const vivo = (d) => d && !d.anulado && d.estado !== "anulado" && d.estado !== "anulada";
const fechaDe = (d) => String(d.fecha || d._creadoEn || "").slice(0, 10);
const enRango = (f, { desde, hasta }) => (!desde || f >= desde) && (!hasta || f <= hasta);
const deSuc = (suc) => (d) => !suc || !d.sucursalId || d.sucursalId === suc;
const pct = (a, b) => (b ? Math.round((a / b) * 1000) / 10 : 0);
const RESERVA_VALIDA = (r) => vivo(r) && !["presupuesto", "cancelada"].includes(r.estado);

export function dias(desde, hasta) {
  const out = [];
  const d = new Date(`${desde}T12:00:00`);
  const fin = new Date(`${hasta}T12:00:00`);
  while (d <= fin && out.length < 1000) {
    out.push(d.toISOString().slice(0, 10));
    d.setDate(d.getDate() + 1);
  }
  return out;
}

export function esFinDeSemana(iso) {
  const d = new Date(`${iso}T12:00:00`).getDay();
  return d === 0 || d === 6;
}

/** Días de [a1,a2] ∩ [b1,b2] (inclusive). */
export function diasSuperpuestos(a1, a2, b1, b2) {
  const ini = a1 > b1 ? a1 : b1;
  const fin = a2 < b2 ? a2 : b2;
  if (ini > fin) return 0;
  return Math.round((new Date(`${fin}T12:00:00`) - new Date(`${ini}T12:00:00`)) / 864e5) + 1;
}

const unidadesActivas = (unidades, suc) => (unidades || []).filter((u) => !u.anulado && !["vendida", "baja", "perdida"].includes(u.estado)).filter(deSuc(suc));

/**
 * Ocupación: días bloqueados (reserva + días de prueba, ajuste y lavado) sobre días del período, por unidad.
 * Y ocupación de fin de semana: en cada sábado y domingo, qué % del inventario estaba comprometido.
 */
export function ocupacion({ unidades = [], bloqueos = [] }, f) {
  const us = unidadesActivas(unidades, f.sucursalId);
  const periodo = dias(f.desde, f.hasta);
  const total = periodo.length;
  const bs = bloqueos.filter((b) => b.activo !== false && !b.anulado);
  const filas = us.map((u) => {
    const propios = bs.filter((b) => b.unidadId === u.id);
    const ocupados = new Set();
    for (const b of propios) for (const d of periodo) if (d >= b.desde && d <= b.hasta) ocupados.add(d);
    return { codigo: u.codigo, modelo: u.modeloNombre || "", talle: u.talle || "", diasOcupados: ocupados.size, diasPeriodo: total, ocupacionPct: pct(ocupados.size, total) };
  }).sort((a, b) => b.ocupacionPct - a.ocupacionPct);
  const findes = periodo.filter(esFinDeSemana);
  const porFinde = findes.map((d) => us.filter((u) => bs.some((b) => b.unidadId === u.id && d >= b.desde && d <= b.hasta)).length);
  const ocupFinde = findes.length && us.length ? pct(porFinde.reduce((a, x) => a + x, 0), findes.length * us.length) : 0;
  const ocupGeneral = pct(filas.reduce((a, x) => a + x.diasOcupados, 0), total * us.length);
  return {
    filas,
    kpis: [
      { titulo: "Ocupación del período", valor: `${ocupGeneral} %`, tono: "info" },
      { titulo: "Ocupación de fines de semana", valor: `${ocupFinde} %`, tono: "acento" },
      { titulo: "Prendas activas", valor: String(us.length), tono: "neutro" },
      { titulo: "Sin uso en el período", valor: String(filas.filter((x) => !x.diasOcupados).length), tono: "aviso" },
    ],
    grafico: findes.map((d, i) => ({ etiqueta: d.slice(5), valor: us.length ? pct(porFinde[i], us.length) : 0 })).slice(-16),
    graficoSufijo: " %",
    columnas: [["codigo", "Código"], ["modelo", "Modelo"], ["talle", "Talle"], ["diasOcupados", "Días ocupados"], ["diasPeriodo", "Días del período"], ["ocupacionPct", "Ocupación %"]],
  };
}

/** ROI por unidad, modelo o talle (acumulado de toda la vida de la prenda). */
export function roi({ unidades = [] }, f, agrupar = "unidad") {
  const us = (unidades || []).filter((u) => !u.anulado).filter(deSuc(f.sucursalId));
  const porUnidad = us.map((u) => ({ u, r: roiUnidad(u) }));
  let filas;
  if (agrupar === "unidad") {
    filas = porUnidad.map(({ u, r }) => ({ clave: u.codigo, modelo: u.modeloNombre || "", talle: u.talle || "", estado: u.estado || "", costo: r.costo, ingresos: r.ingresos, mantenimiento: r.costos, ganancia: r.ganancia, roiPct: r.roiPct ?? "", usos: r.usos, sugerencia: r.sugerirOutlet ? r.motivoOutlet : "" }));
  } else {
    const grupos = {};
    for (const { u, r } of porUnidad) {
      const k = agrupar === "modelo" ? u.modeloNombre || u.modeloId || "Sin modelo" : u.talle || "Sin talle";
      const g = (grupos[k] ||= { clave: k, unidades: 0, costo: 0, ingresos: 0, mantenimiento: 0, ganancia: 0, usos: 0 });
      g.unidades += 1;
      g.costo += r.costo;
      g.ingresos += r.ingresos;
      g.mantenimiento += r.costos;
      g.ganancia += r.ganancia;
      g.usos += r.usos;
    }
    filas = Object.values(grupos).map((g) => ({ ...g, roiPct: g.costo ? pct(g.ganancia, g.costo) : "" }));
  }
  filas.sort((a, b) => (Number(b.roiPct) || -1e9) - (Number(a.roiPct) || -1e9));
  const tot = porUnidad.reduce((a, { r }) => ({ costo: a.costo + r.costo, ingresos: a.ingresos + r.ingresos, mant: a.mant + r.costos }), { costo: 0, ingresos: 0, mant: 0 });
  return {
    filas,
    kpis: [
      { titulo: "Inversión en prendas", valor: tot.costo, dinero: true, tono: "neutro" },
      { titulo: "Ingresos acumulados", valor: tot.ingresos, dinero: true, tono: "ok" },
      { titulo: "Mantenimiento acumulado", valor: tot.mant, dinero: true, tono: "aviso" },
      { titulo: "ROI global", valor: `${tot.costo ? pct(tot.ingresos - tot.mant - tot.costo, tot.costo) : 0} %`, tono: "info" },
      { titulo: "Sugeridas para outlet", valor: String(porUnidad.filter(({ r }) => r.sugerirOutlet).length), tono: "acento" },
    ],
    grafico: filas.slice(0, 12).map((x) => ({ etiqueta: String(x.clave).slice(0, 14), valor: Number(x.roiPct) || 0 })),
    graficoSufijo: " %",
    columnas: agrupar === "unidad"
      ? [["clave", "Código"], ["modelo", "Modelo"], ["talle", "Talle"], ["estado", "Estado"], ["costo", "Costo", "gs"], ["ingresos", "Ingresos", "gs"], ["mantenimiento", "Mantenimiento", "gs"], ["ganancia", "Ganancia", "gs"], ["roiPct", "ROI %"], ["usos", "Usos"], ["sugerencia", "Sugerencia"]]
      : [["clave", agrupar === "modelo" ? "Modelo" : "Talle"], ["unidades", "Unidades"], ["costo", "Costo", "gs"], ["ingresos", "Ingresos", "gs"], ["mantenimiento", "Mantenimiento", "gs"], ["ganancia", "Ganancia", "gs"], ["roiPct", "ROI %"], ["usos", "Usos"]],
  };
}

/** Rotación: alquileres por prenda y modelo en el período (reservas con evento en el rango). */
export function rotacion({ reservas = [], unidades = [] }, f) {
  const rs = reservas.filter(RESERVA_VALIDA).filter(deSuc(f.sucursalId)).filter((r) => enRango(r.evento?.fecha || r.fechas?.evento || fechaDe(r), f));
  const conteo = {};
  for (const r of rs) for (const l of (r.lineas || []).filter((x) => x.tipo === "unidad" && x.unidadId)) conteo[l.unidadId] = (conteo[l.unidadId] || 0) + 1;
  const us = unidadesActivas(unidades, f.sucursalId);
  const filas = us.map((u) => ({ codigo: u.codigo, modelo: u.modeloNombre || "", talle: u.talle || "", alquileres: conteo[u.id] || 0, usosTotales: n(u.usos), limiteUsos: n(u.limiteUsos) || "" })).sort((a, b) => b.alquileres - a.alquileres);
  const porModelo = {};
  for (const x of filas) porModelo[x.modelo || "Sin modelo"] = (porModelo[x.modelo || "Sin modelo"] || 0) + x.alquileres;
  const total = filas.reduce((a, x) => a + x.alquileres, 0);
  return {
    filas,
    kpis: [
      { titulo: "Alquileres en el período", valor: String(total), tono: "info" },
      { titulo: "Rotación media por prenda", valor: us.length ? (total / us.length).toFixed(2) : "0", tono: "acento" },
      { titulo: "Prendas sin alquilar", valor: String(filas.filter((x) => !x.alquileres).length), tono: "aviso" },
    ],
    grafico: Object.entries(porModelo).sort((a, b) => b[1] - a[1]).slice(0, 12).map(([k, v]) => ({ etiqueta: k.slice(0, 14), valor: v })),
    columnas: [["codigo", "Código"], ["modelo", "Modelo"], ["talle", "Talle"], ["alquileres", "Alquileres"], ["usosTotales", "Usos totales"], ["limiteUsos", "Límite de usos"]],
  };
}

/** Costo de mantenimiento por ciclo: taller + lavandería del período / devoluciones del período. */
export function mantenimiento({ ordenesTaller = [], entregas = [] }, f) {
  const os = ordenesTaller.filter(vivo).filter((o) => o.estado === "terminada").filter(deSuc(f.sucursalId)).filter((o) => enRango(String(o.terminadaEn || o.fechaFin || fechaDe(o)).slice(0, 10), f));
  const devs = entregas.filter(vivo).filter((e) => e.tipo === "devolucion").filter(deSuc(f.sucursalId)).filter((e) => enRango(fechaDe(e), f));
  const porTipo = {};
  for (const o of os) {
    const t = (porTipo[o.tipo || "otro"] ||= { tipo: o.tipo || "otro", ordenes: 0, costo: 0 });
    t.ordenes += 1;
    t.costo += n(o.costo);
  }
  const costo = os.reduce((a, o) => a + n(o.costo), 0);
  const filas = Object.values(porTipo).map((t) => ({ ...t, promedio: t.ordenes ? Math.round(t.costo / t.ordenes) : 0 })).sort((a, b) => b.costo - a.costo);
  return {
    filas,
    kpis: [
      { titulo: "Costo de taller y lavado", valor: costo, dinero: true, tono: "aviso" },
      { titulo: "Devoluciones (ciclos)", valor: String(devs.length), tono: "info" },
      { titulo: "Costo por ciclo", valor: devs.length ? Math.round(costo / devs.length) : 0, dinero: true, tono: "acento" },
      { titulo: "Órdenes terminadas", valor: String(os.length), tono: "neutro" },
    ],
    grafico: filas.map((x) => ({ etiqueta: x.tipo, valor: x.costo })),
    graficoDinero: true,
    columnas: [["tipo", "Tipo de orden"], ["ordenes", "Órdenes"], ["costo", "Costo", "gs"], ["promedio", "Promedio por orden", "gs"]],
  };
}

/** Índice de retención de garantías: de las garantías cerradas, cuántas se aplicaron (total o parcial) a daños. */
export function garantias({ garantias: gs = [] }, f) {
  const lista = gs.filter((g) => !g.anulado).filter(deSuc(f.sucursalId)).filter((g) => enRango(fechaDe(g), f));
  const aplicado = (g) => (g.aplicaciones || []).reduce((a, x) => a + n(x.monto), 0);
  const cerradas = lista.filter((g) => ["devuelta", "aplicada", "parcial"].includes(g.estado) && g.estado !== "retenida");
  const conCargo = cerradas.filter((g) => aplicado(g) > 0 || g.estado === "aplicada");
  const vigentes = lista.filter((g) => (g.estado || "retenida") === "retenida");
  const filas = lista.map((g) => ({ numero: g.numero || "", fecha: fechaDe(g), cliente: g.clienteNombre || "", reserva: g.reservaNumero || "", monto: n(g.monto), aplicado: aplicado(g), devuelto: n(g.devueltoMonto), estado: g.estado || "retenida" }));
  const motivos = {};
  for (const g of lista) for (const a of g.aplicaciones || []) motivos[a.motivo || "otro"] = (motivos[a.motivo || "otro"] || 0) + n(a.monto);
  return {
    filas,
    kpis: [
      { titulo: "Índice de retención", valor: `${pct(conCargo.length, cerradas.length)} %`, tono: conCargo.length ? "aviso" : "ok" },
      { titulo: "Retenido por daños", valor: lista.reduce((a, g) => a + aplicado(g), 0), dinero: true, tono: "error" },
      { titulo: "Garantías vigentes", valor: vigentes.reduce((a, g) => a + n(g.monto), 0), dinero: true, tono: "acento" },
      { titulo: "Garantías del período", valor: String(lista.length), tono: "neutro" },
    ],
    grafico: Object.entries(motivos).sort((a, b) => b[1] - a[1]).slice(0, 10).map(([k, v]) => ({ etiqueta: k.slice(0, 16), valor: v })),
    graficoDinero: true,
    columnas: [["numero", "Número"], ["fecha", "Fecha", "fecha"], ["cliente", "Cliente"], ["reserva", "Reserva"], ["monto", "Monto", "gs"], ["aplicado", "Aplicado a daños", "gs"], ["devuelto", "Devuelto", "gs"], ["estado", "Estado"]],
  };
}

/** Atrasos en devoluciones: entregas de devolución con días de atraso + reservas todavía afuera y vencidas. */
export function atrasos({ entregas = [], reservas = [] }, f, hoy = new Date().toISOString().slice(0, 10)) {
  const devs = entregas.filter(vivo).filter((e) => e.tipo === "devolucion" && n(e.atrasoDias) > 0).filter(deSuc(f.sucursalId)).filter((e) => enRango(fechaDe(e), f));
  const abiertas = reservas.filter(vivo).filter((r) => r.estado === "retirada" && r.fechas?.devolucion && r.fechas.devolucion < hoy).filter(deSuc(f.sucursalId));
  const filas = [
    ...devs.map((e) => ({ reserva: e.reservaNumero || e.reservaId || "", cliente: e.clienteNombre || "", vencia: e.vencia || "", devuelto: fechaDe(e), dias: n(e.atrasoDias), multa: n(e.multaAtraso), situacion: "devuelta" })),
    ...abiertas.map((r) => ({ reserva: r.numero, cliente: r.clienteNombre || "", vencia: r.fechas.devolucion, devuelto: "", dias: Math.round((new Date(`${hoy}T12:00:00`) - new Date(`${r.fechas.devolucion}T12:00:00`)) / 864e5), multa: 0, situacion: "sin devolver" })),
  ].sort((a, b) => b.dias - a.dias);
  const porCliente = {};
  for (const x of filas) porCliente[x.cliente || "—"] = (porCliente[x.cliente || "—"] || 0) + x.dias;
  return {
    filas,
    kpis: [
      { titulo: "Devoluciones con atraso", valor: String(devs.length), tono: "aviso" },
      { titulo: "Todavía sin devolver", valor: String(abiertas.length), tono: abiertas.length ? "error" : "ok" },
      { titulo: "Días de atraso", valor: String(filas.reduce((a, x) => a + x.dias, 0)), tono: "neutro" },
      { titulo: "Multas cobradas", valor: devs.reduce((a, e) => a + n(e.multaAtraso), 0), dinero: true, tono: "ok" },
    ],
    grafico: Object.entries(porCliente).sort((a, b) => b[1] - a[1]).slice(0, 10).map(([k, v]) => ({ etiqueta: k.slice(0, 16), valor: v })),
    columnas: [["reserva", "Reserva"], ["cliente", "Cliente"], ["vencia", "Vencía", "fecha"], ["devuelto", "Devuelto", "fecha"], ["dias", "Días"], ["multa", "Multa", "gs"], ["situacion", "Situación"]],
  };
}

/** Cuentas por cobrar: saldos de reservas vivas, facturas a crédito con saldo y ventas sin cobrar, por antigüedad. */
export function cuentasPorCobrar({ reservas = [], facturas = [], ventas = [], cobros = [] }, f, hoy = new Date().toISOString().slice(0, 10)) {
  const antig = (fecha) => {
    if (!fecha || fecha >= hoy) return "Por vencer";
    const d = Math.round((new Date(`${hoy}T12:00:00`) - new Date(`${fecha}T12:00:00`)) / 864e5);
    return d <= 30 ? "1-30 días" : d <= 60 ? "31-60 días" : d <= 90 ? "61-90 días" : "Más de 90 días";
  };
  const cobradoVenta = (v) => cobros.filter((c) => c.ventaId === v.id && vivo(c)).reduce((a, c) => a + n(c.monto), 0);
  const filas = [
    ...reservas.filter(RESERVA_VALIDA).filter((r) => !["cerrada"].includes(r.estado) && n(r.saldo) > 0).filter(deSuc(f.sucursalId))
      .map((r) => ({ origen: "Reserva", numero: r.numero, cliente: r.clienteNombre || "", vence: r.fechas?.retiro || "", saldo: n(r.saldo), antiguedad: antig(r.fechas?.retiro) })),
    ...facturas.filter(vivo).filter((x) => x.condicion === "credito" && n(x.saldo) > 0).filter(deSuc(f.sucursalId))
      .map((x) => ({ origen: "Factura crédito", numero: x.numero, cliente: x.razonSocial || "", vence: x.vencimiento || "", saldo: n(x.saldo), antiguedad: antig(x.vencimiento) })),
    ...ventas.filter(vivo).filter(deSuc(f.sucursalId)).map((v) => ({ v, s: n(v.total) - cobradoVenta(v) })).filter(({ s }) => s > 0)
      .map(({ v, s }) => ({ origen: "Venta", numero: v.numero, cliente: v.clienteNombre || "", vence: v.fecha || "", saldo: s, antiguedad: antig(v.fecha) })),
  ].sort((a, b) => String(a.vence).localeCompare(String(b.vence)));
  const tramos = ["Por vencer", "1-30 días", "31-60 días", "61-90 días", "Más de 90 días"].map((t) => ({ etiqueta: t, valor: filas.filter((x) => x.antiguedad === t).reduce((a, x) => a + x.saldo, 0) }));
  return {
    filas,
    kpis: [
      { titulo: "Total por cobrar", valor: filas.reduce((a, x) => a + x.saldo, 0), dinero: true, tono: "aviso" },
      { titulo: "Vencido", valor: filas.filter((x) => x.antiguedad !== "Por vencer").reduce((a, x) => a + x.saldo, 0), dinero: true, tono: "error" },
      { titulo: "Documentos", valor: String(filas.length), tono: "neutro" },
    ],
    grafico: tramos,
    graficoDinero: true,
    columnas: [["origen", "Origen"], ["numero", "Número"], ["cliente", "Cliente"], ["vence", "Vence / retiro", "fecha"], ["saldo", "Saldo", "gs"], ["antiguedad", "Antigüedad"]],
  };
}

/** Temporada de una fecha según la configuración de tarifas ({ nombre, desde: "MM-DD", hasta: "MM-DD" }). */
export function temporadaDe(fecha, temporadas = []) {
  const md = String(fecha).slice(5, 10);
  for (const t of temporadas || []) {
    if (!t?.desde || !t?.hasta) continue;
    const dentro = t.desde <= t.hasta ? md >= t.desde && md <= t.hasta : md >= t.desde || md <= t.hasta;
    if (dentro) return t.nombre || "Temporada";
  }
  return "Normal";
}

const NOMBRES_CONCEPTO = { sena: "Señas", saldo: "Saldos de alquiler", extra: "Cargos adicionales", multa: "Multas por atraso", dano: "Cargos por daños", venta: "Ventas", delivery: "Delivery", otro: "Otros" };

/** Ingresos por concepto, por mes y por temporada (cobros del período; la garantía no es ingreso). */
export function ingresos({ cobros = [] }, f, temporadas = []) {
  const cs = cobros.filter(vivo).filter(deSuc(f.sucursalId)).filter((c) => enRango(fechaDe(c), f)).filter((c) => !["garantia", "devolucionGarantia", "devolucion"].includes(c.concepto));
  const porConcepto = {};
  const porMes = {};
  const porTemporada = {};
  for (const c of cs) {
    const m = n(c.monto);
    porConcepto[c.concepto || "otro"] = (porConcepto[c.concepto || "otro"] || 0) + m;
    porMes[fechaDe(c).slice(0, 7)] = (porMes[fechaDe(c).slice(0, 7)] || 0) + m;
    const t = temporadaDe(fechaDe(c), temporadas);
    porTemporada[t] = (porTemporada[t] || 0) + m;
  }
  const total = cs.reduce((a, c) => a + n(c.monto), 0);
  const filas = [
    ...Object.entries(porConcepto).map(([k, v]) => ({ agrupacion: "Concepto", clave: NOMBRES_CONCEPTO[k] || k, monto: v, participacion: pct(v, total) })),
    ...Object.entries(porTemporada).map(([k, v]) => ({ agrupacion: "Temporada", clave: k, monto: v, participacion: pct(v, total) })),
    ...Object.entries(porMes).sort().map(([k, v]) => ({ agrupacion: "Mes", clave: k, monto: v, participacion: pct(v, total) })),
  ];
  return {
    filas,
    kpis: [
      { titulo: "Ingresos del período", valor: total, dinero: true, tono: "ok" },
      { titulo: "Alquiler (seña + saldo)", valor: (porConcepto.sena || 0) + (porConcepto.saldo || 0), dinero: true, tono: "info" },
      { titulo: "Multas y daños", valor: (porConcepto.multa || 0) + (porConcepto.dano || 0), dinero: true, tono: "aviso" },
      { titulo: "Ventas", valor: porConcepto.venta || 0, dinero: true, tono: "acento" },
    ],
    grafico: Object.entries(porMes).sort().map(([k, v]) => ({ etiqueta: k, valor: v })),
    graficoDinero: true,
    columnas: [["agrupacion", "Agrupado por"], ["clave", "Clave"], ["monto", "Monto", "gs"], ["participacion", "% del total"]],
  };
}

/** Ranking de modelos: alquileres e ingresos por modelo en el período. */
export function rankingModelos({ reservas = [] }, f) {
  const rs = reservas.filter(RESERVA_VALIDA).filter(deSuc(f.sucursalId)).filter((r) => enRango(r.evento?.fecha || r.fechas?.evento || fechaDe(r), f));
  const m = {};
  for (const r of rs) {
    for (const l of (r.lineas || []).filter((x) => x.tipo === "unidad")) {
      const k = l.modeloNombre || String(l.descripcion || "").split("·")[0].trim() || l.modeloId || "Sin modelo";
      const g = (m[k] ||= { modelo: k, alquileres: 0, ingresos: 0, eventos: new Set() });
      g.alquileres += 1;
      g.ingresos += n(l.precio);
      if (r.evento?.tipo || r.evento?.nombre) g.eventos.add(r.evento.tipo || "evento");
    }
  }
  const filas = Object.values(m).map((g) => ({ modelo: g.modelo, alquileres: g.alquileres, ingresos: g.ingresos, ticketMedio: g.alquileres ? Math.round(g.ingresos / g.alquileres) : 0 })).sort((a, b) => b.alquileres - a.alquileres || b.ingresos - a.ingresos);
  filas.forEach((x, i) => (x.puesto = i + 1));
  return {
    filas,
    kpis: [
      { titulo: "Modelos alquilados", valor: String(filas.length), tono: "info" },
      { titulo: "Más alquilado", valor: filas[0]?.modelo || "—", tono: "acento" },
      { titulo: "Ticket medio", valor: filas.length ? Math.round(filas.reduce((a, x) => a + x.ingresos, 0) / Math.max(1, filas.reduce((a, x) => a + x.alquileres, 0))) : 0, dinero: true, tono: "ok" },
    ],
    grafico: filas.slice(0, 12).map((x) => ({ etiqueta: x.modelo.slice(0, 14), valor: x.alquileres })),
    columnas: [["puesto", "#"], ["modelo", "Modelo"], ["alquileres", "Alquileres"], ["ingresos", "Ingresos", "gs"], ["ticketMedio", "Ticket medio", "gs"]],
  };
}
