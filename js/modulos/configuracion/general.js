import { definirFormulario, renderFormulario } from "../../nucleo/formulario.js";
import { selectorImagen } from "../../nucleo/imagen.js";
import { separarRuc, esc } from "../../nucleo/utils.js";
import { icon, toast } from "../../nucleo/ui.js";
import { RUBROS } from "../../config.js";

export const FORM_EMPRESA = definirFormulario({
  id: "empresa",
  titulo: "Datos de la empresa",
  modulo: "configuracion",
  campos: [
    { id: "nombre", etiqueta: "Nombre comercial", tipo: "texto", obligatorioBase: true, ancho: 2, maxlength: 80, ayuda: "Nombre con el que te conocen las clientas (el de la vidriera). Aparece en el menú, en los mensajes de WhatsApp y en el catálogo web.\n\nEjemplo: Glamour Alquileres" },
    { id: "razonSocial", etiqueta: "Razón social", tipo: "texto", obligatorioDefecto: true, ancho: 2, maxlength: 120, ayuda: "Nombre legal que figura en tu RUC (persona física o sociedad). Se imprime en facturas, contratos y pagarés.\n\nEjemplo: María González o Glamour S.A." },
    { id: "ruc", etiqueta: "RUC", tipo: "ruc", obligatorioDefecto: true, ayuda: "RUC con el dígito verificador, separado por guion. El sistema calcula el DV y te avisa si no coincide.\n\nEjemplo: 80012345-6" },
    { id: "telefono", etiqueta: "Teléfono", tipo: "telefono", ayuda: "Teléfono fijo o celular de la tienda que se imprime en los documentos.\n\nEjemplo: 021 123 456" },
    { id: "email", etiqueta: "Correo", tipo: "email", ancho: 2, ayuda: "Correo de contacto de la tienda (se imprime en documentos y en el KuDE de SIFEN)." },
    { id: "direccion", etiqueta: "Dirección", tipo: "texto", ancho: "full", maxlength: 160, ayuda: "Dirección fiscal: calle, número y ciudad. Se usa en contratos, pagarés y facturas." },
  ],
});

