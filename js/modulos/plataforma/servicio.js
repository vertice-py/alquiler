// Plataforma: reglas puras (sin DOM ni base de datos) para copias entre ambientes, respaldos, integraciones
// y eventos. Se prueban con node (herramientas/pruebas-plataforma.mjs).

import { MODULOS } from "../../modulos.js";

// Límites diarios del plan gratuito (Spark) de Firestore, por proyecto.
export const LIMITES_SPARK = { lecturas: 50000, escrituras: 20000 };
export const TAMANO_LOTE = 400; // documentos por lote (el núcleo admite 450 + 1 de auditoría)

// ---------- Qué se copia ----------

// Colecciones de una empresa que se copian de producción a sandbox. Nunca: auditoria (cada ambiente tiene la suya),
// secretos (claves del puente), integracionesLog. imagenesPrivadas (cédulas, firmas) sólo si NO se anonimiza.
export function coleccionesEmpresa() {
  const propias = MODULOS.flatMap((m) => m.colecciones).filter((c) => !c.startsWith("publico/"));
  return [...new Set(["sucursales", "usuarios", "config", ...propias])].filter((c) => !["auditoria", "secretos", "integracionesLog"].includes(c));
}
export const COLECCIONES_PUBLICAS = ["catalogo", "fotos", "seguimiento", "solicitudes"];
export const COLECCIONES_PESADAS = ["imagenes", "imagenesOriginales", "imagenesPrivadas", "fotos"];

/** Plan de copia: lista ordenada de { ruta relativa, publica, omitir, motivo }. */
export function planCopia({ anonimizar = true, incluirImagenes = true } = {}) {
  const plan = [];
  for (const c of coleccionesEmpresa()) {
    let omitir = false;
    let motivo = "";
    if (c === "imagenesPrivadas" && anonimizar) { omitir = true; motivo = "cédulas y firmas: no se copian al anonimizar"; }
    else if (COLECCIONES_PESADAS.includes(c) && !incluirImagenes) { omitir = true; motivo = "imágenes excluidas"; }
    plan.push({ coleccion: c, publica: false, omitir, motivo });
  }
  for (const c of COLECCIONES_PUBLICAS) {
    const omitir = c === "fotos" && !incluirImagenes;
    plan.push({ coleccion: c, publica: true, omitir, motivo: omitir ? "imágenes excluidas" : "" });
  }
  return plan;
}

/**
 * Estimación de cuota: conteos { coleccion: n }. Lecturas en el origen ≈ n; escrituras en el destino ≈ n + 1 registro
 * de auditoría por lote. Devuelve { lecturas, escrituras, lotes, excede: { lecturas, escrituras }, diasMinimos }.
 */
export function estimarCuota(conteos, { limites = LIMITES_SPARK, lote = TAMANO_LOTE } = {}) {
  let docs = 0;
  let lotes = 0;
  for (const n of Object.values(conteos)) {
    const k = Math.max(0, Number(n) || 0);
    docs += k;
    lotes += Math.ceil(k / lote);
  }
  // Antes de escribir el núcleo lee cada documento destino (para la diferencia de auditoría): suma lecturas en el destino.
  const lecturas = docs;
  const lecturasDestino = docs;
  const escrituras = docs + lotes;
  const excede = { lecturas: lecturas > limites.lecturas || lecturasDestino > limites.lecturas, escrituras: escrituras > limites.escrituras };
  const diasMinimos = Math.max(1, Math.ceil(escrituras / limites.escrituras), Math.ceil(lecturas / limites.lecturas));
  return { documentos: docs, lecturas, lecturasDestino, escrituras, lotes, excede, diasMinimos };
}

export function dividirEnLotes(lista, tam = TAMANO_LOTE) {
  const out = [];
  for (let i = 0; i < lista.length; i += tam) out.push(lista.slice(i, i + tam));
  return out;
}

