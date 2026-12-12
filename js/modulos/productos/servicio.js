// Reglas de negocio de accesorios y productos por cantidad (funciones puras, se prueban con node).
// Otros módulos (reservas, entregas, ventas) usan opMovimientoStock() dentro de su propio lote auditado
// y disponibleKit() para saber si un combo se puede armar.

export const MOTIVOS_STOCK = [
  { value: "compra", label: "Compra / ingreso", signo: 1 },
  { value: "ajuste", label: "Ajuste de inventario", signo: 0 },
  { value: "perdida", label: "Pérdida o rotura", signo: -1 },
  { value: "traslado", label: "Traslado entre sucursales", signo: 0 },
  { value: "salidaAlquiler", label: "Salida por alquiler", signo: -1 },
  { value: "devolucion", label: "Devolución de alquiler", signo: 1 },
  { value: "venta", label: "Venta", signo: -1 },
];

/** Motivos que se cargan a mano desde Productos (los demás los generan entregas y ventas). */
export const MOTIVOS_MANUALES = ["compra", "ajuste", "perdida", "traslado"];

export function stockEn(producto, sucursalId) {
  return Number(producto?.stock?.[sucursalId]) || 0;
}

export function stockTotal(producto) {
  return Object.values(producto?.stock || {}).reduce((s, n) => s + (Number(n) || 0), 0);
}

/**
 * Cantidad con signo según el motivo: compra/devolución suman, pérdida/venta/salida restan,
 * ajuste respeta el signo que se cargó (+3 / −2).
 */
export function cantidadConSigno(motivo, cantidad) {
  const m = MOTIVOS_STOCK.find((x) => x.value === motivo);
  const n = Number(cantidad) || 0;
  if (!m || m.signo === 0) return n;
  return m.signo * Math.abs(n);
}

/**
 * Nuevo mapa de stock tras mover "cantidad" (con signo) en una sucursal.
 * permitirNegativo=false lanza Error si quedaría stock negativo.
 */
export function aplicarMovimiento(stock = {}, sucursalId, cantidad, { permitirNegativo = false, nombre = "" } = {}) {
  if (!sucursalId) throw new Error("Falta la sucursal del movimiento.");
  const r = { ...stock };
  const nuevo = (Number(r[sucursalId]) || 0) + (Number(cantidad) || 0);
  if (nuevo < 0 && !permitirNegativo) throw new Error(`No hay stock suficiente${nombre ? ` de ${nombre}` : ""}: quedan ${Number(r[sucursalId]) || 0}.`);
  r[sucursalId] = nuevo;
  return r;
}

/**
 * Operaciones para ctx.db.escribir: registra el movimiento y actualiza el stock del producto.
 * cantidad con signo (−1 = sale). motivo: compra | ajuste | perdida | salidaAlquiler | devolucion | venta.
 * ref = { tipo, id, numero } del documento que lo origina.
 * Ej. en entregas: ops.push(...opMovimientoStock(ctx, aros, ctx.sucursal.id, -1, "salidaAlquiler", { tipo: "reserva", id, numero }))
 * Si en el mismo lote se mueve dos veces el mismo producto, pasá el producto con el stock ya actualizado.
 */
export function opMovimientoStock(ctx, producto, sucursalId, cantidad, motivo, ref = null, { permitirNegativo = false, nota = "" } = {}) {
  if (!producto?.id) throw new Error("Falta el producto.");
  const n = Number(cantidad) || 0;
  if (!n) throw new Error("La cantidad no puede ser cero.");
  const stock = aplicarMovimiento(producto.stock, sucursalId, n, { permitirNegativo, nombre: producto.nombre });
  const base = `empresas/${ctx.empresa.id}`;
  producto.stock = stock; // para encadenar varios movimientos del mismo producto en un lote
  return [
    { ruta: `${base}/productos`, id: producto.id, doc: { stock } },
    {
      ruta: `${base}/movimientosStock`,
      id: null,
      doc: { productoId: producto.id, productoNombre: producto.nombre || "", codigo: producto.codigo || "", sucursalId, cantidad: n, motivo, ref: ref || { tipo: "manual" }, nota: String(nota || "").slice(0, 300), fecha: new Date().toISOString(), stockResultante: stock[sucursalId] },
    },
  ];
}

/** Productos con stock por debajo del mínimo en alguna sucursal: [{ producto, sucursalId, stock, minimo }] */
export function bajoMinimo(productos, sucursales = []) {
  const r = [];
  for (const p of productos || []) {
    if (p.anulado || p.activo === false || !(Number(p.stockMinimo) > 0)) continue;
    const ids = sucursales.length ? sucursales.map((s) => s.id) : Object.keys(p.stock || {});
    for (const id of ids) if (stockEn(p, id) < Number(p.stockMinimo)) r.push({ producto: p, sucursalId: id, stock: stockEn(p, id), minimo: Number(p.stockMinimo) });
  }
  return r;
}

/** Cuántos kits completos se pueden armar con el stock de una sucursal. */
export function disponibleKit(kit, productos, sucursalId) {
  if (!kit?.items?.length) return 0;
  let min = Infinity;
  for (const it of kit.items) {
    const p = (productos || []).find((x) => x.id === it.productoId);
    const cant = Number(it.cantidad) || 1;
    if (!p || p.anulado) return 0;
    min = Math.min(min, Math.floor(stockEn(p, sucursalId) / cant));
  }
  return Number.isFinite(min) ? Math.max(0, min) : 0;
}

/** Precio sugerido de un kit: suma de los alquileres de sus productos (para comparar con el precio del combo). */
export function precioSueltoKit(kit, productos) {
  return (kit?.items || []).reduce((s, it) => {
    const p = (productos || []).find((x) => x.id === it.productoId);
    return s + (Number(p?.precioAlquiler) || 0) * (Number(it.cantidad) || 1);
  }, 0);
}

/** Valida y limpia los ítems de un kit. Lanza Error con un mensaje claro. */
export function validarItemsKit(items, productos) {
  const limpios = (items || []).filter((i) => i.productoId).map((i) => ({ productoId: i.productoId, cantidad: Math.max(1, Math.round(Number(i.cantidad) || 1)) }));
  if (!limpios.length) throw new Error("El kit necesita al menos un producto.");
  const vistos = new Set();
  for (const i of limpios) {
    if (vistos.has(i.productoId)) throw new Error("Hay un producto repetido en el kit: sumá la cantidad en una sola fila.");
    vistos.add(i.productoId);
    const p = (productos || []).find((x) => x.id === i.productoId);
    if (!p || p.anulado) throw new Error("Hay un producto del kit que ya no existe.");
    if (!p.alquilable) throw new Error(`"${p.nombre}" no está marcado como alquilable.`);
  }
  return limpios;
}