export const FORM_GENERAL = definirFormulario({
  id: "parametrosGenerales",
  titulo: "Parámetros generales",
  modulo: "configuracion",
  campos: [
    { tipo: "titulo", etiqueta: "Atención" },
    { id: "rubro", etiqueta: "Rubro de la tienda", tipo: "seleccion", obligatorioBase: true, vacio: false, ancho: 2, opciones: RUBROS.map((r) => ({ value: r.value, label: r.label })), ayuda: "Qué ofrece la tienda. Ajusta los tipos de prenda al cargar modelos, las medidas que se proponen (vestido o traje), los textos del catálogo web y lo que sabe el asistente.\n\n• Vestidos: fiesta, novias, quinceañeras, madrinas.\n• Trajes de caballero.\n• Vestidos y trajes: todo." },
    { id: "ciudad", etiqueta: "Ciudad", tipo: "texto", obligatorioBase: true, ayuda: "Ciudad que figura en el encabezado de contratos y pagarés (\"En Asunción, a …\") y la jurisdicción del pagaré." },
    { id: "whatsappTienda", etiqueta: "WhatsApp de la tienda", tipo: "telefono", ayuda: "Número al que escriben las clientas desde el catálogo web.\n\nEjemplo: 0981 123 456 (el sistema agrega el 595)." },
    { id: "probadores", etiqueta: "Probadores", tipo: "numero", min: 1, max: 20, obligatorioBase: true, ayuda: "Cuántas pruebas se pueden atender a la misma hora. La agenda no deja reservar más citas simultáneas que este número." },
    { id: "duracionCitaMin", etiqueta: "Duración de una cita (min)", tipo: "numero", min: 10, max: 240, obligatorioBase: true, ayuda: "Minutos que se reservan por defecto para cada prueba o medición." },
    { id: "horarios", etiqueta: "Horarios de atención", tipo: "texto", ancho: "full", ayuda: "Texto libre que se muestra en el catálogo web y en los mensajes.\n\nEjemplo: Lunes a viernes 9:00 a 19:00 · Sábados 9:00 a 13:00" },
    { tipo: "titulo", etiqueta: "Catálogo web para clientas" },
    { id: "portalActivo", etiqueta: "Catálogo web", tipo: "casilla", textoCasilla: "Publicar el catálogo y aceptar pedidos de cita / pre-reservas", ancho: "full", ayuda: "Si está activo, cualquier persona con el enlace del catálogo ve los modelos publicados y su disponibilidad por fecha (sin datos de otras clientas) y puede pedir una cita o pre-reserva. Los pedidos llegan a Operación → Pedidos web y nadie queda reservado hasta que la tienda confirma." },
    { id: "portalTitulo", etiqueta: "Título del catálogo", tipo: "texto", ancho: 2, ayuda: "Título grande de la página pública.\n\nEjemplo: Colección primavera-verano" },
    { id: "portalTexto", etiqueta: "Texto de bienvenida", tipo: "area", ancho: "full", filas: 2, ayuda: "Texto corto bajo el título del catálogo." },
    { tipo: "titulo", etiqueta: "Marca y redes del catálogo web" },
    { id: "colorOscuro", etiqueta: "Color principal", tipo: "colorHex", defecto: "#241b1f", ayuda: "Color de la barra superior y de los fondos oscuros del catálogo web. Usá el color dominante de tu marca.\n\nEjemplo: negro #111111" },
    { id: "colorAcento", etiqueta: "Color de títulos", tipo: "colorHex", defecto: "#6d2a46", ayuda: "Color de los títulos y botones principales del catálogo." },
    { id: "colorDorado", etiqueta: "Color de detalle", tipo: "colorHex", defecto: "#b8925a", ayuda: "Color de los detalles: botón de sección activa, precios, líneas finas. Un dorado o el segundo color de tu marca.\n\nEjemplo: dorado #c5a467" },
    { id: "instagram", etiqueta: "Instagram", tipo: "texto", ancho: 2, maxlength: 200, ayuda: "Enlace o usuario de Instagram de la tienda. Aparece como botón en el catálogo web.\n\nEjemplo: https://www.instagram.com/mitienda o @mitienda" },
    { id: "facebook", etiqueta: "Facebook", tipo: "texto", ancho: 2, maxlength: 200, ayuda: "Enlace de la página de Facebook de la tienda.\n\nEjemplo: https://www.facebook.com/mitienda" },
    { id: "tiktok", etiqueta: "TikTok", tipo: "texto", ancho: 2, maxlength: 200, ayuda: "Enlace o usuario de TikTok (opcional)." },
    { id: "mapsUrl", etiqueta: "Enlace de Google Maps", tipo: "texto", ancho: "full", maxlength: 600, ayuda: "Enlace de la tienda en Google Maps (abrí tu local en Google Maps → Compartir → Copiar vínculo, o copiá la dirección del navegador). El catálogo web lo usa en «Cómo llegar» y las respuestas rápidas en {ubicacion}. El sistema lo acorta solo." },
    { id: "sitioWeb", etiqueta: "Otro enlace (sitio web)", tipo: "texto", ancho: 2, maxlength: 200, ayuda: "Sitio web o página de enlaces (opcional). Tiene que empezar con https://" },
    { tipo: "titulo", etiqueta: "Registro" },
    { id: "auditoria", etiqueta: "Auditoría", tipo: "casilla", soloLectura: true, textoCasilla: "Auditoría siempre activa (no se puede desactivar)", ancho: "full", ayuda: "Cada alta, modificación y anulación queda registrada con usuario, fecha y hora del servidor y los valores antes/después. El registro no se puede modificar ni borrar." },
  ],
});

