// Gráfico de barras en SVG, sin librerías (la política de seguridad no permite scripts externos).
// Un solo color (el del tema), etiquetas escapadas, valor encima de cada barra y título accesible.

import { esc, fmtNum } from "../../nucleo/utils.js";

/**
 * items: [{ etiqueta, valor }]. opciones: { titulo, dinero, sufijo, alto }
 * Devuelve el HTML de un <figure> con el SVG (o "" si no hay datos).
 */
export function barrasSVG(items = [], { titulo = "", dinero = false, sufijo = "", alto = 220 } = {}) {
  const datos = (items || []).filter((x) => Number.isFinite(Number(x.valor)));
  if (!datos.length) return "";
  const ancho = Math.max(360, datos.length * 56);
  const margen = { arriba: 22, abajo: 44, izq: 8, der: 8 };
  const max = Math.max(...datos.map((x) => Number(x.valor)), 0) || 1;
  const min = Math.min(...datos.map((x) => Number(x.valor)), 0);
  const rango = max - min || 1;
  const util = alto - margen.arriba - margen.abajo;
  const cero = margen.arriba + (max / rango) * util;
  const paso = (ancho - margen.izq - margen.der) / datos.length;
  const barra = Math.min(38, paso * 0.68);
  const fmt = (v) => (dinero ? abreviar(v) : `${fmtNum(v, Number.isInteger(Number(v)) ? 0 : 1)}${sufijo}`);
  const barras = datos.map((x, i) => {
    const v = Number(x.valor);
    const h = (Math.abs(v) / rango) * util;
    const xPos = margen.izq + i * paso + (paso - barra) / 2;
    const y = v >= 0 ? cero - h : cero;
    const etiqueta = String(x.etiqueta ?? "");
    return `<g><title>${esc(`${etiqueta}: ${dinero ? `Gs. ${fmtNum(v)}` : fmt(v)}`)}</title>
      <rect class="graf-barra${v < 0 ? " negativa" : ""}" x="${xPos.toFixed(1)}" y="${y.toFixed(1)}" width="${barra.toFixed(1)}" height="${Math.max(1, h).toFixed(1)}" rx="3"></rect>
      <text class="graf-valor" x="${(xPos + barra / 2).toFixed(1)}" y="${(v >= 0 ? y - 5 : y + h + 12).toFixed(1)}" text-anchor="middle">${esc(fmt(v))}</text>
      <text class="graf-etiqueta" x="${(xPos + barra / 2).toFixed(1)}" y="${alto - margen.abajo + 16}" text-anchor="middle">${esc(etiqueta.length > 12 ? `${etiqueta.slice(0, 11)}…` : etiqueta)}</text></g>`;
  }).join("");
  return `<figure class="graf">${titulo ? `<figcaption>${esc(titulo)}</figcaption>` : ""}
    <div class="graf-scroll"><svg viewBox="0 0 ${ancho} ${alto}" width="${ancho}" height="${alto}" role="img" aria-label="${esc(titulo || "Gráfico de barras")}">
      <line class="graf-eje" x1="${margen.izq}" x2="${ancho - margen.der}" y1="${cero.toFixed(1)}" y2="${cero.toFixed(1)}"></line>${barras}
    </svg></div></figure>`;
}

/** 1.250.000 → "1,3 M"; 85.000 → "85 mil". */
export function abreviar(v) {
  const a = Math.abs(Number(v) || 0);
  const s = Number(v) < 0 ? "-" : "";
  if (a >= 1e9) return `${s}${(a / 1e9).toFixed(1).replace(".", ",")} mil M`;
  if (a >= 1e6) return `${s}${(a / 1e6).toFixed(1).replace(".", ",")} M`;
  if (a >= 1e3) return `${s}${Math.round(a / 1e3)} mil`;
  return `${s}${Math.round(a)}`;
}
