// Facturación: reglas de negocio. Las funciones "calcular…", "datos…", "cdc…" y "puede…" son puras (se prueban
// con node). Las "op…" arman las operaciones del lote para ctx.db.escribir y piden el número de factura
// (por eso son async y reciben ctx), pero no escriben nada: el que llama decide cuándo guardar.
//
// Reglas del rubro (Paraguay):
// - Alquiler de prendas y venta: IVA 10 % incluido en el precio.
// - La GARANTÍA nunca se factura (es un depósito en custodia, pasivo). Si se aplica a un daño, se factura el
//   cargo por daño (cobro con concepto "dano"), no la garantía.
// - Seña: según Configuración → Políticas → facturarSena:
//     "alCobrar" (defecto): factura por la seña al cobrarla y otra por el saldo al retiro.
//     "alRetiro": la seña queda con recibo y se factura junto con el saldo (una sola factura al retiro).
// - Una factura aprobada por SIFEN no se anula: se cancela en SIFEN (evento, dentro de las 48 h) o se emite
//   una nota de crédito.

import { calcularDV, redondear, hoyISO } from "../../nucleo/utils.js";
import { siguienteNumero } from "../../nucleo/numeracion.js";

export const TASAS = [10, 5, 0];

export const CONCEPTOS = {
  sena: "Seña de alquiler",
  saldo: "Saldo de alquiler",
  alquiler: "Alquiler de prenda",
  extra: "Cargo adicional",
  multa: "Multa por atraso en la devolución",
  dano: "Cargo por daño de prenda",
  venta: "Venta",
  delivery: "Servicio de delivery",
};

export const CONCEPTOS_NO_FACTURABLES = ["garantia", "devolucionGarantia", "devolucion"];

export const MOTIVOS_NC = [
  { value: 1, label: "Devolución y ajuste de precios" },
  { value: 2, label: "Devolución" },
  { value: 3, label: "Descuento" },
  { value: 4, label: "Bonificación" },
  { value: 5, label: "Crédito incobrable" },
  { value: 6, label: "Recupero de costo" },
  { value: 7, label: "Recupero de gasto" },
  { value: 8, label: "Ajuste de precio" },
];

export const ESTADOS_SIFEN = {
  no_aplica: { nombre: "Timbrado impreso", tono: "neutro" },
  pendiente: { nombre: "Pendiente de envío", tono: "aviso" },
  enviando: { nombre: "Enviando / sin confirmar", tono: "aviso" },
  aprobado: { nombre: "Aprobado SIFEN", tono: "ok" },
  rechazado: { nombre: "Rechazado SIFEN", tono: "error" },
  cancelado: { nombre: "Cancelado en SIFEN", tono: "neutro" },
};

const n = (v) => Math.round(Number(v) || 0);

/**
 * Totales de IVA de líneas con precio IVA INCLUIDO: [{ cantidad, precio, iva: 10|5|0, descuento? }].
 * El IVA se calcula por tasa sobre el total de cada tasa (total/11 para 10 %, total/21 para 5 %), redondeado
 * a guaraníes enteros, como lo hace SIFEN en los subtotales.
 */
export function calcularIva(lineas = []) {
  const r = { gravada10: 0, iva10: 0, gravada5: 0, iva5: 0, exenta: 0, total10: 0, total5: 0, total: 0, totalIva: 0 };
  for (const l of lineas || []) {
    const sub = n((Number(l.cantidad) || 0) * (Number(l.precio) || 0) - (Number(l.descuento) || 0));
    const tasa = Number(l.iva ?? 10);
    if (tasa === 10) r.total10 += sub;
    else if (tasa === 5) r.total5 += sub;
    else r.exenta += sub;
  }
  r.iva10 = Math.round(r.total10 / 11);
  r.iva5 = Math.round(r.total5 / 21);
  r.gravada10 = r.total10 - r.iva10;
  r.gravada5 = r.total5 - r.iva5;
  r.total = r.total10 + r.total5 + r.exenta;
  r.totalIva = r.iva10 + r.iva5;
  return r;
}

export function subtotalLinea(l) {
  return n((Number(l.cantidad) || 0) * (Number(l.precio) || 0) - (Number(l.descuento) || 0));
}

