// Reglas de negocio de prendas (modelos y unidades físicas). Funciones puras: sin DOM ni ctx.db,
// se prueban con node. Los demás módulos (reservas, entregas, taller, ventas) usan:
//   transicionPermitida, opCambiarEstadoUnidad, buscarUnidades, roiUnidad, precioParaFecha, garantiaSugerida.

import { ESTADOS_UNIDAD, TRANSICIONES_DEFECTO, COMPONENTES_TRAJE, TARIFAS_DEFECTO } from "../../config.js";

/** Estados en los que la unidad no se puede reservar ni alquilar. */
export const ESTADOS_FUERA_DE_CIRCULACION = ["vendida", "baja", "perdida", "outlet"];

/** ¿Se puede pasar de "de" a "a"? params = ctx.params (usa params.transiciones; si falta, los valores por defecto). */
export function transicionPermitida(params, de, a) {
  if (!a || de === a) return false;
  if (!ESTADOS_UNIDAD[a]) return false;
  const tabla = params?.transiciones || TRANSICIONES_DEFECTO;
  const lista = tabla[de || "disponible"] || [];
  return lista.includes(a);
}

/** Estados a los que puede pasar una unidad desde su estado actual. */
export function estadosSiguientes(params, de) {
  const tabla = params?.transiciones || TRANSICIONES_DEFECTO;
  return (tabla[de || "disponible"] || []).filter((e) => ESTADOS_UNIDAD[e]);
}

/**
 * Operaciones para ctx.db.escribir que cambian el estado de una unidad y dejan rastro en historialUnidad.
 * Lanza Error si la transición no está permitida. ref = { tipo: "reserva"|"entrega"|"ordenTaller"|"venta"|"manual", id, numero? }
 * extra = campos adicionales para la unidad (ej. { usos: 3, ingresosAcum: 900000 }).
 * Ej.: ops.push(...opCambiarEstadoUnidad(ctx, unidad, "alquilada", "Retiro R-000012", { tipo: "entrega", id }))
 */
export function opCambiarEstadoUnidad(ctx, unidad, nuevoEstado, motivo = "", ref = null, extra = {}) {
  if (!unidad?.id) throw new Error("Falta la unidad.");
  const de = unidad.estado || "disponible";
  if (!transicionPermitida(ctx.params, de, nuevoEstado)) {
    const n = (e) => ESTADOS_UNIDAD[e]?.nombre || e;
    throw new Error(`La prenda ${unidad.codigo || ""} no puede pasar de "${n(de)}" a "${n(nuevoEstado)}". Revisá Configuración → Estados.`);
  }
  const base = `empresas/${ctx.empresa.id}`;
  const hoy = new Date().toISOString();
  return [
    { ruta: `${base}/unidades`, id: unidad.id, doc: { estado: nuevoEstado, estadoDesde: hoy, ...extra } },
    {
      ruta: `${base}/historialUnidad`,
      id: null,
      doc: { unidadId: unidad.id, codigo: unidad.codigo || "", modeloId: unidad.modeloId || "", de, a: nuevoEstado, motivo: String(motivo || "").slice(0, 300), ref: ref || { tipo: "manual" }, fecha: hoy },
    },
  ];
}

const norm = (s) => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

/**
 * Filtra unidades. filtros = { texto, talle, color, tipo, estado (texto o lista), modeloId, sucursalId, rolComponente,
 *   soloCirculacion (excluye vendida/baja/perdida/outlet), incluirAnuladas }
 * talle y color comparan sin mayúsculas ni tildes; color acepta coincidencia parcial ("rojo" encuentra "rojo vino").
 */
