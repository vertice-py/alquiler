// Pestaña Imágenes: tamaño/calidad, marca de agua con vista previa en vivo y galería de la empresa
// (miniaturas, peso total, reprocesar con la configuración actual).
import { renderFormulario } from "../../nucleo/formulario.js";
import { toast, icon, kpis, confirmar, abrirModal } from "../../nucleo/ui.js";
import { esc } from "../../nucleo/utils.js";
import { configImagenes, dibujarMarca, procesarImagen, guardarImagen, obtenerImagen, urlLogoMarca, llevaMarca, bytesDeDataUrl } from "../../nucleo/imagen.js";
import { decidirReproceso, resumenGaleria } from "./servicio.js";
import { FORM_IMAGENES } from "./formulario.js";

const kb = (b) => `${Math.round((Number(b) || 0) / 1024).toLocaleString("es-PY")} KB`;
const mb = (b) => ((Number(b) || 0) < 1048576 ? kb(b) : `${((Number(b) || 0) / 1048576).toLocaleString("es-PY", { maximumFractionDigits: 1 })} MB`);

function aFormulario(c) {
  return { maxLado: c.maxLado, calidad: c.calidad, marcaActiva: c.marcaAgua.activa, marcaTipo: c.marcaAgua.tipo, marcaTexto: c.marcaAgua.texto, marcaPosicion: c.marcaAgua.posicion, marcaOpacidad: c.marcaAgua.opacidad, marcaTamano: c.marcaAgua.tamano, guardarOriginal: c.guardarOriginal };
}
function desdeFormulario(v, previo, logoId) {
  return {
    ...previo,
    maxLado: Number(v.maxLado) || 1600,
    calidad: Number(v.calidad) || 0.72,
    guardarOriginal: Boolean(v.guardarOriginal),
    marcaAgua: { activa: Boolean(v.marcaActiva), tipo: v.marcaTipo || "texto", texto: String(v.marcaTexto || "").trim(), logoId: logoId || "", posicion: v.marcaPosicion || "abajo-derecha", opacidad: Number(v.marcaOpacidad) || 0.35, tamano: Number(v.marcaTamano) || 6 },
  };
}

// Foto de muestra para la vista previa (si no se elige una propia).
function muestra() {
  const c = document.createElement("canvas");
  c.width = 900;
  c.height = 1200;
  const g = c.getContext("2d");
  const f = g.createLinearGradient(0, 0, 0, 1200);
  f.addColorStop(0, "#efe6dd");
  f.addColorStop(1, "#cdb9a8");
  g.fillStyle = f;
  g.fillRect(0, 0, 900, 1200);
  g.fillStyle = "#7b2d43";
  g.beginPath();
  g.moveTo(390, 180); g.lineTo(510, 180); g.lineTo(560, 420); g.lineTo(720, 1100); g.lineTo(180, 1100); g.lineTo(340, 420); g.closePath();
  g.fill();
  g.fillStyle = "rgba(255,255,255,.25)";
  g.fillRect(330, 420, 240, 16);
  return c;
}