/** Valida líneas de factura. Devuelve "" o el mensaje de error. */
export function validarLineas(lineas = []) {
  const validas = (lineas || []).filter((l) => String(l.descripcion || "").trim() || Number(l.precio));
  if (!validas.length) return "La factura no tiene líneas.";
  for (const [i, l] of validas.entries()) {
    if (!String(l.descripcion || "").trim()) return `La línea ${i + 1} no tiene descripción.`;
    if (!(Number(l.cantidad) > 0)) return `La línea ${i + 1} tiene cantidad 0.`;
    if (!(Number(l.precio) > 0)) return `La línea ${i + 1} tiene precio 0.`;
    if (!TASAS.includes(Number(l.iva ?? 10))) return `La línea ${i + 1} tiene una tasa de IVA no válida.`;
  }
  return "";
}

/** Datos del receptor a partir de la ficha de clienta (usa RUC/razón social de facturación si los cargó). */
export function receptorDeCliente(cliente = {}) {
  const nombre = [cliente.nombre, cliente.apellido].filter(Boolean).join(" ").trim();
  const conRuc = String(cliente.rucFactura || (cliente.tipoDocumento === "ruc" ? cliente.documento : "") || "").trim();
  if (conRuc) {
    const [ruc, dv] = conRuc.split("-");
    return { tipoDoc: "ruc", ruc: ruc.replace(/\D/g, ""), dv: dv !== undefined && dv !== "" ? Number(dv) : calcularDV(ruc), razonSocial: cliente.razonSocialFactura || nombre || "Sin nombre" };
  }
  if (cliente.documento) return { tipoDoc: "ci", ruc: String(cliente.documento).replace(/\D/g, ""), dv: null, razonSocial: cliente.razonSocialFactura || nombre || "Sin nombre" };
  return { tipoDoc: "sinNombre", ruc: "", dv: null, razonSocial: nombre || "SIN NOMBRE" };
}

/** ¿Este cobro se factura ahora? Considera la política de seña y la garantía. */
export function cobroFacturable(cobro, politicas = {}) {
  if (!cobro || cobro.anulado || cobro.estado === "anulado") return false;
  if (cobro.facturaId) return false;
  if (CONCEPTOS_NO_FACTURABLES.includes(cobro.concepto)) return false;
  if (!(Number(cobro.monto) > 0)) return false;
  if (cobro.concepto === "sena" && (politicas.facturarSena || "alCobrar") === "alRetiro") return false;
  return true;
}

/**
 * Líneas de la factura de un cobro. Con política "alRetiro", la factura del saldo incluye las señas que
 * quedaron sin facturar (senasPendientes).
 */
export function lineasDeCobro(cobro, reserva = null, { politicas = {}, senasPendientes = [] } = {}) {
  const ref = reserva?.numero ? ` · ${reserva.numero}` : "";
  const evento = reserva?.evento?.nombre ? ` · ${reserva.evento.nombre}` : "";
  const prendas = (reserva?.lineas || []).filter((l) => l.tipo === "unidad").map((l) => l.codigo || l.descripcion).filter(Boolean).slice(0, 4).join(", ");
  const detalle = prendas ? ` (${prendas})` : "";
  const lineas = [];
  if (cobro.concepto === "saldo" && (politicas.facturarSena || "alCobrar") === "alRetiro") {
    for (const s of senasPendientes) lineas.push({ descripcion: `${CONCEPTOS.sena}${ref}${detalle}`, cantidad: 1, precio: n(s.monto), iva: 10, cobroId: s.id });
  }
  lineas.push({ descripcion: `${cobro.descripcion || CONCEPTOS[cobro.concepto] || "Cobro"}${ref}${evento}${cobro.concepto === "saldo" || cobro.concepto === "sena" ? detalle : ""}`.slice(0, 200), cantidad: 1, precio: n(cobro.monto), iva: Number(cobro.iva ?? 10), cobroId: cobro.id });
  return lineas;
}

