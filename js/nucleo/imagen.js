// Imágenes (fotos de prendas, logos, fotos de C.I., firmas) sin Firebase Storage: se procesan en el navegador y
// se guardan como texto (data URL) en Firestore.
//
//  - Imagen grande: WebP (o JPEG si el navegador no codifica WebP), lado mayor configurable (1600 px por defecto),
//    hasta 600 KB binarios (≈ 800 KB en base64, por debajo del máximo de 1 MiB por documento). Si se pasa, baja la
//    calidad y después el tamaño hasta entrar.
//  - Miniatura de 320 px (≤ 30 KB) que va en el documento de la imagen y en el índice liviano
//    empresas/{e}/imagenesIndice/{id}: los listados y la galería usan sólo miniaturas; la grande se pide por id.
//  - Marca de agua opcional por empresa (texto o logo; posición, opacidad y tamaño): se aplica al procesar, sólo en
//    fotos para mostrar (catálogo). NUNCA en cédulas, firmas ni fotos de evidencia.
//  - Si la empresa lo pide, la foto sin marca se guarda aparte (imagenesOriginales) para poder reprocesar.

import { IMAGENES_DEFECTO } from "../config.js";

export const LIMITE_BINARIO = 600 * 1024;
export const LIMITE_MINIATURA = 30 * 1024;
const LIMITE_PNG = 700 * 1024; // logos y firmas (PNG con transparencia)

// ---------- Cálculos puros (se prueban con node) ----------

/** Bytes binarios aproximados de un data URL base64. */
export function bytesDeDataUrl(dataUrl) {
  const s = String(dataUrl || "");
  const i = s.indexOf(",");
  if (i < 0) return 0;
  const b64 = s.length - i - 1;
  const relleno = s.endsWith("==") ? 2 : s.endsWith("=") ? 1 : 0;
  return Math.max(0, Math.floor((b64 * 3) / 4) - relleno);
}

/** Medidas finales para que el lado mayor no pase de maxLado (nunca agranda). */
export function medidasDestino(ancho, alto, maxLado) {
  const a = Math.max(1, Number(ancho) || 1);
  const h = Math.max(1, Number(alto) || 1);
  const escala = Math.min(1, (Number(maxLado) || 1600) / Math.max(a, h));
  return { ancho: Math.max(1, Math.round(a * escala)), alto: Math.max(1, Math.round(h * escala)), escala };
}

/**
 * Secuencia de intentos [escala relativa, calidad] para entrar en el límite:
 * primero baja la calidad (hasta 0,4) y recién después achica la imagen un 15 % por vez.
 */
export function planCompresion(calidad = 0.72) {
  const q0 = Math.min(0.95, Math.max(0.4, Number(calidad) || 0.72));
  const calidades = [q0, 0.62, 0.52, 0.44, 0.4].filter((q, i, l) => q <= q0 && l.indexOf(q) === i);
  const pasos = calidades.map((q) => [1, q]);
  let escala = 1;
  for (let i = 0; i < 8; i++) {
    escala = Math.round(escala * 0.85 * 1000) / 1000;
    pasos.push([escala, 0.6]);
  }
  return pasos;
}

/** Configuración de imágenes de la empresa (fusionada con los valores por defecto). */
export function configImagenes(ctx) {
  const c = ctx?.params?.imagenes || {};
  return { ...IMAGENES_DEFECTO, ...c, marcaAgua: { ...IMAGENES_DEFECTO.marcaAgua, ...(c.marcaAgua || {}) } };
}

/** ¿Lleva marca esta imagen? Sólo si la empresa la activó, el campo la pide y no es privada. */
export function llevaMarca(cfgMarca, { privada = false, pedida = false } = {}) {
  if (privada || !pedida || !cfgMarca?.activa) return false;
  if (cfgMarca.tipo === "logo") return Boolean(cfgMarca.logoId);
  return Boolean(String(cfgMarca.texto || "").trim());
}