export default {
  id: "imagenes",
  titulo: "Imágenes",
  icono: "image",
  descripcion: "Fotos livianas (WebP, tamaño máximo, miniaturas para los listados) y marca de agua opcional en las fotos del catálogo.",
  async montar(cont, ctx) {
    let cfg = configImagenes(ctx);
    const logoId = ctx.empresa.logoId || "";
    cont.innerHTML = `
      <div class="plataforma-dos">
        <div><div data-form></div>
          <div class="acciones-form"><button class="btn btn-primario" data-guardar>${icon("check")}<span>Guardar</span></button></div>
          ${!logoId ? `<p class="ayuda">${icon("info")} Para usar el logo como marca, primero cargalo en Configuración → General.</p>` : ""}
        </div>
        <div class="vista-marca">
          <div class="vista-marca-cab"><strong>Vista previa</strong><label class="btn btn-fantasma btn-chico">${icon("upload")}<span>Probar con una foto</span><input type="file" accept="image/*" hidden data-prueba></label></div>
          <canvas data-vista></canvas>
          <small class="ayuda" data-peso></small>
        </div>
      </div>
      <h3 class="titulo-seccion">Galería de la empresa</h3>
      <div data-galeria>${icon("image")} Cargando…</div>`;
    const f = renderFormulario(cont.querySelector("[data-form]"), FORM_IMAGENES, ctx, aFormulario(cfg), { alCambiar: () => pintarVista() });
    const lienzo = cont.querySelector("[data-vista]");
    let base = muestra();
    let logoImg = null;
    const logoUrl = await urlLogoMarca(ctx, { tipo: "logo", logoId });
    if (logoUrl) { logoImg = new Image(); logoImg.src = logoUrl; await logoImg.decode().catch(() => { logoImg = null; }); }

    function pintarVista() {
      const prop = desdeFormulario(f.valores(), cfg, logoId);
      const escala = Math.min(1, 520 / Math.max(base.width, base.height));
      lienzo.width = Math.round(base.width * escala);
      lienzo.height = Math.round(base.height * escala);
      lienzo.getContext("2d").drawImage(base, 0, 0, lienzo.width, lienzo.height);
      if (llevaMarca(prop.marcaAgua, { pedida: true })) dibujarMarca(lienzo, prop.marcaAgua, prop.marcaAgua.tipo === "logo" ? logoImg : null);
      const q = Math.min(0.95, Math.max(0.4, prop.calidad));
      const url = lienzo.toDataURL("image/webp", q);
      cont.querySelector("[data-peso]").textContent = `Así se ve en el catálogo (vista reducida). Peso aproximado de la miniatura: ${kb(bytesDeDataUrl(url))}.`;
    }
    pintarVista();

    cont.querySelector("[data-prueba]").addEventListener("change", async (e) => {
      const archivo = e.target.files[0];
      if (!archivo) return;
      try {
        const r = await procesarImagen(archivo, { maxLado: Number(f.valores().maxLado) || 1600, calidad: Number(f.valores().calidad) || 0.72 });
        const img = new Image();
        img.src = r.grande.dataUrl;
        await img.decode();
        base = img;
        pintarVista();
        toast(`Tu foto: ${kb(archivo.size)} → ${kb(r.grande.bytes)} (${r.grande.ancho}×${r.grande.alto}, ${r.formato.toUpperCase()}). No se guardó: es sólo una prueba.`, "info", 8000);
      } catch (err) {
        toast(err, "error");
      }
    });

    cont.querySelector("[data-guardar]").addEventListener("click", async (e) => {
      const b = e.currentTarget;
      b.disabled = true;
      try {
        const nuevo = desdeFormulario(f.leer(), cfg, logoId);
        if (nuevo.marcaAgua.activa && nuevo.marcaAgua.tipo === "logo" && !logoId) throw new Error("No hay logo cargado: elegí marca de texto o cargá el logo en Configuración → General.");
        if (nuevo.marcaAgua.activa && nuevo.marcaAgua.tipo === "texto" && !nuevo.marcaAgua.texto) throw new Error("Escribí el texto de la marca.");
        await ctx.guardarParametros("imagenes", nuevo);
        cfg = configImagenes(ctx);
        toast("Guardado. Las fotos nuevas ya usan esta configuración; para las anteriores usá «Reprocesar».");
        pintarGaleria();
      } catch (err) {
        toast(err, "error", 6000);
      } finally {
        b.disabled = false;
      }
    });

    async function pintarGaleria() {
      const caja = cont.querySelector("[data-galeria]");
      const indices = (await ctx.db.listar(ctx.rutaEmpresa("imagenesIndice"), { fresco: true })).filter((i) => !i.anulado);
      const r = resumenGaleria(indices);
      const pendientes = indices.filter((i) => decidirReproceso(i, cfg) !== "omitir");
      caja.innerHTML = `${kpis([
        { titulo: "Imágenes", valor: r.cantidad, icono: "image" },
        { titulo: "Espacio usado", valor: mb(r.bytes), icono: "box" },
        { titulo: "Con marca de agua", valor: r.conMarca, icono: "shield" },
        { titulo: "Para reprocesar", valor: pendientes.length, icono: "undo" },
      ])}
        <div class="acciones-form">${pendientes.length ? `<button class="btn btn-secundario" data-reprocesar>${icon("undo")}<span>Reprocesar ${pendientes.length} imagen(es)</span></button>` : `<span class="ayuda">Todas las imágenes están al día con la configuración.</span>`}</div>
        <div class="galeria">${indices.length ? indices.sort((a, b) => String(b._creadoEn || "").localeCompare(String(a._creadoEn || ""))).slice(0, 300).map((i) => `
          <figure class="galeria-item" data-ver="${esc(i.id)}" title="${esc(i.nombre || "")}">
            ${i.mini ? `<img src="${esc(i.mini)}" alt="" loading="lazy">` : `<div class="galeria-sin">${icon("image")}</div>`}
            <figcaption>${esc(kb(i.bytes))}${i.conMarca ? " · marca" : ""}<br><small>${esc(i.modulo || "")}</small></figcaption>
          </figure>`).join("") : `<p class="ayuda">Todavía no hay imágenes con miniatura. Las fotos nuevas aparecen acá.</p>`}</div>
        ${indices.length > 300 ? `<p class="ayuda">Se muestran las 300 más recientes.</p>` : ""}`;
      caja.querySelectorAll("[data-ver]").forEach((fig) => fig.addEventListener("click", async () => {
        const url = await obtenerImagen(ctx, ctx.rutaEmpresa("imagenes"), fig.dataset.ver);
        abrirModal({ titulo: "Imagen", ancho: "lg", contenido: url ? `<img class="imagen-completa" src="${esc(url)}" alt="">` : "<p>No se pudo cargar.</p>" });
      }));
      caja.querySelector("[data-reprocesar]")?.addEventListener("click", async (e) => {
        const b = e.currentTarget;
        if (!(await confirmar(`Se van a volver a procesar ${pendientes.length} imagen(es) con la configuración actual. Puede tardar unos minutos; no cierres la pestaña.`, { textoOk: "Reprocesar" }))) return;
        b.disabled = true;
        let hechas = 0;
        let fallas = 0;
        for (const i of pendientes) {
          try {
            const accion = decidirReproceso(i, cfg);
            const fuente = accion === "desdeOriginal"
              ? (await ctx.db.obtener(ctx.rutaEmpresa("imagenesOriginales"), i.id))?.dataUrl
              : await obtenerImagen(ctx, ctx.rutaEmpresa("imagenes"), i.id);
            if (!fuente) throw new Error("sin imagen");
            const conMarca = i.modulo === "catalogo" && (accion === "desdeOriginal" || accion === "aplicarMarca") && llevaMarca(cfg.marcaAgua, { pedida: true });
            const img = await procesarImagen(fuente, {
              maxLado: cfg.maxLado, calidad: cfg.calidad, ladoMiniatura: cfg.ladoMiniatura,
              marca: conMarca ? cfg.marcaAgua : null, logoUrl: conMarca ? await urlLogoMarca(ctx, cfg.marcaAgua) : "",
              guardarOriginal: conMarca && (cfg.guardarOriginal || accion === "desdeOriginal"),
            });
            if (accion === "recomprimir") img.conMarca = Boolean(i.conMarca);
            await guardarImagen(ctx, ctx.rutaEmpresa("imagenes"), img, { tipo: img.formato, nombre: i.nombre || "", idAnterior: i.id, modulo: i.modulo || "plataforma" });
            hechas++;
          } catch {
            fallas++;
          }
          b.querySelector("span").textContent = `Procesando ${hechas + fallas}/${pendientes.length}…`;
        }
        toast(`Reprocesadas: ${hechas}${fallas ? ` · con error: ${fallas}` : ""}. Las fotos ya publicadas en el catálogo web se actualizan al volver a guardar cada modelo.`, fallas ? "aviso" : "ok", 9000);
        pintarGaleria();
      });
    }
    pintarGaleria();
  },
};