export function buscarUnidades(lista, filtros = {}) {
  const f = filtros || {};
  const estados = f.estado ? (Array.isArray(f.estado) ? f.estado : [f.estado]) : null;
  const q = norm(f.texto);
  return (lista || []).filter((u) => {
    if (!f.incluirAnuladas && u.anulado) return false;
    if (f.soloCirculacion && ESTADOS_FUERA_DE_CIRCULACION.includes(u.estado)) return false;
    if (estados && !estados.includes(u.estado || "disponible")) return false;
    if (f.tipo && u.tipo !== f.tipo) return false;
    if (f.modeloId && u.modeloId !== f.modeloId) return false;
    if (f.sucursalId && u.sucursalId && u.sucursalId !== f.sucursalId) return false;
    if (f.rolComponente && u.rolComponente !== f.rolComponente) return false;
    if (f.talle && norm(u.talle) !== norm(f.talle)) return false;
    if (f.color && !norm(u.color).includes(norm(f.color))) return false;
    if (q && ![u.codigo, u.modeloNombre, u.color, u.talle, u.notas].some((x) => norm(x).includes(q))) return false;
    return true;
  });
}

/**
 * Rentabilidad de una unidad.
 * Devuelve { costo, ingresos, costos (taller/lavandería), ganancia, roiPct (null si no hay costo), recuperado (bool),
 *            usos, limite, usosRestantes, desgastePct, sugerirOutlet (bool), motivoOutlet }
 * limiteAlerta: a partir de cuántos usos sugerir outlet si la unidad no tiene límite propio (politicas.limiteUsosAlerta).
 */
export function roiUnidad(u, { limiteAlerta = 8 } = {}) {
  const costo = Number(u?.costo) || 0;
  const ingresos = Number(u?.ingresosAcum) || 0;
  const costos = Number(u?.costosAcum) || 0;
  const ganancia = ingresos - costos - costo;
  const roiPct = costo > 0 ? Math.round((ganancia / costo) * 1000) / 10 : null;
  const usos = Number(u?.usos) || 0;
  const limite = Number(u?.limiteUsos) || Number(limiteAlerta) || 0;
  const usosRestantes = limite ? Math.max(0, limite - usos) : null;
  const desgastePct = limite ? Math.min(100, Math.round((usos / limite) * 100)) : null;
  let motivoOutlet = "";
  if (limite && usos >= limite) motivoOutlet = `Llegó al límite de ${limite} usos.`;
  else if (limite && usos >= limite - 1 && ingresos - costos >= costo && costo > 0) motivoOutlet = "Está por llegar al límite de usos y ya recuperó su costo.";
  const sugerirOutlet = Boolean(motivoOutlet) && !["outlet", "vendida", "baja", "perdida"].includes(u?.estado);
  return { costo, ingresos, costos, ganancia, roiPct, recuperado: costo > 0 && ingresos - costos >= costo, usos, limite, usosRestantes, desgastePct, sugerirOutlet, motivoOutlet };
}

/** "MM-DD" de una fecha ISO. */
function mesDia(iso) {
  return String(iso || "").slice(5, 10);
}

/** ¿La fecha (YYYY-MM-DD) cae dentro de la temporada { desde: "MM-DD", hasta: "MM-DD" }? Admite temporadas que cruzan el año. */
export function enTemporada(fecha, t) {
  const md = mesDia(fecha);
  if (!md || !t?.desde || !t?.hasta) return false;
  return t.desde <= t.hasta ? md >= t.desde && md <= t.hasta : md >= t.desde || md <= t.hasta;
}

/**
 * Precio de alquiler de un modelo para la fecha del evento.
 * - Si el modelo tiene precio propio para esa temporada (modelo.preciosTemporada[temporadaId]) se usa ése.
 * - Si no, precio base + el mayor recargo de las temporadas que apliquen (tarifas.temporadas).
 * Devuelve { precio, base, temporada (nombre o ""), recargoPct }
 */
export function precioParaFecha(modelo, fecha, tarifas = TARIFAS_DEFECTO) {
  const base = Number(modelo?.precios?.base) || 0;
  const temporadas = (tarifas?.temporadas || []).filter((t) => enTemporada(fecha, t));
  let mejor = { precio: base, base, temporada: "", recargoPct: 0 };
  for (const t of temporadas) {
    const propio = Number(modelo?.preciosTemporada?.[t.id]) || 0;
    const precio = propio || Math.round(base * (1 + (Number(t.recargoPct) || 0) / 100));
    if (precio > mejor.precio) mejor = { precio, base, temporada: t.nombre || t.id, recargoPct: propio ? Math.round(((propio - base) / (base || 1)) * 100) : Number(t.recargoPct) || 0 };
  }
  return mejor;
}

