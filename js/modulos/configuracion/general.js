import { definirFormulario, renderFormulario } from "../../nucleo/formulario.js";
import { selectorImagen } from "../../nucleo/imagen.js";
import { separarRuc, esc } from "../../nucleo/utils.js";
import { icon, toast } from "../../nucleo/ui.js";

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
    { id: "ciudad", etiqueta: "Ciudad", tipo: "texto", obligatorioBase: true, ayuda: "Ciudad que figura en el encabezado de contratos y pagarés (\"En Asunción, a …\") y la jurisdicción del pagaré." },
    { id: "whatsappTienda", etiqueta: "WhatsApp de la tienda", tipo: "telefono", ayuda: "Número al que escriben las clientas desde el catálogo web.\n\nEjemplo: 0981 123 456 (el sistema agrega el 595)." },
    { id: "probadores", etiqueta: "Probadores", tipo: "numero", min: 1, max: 20, obligatorioBase: true, ayuda: "Cuántas pruebas se pueden atender a la misma hora. La agenda no deja reservar más citas simultáneas que este número." },
    { id: "duracionCitaMin", etiqueta: "Duración de una cita (min)", tipo: "numero", min: 10, max: 240, obligatorioBase: true, ayuda: "Minutos que se reservan por defecto para cada prueba o medición." },
    { id: "horarios", etiqueta: "Horarios de atención", tipo: "texto", ancho: "full", ayuda: "Texto libre que se muestra en el catálogo web y en los mensajes.\n\nEjemplo: Lunes a viernes 9:00 a 19:00 · Sábados 9:00 a 13:00" },
    { tipo: "titulo", etiqueta: "Catálogo web para clientas" },
    { id: "portalActivo", etiqueta: "Catálogo web", tipo: "casilla", textoCasilla: "Publicar el catálogo y aceptar pedidos de cita / pre-reservas", ancho: "full", ayuda: "Si está activo, cualquier persona con el enlace del catálogo ve los modelos publicados y su disponibilidad por fecha (sin datos de otras clientas) y puede pedir una cita o pre-reserva. Los pedidos llegan a Operación → Pedidos web y nadie queda reservado hasta que la tienda confirma." },
    { id: "portalTitulo", etiqueta: "Título del catálogo", tipo: "texto", ancho: 2, ayuda: "Título grande de la página pública.\n\nEjemplo: Colección primavera-verano" },
    { id: "portalTexto", etiqueta: "Texto de bienvenida", tipo: "area", ancho: "full", filas: 2, ayuda: "Texto corto bajo el título del catálogo." },
    { tipo: "titulo", etiqueta: "Registro" },
    { id: "auditoria", etiqueta: "Auditoría", tipo: "casilla", soloLectura: true, textoCasilla: "Auditoría siempre activa (no se puede desactivar)", ancho: "full", ayuda: "Cada alta, modificación y anulación queda registrada con usuario, fecha y hora del servidor y los valores antes/después. El registro no se puede modificar ni borrar." },
  ],
});

/**
 * Encabezado del catálogo web: publico/{e}/catalogo/_tienda. Sólo datos de la tienda (nunca del personal ni de clientas).
 * Se publica siempre para que el catálogo muestre "cerrado" cuando se desactiva.
 */
export async function publicarTienda(ctx, g) {
  const e = ctx.empresa;
  const doc = {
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
      <div class="config-bloque"><h3>Parámetros</h3><div data-general></div></div>
      <div class="config-pie">${soloVer ? "" : `<button type="button" class="btn btn-primario" data-guardar>${icon("check")}<span>Guardar cambios</span></button>`}</div>
      ${g.portalActivo ? `<p class="ayuda">${icon("link")} Enlace del catálogo para compartir: <a href="${esc(new URL(`portal.html?e=${e.id}`, location.href).href)}" target="_blank" rel="noopener">${esc(new URL(`portal.html?e=${e.id}`, location.href).href)}</a> <button type="button" class="btn btn-secundario btn-chico" data-copiar-enlace>${icon("copy")}<span>Copiar</span></button></p>` : ""}`;
    const fe = renderFormulario(cont.querySelector("[data-empresa]"), FORM_EMPRESA, ctx, { ...e, ruc: e.ruc ? `${e.ruc}${e.dv !== undefined && e.dv !== null && e.dv !== "" ? `-${e.dv}` : ""}` : "" }, { soloLectura: soloVer || !ctx.esAdmin });
    const fg = renderFormulario(cont.querySelector("[data-general]"), FORM_GENERAL, ctx, { ...g, auditoria: true }, { soloLectura: soloVer });
    await selectorImagen(cont.querySelector("[data-logo]"), {
      ctx, ruta: `empresas/${e.id}/imagenes`, id: e.logoId || "", modulo: "configuracion", titulo: "Logo", ayuda: "Logo para contratos, recibos y catálogo (PNG con fondo transparente queda mejor).", formato: "png", maxAncho: 600, maxAlto: 240, soloLectura: soloVer || !ctx.esAdmin,
      alCambiar: (id) => ctx.guardarEmpresa({ logoId: id }),
    });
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