/** Cabecera de factura (sin número). */
export function armarFactura({ fecha = hoyISO(), cliente = null, receptor = null, condicion = "contado", vencimiento = "", lineas = [], origen = null, sucursalId = "", observaciones = "", sifenModo = "ninguno" }) {
  const rec = receptor || receptorDeCliente(cliente || {});
  const totales = calcularIva(lineas);
  return {
    fecha,
    clienteId: cliente?.id || "",
    clienteNombre: cliente ? [cliente.nombre, cliente.apellido].filter(Boolean).join(" ") : rec.razonSocial,
    tipoDoc: rec.tipoDoc,
    ruc: rec.ruc,
    dv: rec.dv,
    razonSocial: rec.razonSocial,
    telefono: cliente?.telefono || "",
    email: cliente?.email || "",
    direccion: cliente?.direccion || "",
    condicion,
    vencimiento: condicion === "credito" ? vencimiento : "",
    lineas: lineas.map((l) => ({ descripcion: String(l.descripcion || "").slice(0, 200), cantidad: Number(l.cantidad) || 1, precio: n(l.precio), iva: Number(l.iva ?? 10), ...(l.cobroId ? { cobroId: l.cobroId } : {}), ...(l.ref ? { ref: l.ref } : {}) })),
    totales,
    total: totales.total,
    saldo: condicion === "credito" ? totales.total : 0,
    acreditado: 0,
    origen: origen || { tipo: "manual", id: "" },
    sucursalId,
    observaciones,
    sifen: { estado: sifenModo === "puente" ? "pendiente" : "no_aplica" },
    estado: "emitida",
  };
}

/**
 * Factura de un cobro (seña, saldo, extra, multa, daño, venta). Devuelve { ops, factura }.
 * opciones: { senasPendientes: [cobros de seña sin facturar de la misma reserva] (sólo con política alRetiro),
 *             numero, timbrado (si ya se pidió el número), fecha }
 */
export async function opFacturaDesdeCobro(ctx, cobro, reserva = null, cliente = null, opciones = {}) {
  const politicas = ctx.params?.politicas || {};
  if (CONCEPTOS_NO_FACTURABLES.includes(cobro?.concepto)) throw new Error("La garantía no se factura: es un depósito que se devuelve (recibo interno).");
  if (cobro?.facturaId) throw new Error("Ese cobro ya tiene factura.");
  if (cobro?.anulado || cobro?.estado === "anulado") throw new Error("El cobro está anulado.");
  if (cobro?.concepto === "sena" && (politicas.facturarSena || "alCobrar") === "alRetiro")
    throw new Error("Con la política \"facturar la seña al retiro\", la seña se factura junto con el saldo.");
  const senas = (opciones.senasPendientes || []).filter((s) => s.id !== cobro.id && !s.facturaId && !s.anulado && s.concepto === "sena");
  const lineas = lineasDeCobro(cobro, reserva, { politicas, senasPendientes: senas });
  const err = validarLineas(lineas);
  if (err) throw new Error(err);
  const base = armarFactura({
    fecha: opciones.fecha || cobro.fecha?.slice?.(0, 10) || hoyISO(),
    cliente,
    lineas,
    origen: { tipo: reserva ? "reserva" : cobro.ventaId ? "venta" : "cobro", id: reserva?.id || cobro.ventaId || cobro.id, numero: reserva?.numero || "" },
    sucursalId: cobro.sucursalId || reserva?.sucursalId || ctx.sucursal?.id || "",
    sifenModo: ctx.params?.sifen?.modo,
  });
  const { numero, timbrado } = opciones.numero ? opciones : await siguienteNumero(ctx, "factura");
  const factura = { ...base, numero, timbrado, cobroIds: lineas.map((l) => l.cobroId).filter(Boolean) };
  const ruta = (c) => `empresas/${ctx.empresa.id}/${c}`;
  const id = opciones.id || nuevoId();
  const ops = [{ ruta: ruta("facturas"), id, nuevo: true, doc: factura }];
  for (const cid of factura.cobroIds) ops.push({ ruta: ruta("cobros"), id: cid, doc: { facturaId: id, facturaNumero: numero } });
  if (reserva?.id) ops.push({ ruta: ruta("reservas"), id: reserva.id, doc: { facturas: [...new Set([...(reserva.facturas || []), id])] } });
  if (cobro.ventaId) ops.push({ ruta: ruta("ventas"), id: cobro.ventaId, doc: { facturaId: id, facturaNumero: numero } });
  return { ops, factura: { ...factura, id } };
}

/**
 * Política de seña "alRetiro": al entregar las prendas se facturan las señas cobradas que siguen sin factura
 * (si el saldo ya se facturó, las incluyó; esto cubre el caso de reservas pagadas sólo con seña).
 * Devuelve { ops, factura } o null si no hay nada que facturar.
 */