/** Rectángulo (x, y) donde va la marca, con margen. posicion: centro | abajo-derecha | abajo-izquierda | arriba-derecha | arriba-izquierda. */
export function posicionMarca(posicion, anchoImg, altoImg, anchoMarca, altoMarca, margen) {
  const m = margen ?? Math.round(Math.min(anchoImg, altoImg) * 0.03);
  const der = anchoImg - anchoMarca - m;
  const abajo = altoImg - altoMarca - m;
  switch (posicion) {
    case "centro": return { x: Math.round((anchoImg - anchoMarca) / 2), y: Math.round((altoImg - altoMarca) / 2) };
    case "abajo-izquierda": return { x: m, y: abajo };
    case "arriba-derecha": return { x: der, y: m };
    case "arriba-izquierda": return { x: m, y: m };
    default: return { x: der, y: abajo };
  }
}

// ---------- Navegador ----------

let webpCache = null;
export function soportaWebp() {
  if (webpCache !== null) return webpCache;
  try {
    const c = document.createElement("canvas");
    c.width = c.height = 2;
    webpCache = c.toDataURL("image/webp", 0.8).startsWith("data:image/webp");
  } catch {
    webpCache = false;
  }
  return webpCache;
}

function cargarImagen(fuente) {
  return new Promise((resolve, reject) => {
    const esArchivo = typeof fuente !== "string";
    const url = esArchivo ? URL.createObjectURL(fuente) : fuente;
    const img = new Image();
    img.onload = () => resolve({ img, liberar: () => esArchivo && URL.revokeObjectURL(url) });
    img.onerror = () => {
      if (esArchivo) URL.revokeObjectURL(url);
      reject(new Error("No se pudo leer la imagen. Usá PNG, JPG, WEBP, GIF o SVG."));
    };
    img.src = url;
  });
}

// Vuelve transparentes los píxeles casi blancos (firmas escaneadas o fotografiadas).
function quitarFondoBlanco(c2d, ancho, alto, umbral) {
  const datos = c2d.getImageData(0, 0, ancho, alto);
  const p = datos.data;
  for (let i = 0; i < p.length; i += 4) {
    const brillo = (p[i] + p[i + 1] + p[i + 2]) / 3;
    if (brillo >= umbral) p[i + 3] = 0;
    else if (brillo > umbral - 40) p[i + 3] = Math.round(p[i + 3] * ((umbral - brillo) / 40));
  }
  c2d.putImageData(datos, 0, 0);
}

// Recorta los márgenes transparentes.
function recortar(canvas) {
  const c2d = canvas.getContext("2d");
  const { width: w, height: h } = canvas;
  const p = c2d.getImageData(0, 0, w, h).data;
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (p[(y * w + x) * 4 + 3] > 10) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    }
  }
  if (x1 < 0) return canvas;
  const m = 4;
  x0 = Math.max(0, x0 - m); y0 = Math.max(0, y0 - m); x1 = Math.min(w - 1, x1 + m); y1 = Math.min(h - 1, y1 + m);
  const out = document.createElement("canvas");
  out.width = x1 - x0 + 1;
  out.height = y1 - y0 + 1;
  out.getContext("2d").drawImage(canvas, x0, y0, out.width, out.height, 0, 0, out.width, out.height);
  return out;
}

/**
 * Dibuja la marca de agua sobre el canvas. marca = config de la empresa; logo = HTMLImageElement (si tipo logo).
 * posicion "mosaico" repite la marca en diagonal por toda la foto.
 */
export function dibujarMarca(canvas, marca, logo = null) {
  const c2d = canvas.getContext("2d");
  const { width: W, height: H } = canvas;
  const lado = Math.max(W, H);
  const tam = Math.max(2, Math.min(40, Number(marca.tamano) || 6)) / 100;
  c2d.save();
  c2d.globalAlpha = Math.max(0.05, Math.min(1, Number(marca.opacidad) || 0.35));
  let mw, mh, pintar;
  if (marca.tipo === "logo" && logo) {
    mh = Math.round(lado * tam * 1.6);
    mw = Math.round((logo.naturalWidth / Math.max(1, logo.naturalHeight)) * mh);
    pintar = (x, y) => c2d.drawImage(logo, x, y, mw, mh);
  } else {
    const texto = String(marca.texto || "").trim();
    const fuente = Math.max(10, Math.round(lado * tam));
    c2d.font = `600 ${fuente}px Georgia, "Times New Roman", serif`;
    mw = Math.ceil(c2d.measureText(texto).width);
    mh = fuente;
    pintar = (x, y) => {
      c2d.textBaseline = "top";
      c2d.lineWidth = Math.max(1, fuente / 14);
      c2d.strokeStyle = "rgba(0,0,0,0.55)";
      c2d.strokeText(texto, x, y);
      c2d.fillStyle = "#ffffff";
      c2d.fillText(texto, x, y);
    };
  }
  if (marca.posicion === "mosaico") {
    c2d.translate(W / 2, H / 2);
    c2d.rotate(-Math.PI / 6);
    const pasoX = mw * 1.8 + 20;
    const pasoY = mh * 3.2 + 20;
    for (let y = -lado; y < lado; y += pasoY) {
      for (let x = -lado; x < lado; x += pasoX) pintar(x + ((Math.round(y / pasoY) % 2) * pasoX) / 2, y);
    }
  } else {
    const { x, y } = posicionMarca(marca.posicion, W, H, mw, mh);
    pintar(x, y);
  }
  c2d.restore();
}

