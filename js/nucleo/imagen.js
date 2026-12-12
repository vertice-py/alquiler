// Imágenes (logos, fotos de prendas, fotos de C.I., firmas): se comprimen en el navegador y se guardan
// como data URL en una colección de Firestore (sin Firebase Storage). Ver guardarImagen más abajo.

const LIMITE_BYTES = 700 * 1024; // un documento de Firestore admite hasta 1 MiB

function cargarImagen(archivo) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(archivo);
    const img = new Image();
    img.onload = () => resolve({ img, liberar: () => URL.revokeObjectURL(url) });
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("No se pudo leer la imagen. Usá PNG, JPG, WEBP, GIF o SVG."));
    };
    img.src = url;
  });
}

// Vuelve transparentes los píxeles casi blancos (útil para firmas escaneadas o fotografiadas).
function quitarFondoBlanco(ctx, ancho, alto, umbral) {
  const datos = ctx.getImageData(0, 0, ancho, alto);
  const p = datos.data;
  for (let i = 0; i < p.length; i += 4) {
    const brillo = (p[i] + p[i + 1] + p[i + 2]) / 3;
    if (brillo >= umbral) p[i + 3] = 0;
    else if (brillo > umbral - 40) p[i + 3] = Math.round(p[i + 3] * ((umbral - brillo) / 40));
  }
  ctx.putImageData(datos, 0, 0);
}

// Recorta los márgenes transparentes.
function recortar(canvas) {
  const ctx = canvas.getContext("2d");
  const { width: w, height: h } = canvas;
  const p = ctx.getImageData(0, 0, w, h).data;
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
 * Convierte un archivo de imagen a PNG.
 * @returns {Promise<{dataUrl:string, ancho:number, alto:number, bytes:number}>}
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
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      if (quitarFondo) quitarFondoBlanco(ctx, canvas.width, canvas.height, umbral);
      if (recortarBordes || quitarFondo) canvas = recortar(canvas);
      const dataUrl = formato === "jpeg" ? canvas.toDataURL("image/jpeg", calidad) : canvas.toDataURL("image/png");
      const bytes = Math.round((dataUrl.length - 23) * 0.75);
      if (bytes <= LIMITE_BYTES) return { dataUrl, ancho: canvas.width, alto: canvas.height, bytes };
      escala *= 0.75;
    }
    throw new Error("La imagen es demasiado grande incluso reducida. Probá con una más simple.");
  } finally {
    liberar();
  }
}

const cacheImagenes = new Map();

/**
 * Guarda una imagen en la colección indicada (escritura auditada, sin copiar la imagen al registro de auditoría).
 * ruta: "empresas/{e}/imagenes" (fotos de prendas, logo), "empresas/{e}/imagenesPrivadas" (cédulas, firmas)
 *       o "publico/{e}/fotos" (fotos que ve el catálogo público).
 * Si se pasa idAnterior, se reemplaza esa imagen (mismo id): no hay borrado físico.
 */
export async function guardarImagen(ctx, ruta, { dataUrl, ancho, alto, bytes }, { tipo = "", nombre = "", idAnterior = null, modulo = "" } = {}) {
  const id = await ctx.db.guardar(ruta, { dataUrl, ancho, alto, bytes, tipo, nombre, anulado: false }, idAnterior, { modulo, accion: idAnterior ? "reemplazo de imagen" : "imagen", resumen: nombre, sinDetalle: true, reemplazar: Boolean(idAnterior) });
  cacheImagenes.set(`${ruta}/${id}`, dataUrl);
  return id;
}

export async function obtenerImagen(ctx, ruta, id) {
  if (!id) return "";
  const k = `${ruta}/${id}`;
  if (cacheImagenes.has(k)) return cacheImagenes.get(k);
  try {
    const doc = await ctx.db.obtener(ruta, id);
    const url = doc && !doc.anulado ? doc.dataUrl || "" : "";
    cacheImagenes.set(k, url);
    return url;
  } catch {
    return "";
  }
}

// Quitar una imagen = anularla (queda en la auditoría quién y cuándo).
export async function quitarImagen(ctx, ruta, id, modulo = "") {
  if (!id) return;
  cacheImagenes.delete(`${ruta}/${id}`);
  await ctx.db.guardar(ruta, { anulado: true, dataUrl: "" }, id, { modulo, accion: "quitar imagen", sinDetalle: true });
}

/**
 * Selector de imagen reutilizable: vista previa, subir (comprime) y quitar.
 * alCambiar(id) recibe el id nuevo ("" si se quitó). El formulario guarda sólo el id.
 */
export async function selectorImagen(contenedor, { ctx, ruta, id = "", modulo = "", titulo = "Imagen", ayuda = "", formato = "jpeg", quitarFondo = false, maxAncho = 1200, maxAlto = 1200, alCambiar, soloLectura = false }) {
  const { icon, toast, confirmar } = await import("./ui.js");
  const { esc } = await import("./utils.js");
  let actual = id;
  const pintar = async () => {
    const url = await obtenerImagen(ctx, ruta, actual);
    contenedor.innerHTML = `
      <div class="selector-imagen">
        <div class="selector-imagen-vista">${url ? `<img src="${esc(url)}" alt="${esc(titulo)}">` : `<span class="ayuda">${icon("image")} Sin imagen</span>`}</div>
        <div class="selector-imagen-acciones">
          ${ayuda ? `<small class="ayuda">${esc(ayuda)}</small>` : ""}
          ${soloLectura ? "" : `
          <label class="btn btn-secundario btn-chico">${icon("upload")}<span>${url ? "Cambiar" : "Subir foto"}</span><input type="file" accept="image/*" capture="environment" hidden></label>
          ${url ? `<button type="button" class="btn btn-fantasma btn-chico" data-quitar>${icon("trash")}<span>Quitar</span></button>` : ""}`}
        </div>
      </div>`;
    contenedor.querySelector("input[type=file]")?.addEventListener("change", async (e) => {
      const archivo = e.target.files[0];
      if (!archivo) return;
      try {
        const img = await convertirAPNG(archivo, { maxAncho, maxAlto, quitarFondo, formato });
        actual = await guardarImagen(ctx, ruta, img, { tipo: formato, nombre: archivo.name, idAnterior: actual || null, modulo });
        await alCambiar?.(actual);
        toast(`Imagen guardada (${img.ancho}×${img.alto}, ${Math.round(img.bytes / 1024)} KB).`);
        pintar();
      } catch (err) {
        toast(err, "error", 6000);
      }
    });
    contenedor.querySelector("[data-quitar]")?.addEventListener("click", async () => {
      if (!(await confirmar("¿Quitar esta imagen?"))) return;
      const anterior = actual;
      actual = "";
      try { await quitarImagen(ctx, ruta, anterior, modulo); } catch (err) { toast(err, "error"); }
      await alCambiar?.("");
      pintar();
    });
  };
  await pintar();
  return { get id() { return actual; } };
}