// WhatsApp sin API paga: se arma un enlace https://wa.me/<número>?text=<mensaje> que abre WhatsApp
// (web o app) con el mensaje escrito; la persona lo revisa y lo envía. Plantillas en Configuración → Plantillas.

import { PLANTILLAS_WA_DEFECTO } from "../config.js";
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