function aDataUrl(canvas, formato, calidad) {
  if (formato === "png") return canvas.toDataURL("image/png");
  if (formato === "webp" && soportaWebp()) return canvas.toDataURL("image/webp", calidad);
  return canvas.toDataURL("image/jpeg", calidad);
}

function lienzo(img, ancho, alto, fondo = null) {
  const c = document.createElement("canvas");
  c.width = ancho;
  c.height = alto;
  const c2d = c.getContext("2d", { willReadFrequently: true });
  if (fondo) { c2d.fillStyle = fondo; c2d.fillRect(0, 0, ancho, alto); }
  c2d.imageSmoothingQuality = "high";
  c2d.drawImage(img, 0, 0, ancho, alto);
  return c;
}

/** Comprime un canvas hasta que entre en el límite, siguiendo planCompresion. */
function comprimir(canvasBase, formato, calidad, limite) {
  const pasos = planCompresion(calidad);
  for (const [escala, q] of pasos) {
    const c = escala === 1 ? canvasBase : lienzo(canvasBase, Math.max(1, Math.round(canvasBase.width * escala)), Math.max(1, Math.round(canvasBase.height * escala)));
    const dataUrl = aDataUrl(c, formato, q);
    const bytes = bytesDeDataUrl(dataUrl);
    if (bytes <= limite) return { dataUrl, ancho: c.width, alto: c.height, bytes, calidad: q };
  }
  throw new Error("La imagen es demasiado pesada incluso reducida. Probá con otra foto.");
}

/**
 * Procesa una foto para guardarla.
 * opciones: { maxLado, calidad, ladoMiniatura, marca (config marcaAgua o null), logoUrl, formato: "auto"|"jpeg"|"png", guardarOriginal }
 * Devuelve { grande, mini, original?, conMarca, formato, bytesOriginales }.
 */
export async function procesarImagen(fuente, opciones = {}) {
  if (!fuente) throw new Error("Elegí una imagen.");
  if (typeof fuente !== "string") {
    if (fuente.type === "application/pdf") throw new Error("Subí la imagen (PNG, JPG o WEBP), no un PDF.");
    if (fuente.size > 25 * 1024 * 1024) throw new Error("La imagen supera 25 MB.");
  }
  const { maxLado = 1600, calidad = 0.72, ladoMiniatura = 320, marca = null, logoUrl = "", formato = "auto", guardarOriginal = false } = opciones;
  const fmt = formato === "png" ? "png" : soportaWebp() && formato !== "jpeg" ? "webp" : "jpeg";
  const { img, liberar } = await cargarImagen(fuente);
  try {
    const d = medidasDestino(img.naturalWidth, img.naturalHeight, maxLado);
    const fondo = fmt === "jpeg" ? "#ffffff" : null;
    const base = lienzo(img, d.ancho, d.alto, fondo);
    let original = null;
    let lienzoFinal = base;
    if (marca) {
      if (guardarOriginal) original = comprimir(base, fmt, calidad, LIMITE_BINARIO);
      lienzoFinal = lienzo(base, base.width, base.height);
      const logo = marca.tipo === "logo" && logoUrl ? (await cargarImagen(logoUrl)).img : null;
      dibujarMarca(lienzoFinal, marca, logo);
    }
    const conMarca = lienzoFinal !== base;
    const grande = comprimir(lienzoFinal, fmt, calidad, LIMITE_BINARIO);
    const dm = medidasDestino(lienzoFinal.width, lienzoFinal.height, ladoMiniatura);
    const mini = comprimir(lienzo(lienzoFinal, dm.ancho, dm.alto, fondo), fmt === "png" ? "webp" : fmt, 0.6, LIMITE_MINIATURA);
    return { grande, mini, original, conMarca, formato: fmt, bytesOriginales: typeof fuente === "string" ? bytesDeDataUrl(fuente) : fuente.size };
  } finally {
    liberar();
  }
}