export async function opFacturaSenasAlRetiro(ctx, reserva, cliente, cobros) {
  if ((ctx.params?.politicas?.facturarSena || "alCobrar") !== "alRetiro") return null;
  const senas = (cobros || []).filter((c) => c.reservaId === reserva.id && c.concepto === "sena" && !c.facturaId && !c.anulado && c.estado !== "anulado" && n(c.monto) > 0);
  if (!senas.length) return null;
  const ref = reserva?.numero ? ` · ${reserva.numero}` : "";
  const lineas = senas.map((s) => ({ descripcion: `${CONCEPTOS.sena}${ref}`, cantidad: 1, precio: n(s.monto), iva: 10, cobroId: s.id }));
  const base = armarFactura({ cliente, lineas, origen: { tipo: "reserva", id: reserva.id, numero: reserva.numero || "" }, sucursalId: reserva.sucursalId || ctx.sucursal?.id || "", sifenModo: ctx.params?.sifen?.modo });
  const { numero, timbrado } = await siguienteNumero(ctx, "factura");
  const id = nuevoId();
  const factura = { ...base, numero, timbrado, cobroIds: senas.map((s) => s.id) };
  const ruta = (c) => `empresas/${ctx.empresa.id}/${c}`;
  const ops = [{ ruta: ruta("facturas"), id, nuevo: true, doc: factura }];
  for (const s of senas) ops.push({ ruta: ruta("cobros"), id: s.id, doc: { facturaId: id, facturaNumero: numero } });
  ops.push({ ruta: ruta("reservas"), id: reserva.id, doc: { facturas: [...new Set([...(reserva.facturas || []), id])] } });
  return { ops, factura: { ...factura, id } };
}

/** Factura manual o de una venta (líneas libres). Devuelve { ops, factura }. */
export async function opFacturaManual(ctx, { cliente = null, receptor = null, lineas, condicion = "contado", vencimiento = "", fecha, observaciones = "", origen = null, venta = null }) {
  const err = validarLineas(lineas);
  if (err) throw new Error(err);
  if (condicion === "credito" && !vencimiento) throw new Error("Una factura a crédito necesita fecha de vencimiento.");
  const base = armarFactura({ fecha: fecha || hoyISO(), cliente, receptor, condicion, vencimiento, lineas: lineas.filter((l) => String(l.descripcion || "").trim()), origen: origen || (venta ? { tipo: "venta", id: venta.id, numero: venta.numero } : null), sucursalId: venta?.sucursalId || ctx.sucursal?.id || "", observaciones, sifenModo: ctx.params?.sifen?.modo });
  const { numero, timbrado } = await siguienteNumero(ctx, "factura");
  const id = nuevoId();
  const factura = { ...base, numero, timbrado };
  const ops = [{ ruta: `empresas/${ctx.empresa.id}/facturas`, id, nuevo: true, doc: factura }];
  if (venta?.id) ops.push({ ruta: `empresas/${ctx.empresa.id}/ventas`, id: venta.id, doc: { facturaId: id, facturaNumero: numero } });
  return { ops, factura: { ...factura, id } };
}

/** Saldo de la factura que todavía se puede acreditar con notas de crédito. */
export function disponibleParaNC(factura) {
  return Math.max(0, n(factura?.total) - n(factura?.acreditado));
}

/** Valida una NC. Devuelve "" o el mensaje. */
export function validarNC(factura, monto) {
  if (!factura) return "Falta la factura.";
  if (factura.anulado || factura.estado === "anulada") return "La factura está anulada.";
  if (factura.sifen?.estado === "cancelado") return "La factura fue cancelada en SIFEN.";
  if (["pendiente", "enviando", "rechazado"].includes(factura.sifen?.estado)) return "La factura todavía no está aprobada por SIFEN: no se le puede hacer nota de crédito.";
  const m = n(monto);
  if (!(m > 0)) return "El monto de la nota de crédito tiene que ser mayor a cero.";
  const disp = disponibleParaNC(factura);
  if (m > disp) return `El monto supera lo que queda por acreditar de la factura (${disp.toLocaleString("es-PY")} Gs.).`;
  return "";
}

/**
 * Nota de crédito sobre una factura. Si el monto es el total, copia las líneas; si es parcial, una línea por
 * el monto con la tasa principal de la factura. Devuelve { ops, nota }.
 */
