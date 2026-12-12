// Impresión: arma un documento HTML con el membrete de la empresa y lo imprime desde un marco oculto
// (el navegador ofrece "Guardar como PDF"). Se usa para contratos, pagarés, recibos, etiquetas QR y listados.

import { obtenerImagen } from "./imagen.js";
import { esc, fmtFechaHora } from "./utils.js";

const ESTILO = `
  @page { size: A4; margin: 14mm 14mm 16mm; }
  * { box-sizing: border-box; }
  body { font-family: "Segoe UI", system-ui, -apple-system, Roboto, sans-serif; font-size: 11.5px; color: #1d1a1c; margin: 0; }
  h1 { font-family: Georgia, "Times New Roman", serif; font-size: 19px; margin: 0 0 4px; font-weight: 600; }
  h2 { font-size: 13px; margin: 14px 0 6px; }
  .membrete { display: flex; justify-content: space-between; align-items: center; border-bottom: 1.5px solid #6d2a46; padding-bottom: 8px; margin-bottom: 14px; gap: 16px; }
  .membrete img { max-height: 54px; max-width: 180px; }
  .membrete .datos { text-align: right; font-size: 10.5px; color: #555; line-height: 1.45; }
  .membrete .nombre { font-family: Georgia, serif; font-size: 16px; color: #1d1a1c; font-weight: 600; }
  table { width: 100%; border-collapse: collapse; margin: 6px 0; }
  th, td { border-bottom: 1px solid #ddd; padding: 5px 6px; text-align: left; vertical-align: top; }
  th { background: #f6f1f3; font-size: 10.5px; text-transform: uppercase; letter-spacing: .03em; }
  .der, .num { text-align: right; font-variant-numeric: tabular-nums; }
  .texto-legal { white-space: pre-wrap; line-height: 1.6; font-size: 12px; text-align: justify; }
  .pie { margin-top: 18px; font-size: 9.5px; color: #888; border-top: 1px solid #eee; padding-top: 6px; display: flex; justify-content: space-between; }
  .salto { page-break-after: always; break-after: page; }
  .etiquetas { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6mm; }
  .etiqueta { border: 1px dashed #bbb; padding: 3mm; text-align: center; font-size: 10px; break-inside: avoid; }
  .etiqueta svg { width: 36mm; height: 36mm; }
  .firmas { display: flex; justify-content: space-around; margin-top: 46px; }
  .firmas div { border-top: 1px solid #333; width: 38%; text-align: center; padding-top: 4px; font-size: 10.5px; }
  .insignia, .btn, .btn-icon, button, .tabla-barra, .tabla-mas, .no-imprimir { display: none !important; }
`;

async function membrete(ctx) {
  const e = ctx.empresa || {};
  const logo = e.logoId ? await obtenerImagen(ctx, `empresas/${e.id}/imagenes`, e.logoId) : "";
  return `<div class="membrete">
    <div>${logo ? `<img src="${esc(logo)}" alt="">` : `<div class="nombre">${esc(e.nombre || "")}</div>`}</div>
    <div class="datos"><div class="nombre">${esc(e.razonSocial || e.nombre || "")}</div>${e.ruc ? `RUC ${esc(e.ruc)}${e.dv !== undefined && e.dv !== "" ? `-${esc(e.dv)}` : ""}<br>` : ""}${esc(e.direccion || "")}${e.telefono ? `<br>Tel. ${esc(e.telefono)}` : ""}</div>
  </div>`;
}

/**
 * Imprime HTML ya armado (cuerpo). titulo va arriba; conMembrete agrega logo y datos de la empresa.
 * El cuerpo debe venir con los datos escapados (usar esc()).
 */
export async function imprimirHtml(ctx, { titulo = "", cuerpo = "", conMembrete = true, orientacion = "portrait", pie = true } = {}) {
  const html = `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><title>${esc(titulo)}</title><style>${ESTILO}@page{size:A4 ${orientacion};}</style></head><body>
    ${conMembrete ? await membrete(ctx) : ""}
    ${titulo ? `<h1>${esc(titulo)}</h1>` : ""}
    ${cuerpo}
    ${pie ? `<div class="pie"><span>${esc(ctx.empresa?.nombre || "")} · Vértice Alquiler</span><span>Impreso ${esc(fmtFechaHora(new Date().toISOString()))} por ${esc(ctx.usuario?.email || "")}</span></div>` : ""}
  </body></html>`;
  // Pruebas automáticas: el diálogo de impresión bloquea la página; con sessionStorage "va:sinImprimir" se guarda el HTML y no se abre.
  if (sessionStorage.getItem("va:sinImprimir")) {
    window.__impresiones = [...(window.__impresiones || []), { titulo, html }];
    return;
  }
  const marco = document.createElement("iframe");
  marco.className = "marco-impresion";
  marco.setAttribute("aria-hidden", "true");
  marco.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0;";
  document.body.appendChild(marco);
  marco.srcdoc = html;
  await new Promise((r) => (marco.onload = r));
  await new Promise((r) => setTimeout(r, 150));
  marco.contentWindow.focus();
  marco.contentWindow.print();
  setTimeout(() => marco.remove(), 60_000);
}

/** Imprime lo que se ve en un contenedor (tablas incluidas, sin botones). */
export async function imprimirVista(ctx, nodo, { titulo = "", orientacion = "portrait" } = {}) {
  const copia = nodo.cloneNode(true);
  copia.querySelectorAll("button, .vista-acciones, .tabla-barra, input[type=search], .no-imprimir").forEach((n) => n.remove());
  copia.querySelectorAll(".tabla-wrap").forEach((w) => {
    const api = nodo.querySelector(".tabla-wrap")?._tabla;
    if (api) w.innerHTML = api.htmlImpresion();
  });
  return imprimirHtml(ctx, { titulo, cuerpo: copia.innerHTML, orientacion });
}

/** Texto con {variables} → HTML de texto legal (escapado), listo para imprimir. */
export function textoLegalHtml(texto, variables = {}) {
  const lleno = String(texto || "").replace(/\{(\w+)\}/g, (_, k) => (variables[k] === undefined || variables[k] === null ? "" : String(variables[k])));
  return `<div class="texto-legal">${esc(lleno)}</div>`;
}