/**
 * Logos y firmas: PNG con transparencia (opcional quitar fondo blanco y recortar bordes). Compatibilidad con
 * la versión anterior. Devuelve { dataUrl, ancho, alto, bytes }.
 */
export async function convertirAPNG(archivo, { maxAncho = 800, maxAlto = 400, quitarFondo = false, umbral = 225, recortarBordes = false, formato = "png", calidad = 0.82 } = {}) {
  if (!archivo) throw new Error("Elegí una imagen.");
  if (archivo.type === "application/pdf") throw new Error("Subí la imagen (PNG o JPG), no un PDF.");
  if (archivo.size > 15 * 1024 * 1024) throw new Error("La imagen supera 15 MB.");
  const { img, liberar } = await cargarImagen(archivo);
  try {
    let escala = Math.min(1, maxAncho / (img.naturalWidth || maxAncho), maxAlto / (img.naturalHeight || maxAlto));
    for (let intento = 0; intento < 6; intento++) {
      let canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round((img.naturalWidth || maxAncho) * escala));
      canvas.height = Math.max(1, Math.round((img.naturalHeight || maxAlto) * escala));
      const c2d = canvas.getContext("2d", { willReadFrequently: true });
      c2d.drawImage(img, 0, 0, canvas.width, canvas.height);
      if (quitarFondo) quitarFondoBlanco(c2d, canvas.width, canvas.height, umbral);
      if (recortarBordes || quitarFondo) canvas = recortar(canvas);
      const dataUrl = formato === "png" ? canvas.toDataURL("image/png") : aDataUrl(canvas, soportaWebp() ? "webp" : "jpeg", calidad);
      const bytes = bytesDeDataUrl(dataUrl);
      if (bytes <= LIMITE_PNG) return { dataUrl, ancho: canvas.width, alto: canvas.height, bytes };
      escala *= 0.75;
    }
    throw new Error("La imagen es demasiado grande incluso reducida. Probá con una más simple.");
  } finally {
    liberar();
  }
}

const cacheImagenes = new Map();
const cacheMinis = new Map();