/**
 * Encabezado del catálogo web: publico/{e}/catalogo/_tienda. Sólo datos de la tienda (nunca del personal ni de clientas).
 * Se publica siempre para que el catálogo muestre "cerrado" cuando se desactiva.
 */
export const MAX_GALERIA = 8;
const HEX = (v, def) => (/^#[0-9a-f]{6}$/i.test(String(v || "")) ? String(v).toLowerCase() : def);
/** Normaliza una red social: acepta @usuario o un enlace https del propio sitio; cualquier otra cosa se descarta. */
export function enlaceRed(valor, dominio) {
  const t = String(valor || "").trim();
  if (!t) return "";
  if (/^@?[A-Za-z0-9._-]{2,60}$/.test(t) && dominio) return `https://www.${dominio}/${dominio === "tiktok.com" ? "@" : ""}${t.replace(/^@/, "")}`;
  try {
    const u = new URL(t);
    if (u.protocol !== "https:") return "";
    if (dominio && !(u.hostname === dominio || u.hostname.endsWith("." + dominio))) return "";
    return u.href.slice(0, 200);
  } catch { return ""; }
}

/**
 * Enlace de Google Maps: acepta enlaces de google.com/maps, maps.google.com, maps.app.goo.gl y goo.gl/maps.
 * Si trae el identificador del lugar (…!1s0x…:0x…), lo acorta a https://maps.google.com/?cid=<número>.
 */
export function enlaceMapsTienda(valor) {
  const t = String(valor || "").trim();
  if (!t) return "";
  let u;
  try { u = new URL(t); } catch { return ""; }
  if (u.protocol !== "https:") return "";
  const h = u.hostname.replace(/^www\./, "");
  const valido = (h === "google.com" && u.pathname.startsWith("/maps")) || /^google\.com\.[a-z]{2}$/.test(h) && u.pathname.startsWith("/maps") || h === "maps.google.com" || h === "maps.app.goo.gl" || (h === "goo.gl" && u.pathname.startsWith("/maps"));
  if (!valido) return "";
  const m = decodeURIComponent(u.href).match(/!1s0x[0-9a-f]+:0x([0-9a-f]+)/i);
  if (m) return `https://maps.google.com/?cid=${BigInt("0x" + m[1]).toString()}`;
  return u.href.slice(0, 600);
}

/** Copia una imagen de empresas/{e}/imagenes a publico/{e}/fotos (si cambió). Devuelve las operaciones y el id publicado. */
async function opsFotoPublica(ctx, id) {
  if (!id) return { ops: [], id: "" };
  const original = await ctx.db.obtener(`empresas/${ctx.empresa.id}/imagenes`, id).catch(() => null);
  if (!original?.dataUrl || original.anulado) return { ops: [], id: "" };
  const ruta = ctx.rutaPublica("fotos");
  const ya = await ctx.db.obtener(ruta, id).catch(() => null);
  if (ya && !ya.anulado && ya.dataUrl === original.dataUrl) return { ops: [], id };
  return { ops: [{ ruta, id, doc: { dataUrl: original.dataUrl, ancho: original.ancho || 0, alto: original.alto || 0, mini: original.mini || "", modeloId: "_tienda" } }], id };
}

export async function publicarTienda(ctx, g) {
  const e = ctx.empresa;
  const logo = await opsFotoPublica(ctx, e.logoId);
  const portada = await opsFotoPublica(ctx, g.portadaId);
  const galeria = [];
  for (const id of (g.galeriaIds || []).filter(Boolean).slice(0, MAX_GALERIA)) galeria.push(await opsFotoPublica(ctx, id));
  const opsFotos = [...logo.ops, ...portada.ops, ...galeria.flatMap((x) => x.ops)];
  // De a pocas por lote: cada foto pesa hasta ~600 KB y un lote de Firestore admite 10 MiB.
  for (let i = 0; i < opsFotos.length; i += 6) await ctx.db.escribir(opsFotos.slice(i, i + 6), { modulo: "configuracion", accion: "catálogo web: logo y portada", resumen: "imágenes de la tienda", sinDetalle: true });
  const doc = {
    colores: { oscuro: HEX(g.colorOscuro, "#241b1f"), acento: HEX(g.colorAcento, "#6d2a46"), dorado: HEX(g.colorDorado, "#b8925a") },
    redes: { instagram: enlaceRed(g.instagram, "instagram.com"), facebook: enlaceRed(g.facebook, "facebook.com"), tiktok: enlaceRed(g.tiktok, "tiktok.com"), web: enlaceRed(g.sitioWeb, "") },
    logoFoto: logo.id,
    portadaFoto: portada.id,
    galeria: galeria.map((x) => x.id).filter(Boolean),
    rubro: RUBROS.some((r) => r.value === g.rubro) ? g.rubro : "ambos",
    mapsUrl: enlaceMapsTienda(g.mapsUrl),
    nombre: String(e.nombre || "").slice(0, 80),
    titulo: String(g.portalTitulo || "").slice(0, 120),
    texto: String(g.portalTexto || "").slice(0, 600),
    horarios: String(g.horarios || "").slice(0, 200),
    whatsapp: String(g.whatsappTienda || "").replace(/[^\d+]/g, "").slice(0, 20),
    direccion: String(e.direccion || "").slice(0, 160),
    ciudad: String(g.ciudad || "").slice(0, 60),
    // Ubicación del local (dato público) para el «Cómo llegar» del catálogo web: la de la sucursal elegida, si se ubicó en el mapa.
    lat: Number.isFinite(Number(ctx.sucursal?.direccionLat)) && ctx.sucursal?.direccionLat !== null ? Number(ctx.sucursal.direccionLat) : null,
    lng: Number.isFinite(Number(ctx.sucursal?.direccionLng)) && ctx.sucursal?.direccionLng !== null ? Number(ctx.sucursal.direccionLng) : null,
    direccionLocal: String(ctx.sucursal?.direccion || "").slice(0, 160),
    activo: Boolean(g.portalActivo),
    actualizado: new Date().toISOString().slice(0, 10),
  };
  await ctx.db.guardar(ctx.rutaPublica("catalogo"), doc, "_tienda", { modulo: "configuracion", accion: "catálogo web: datos de la tienda", resumen: doc.activo ? "catálogo activo" : "catálogo desactivado" });
}

export default {
  id: "general",
  titulo: "Empresa y general",
  icono: "building",
  descripcion: "Datos legales de la empresa, logo, atención y catálogo web.",
  async montar(cont, ctx, { soloVer }) {
    const e = ctx.empresa;
    const g = ctx.params.general;
    cont.innerHTML = `<div class="config-bloque"><h3>Empresa</h3><div data-empresa></div><div class="config-logo" data-logo></div></div>
      <div class="config-bloque"><h3>Parámetros</h3><div data-general></div><div class="config-logo" data-portada></div>
        <div class="config-galeria"><h4>Galería del catálogo web</h4><p class="ayuda">Hasta ${MAX_GALERIA} fotos que se muestran debajo de la portada (por ejemplo, las mejores de tu Instagram: descargalas del celular y subilas acá). Se achican solas y se publican al guardar.</p><div class="galeria-slots" data-galeria></div></div></div>
      <div class="config-pie">${soloVer ? "" : `<button type="button" class="btn btn-primario" data-guardar>${icon("check")}<span>Guardar cambios</span></button>`}</div>
      ${g.portalActivo ? `<p class="ayuda">${icon("link")} Enlace del catálogo para compartir: <a href="${esc(new URL(`portal.html?e=${e.id}`, location.href).href)}" target="_blank" rel="noopener">${esc(new URL(`portal.html?e=${e.id}`, location.href).href)}</a> <button type="button" class="btn btn-secundario btn-chico" data-copiar-enlace>${icon("copy")}<span>Copiar</span></button></p>` : ""}`;
    const fe = renderFormulario(cont.querySelector("[data-empresa]"), FORM_EMPRESA, ctx, { ...e, ruc: e.ruc ? `${e.ruc}${e.dv !== undefined && e.dv !== null && e.dv !== "" ? `-${e.dv}` : ""}` : "" }, { soloLectura: soloVer || !ctx.esAdmin });
    const fg = renderFormulario(cont.querySelector("[data-general]"), FORM_GENERAL, ctx, { ...g, auditoria: true }, { soloLectura: soloVer });
    await selectorImagen(cont.querySelector("[data-logo]"), {
      ctx, ruta: `empresas/${e.id}/imagenes`, id: e.logoId || "", modulo: "configuracion", titulo: "Logo", ayuda: "Logo para contratos, recibos y catálogo (PNG con fondo transparente queda mejor).", formato: "png", maxAncho: 600, maxAlto: 240, soloLectura: soloVer || !ctx.esAdmin,
      alCambiar: (id) => ctx.guardarEmpresa({ logoId: id }),
    });
    let portadaId = g.portadaId || "";
    await selectorImagen(cont.querySelector("[data-portada]"), {
      ctx, ruta: `empresas/${e.id}/imagenes`, id: portadaId, modulo: "configuracion", titulo: "Foto de portada del catálogo web", ayuda: "Foto grande que encabeza el catálogo web (horizontal o vertical). Ideal: una foto de la tienda, de la colección o de quien atiende. Se publica al guardar.", formato: "auto", maxAncho: 1400, maxAlto: 1400, soloLectura: soloVer,
      alCambiar: (id) => { portadaId = id || ""; },
    });
    const galeriaIds = [...(g.galeriaIds || [])];
    const slots = cont.querySelector("[data-galeria]");
    for (let i = 0; i < MAX_GALERIA; i++) {
      const caja = document.createElement("div");
      caja.className = "config-logo";
      slots.appendChild(caja);
      await selectorImagen(caja, {
        ctx, ruta: `empresas/${e.id}/imagenes`, id: galeriaIds[i] || "", modulo: "configuracion", titulo: `Foto ${i + 1}`, formato: "auto", maxAncho: 1400, maxAlto: 1400, marcaAgua: true, soloLectura: soloVer,
        alCambiar: (id) => { galeriaIds[i] = id || ""; },
      });
    }
    cont.querySelector("[data-copiar-enlace]")?.addEventListener("click", async () => {
      try { await navigator.clipboard.writeText(new URL(`portal.html?e=${e.id}`, location.href).href); toast("Enlace copiado."); } catch { toast("No se pudo copiar: seleccioná el enlace y copialo.", "aviso"); }
    });
    cont.querySelector("[data-guardar]")?.addEventListener("click", async (ev) => {
      const b = ev.currentTarget;
      b.disabled = true;
      try {
        const vg = fg.leer();
        if (ctx.esAdmin) {
          const ve = fe.leer();
          const r = separarRuc(ve.ruc);
          await ctx.guardarEmpresa({ ...ve, ruc: r.ruc || "", dv: r.ruc ? r.dv : "" });
        }
        delete vg.auditoria;
        vg.portadaId = portadaId;
        vg.galeriaIds = galeriaIds.filter(Boolean);
        vg.mapsUrl = enlaceMapsTienda(vg.mapsUrl);
        if (fg.leer().mapsUrl && !vg.mapsUrl) throw new Error("El enlace de Google Maps no es válido: copialo desde Google Maps → Compartir.");
        await ctx.guardarParametros("general", { ...vg, auditoria: true });
        await publicarTienda(ctx, vg);
        toast("Configuración guardada.");
      } catch (err) {
        toast(err, "error", 6000);
      } finally {
        b.disabled = false;
      }
    });
  },
};
