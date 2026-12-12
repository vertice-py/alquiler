// WhatsApp sin API paga: se arma un enlace https://wa.me/<número>?text=<mensaje> que abre WhatsApp
// (web o app) con el mensaje escrito; la persona lo revisa y lo envía. Plantillas en Configuración → Plantillas.

import { PLANTILLAS_WA_DEFECTO, RESPUESTAS_DEFECTO } from "../config.js";
import { esc } from "./utils.js";

// Normaliza teléfonos de Paraguay: 0981 123 456 → 595981123456. Si ya trae código de país, se respeta.
export function normalizarTelefono(tel, codigoPais = "595") {
  let d = String(tel || "").replace(/\D/g, "");
  if (!d) return "";
  if (d.startsWith("00")) d = d.slice(2);
  if (d.startsWith(codigoPais)) return d;
  if (d.startsWith("0")) d = d.slice(1);
  return `${codigoPais}${d}`;
}

/** Reemplaza {variables} del texto. Las que no existen quedan vacías. */
export function rellenar(texto, variables = {}) {
  return String(texto || "").replace(/\{(\w+)\}/g, (_, k) => (variables[k] === undefined || variables[k] === null ? "" : String(variables[k])));
}

export function enlaceWhatsApp(telefono, mensaje) {
  const n = normalizarTelefono(telefono);
  return `https://wa.me/${n}${mensaje ? `?text=${encodeURIComponent(mensaje)}` : ""}`;
}

export function plantilla(ctx, clave) {
  return ctx.params?.plantillas?.[clave] ?? PLANTILLAS_WA_DEFECTO[clave] ?? "";
}

/** Enlace listo para una plantilla configurada (clave: confirmacion, recordatorioPrueba, retiro, devolucion, atraso, pinDelivery…). */
export function enlacePlantilla(ctx, clave, telefono, variables = {}) {
  const vars = { empresa: ctx.empresa?.nombre || "", ...variables };
  return enlaceWhatsApp(telefono, rellenar(plantilla(ctx, clave), vars));
}

/** HTML de un botón-enlace de WhatsApp (abre en otra pestaña). */
export function botonWhatsApp(ctx, clave, telefono, variables = {}, texto = "WhatsApp") {
  if (!telefono) return "";
  return `<a class="btn btn-whatsapp btn-chico" target="_blank" rel="noopener noreferrer" href="${esc(enlacePlantilla(ctx, clave, telefono, variables))}"><span>${esc(texto)}</span></a>`;
}

// ---------- Respuestas rápidas ----------

/** Datos de la tienda que pueden ir en cualquier respuesta rápida. */
export function variablesTienda(ctx) {
  const g = ctx.params?.general || {};
  const base = new URL(`portal.html?e=${ctx.empresa?.id || ""}`, location.href).href;
  const ig = String(g.instagram || "").trim();
  return {
    empresa: ctx.empresa?.nombre || "",
    catalogo: base,
    cita: `${base}&ver=cita`,
    seguimiento: `${base}&ver=seguimiento`,
    horarios: g.horarios || "",
    ubicacion: g.mapsUrl || ctx.sucursal?.direccion || ctx.empresa?.direccion || "",
    instagram: /^https?:/i.test(ig) ? "@" + (ig.replace(/\/+$/, "").split("/").pop() || "") : ig,
  };
}

export function respuestasRapidas(ctx) {
  const r = ctx.params?.respuestas || {};
  return { bienvenida: r.bienvenida ?? RESPUESTAS_DEFECTO.bienvenida, ausencia: r.ausencia ?? RESPUESTAS_DEFECTO.ausencia, lista: Array.isArray(r.lista) ? r.lista : RESPUESTAS_DEFECTO.lista };
}

/** Botón «Respuestas» que abre la lista de respuestas rápidas listas para enviar a ese número. */
export function botonRespuestas(telefono) {
  return telefono ? `<button type="button" class="btn btn-whatsapp btn-chico" data-respuestas="${esc(telefono)}"><span>Respuestas</span></button>` : "";
}

/** Conecta los botones [data-respuestas] dentro de cont. vars: { cliente, ... } */
export function conectarRespuestas(cont, ctx, vars = {}) {
  cont.querySelectorAll("[data-respuestas]").forEach((b) => b.addEventListener("click", () => abrirRespuestas(ctx, b.dataset.respuestas, vars)));
}

export async function abrirRespuestas(ctx, telefono, vars = {}) {
  const { abrirModal, toast } = await import("./ui.js");
  const v = { ...variablesTienda(ctx), ...vars };
  const { lista } = respuestasRapidas(ctx);
  const html = lista.length
    ? `<p class="ayuda">Elegí una respuesta: se abre WhatsApp con el mensaje ya escrito para ${esc(telefono)}. Revisalo (completá lo que esté entre [corchetes]) y envialo.</p>
      <div class="respuestas-lista">${lista.map((r, i) => `<div class="respuesta-item"><div><strong>/${esc(r.atajo)}</strong> · ${esc(r.titulo || "")}<p>${esc(rellenar(r.texto, v)).replace(/\n/g, "<br>")}</p></div>
        <div class="fila-botones"><a class="btn btn-whatsapp btn-chico" target="_blank" rel="noopener noreferrer" href="${esc(enlaceWhatsApp(telefono, rellenar(r.texto, v)))}"><span>Enviar</span></a><button type="button" class="btn btn-secundario btn-chico" data-copiar="${i}"><span>Copiar</span></button></div></div>`).join("")}</div>`
    : '<p class="ayuda">No hay respuestas rápidas cargadas: agregalas en Configuración → Respuestas rápidas.</p>';
  const raiz = document.createElement("div");
  raiz.innerHTML = html;
  abrirModal({ titulo: "Respuestas rápidas de WhatsApp", contenido: raiz, ancho: "lg", acciones: [{ texto: "Cerrar" }] });
  raiz.querySelectorAll("[data-copiar]").forEach((b) => b.addEventListener("click", async () => {
    try { await navigator.clipboard.writeText(rellenar(lista[Number(b.dataset.copiar)].texto, v)); toast("Copiado."); } catch { toast("No se pudo copiar.", "aviso"); }
  }));
}