/** Quita los sellos del sistema (_aud, _por…) y el id: el destino los vuelve a poner con su propia auditoría. */
export function limpiarSellos(doc) {
  const out = {};
  for (const [k, v] of Object.entries(doc || {})) if (!k.startsWith("_") && k !== "id") out[k] = v;
  return out;
}

// ---------- Anonimización ----------

const NOMBRES = ["Ana", "María", "Laura", "Sofía", "Lucía", "Camila", "Paula", "Valeria", "Carla", "Julia", "Diego", "Juan", "Pedro", "Luis", "Marcos"];
const APELLIDOS = ["Prueba", "Ejemplo", "Demo", "Test", "Muestra"];

function hash(s) {
  let h = 2166136261;
  for (const ch of String(s)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
  return h;
}

/** Datos ficticios estables para una persona (misma clave → mismos datos en todas las colecciones). */
export function personaFicticia(clave) {
  const h = hash(clave || "x");
  const nombre = NOMBRES[h % NOMBRES.length];
  const apellido = APELLIDOS[(h >> 4) % APELLIDOS.length];
  const ci = String(1000000 + (h % 8999999));
  return { nombre, apellido, completo: `${nombre} ${apellido}`, ci, telefono: `0981${String(h % 1000000).padStart(6, "0")}`, email: "", direccion: `Calle de prueba ${100 + (h % 900)}` };
}

// Campos que identifican personas, por nombre. Se reemplazan donde aparezcan (primer nivel y en entrega/chofer).
const CAMPOS_NOMBRE = ["clienteNombre", "retiraNombre", "razonSocial", "receptorNombre"];
const CAMPOS_CI = ["clienteCi", "ci", "documento", "retiraCi", "receptorDocumento"];
const CAMPOS_TEL = ["telefono", "whatsapp", "celular"];
const CAMPOS_BORRAR = ["email", "fechaNacimiento", "ciFrenteId", "ciDorsoId", "firmaId", "notasPrivadas", "direccionLat", "direccionLng"];

/**
 * Anonimiza un documento según su colección. clavePersona: clienteId (o el id si es la clienta).
 * Los usuarios del sistema no se tocan (hacen falta para entrar al sandbox).
 */
export function anonimizarDoc(coleccion, doc) {
  if (!doc || coleccion === "usuarios" || coleccion === "config" || coleccion === "sucursales") return doc;
  const d = structuredClone(doc);
  const clave = coleccion === "clientes" ? doc.id || doc.documento || doc.nombre : doc.clienteId || doc.clienteCi || doc.nombre || doc.id;
  const p = personaFicticia(clave);
  if (coleccion === "clientes" || coleccion === "solicitudes") {
    if ("nombre" in d) d.nombre = coleccion === "clientes" ? p.nombre : p.completo;
    if ("apellido" in d) d.apellido = p.apellido;
    if ("direccion" in d) d.direccion = p.direccion;
    if ("mensaje" in d) d.mensaje = "(mensaje anonimizado)";
    if ("notas" in d) d.notas = "";
    if ("ruc" in d && d.ruc) d.ruc = `${p.ci}`;
  }
  for (const k of CAMPOS_NOMBRE) if (k in d && d[k]) d[k] = p.completo;
  for (const k of CAMPOS_CI) if (k in d && d[k]) d[k] = p.ci;
  for (const k of CAMPOS_TEL) if (k in d && d[k]) d[k] = p.telefono;
  for (const k of CAMPOS_BORRAR) if (k in d) d[k] = coleccion === "clientes" && k.endsWith("Id") ? "" : null;
  if (d.entrega && typeof d.entrega === "object") {
    if (d.entrega.direccion) d.entrega.direccion = p.direccion;
    d.entrega.lat = null;
    d.entrega.lng = null;
    if (d.entrega.pin) d.entrega.pin = "000000";
  }
  if (d.chofer && typeof d.chofer === "object") d.chofer = { nombre: "Chofer de prueba", chapa: "AAA 000" };
  if (coleccion === "facturas" || coleccion === "notasCredito") {
    if ("direccion" in d) d.direccion = p.direccion;
    if (d.ruc) d.ruc = p.ci;
  }
  return d;
}

// ---------- Configuración de sandbox a producción ----------

// Secciones de config que se pueden pasar a producción. Nunca: sifen (ambiente de pruebas), contadores, secretos.
export const CONFIG_PROMOVIBLE = ["roles", "camposObligatorios", "general", "buffers", "tarifas", "penalidades", "politicas", "textos", "plantillas", "numeracion", "transiciones", "imagenes", "sesion", "mapas", "ia"];

/** Prepara un documento de config para pasar a producción (sin sellos; numeración sin "proximo"). */
export function configParaProduccion(id, doc) {
  const d = limpiarSellos(doc);
  if (id === "numeracion" && d.valor && typeof d.valor === "object") {
    const v = structuredClone(d.valor);
    for (const s of Object.values(v)) if (s && typeof s === "object") delete s.proximo;
    d.valor = v;
  }
  return d;
}

const ordenar = (v) => (Array.isArray(v) ? v.map(ordenar) : v && typeof v === "object" ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, ordenar(v[k])])) : v);
const igual = (a, b) => JSON.stringify(ordenar(a ?? null)) === JSON.stringify(ordenar(b ?? null));

