// Ventas directas: prendas (nuevas o de outlet) y productos por cantidad. Reglas puras + armado de operaciones.

import { opCambiarEstadoUnidad } from "../catalogo/servicio.js";
import { opActualizarHistorial } from "../clientes/servicio.js";

export const ESTADOS_VENDIBLES = ["disponible", "outlet"];

const n = (v) => Math.round(Number(v) || 0);

/** ¿Se puede vender esta prenda hoy? Devuelve "" o el motivo. */
export function motivoNoVendible(unidad, bloqueos = [], hoy = new Date().toISOString().slice(0, 10)) {
  if (!unidad) return "No existe la prenda.";
  if (unidad.anulado) return "La prenda está anulada.";
  if (!ESTADOS_VENDIBLES.includes(unidad.estado || "disponible")) return `La prenda está "${unidad.estado}": sólo se venden prendas disponibles o en outlet.`;
  const futuros = (bloqueos || []).filter((b) => b.unidadId === unidad.id && b.activo !== false && !b.anulado && String(b.hasta) >= hoy);
  if (futuros.length) return `Tiene ${futuros.length} reserva(s) desde ${futuros.map((b) => b.desde).sort()[0]}: liberala o reasigná antes de venderla.`;
  return "";
}

/** Precio sugerido de venta de una unidad: outlet usa el precio de outlet del modelo si existe. */
export function precioSugerido(unidad, modelo = null) {
  const p = modelo?.precios || {};
  if (unidad?.estado === "outlet") return n(unidad.precioOutlet || p.outlet || p.venta || 0);
  return n(unidad?.precioVenta || p.venta || 0);
}

export function stockDe(producto, sucursalId) {
  return Number(producto?.stock?.[sucursalId] ?? 0) || 0;
}

export function totalVenta(lineas = []) {
  return lineas.reduce((a, l) => a + n((Number(l.cantidad) || 0) * (Number(l.precio) || 0) - (Number(l.descuento) || 0)), 0);
}

/** Valida las líneas. productos: mapa id → producto para chequear stock. Devuelve "" o el mensaje. */
export function validarVenta(lineas = [], { productos = {}, sucursalId = "", permitirSinStock = false } = {}) {
  if (!lineas.length) return "Agregá al menos una prenda o un producto.";
  const vistos = new Set();
  const cant = {};
  for (const [i, l] of lineas.entries()) {
    if (!(Number(l.precio) > 0)) return `La línea ${i + 1} (${l.descripcion || ""}) no tiene precio.`;
    if (l.tipo === "unidad") {
      if (vistos.has(l.id)) return `La prenda ${l.codigo} está dos veces.`;
      vistos.add(l.id);
      if (Number(l.cantidad) !== 1) return `Una prenda única se vende de a una (${l.codigo}).`;
    } else {
      if (!(Number(l.cantidad) > 0)) return `La línea ${i + 1} tiene cantidad 0.`;
      cant[l.id] = (cant[l.id] || 0) + Number(l.cantidad);
    }
  }
  if (!permitirSinStock) {
    for (const [id, c] of Object.entries(cant)) {
      const p = productos[id];
      const s = stockDe(p, sucursalId);
      if (c > s) return `No hay stock suficiente de ${p?.nombre || id}: hay ${s}, querés vender ${c}.`;
    }
  }
  return "";
}

/**
 * Operaciones del lote de una venta. Devuelve ops (la venta es la primera, con id ya asignado).
 * unidades / productos: docs completos de lo que se vende.
 */
