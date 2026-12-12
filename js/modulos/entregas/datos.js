// Lecturas y operaciones de escritura compartidas por check-out, check-in, taller y caja.
// Las operaciones devuelven objetos para ctx.db.escribir (nunca escriben solas).

import { rutaTransicion } from "../taller/servicio.js";

export const ruta = (ctx, col) => ctx.rutaEmpresa(col);

export async function leerReserva(ctx, id, fresco = true) {
  return ctx.db.obtener(ruta(ctx, "reservas"), id).then((r) => (r ? { ...r, id } : null));
}

export async function leerUnidades(ctx, ids) {
  const unicos = [...new Set(ids.filter(Boolean))];
  const docs = await Promise.all(unicos.map((id) => ctx.db.obtener(ruta(ctx, "unidades"), id).catch(() => null)));
  return Object.fromEntries(unicos.map((id, i) => [id, docs[i] ? { ...docs[i], id } : null]));
}

export async function bloqueosDeUnidad(ctx, unidadId) {
  return ctx.db.listar(ruta(ctx, "bloqueos"), { donde: [["unidadId", "==", unidadId]], fresco: true }).catch(() => []);
}

export async function garantiaDeReserva(ctx, reservaId) {
  const lista = await ctx.db.listar(ruta(ctx, "garantias"), { donde: [["reservaId", "==", reservaId]], fresco: true }).catch(() => []);
  return lista.filter((g) => !g.anulado).sort((a, b) => String(b._creadoEn || "").localeCompare(String(a._creadoEn || "")))[0] || null;
}

export async function leerCliente(ctx, id) {
  if (!id) return null;
  const c = await ctx.db.obtener(ruta(ctx, "clientes"), id).catch(() => null);
  return c ? { ...c, id } : null;
}

/**
 * Operaciones para cambiar el estado de una unidad respetando la tabla de transiciones (Configuración →
 * Estados). Si hace falta un paso intermedio, queda registrado también en el historial.
 * Lanza Error si el cambio no está permitido.
 */
export function opsCambioEstado(ctx, unidad, destino, motivo, refDoc = null, extra = {}) {
  const pasos = rutaTransicion(ctx.params.transiciones || {}, unidad.estado, destino);
  if (pasos === null) throw new Error(`La prenda ${unidad.codigo} no puede pasar de "${unidad.estado}" a "${destino}" (Configuración → Estados).`);
  const ops = [];
  let de = unidad.estado;
  for (const a of pasos) {
    ops.push({ ruta: ruta(ctx, "historialUnidad"), id: null, doc: { unidadId: unidad.id, codigo: unidad.codigo || "", de, a, motivo, ref: refDoc, fecha: new Date().toISOString() } });
    de = a;
  }
  ops.push({ ruta: ruta(ctx, "unidades"), id: unidad.id, doc: { estado: destino, ...extra } });
  unidad.estado = destino;
  return ops;
}

/** Movimiento de stock de un accesorio y su nuevo stock por sucursal. */
export async function opsStock(ctx, productoId, cantidad, motivo, ref, cacheProductos = {}) {
  const p = cacheProductos[productoId] || (await ctx.db.obtener(ruta(ctx, "productos"), productoId).catch(() => null));
  if (!p) return [];
  cacheProductos[productoId] = p;
  const suc = ctx.sucursal?.id || "principal";
  const stock = { ...(p.stock || {}) };
  stock[suc] = (Number(stock[suc]) || 0) + cantidad;
  p.stock = stock; // el mismo artículo puede venir dos veces (suelto y dentro de un kit): el segundo parte de este stock
  return [
    { ruta: ruta(ctx, "movimientosStock"), id: null, doc: { productoId, sucursalId: suc, cantidad, motivo, ref } },
    { ruta: ruta(ctx, "productos"), id: productoId, doc: { stock } },
  ];
}

/** Valor de reposición de una unidad: el de la unidad, el de su modelo o su costo. */
export async function valorReposicion(ctx, unidad) {
  if (!unidad) return 0;
  if (Number(unidad.valorReposicion)) return Number(unidad.valorReposicion);
  const m = unidad.modeloId ? await ctx.db.obtener(ruta(ctx, "modelos"), unidad.modeloId).catch(() => null) : null;
  return Number(m?.valorReposicion) || Number(unidad.costo) || 0;
}

/** Reemplazos sugeridos: usa el de reservas si existe (fork de reservas), si no el local. */
export async function sugerirReemplazos(ctx, unidad, rango) {
  try {
    const mod = await import("../reservas/servicio.js");
    if (typeof mod.sugerirReemplazos === "function") {
      const [unidades, bloqueos] = await Promise.all([ctx.db.listar(ruta(ctx, "unidades"), { fresco: true }), ctx.db.listar(ruta(ctx, "bloqueos"), { fresco: true })]);
      const r = await mod.sugerirReemplazos(unidad, rango, unidades, bloqueos);
      if (Array.isArray(r)) return r;
    }
  } catch {
    /* sin módulo de reservas todavía: usar el local */
  }
  const { sugerirReemplazosLocal } = await import("./servicio.js");
  const [unidades, bloqueos] = await Promise.all([ctx.db.listar(ruta(ctx, "unidades"), { fresco: true }), ctx.db.listar(ruta(ctx, "bloqueos"), { fresco: true })]);
  return sugerirReemplazosLocal(unidad, rango, unidades, bloqueos.filter((b) => !b.anulado));
}