/** Garantía sugerida: % del valor de reposición con un mínimo (tarifas.garantiaPct / garantiaMinima). */
export function garantiaSugerida(modelo, tarifas = TARIFAS_DEFECTO) {
  const rep = Number(modelo?.valorReposicion) || 0;
  const pct = Number(tarifas?.garantiaPct ?? 50);
  const min = Number(tarifas?.garantiaMinima ?? 0);
  return Math.max(min, Math.round((rep * pct) / 100));
}

/** Prefijo del código QR según el tipo de prenda. */
export function prefijoCodigo(tipo) {
  return { novia: "N-", quince: "Q-", traje: "T-", accesorio: "A-" }[tipo] || "V-";
}

/** Código de unidad: prefijo + número de 6 dígitos (ej. V-000123). */
export function codigoUnidad(tipo, n) {
  return `${prefijoCodigo(tipo)}${String(n).padStart(6, "0")}`;
}

/** Componentes de un traje a partir de los valores del formulario (comp_saco: "incluido"|"opcional"|"no"). */
export function componentesDesdeValores(valores) {
  return COMPONENTES_TRAJE.map((c) => ({ rol: c.value, estado: valores[`comp_${c.value}`] || "no" }))
    .filter((c) => c.estado !== "no")
    .map((c) => ({ rol: c.rol, obligatorio: c.estado === "incluido" }));
}

/** Inverso: arma comp_<rol> para mostrar en el formulario. */
export function valoresDesdeComponentes(componentes = []) {
  const r = {};
  for (const c of COMPONENTES_TRAJE) {
    const x = componentes.find((y) => y.rol === c.value);
    r[`comp_${c.value}`] = x ? (x.obligatorio ? "incluido" : "opcional") : "no";
  }
  return r;
}

/** Lista de textos (talles, colores) sin repetidos (sin distinguir mayúsculas ni tildes) ni vacíos, ordenada. */
export function unicos(lista) {
  const vistos = new Map();
  for (const x of lista || []) {
    const t = String(x || "").trim();
    if (t && !vistos.has(norm(t))) vistos.set(norm(t), t);
  }
  return [...vistos.values()].sort((a, b) => a.localeCompare(b, "es", { numeric: true }));
}

/**
 * Datos públicos del modelo para publico/{e}/catalogo/{modeloId} (SIN datos de personas ni costos).
 * No incluye "bloqueos": esos los mantiene reservas y se conservan porque la escritura fusiona campos.
 */
export function datosPublicosModelo(modelo, unidades = [], tarifas = TARIFAS_DEFECTO) {
  const propias = (unidades || []).filter((u) => u.modeloId === modelo.id && !u.anulado && !ESTADOS_FUERA_DE_CIRCULACION.includes(u.estado));
  const precios = [Number(modelo.precios?.base) || 0, ...Object.values(modelo.preciosTemporada || {}).map(Number)].filter((x) => x > 0);
  return {
    nombre: String(modelo.nombre || "").slice(0, 120),
    tipo: modelo.tipo || "",
    descripcion: String(modelo.descripcionPublica || "").slice(0, 600),
    disenador: String(modelo.disenador || "").slice(0, 80),
    eventos: modelo.evento ? [modelo.evento] : [],
    colores: unicos([...(modelo.colores || []), ...propias.map((u) => u.color)]),
    talles: unicos(propias.map((u) => u.talle)),
    fotos: (modelo.fotos || []).slice(0, 6),
    precioDesde: precios.length ? Math.min(...precios) : 0,
    precioVenta: modelo.precios?.venta && modelo.mostrarPrecioVenta ? Number(modelo.precios.venta) : 0,
    esConjunto: Boolean(modelo.esConjunto),
    activo: Boolean(modelo.publicar) && !modelo.anulado && modelo.activo !== false,
    actualizado: new Date().toISOString().slice(0, 10),
  };
}

/** Texto de colores ("rojo, azul noche") → lista. */
export function listaDesdeTexto(t) {
  return unicos(String(t || "").split(/[,;\n]/));
}