export function opsVenta(ctx, { id, venta, unidades = [], productos = {}, cliente = null }) {
  const base = `empresas/${ctx.empresa.id}`;
  const suc = venta.sucursalId;
  const ref = { tipo: "venta", id, numero: venta.numero };
  const ops = [{ ruta: `${base}/ventas`, id, nuevo: true, doc: venta }];
  for (const l of venta.lineas.filter((x) => x.tipo === "unidad")) {
    const u = unidades.find((x) => x.id === l.id);
    ops.push(...opCambiarEstadoUnidad(ctx, u, "vendida", `Venta ${venta.numero}`, ref, { ventaId: id, precioVendida: n(l.precio), ingresosAcum: n(u.ingresosAcum) + n(l.precio), estadoAntesDeVenta: u.estado || "disponible" }));
  }
  const porProducto = {};
  for (const l of venta.lineas.filter((x) => x.tipo === "producto")) porProducto[l.id] = (porProducto[l.id] || 0) + Number(l.cantidad);
  for (const [pid, c] of Object.entries(porProducto)) {
    const p = productos[pid];
    ops.push({ ruta: `${base}/productos`, id: pid, doc: { stock: { ...(p?.stock || {}), [suc]: stockDe(p, suc) - c } } });
    ops.push({ ruta: `${base}/movimientosStock`, id: null, doc: { productoId: pid, productoNombre: p?.nombre || "", sucursalId: suc, cantidad: -c, motivo: "venta", ref, fecha: venta.fecha } });
  }
  if (cliente?.id) ops.push(opActualizarHistorial(ctx, cliente, { compras: 1, montoTotal: n(venta.total) }, venta.fecha));
  return ops;
}

/** ¿Se puede anular la venta? */
export function motivoNoAnulable(venta, cobros = []) {
  if (!venta || venta.anulado) return "Ya está anulada.";
  if (venta.facturaId) return `Tiene la factura ${venta.facturaNumero || ""}: anulá la factura o hacé una nota de crédito primero.`;
  if (cobros.some((c) => c.ventaId === venta.id && !c.anulado && c.estado !== "anulado")) return "Tiene cobros registrados: anulalos en Caja primero.";
  return "";
}

/** Operaciones para anular: las prendas vuelven a su estado anterior y el stock se repone. */
export function opsAnularVenta(ctx, venta, { unidades = [], productos = {}, motivo = "" }) {
  const base = `empresas/${ctx.empresa.id}`;
  const ref = { tipo: "venta", id: venta.id, numero: venta.numero };
  const hoy = new Date().toISOString();
  const ops = [{ ruta: `${base}/ventas`, id: venta.id, doc: { anulado: true, estado: "anulada", motivoAnulacion: motivo, anuladoEn: hoy } }];
  for (const l of (venta.lineas || []).filter((x) => x.tipo === "unidad")) {
    const u = unidades.find((x) => x.id === l.id);
    if (!u) continue;
    const vuelve = u.estadoAntesDeVenta || "disponible";
    // "vendida" no tiene transiciones en la máquina de estados: la anulación la revierte explícitamente.
    ops.push({ ruta: `${base}/unidades`, id: u.id, doc: { estado: vuelve, estadoDesde: hoy, ventaId: "", ingresosAcum: Math.max(0, n(u.ingresosAcum) - n(l.precio)) } });
    ops.push({ ruta: `${base}/historialUnidad`, id: null, doc: { unidadId: u.id, codigo: u.codigo || "", modeloId: u.modeloId || "", de: "vendida", a: vuelve, motivo: `Anulación de venta ${venta.numero}: ${motivo}`.slice(0, 300), ref, fecha: hoy } });
  }
  const porProducto = {};
  for (const l of (venta.lineas || []).filter((x) => x.tipo === "producto")) porProducto[l.id] = (porProducto[l.id] || 0) + Number(l.cantidad);
  for (const [pid, c] of Object.entries(porProducto)) {
    const p = productos[pid];
    if (!p) continue;
    ops.push({ ruta: `${base}/productos`, id: pid, doc: { stock: { ...(p.stock || {}), [venta.sucursalId]: stockDe(p, venta.sucursalId) + c } } });
    ops.push({ ruta: `${base}/movimientosStock`, id: null, doc: { productoId: pid, productoNombre: p.nombre || "", sucursalId: venta.sucursalId, cantidad: c, motivo: "ajuste", detalle: "anulación de venta", ref, fecha: hoy.slice(0, 10) } });
  }
  return ops;
}