/** Diferencias de primer y segundo nivel entre dos documentos de config: [{ campo, produccion, sandbox }]. */
export function diferenciasConfig(sandbox, produccion) {
  const a = limpiarSellos(sandbox || {});
  const b = limpiarSellos(produccion || {});
  const out = [];
  const claves = new Set([...Object.keys(a), ...Object.keys(b)]);
  for (const k of claves) {
    const va = a[k];
    const vb = b[k];
    if (igual(va, vb)) continue;
    if (va && vb && typeof va === "object" && typeof vb === "object" && !Array.isArray(va)) {
      for (const k2 of new Set([...Object.keys(va), ...Object.keys(vb)])) if (!igual(va[k2], vb[k2])) out.push({ campo: `${k}.${k2}`, produccion: vb[k2], sandbox: va[k2] });
    } else out.push({ campo: k, produccion: vb, sandbox: va });
  }
  return out;
}

// ---------- Respaldos ----------

export const FORMATO_RESPALDO = "vertice-respaldo";

/** Texto canónico (claves ordenadas) para el hash del respaldo. */
export function textoCanonico(v) {
  return JSON.stringify(ordenar(v));
}

/** SHA-256 en hexadecimal (navegador o node ≥ 19). */
export async function sha256(texto) {
  const datos = new TextEncoder().encode(texto);
  const h = await globalThis.crypto.subtle.digest("SHA-256", datos);
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export async function armarRespaldo({ sistema = "alquiler", entorno, empresaId, empresa, colecciones, publico }) {
  const contenido = { empresa: limpiarSellos(empresa || {}), colecciones, publico };
  return {
    formato: FORMATO_RESPALDO,
    version: 1,
    sistema,
    entorno,
    empresaId,
    fecha: new Date().toISOString(),
    conteos: Object.fromEntries([...Object.entries(colecciones), ...Object.entries(publico).map(([k, v]) => [`publico/${k}`, v])].map(([k, v]) => [k, Object.keys(v).length])),
    sha256: await sha256(textoCanonico(contenido)),
    contenido,
  };
}

/** Verifica estructura y hash. Devuelve { ok, error, conteos }. */
export async function validarRespaldo(r) {
  if (!r || r.formato !== FORMATO_RESPALDO) return { ok: false, error: "El archivo no es un respaldo de Vértice." };
  if (r.sistema !== "alquiler") return { ok: false, error: `Este respaldo es de otro sistema (${r.sistema}).` };
  if (!r.contenido?.colecciones) return { ok: false, error: "El respaldo está incompleto." };
  const h = await sha256(textoCanonico(r.contenido));
  if (h !== r.sha256) return { ok: false, error: "El respaldo fue modificado o está dañado (el hash no coincide)." };
  return { ok: true, conteos: r.conteos || {} };
}

// ---------- Integraciones y eventos ----------

export const EVENTOS = [
  { id: "reserva.confirmada", nombre: "Reserva confirmada" },
  { id: "entrega.salida", nombre: "Prenda entregada (retiro o delivery)" },
  { id: "entrega.devolucion", nombre: "Prenda devuelta" },
  { id: "factura.emitida", nombre: "Factura emitida" },
  { id: "cobro.registrado", nombre: "Cobro registrado" },
];

export const TIPOS_INTEGRACION = [
  { value: "webhook", label: "HTTP / Webhook (avisar a otro sistema)" },
  { value: "vertice", label: "Enviar a Vértice ERP / Contable (archivo)" },
];

/** Reemplaza {variable} y {a.b} con los datos del evento (los textos se escapan para JSON si json=true). */
export function aplicarPlantilla(plantilla, datos, { json = false } = {}) {
  return String(plantilla || "").replace(/\{([a-zA-Z0-9_.]+)\}/g, (_, ruta) => {
    const v = ruta.split(".").reduce((o, k) => (o == null ? undefined : o[k]), datos);
    if (v === undefined || v === null) return json ? "null" : "";
    if (json) return typeof v === "string" ? JSON.stringify(v).slice(1, -1) : typeof v === "object" ? JSON.stringify(v) : String(v);
    return typeof v === "object" ? JSON.stringify(v) : String(v);
  });
}

/** Cuerpo del webhook: la plantilla (JSON con {variables}) o, si no hay, { evento, empresa, fecha, datos }. */
export function cuerpoWebhook(integracion, evento, datos, empresa) {
  const base = { evento, empresa: empresa?.nombre || "", empresaId: empresa?.id || "", fecha: new Date().toISOString(), datos };
  const p = String(integracion.plantilla || "").trim();
  if (!p) return base;
  const texto = aplicarPlantilla(p, { ...base, ...datos }, { json: true });
  try { return JSON.parse(texto); } catch { throw new Error("La plantilla del cuerpo no es un JSON válido después de reemplazar las variables."); }
}

/** El destino (https) está en la lista de hosts permitidos (acepta *.dominio). Mismo criterio que el puente. */
export function hostPermitido(url, hosts) {
  let u;
  try { u = new URL(url); } catch { return false; }
  if (u.protocol !== "https:") return false;
  const h = u.hostname.toLowerCase();
  return (hosts || []).some((x) => {
    const p = String(x).toLowerCase().trim();
    return p.startsWith("*.") ? h.endsWith(p.slice(1)) && h.length > p.length - 1 : h === p;
  });
}

/** Validación de una integración antes de guardar: lista de errores. */
export function validarIntegracion(i) {
  const e = [];
  if (!String(i.nombre || "").trim()) e.push("Poné un nombre.");
  if (i.tipo === "webhook") {
    try { const u = new URL(i.url); if (u.protocol !== "https:") e.push("La dirección tiene que empezar con https://"); } catch { e.push("La dirección no es válida."); }
    if (!i.evento) e.push("Elegí el evento.");
    if (i.modo === "directo" && /authorization|token|clave|secret|api[-_]?key/i.test(JSON.stringify(i.cabeceras || {}))) e.push("No pongas claves en las cabeceras: usá el modo «por el puente» con un secreto con nombre.");
  }
  return e;
}

/** Cabeceras "Nombre: valor" (una por línea) → objeto. */
export function leerCabeceras(texto) {
  const out = {};
  for (const linea of String(texto || "").split(/\r?\n/)) {
    const m = linea.match(/^\s*([A-Za-z0-9-]{1,60})\s*:\s*(.*)$/);
    if (m) out[m[1]] = m[2].trim();
  }
  return out;
}

// ---------- Paquete para Vértice ERP / Contable ----------

/**
 * Paquete de ventas (facturas y notas de crédito del período) para importar en el libro IVA de Vértice ERP o Contable.
 * Sin datos de la clienta más allá de lo que va en el libro (RUC/CI y razón social).
 */
export function paqueteVentasVertice({ empresa, desde, hasta, facturas, notasCredito }) {
  const enRango = (d) => (!desde || d.fecha >= desde) && (!hasta || d.fecha <= hasta);
  const linea = (d, tipo) => ({
    tipo,
    numero: d.numero || "",
    timbrado: d.timbrado || "",
    fecha: d.fecha || "",
    cdc: d.sifen?.cdc || "",
    ruc: d.ruc || d.ci || d.documento || "",
    razonSocial: d.razonSocial || d.clienteNombre || "",
    condicion: d.condicion || "contado",
    gravada10: Number(d.totales?.gravada10) || 0,
    iva10: Number(d.totales?.iva10) || 0,
    gravada5: Number(d.totales?.gravada5) || 0,
    iva5: Number(d.totales?.iva5) || 0,
    exenta: Number(d.totales?.exenta) || 0,
    total: Number(d.totales?.total ?? d.total) || 0,
    anulado: Boolean(d.anulado || d.estado === "anulada"),
  });
  const filas = [
    ...facturas.filter((f) => enRango(f)).map((f) => linea(f, "factura")),
    ...notasCredito.filter((n) => enRango(n)).map((n) => linea(n, "notaCredito")),
  ].sort((a, b) => (a.fecha + a.numero).localeCompare(b.fecha + b.numero));
  const vigentes = filas.filter((x) => !x.anulado);
  const signo = (x) => (x.tipo === "notaCredito" ? -1 : 1);
  return {
    formato: "vertice-paquete",
    version: 1,
    origen: "alquiler",
    contenido: "ventas",
    empresa: { nombre: empresa?.nombre || "", ruc: empresa?.ruc || "", dv: empresa?.dv ?? "" },
    periodo: { desde, hasta },
    generado: new Date().toISOString(),
    totales: {
      documentos: vigentes.length,
      total: vigentes.reduce((s, x) => s + signo(x) * x.total, 0),
      iva10: vigentes.reduce((s, x) => s + signo(x) * x.iva10, 0),
    },
    filas,
  };
}

// ---------- Reprocesar imágenes ----------

/**
 * Qué hacer con una imagen ya guardada al cambiar la configuración (índice = empresas/{e}/imagenesIndice/{id}).
 *  - "desdeOriginal": hay original sin marca → se regenera con la configuración actual.
 *  - "aplicarMarca": no tiene marca y la marca está activa → se le pone (sólo fotos del catálogo).
 *  - "recomprimir": pesa o mide más que lo configurado → se achica (sin tocar la marca).
 *  - "omitir": ya está bien, o tiene marca vieja sin original (reprocesarla duplicaría la marca).
 */
export function decidirReproceso(ind, cfg) {
  const marcaActiva = Boolean(cfg?.marcaAgua?.activa && (cfg.marcaAgua.tipo === "logo" ? cfg.marcaAgua.logoId : String(cfg.marcaAgua.texto || "").trim()));
  const esCatalogo = ind?.modulo === "catalogo";
  if (ind?.tieneOriginal) return "desdeOriginal";
  if (esCatalogo && marcaActiva && !ind?.conMarca) return "aplicarMarca";
  const lado = Math.max(Number(ind?.ancho) || 0, Number(ind?.alto) || 0);
  // Recomprimir no agrega ni quita marca: sólo vuelve a codificar más liviano.
  if (lado > (Number(cfg?.maxLado) || 1600) + 4 || (Number(ind?.bytes) || 0) > 600 * 1024 || !ind?.mini) return "recomprimir";
  return "omitir";
}

/** Resumen de la galería: cantidad, bytes totales, con marca, sin miniatura. */
export function resumenGaleria(indices) {
  const vivos = indices.filter((i) => !i.anulado);
  return {
    cantidad: vivos.length,
    bytes: vivos.reduce((s, i) => s + (Number(i.bytes) || 0) + (Number(i.bytesMini) || 0), 0),
    conMarca: vivos.filter((i) => i.conMarca).length,
    conOriginal: vivos.filter((i) => i.tieneOriginal).length,
  };
}