export async function opNotaCredito(ctx, factura, motivo, monto, { motivoCodigo = 2, descripcion = "" } = {}) {
  const err = validarNC(factura, monto);
  if (err) throw new Error(err);
  if (!String(motivo || "").trim()) throw new Error("Escribí el motivo de la nota de crédito.");
  const m = n(monto);
  const total = n(factura.total);
  const tasaPrincipal = factura.totales?.total10 ? 10 : factura.totales?.total5 ? 5 : 0;
  const lineas = m === total
    ? factura.lineas.map((l) => ({ descripcion: l.descripcion, cantidad: l.cantidad, precio: l.precio, iva: l.iva }))
    : [{ descripcion: descripcion || `${String(motivo).slice(0, 120)} · factura ${factura.numero}`, cantidad: 1, precio: m, iva: tasaPrincipal }];
  const { numero, timbrado } = await siguienteNumero(ctx, "notaCredito");
  const totales = calcularIva(lineas);
  const id = nuevoId();
  const nota = {
    numero,
    timbrado,
    fecha: hoyISO(),
    facturaId: factura.id,
    facturaNumero: factura.numero,
    facturaTimbrado: factura.timbrado,
    facturaFecha: factura.fecha,
    facturaCdc: factura.sifen?.cdc || "",
    clienteId: factura.clienteId || "",
    clienteNombre: factura.clienteNombre || "",
    tipoDoc: factura.tipoDoc,
    ruc: factura.ruc,
    dv: factura.dv,
    razonSocial: factura.razonSocial,
    motivo: String(motivo).slice(0, 300),
    motivoCodigo: Number(motivoCodigo) || 2,
    lineas,
    totales,
    total: totales.total,
    sucursalId: factura.sucursalId || "",
    sifen: { estado: factura.sifen?.estado && factura.sifen.estado !== "no_aplica" ? "pendiente" : "no_aplica" },
    estado: "emitida",
  };
  const acreditado = n(factura.acreditado) + m;
  const ops = [
    { ruta: `empresas/${ctx.empresa.id}/notasCredito`, id, nuevo: true, doc: nota },
    { ruta: `empresas/${ctx.empresa.id}/facturas`, id: factura.id, doc: { acreditado, notasCredito: [...(factura.notasCredito || []), id], ...(factura.condicion === "credito" ? { saldo: Math.max(0, n(factura.saldo) - m) } : {}) } },
  ];
  return { ops, nota: { ...nota, id } };
}

/**
 * ¿Se puede anular la factura? Devuelve { ok, motivo, cancelarSifen }.
 * - Con timbrado impreso: sí, si no tiene notas de crédito.
 * - Pendiente o rechazada en SIFEN: sí (no tiene validez fiscal todavía).
 * - Aprobada: sólo cancelándola en SIFEN dentro de las 48 h; después, nota de crédito.
 */
export function puedeAnular(factura, ahora = new Date()) {
  if (!factura || factura.anulado || factura.estado === "anulada") return { ok: false, motivo: "Ya está anulada." };
  if ((factura.notasCredito || []).length || n(factura.acreditado) > 0) return { ok: false, motivo: "Tiene notas de crédito: no se puede anular." };
  const est = factura.sifen?.estado || "no_aplica";
  if (est === "enviando") return { ok: false, motivo: "Está enviándose a SIFEN: primero consultá su estado." };
  if (est === "aprobado") {
    const desde = new Date(factura.sifen?.aprobadoEn || factura._creadoEn || factura.fecha);
    const horas = (ahora - desde) / 36e5;
    if (horas <= 48) return { ok: true, cancelarSifen: true, motivo: "Se cancela en SIFEN (evento de cancelación) y se anula." };
    return { ok: false, motivo: "Pasaron más de 48 h desde la aprobación en SIFEN: corresponde una nota de crédito." };
  }
  return { ok: true, cancelarSifen: false };
}

/** Operaciones para anular: la factura y la liberación de cobros/venta para volver a facturarlos. */
export function opsAnularFactura(ctx, factura) {
  const ruta = (c) => `empresas/${ctx.empresa.id}/${c}`;
  const ops = [];
  for (const cid of factura.cobroIds || []) ops.push({ ruta: ruta("cobros"), id: cid, doc: { facturaId: "", facturaNumero: "" } });
  if (factura.origen?.tipo === "venta" && factura.origen.id) ops.push({ ruta: ruta("ventas"), id: factura.origen.id, doc: { facturaId: "", facturaNumero: "" } });
  return ops;
}

// ---------- SIFEN ----------