const rutaEmpresaDe = (ruta) => (String(ruta).match(/^empresas\/([^/]+)\//) || [])[1] || "";
const esRutaFotos = (ruta) => /^empresas\/[^/]+\/imagenes$/.test(String(ruta));

/**
 * Guarda una imagen (escritura auditada; la imagen no se copia a la auditoría).
 * img: resultado de procesarImagen ({ grande, mini, original, conMarca, formato }) o el formato viejo
 *      ({ dataUrl, ancho, alto, bytes }) para logos y firmas.
 * ruta: "empresas/{e}/imagenes" (fotos, logo), "empresas/{e}/imagenesPrivadas" (cédulas, firmas) o "publico/{e}/fotos".
 * Si se pasa idAnterior, se reemplaza esa imagen (mismo id): no hay borrado físico.
 * Devuelve el id.
 */
export async function guardarImagen(ctx, ruta, img, { tipo = "", nombre = "", idAnterior = null, modulo = "" } = {}) {
  const nuevo = img.grande ? img : { grande: { dataUrl: img.dataUrl, ancho: img.ancho, alto: img.alto, bytes: img.bytes }, mini: null, conMarca: false, formato: tipo || "png" };
  const id = idAnterior || (await import("./utils.js")).uid();
  const doc = {
    dataUrl: nuevo.grande.dataUrl,
    ancho: nuevo.grande.ancho || 0,
    alto: nuevo.grande.alto || 0,
    bytes: nuevo.grande.bytes || bytesDeDataUrl(nuevo.grande.dataUrl),
    mini: nuevo.mini?.dataUrl || "",
    bytesMini: nuevo.mini?.bytes || 0,
    formato: nuevo.formato || tipo || "",
    conMarca: Boolean(nuevo.conMarca),
    tipo,
    nombre: String(nombre || "").slice(0, 120),
    anulado: false,
  };
  const ops = [{ ruta, id, doc, reemplazar: Boolean(idAnterior) }];
  const e = rutaEmpresaDe(ruta);
  if (esRutaFotos(ruta)) {
    ops.push({
      ruta: `empresas/${e}/imagenesIndice`, id, reemplazar: Boolean(idAnterior),
      doc: { mini: doc.mini, bytes: doc.bytes, bytesMini: doc.bytesMini, ancho: doc.ancho, alto: doc.alto, formato: doc.formato, conMarca: doc.conMarca, nombre: doc.nombre, modulo, tieneOriginal: Boolean(nuevo.original), anulado: false },
    });
    if (nuevo.original) ops.push({ ruta: `empresas/${e}/imagenesOriginales`, id, reemplazar: true, doc: { dataUrl: nuevo.original.dataUrl, ancho: nuevo.original.ancho, alto: nuevo.original.alto, bytes: nuevo.original.bytes, anulado: false } });
  }
  await ctx.db.escribir(ops, { modulo, accion: idAnterior ? "reemplazo de imagen" : "imagen", resumen: doc.nombre, sinDetalle: true });
  cacheImagenes.set(`${ruta}/${id}`, doc.dataUrl);
  if (doc.mini) cacheMinis.set(`${ruta}/${id}`, doc.mini);
  return id;
}

/** Imagen grande (se pide sólo en la vista de detalle). */
export async function obtenerImagen(ctx, ruta, id) {
  if (!id) return "";
  const k = `${ruta}/${id}`;
  if (cacheImagenes.has(k)) return cacheImagenes.get(k);
  try {
    const doc = await ctx.db.obtener(ruta, id);
    const url = doc && !doc.anulado ? doc.dataUrl || "" : "";
    cacheImagenes.set(k, url);
    if (doc?.mini) cacheMinis.set(k, doc.mini);
    return url;
  } catch {
    return "";
  }
}

/** Miniatura para listados: de empresas/{e}/imagenes la lee del índice liviano; si no hay, usa la grande. */
export async function obtenerMiniatura(ctx, ruta, id) {
  if (!id) return "";
  const k = `${ruta}/${id}`;
  if (cacheMinis.has(k)) return cacheMinis.get(k);
  if (esRutaFotos(ruta)) {
    try {
      const ind = await ctx.db.obtener(`empresas/${rutaEmpresaDe(ruta)}/imagenesIndice`, id);
      if (ind?.mini && !ind.anulado) { cacheMinis.set(k, ind.mini); return ind.mini; }
    } catch { /* sin índice: imagen vieja */ }
  }
  return obtenerImagen(ctx, ruta, id);
}

// Quitar una imagen = anularla (queda en la auditoría quién y cuándo).
export async function quitarImagen(ctx, ruta, id, modulo = "") {
  if (!id) return;
  cacheImagenes.delete(`${ruta}/${id}`);
  cacheMinis.delete(`${ruta}/${id}`);
  const ops = [{ ruta, id, doc: { anulado: true, dataUrl: "", mini: "" } }];
  if (esRutaFotos(ruta)) ops.push({ ruta: `empresas/${rutaEmpresaDe(ruta)}/imagenesIndice`, id, doc: { anulado: true, mini: "" } });
  await ctx.db.escribir(ops, { modulo, accion: "quitar imagen", sinDetalle: true });
}

/** Logo de la marca de agua (si la empresa eligió tipo logo). */
export async function urlLogoMarca(ctx, marca) {
  if (marca?.tipo !== "logo" || !marca.logoId || !ctx?.empresa) return "";
  return obtenerImagen(ctx, `empresas/${ctx.empresa.id}/imagenes`, marca.logoId);
}

/**
 * Procesa un archivo con la configuración de la empresa.
 * marcaAgua: el campo pide marca (fotos del catálogo); privada: cédulas/firmas/evidencias (nunca marca).
 */
export async function procesarConConfig(ctx, archivo, { marcaAgua = false, privada = false, maxLado = null, formato = "auto" } = {}) {
  const cfg = configImagenes(ctx);
  const conMarca = llevaMarca(cfg.marcaAgua, { privada, pedida: marcaAgua });
  return procesarImagen(archivo, {
    maxLado: maxLado || cfg.maxLado,
    calidad: cfg.calidad,
    ladoMiniatura: cfg.ladoMiniatura,
    marca: conMarca ? cfg.marcaAgua : null,
    logoUrl: conMarca ? await urlLogoMarca(ctx, cfg.marcaAgua) : "",
    guardarOriginal: conMarca && cfg.guardarOriginal,
    formato,
  });
}

/**
 * Selector de imagen reutilizable: vista previa (miniatura), subir (procesa y comprime) y quitar.
 * alCambiar(id, info) recibe el id nuevo ("" si se quitó) e info { mini, conMarca }. El formulario guarda sólo el id.
 * formato "png" (logos, firmas) conserva la transparencia y no lleva marca.
 */
export async function selectorImagen(contenedor, { ctx, ruta, id = "", modulo = "", titulo = "Imagen", ayuda = "", formato = "auto", quitarFondo = false, maxAncho = 0, maxAlto = 0, marcaAgua = false, alCambiar, soloLectura = false }) {
  const { icon, toast, confirmar } = await import("./ui.js");
  const { esc } = await import("./utils.js");
  const privada = /imagenesPrivadas$/.test(String(ruta));
  let actual = id;
  const pintar = async () => {
    const url = await obtenerMiniatura(ctx, ruta, actual);
    contenedor.innerHTML = `
      <div class="selector-imagen">
        <div class="selector-imagen-vista">${url ? `<img src="${esc(url)}" alt="${esc(titulo)}">` : `<span class="ayuda">${icon("image")} Sin imagen</span>`}</div>
        <div class="selector-imagen-acciones">
          ${ayuda ? `<small class="ayuda">${esc(ayuda)}</small>` : ""}
          ${soloLectura ? "" : `
          <label class="btn btn-secundario btn-chico">${icon("upload")}<span>${url ? "Cambiar" : "Subir foto"}</span><input type="file" accept="image/*" capture="environment" hidden></label>
          ${url ? `<button type="button" class="btn btn-fantasma btn-chico" data-quitar>${icon("trash")}<span>Quitar</span></button>` : ""}`}
          <small class="ayuda" data-info></small>
        </div>
      </div>`;
    contenedor.querySelector("input[type=file]")?.addEventListener("change", async (e) => {
      const archivo = e.target.files[0];
      if (!archivo) return;
      const info = contenedor.querySelector("[data-info]");
      if (info) info.textContent = "Procesando…";
      try {
        let img;
        if (formato === "png" || quitarFondo) img = await convertirAPNG(archivo, { maxAncho: maxAncho || 800, maxAlto: maxAlto || 400, quitarFondo, formato: "png" });
        else img = await procesarConConfig(ctx, archivo, { marcaAgua, privada, maxLado: Math.max(maxAncho, maxAlto) || null, formato });
        actual = await guardarImagen(ctx, ruta, img, { tipo: img.formato || "png", nombre: archivo.name, idAnterior: actual || null, modulo });
        await alCambiar?.(actual, { mini: img.mini?.dataUrl || "", conMarca: Boolean(img.conMarca) });
        const kb = Math.round((img.grande?.bytes || img.bytes) / 1024);
        const antes = Math.round(archivo.size / 1024);
        toast(`Imagen guardada: ${antes} KB → ${kb} KB${img.conMarca ? " · con marca de agua" : ""}.`);
        await pintar();
        const inf2 = contenedor.querySelector("[data-info]");
        if (inf2) inf2.textContent = `${antes} KB → ${kb} KB${img.mini ? ` (miniatura ${Math.round(img.mini.bytes / 1024)} KB)` : ""}`;
      } catch (err) {
        if (info) info.textContent = "";
        toast(err, "error", 6000);
      }
    });
    contenedor.querySelector("[data-quitar]")?.addEventListener("click", async () => {
      if (!(await confirmar("¿Quitar esta imagen?"))) return;
      const anterior = actual;
      actual = "";
      try { await quitarImagen(ctx, ruta, anterior, modulo); } catch (err) { toast(err, "error"); }
      await alCambiar?.("", { mini: "" });
      pintar();
    });
  };
  await pintar();
  return { get id() { return actual; } };
}
