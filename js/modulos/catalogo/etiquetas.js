// Etiquetas QR de prendas: hoja A4 con 3 columnas × 8 filas (24 por hoja, etiquetas de 70 × 37 mm aprox.).
// El QR lleva sólo el código de la unidad (ej. V-000123): al escanearlo el sistema busca la prenda.

import { qrSVG } from "../../nucleo/qr.js";
import { imprimirHtml } from "../../nucleo/imprimir.js";
import { esc } from "../../nucleo/utils.js";

export function htmlEtiqueta(u, empresaNombre = "") {
  const detalle = [u.rolComponente, u.talle ? `Talle ${u.talle}` : "", u.color].filter(Boolean).join(" · ");
  return `<div style="box-sizing:border-box;width:70mm;height:37mm;padding:3mm;display:flex;gap:3mm;align-items:center;border:0.2mm dashed #bbb;overflow:hidden;page-break-inside:avoid">
    <div style="flex:none;width:29mm;height:29mm">${qrSVG(u.codigo || "", { tamano: 110 }).replace('width="110" height="110"', 'width="100%" height="100%"')}</div>
    <div style="min-width:0;font-family:Arial,sans-serif;line-height:1.25">
      <div style="font-size:13pt;font-weight:700;letter-spacing:.3px">${esc(u.codigo || "")}</div>
      <div style="font-size:8.5pt;margin-top:1mm;max-height:9mm;overflow:hidden">${esc(u.modeloNombre || "")}</div>
      <div style="font-size:8.5pt;font-weight:600">${esc(detalle)}</div>
      <div style="font-size:7pt;color:#666;margin-top:1mm">${esc(empresaNombre)}</div>
    </div>
  </div>`;
}

/** Imprime las etiquetas de la lista de unidades (desde = cuántas posiciones saltear en la primera hoja ya usada). */
export async function imprimirEtiquetas(ctx, unidades, { desde = 0 } = {}) {
  const lista = unidades.filter((u) => u.codigo);
  if (!lista.length) throw new Error("No hay prendas con código para imprimir.");
  const celdas = [...Array(Math.max(0, Math.min(23, Number(desde) || 0))).fill('<div style="width:70mm;height:37mm"></div>'), ...lista.map((u) => htmlEtiqueta(u, ctx.empresa?.nombre || ""))];
  const cuerpo = `<div style="display:grid;grid-template-columns:repeat(3,70mm);grid-auto-rows:37mm;justify-content:center">${celdas.join("")}</div>`;
  await imprimirHtml(ctx, { titulo: "", cuerpo, conMembrete: false, pie: false });
}