/** CDC (44 dígitos) según el Manual Técnico SIFEN v150; el último dígito es el DV módulo 11 de los 43 anteriores. */
export function calcularCDC({ tipoDE = 1, ruc, dv, establecimiento, punto, numero, tipoContribuyente = 2, fecha, tipoEmision = 1, codigoSeguridad }) {
  const base = [
    String(tipoDE).padStart(2, "0"),
    String(ruc).replace(/\D/g, "").padStart(8, "0"),
    String(dv),
    String(establecimiento).padStart(3, "0"),
    String(punto).padStart(3, "0"),
    String(numero).padStart(7, "0"),
    String(tipoContribuyente),
    String(fecha).slice(0, 10).replace(/-/g, ""),
    String(tipoEmision),
    String(codigoSeguridad).padStart(9, "0"),
  ].join("");
  if (base.length !== 43) throw new Error(`No se pudo armar el CDC (${base.length} dígitos).`);
  return base + String(calcularDV(base));
}

/** Comprobante en el formato de nucleo/sifen.js → armarDocumentoElectronico. tipo: "FACTURA" | "NOTA_CREDITO". */
export function comprobanteSifen(doc, tipo = "FACTURA") {
  const tipoIdentificacion = doc.tipoDoc === "ruc" ? "11" : doc.tipoDoc === "ci" ? "12" : "15";
  return {
    tipoComprobante: tipo,
    numeroComprobante: doc.numero,
    timbrado: doc.timbrado,
    fecha: doc.fecha,
    tipoIdentificacion,
    ruc: doc.ruc || "0",
    dv: doc.dv ?? "",
    razonSocial: doc.razonSocial || "SIN NOMBRE",
    condicion: doc.condicion === "credito" ? "CREDITO" : "CONTADO",
    vencimiento: doc.vencimiento || "",
    moneda: "PYG",
    total: n(doc.total),
    items: (doc.lineas || []).map((l) => ({ descripcion: l.descripcion, cantidad: l.cantidad, precio: l.precio, tasa: Number(l.iva ?? 10) })),
    observacion: doc.observaciones || "",
    ...(tipo === "NOTA_CREDITO" ? { motivoNC: doc.motivoCodigo || 2, cdcAsociado: doc.facturaCdc || "", comprobanteAsociado: doc.facturaNumero, timbradoAsociado: doc.facturaTimbrado, fechaAsociado: doc.facturaFecha } : {}),
  };
}

/** Interpreta la respuesta del puente al emitir. */
export function estadoDeRespuesta(resp = {}) {
  const t = `${resp.estado || ""} ${resp.mensaje || ""}`.toLowerCase();
  if (/aprobad/.test(t) || resp.codigo === "0260" || resp.codigo === "0300") return "aprobado";
  if (/rechaz/.test(t)) return "rechazado";
  return "enviando";
}

/** Interpreta la respuesta de /consultar-cdc para conciliar una factura que quedó "enviando". */
export function estadoDeConsulta(resp = {}) {
  if (resp.xml) return "aprobado";
  if (resp.codigo === "0420" || /no existe|inexistente/i.test(`${resp.estado || ""}`)) return "pendiente";
  return "enviando";
}

/** Libro IVA ventas: una fila por factura y nota de crédito (NC en negativo), sin anuladas. */
export function filasLibroIva(facturas = [], notas = []) {
  const fila = (d, signo, tipo) => ({
    fecha: d.fecha,
    tipo,
    numero: d.numero,
    timbrado: d.timbrado,
    ruc: d.tipoDoc === "ruc" ? `${d.ruc}-${d.dv ?? ""}` : d.ruc || "",
    razonSocial: d.razonSocial,
    gravada10: signo * n(d.totales?.gravada10),
    iva10: signo * n(d.totales?.iva10),
    gravada5: signo * n(d.totales?.gravada5),
    iva5: signo * n(d.totales?.iva5),
    exenta: signo * n(d.totales?.exenta),
    total: signo * n(d.total),
    condicion: d.condicion === "credito" ? "Crédito" : "Contado",
    cdc: d.sifen?.cdc || "",
  });
  return [
    ...facturas.filter((f) => !f.anulado && f.estado !== "anulada").map((f) => fila(f, 1, "Factura")),
    ...notas.filter((x) => !x.anulado && x.estado !== "anulada").map((x) => fila(x, -1, "Nota de crédito")),
  ].sort((a, b) => String(a.fecha).localeCompare(String(b.fecha)) || String(a.numero).localeCompare(String(b.numero)));
}

export function nuevoId() {
  const c = globalThis.crypto;
  if (c?.randomUUID) return c.randomUUID().replace(/-/g, "").slice(0, 20);
  return Math.random().toString(36).slice(2, 12) + Date.now().toString(36);
}

export { redondear };
