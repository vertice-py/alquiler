// Impresión de factura y nota de crédito (formato tipo KuDE: con CDC y QR cuando fue aprobada por SIFEN).

import { imprimirHtml } from "../../nucleo/imprimir.js";
import { qrSVG } from "../../nucleo/qr.js";
import { serieDe } from "../../nucleo/numeracion.js";
import { esc, fmtGs, fmtFecha, numeroALetras } from "../../nucleo/utils.js";
import { subtotalLinea } from "./servicio.js";

const ESTILO = `<style>
  .kude-cab { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; border: 1px solid #333; padding: 8px 10px; margin-bottom: 8px; }
  .kude-cab .der { text-align: right; }
  .kude-tipo { font-size: 15px; font-weight: 700; letter-spacing: .02em; }
  .kude-num { font-size: 14px; font-weight: 700; }
  .kude-rec { border: 1px solid #333; padding: 6px 10px; margin-bottom: 8px; display: grid; grid-template-columns: 1fr 1fr; gap: 2px 14px; }
  .kude-tot td { border: none; padding: 2px 6px; }
  .kude-pie { display: flex; gap: 14px; align-items: center; border: 1px solid #333; padding: 8px 10px; margin-top: 10px; }
  .kude-pie svg { width: 34mm; height: 34mm; flex: none; }
  .kude-cdc { font-family: Consolas, monospace; font-size: 12px; letter-spacing: .06em; }
  .copia { margin-top: 6px; font-size: 10px; color: #777; text-align: right; }
</style>`;

function cdcEspaciado(cdc) {
  return String(cdc || "").replace(/(\d{4})(?=\d)/g, "$1 ");
}

/** HTML del comprobante (factura o NC). tipo: "factura" | "notaCredito" */
export function htmlComprobante(ctx, doc, tipo = "factura") {
  const serie = serieDe(ctx, tipo);
  const electronica = doc.sifen?.cdc && doc.sifen?.estado === "aprobado";
  const titulo = `${tipo === "factura" ? "FACTURA" : "NOTA DE CRÉDITO"}${electronica ? " ELECTRÓNICA" : ""}`;
  const e = ctx.empresa || {};
  const lineas = (doc.lineas || []).map((l) => {
    const sub = subtotalLinea(l);
    const t = Number(l.iva ?? 10);
    return `<tr><td class="num">${esc(l.cantidad)}</td><td>${esc(l.descripcion)}</td><td class="num">${esc(fmtGs(l.precio))}</td>
      <td class="num">${t === 0 ? esc(fmtGs(sub)) : ""}</td><td class="num">${t === 5 ? esc(fmtGs(sub)) : ""}</td><td class="num">${t === 10 ? esc(fmtGs(sub)) : ""}</td></tr>`;
  }).join("");
  const t = doc.totales || {};
  const qrTexto = doc.sifen?.qr || (doc.sifen?.cdc ? `https://ekuatia.set.gov.py/consultas/qr?nVersion=150&Id=${doc.sifen.cdc}` : "");
  return `${ESTILO}
    <div class="kude-cab">
      <div>
        <div class="kude-tipo">${esc(titulo)}</div>
        <div>${esc(e.razonSocial || e.nombre || "")}</div>
        <div>RUC ${esc(e.ruc || "")}${e.dv !== undefined && e.dv !== "" ? `-${esc(e.dv)}` : ""}</div>
        <div>${esc(e.direccion || "")}${e.telefono ? ` · Tel. ${esc(e.telefono)}` : ""}</div>
      </div>
      <div class="der">
        <div>Timbrado N.º <strong>${esc(doc.timbrado || serie.timbrado || "")}</strong></div>
        ${serie.vigenciaDesde ? `<div>Inicio de vigencia: ${esc(fmtFecha(serie.vigenciaDesde))}</div>` : ""}
        ${serie.vigenciaHasta ? `<div>Fin de vigencia: ${esc(fmtFecha(serie.vigenciaHasta))}</div>` : ""}
        <div class="kude-num">N.º ${esc(doc.numero || "")}</div>
      </div>
    </div>
    <div class="kude-rec">
      <div>Fecha de emisión: <strong>${esc(fmtFecha(doc.fecha))}</strong></div>
      <div>Condición: <strong>${doc.condicion === "credito" ? "Crédito" : "Contado"}</strong>${doc.vencimiento ? ` · vence ${esc(fmtFecha(doc.vencimiento))}` : ""}</div>
      <div>Nombre o razón social: <strong>${esc(doc.razonSocial || "")}</strong></div>
      <div>${doc.tipoDoc === "ruc" ? "RUC" : doc.tipoDoc === "ci" ? "CI" : "Documento"}: <strong>${esc(doc.ruc || "—")}${doc.tipoDoc === "ruc" && doc.dv !== null && doc.dv !== undefined ? `-${esc(doc.dv)}` : ""}</strong></div>
      ${doc.direccion ? `<div>Dirección: ${esc(doc.direccion)}</div>` : ""}
      ${doc.telefono ? `<div>Teléfono: ${esc(doc.telefono)}</div>` : ""}
      ${tipo === "notaCredito" ? `<div>Comprobante asociado: <strong>Factura ${esc(doc.facturaNumero || "")}</strong> (timbrado ${esc(doc.facturaTimbrado || "")})</div><div>Motivo: ${esc(doc.motivo || "")}</div>` : ""}
    </div>
    <table>
      <thead><tr><th class="num">Cant.</th><th>Descripción</th><th class="num">Precio unit.</th><th class="num">Exentas</th><th class="num">5 %</th><th class="num">10 %</th></tr></thead>
      <tbody>${lineas}</tbody>
      <tfoot class="kude-tot">
        <tr><td></td><td><strong>Subtotales</strong></td><td></td><td class="num">${esc(fmtGs(t.exenta || 0))}</td><td class="num">${esc(fmtGs(t.total5 || 0))}</td><td class="num">${esc(fmtGs(t.total10 || 0))}</td></tr>
        <tr><td></td><td colspan="4"><strong>Total a pagar:</strong> ${esc(numeroALetras(doc.total || 0))} guaraníes</td><td class="num"><strong>${esc(fmtGs(doc.total || 0))}</strong></td></tr>
        <tr><td></td><td colspan="5">Liquidación del IVA: 5 %: ${esc(fmtGs(t.iva5 || 0))} · 10 %: ${esc(fmtGs(t.iva10 || 0))} · Total IVA: ${esc(fmtGs((t.iva5 || 0) + (t.iva10 || 0)))}</td></tr>
      </tfoot>
    </table>
    ${doc.observaciones ? `<p>${esc(doc.observaciones)}</p>` : ""}
    ${electronica
      ? `<div class="kude-pie">${qrSVG(qrTexto, { tamano: 140 })}<div>
          <div>Consulte la validez de este documento electrónico con el número de CDC impreso abajo en:<br><strong>https://ekuatia.set.gov.py/consultas/</strong></div>
          <div class="kude-cdc">CDC: ${esc(cdcEspaciado(doc.sifen.cdc))}</div>
          <div>ESTE DOCUMENTO ES UNA REPRESENTACIÓN GRÁFICA DE UN DOCUMENTO ELECTRÓNICO (XML)</div></div></div>`
      : `<div class="copia">Original: cliente · Duplicado: archivo tributario</div>`}`;
}

export function imprimirComprobante(ctx, doc, tipo = "factura") {
  return imprimirHtml(ctx, { titulo: "", conMembrete: false, cuerpo: htmlComprobante(ctx, doc, tipo) });
}
