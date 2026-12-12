// Impresión de recibos (cobros, garantías) y del cierre de caja. Los recibos de garantía son NO fiscales.

import { imprimirHtml, textoLegalHtml } from "../../nucleo/imprimir.js";
import { esc, fmtGs, fmtNum, fmtFecha, fmtFechaHora, numeroALetras } from "../../nucleo/utils.js";
import { CONCEPTOS_COBRO, disponibleGarantia } from "./servicio.js";
import { MEDIOS_PAGO } from "../../config.js";

export const nombreMedio = (m) => MEDIOS_PAGO.find((x) => x.value === m)?.label || m || "";
export const nombreConcepto = (c) => CONCEPTOS_COBRO.find((x) => x.value === c)?.label || c || "";

export async function imprimirReciboCobro(ctx, c) {
  await imprimirHtml(ctx, {
    titulo: `Recibo ${c.numero}`,
    cuerpo: `
      <p>Recibimos de <strong>${esc(c.clienteNombre || "")}</strong> la suma de guaraníes <strong>${esc(numeroALetras(c.monto))}</strong> (${esc(fmtGs(c.monto))}),</p>
      <p>en concepto de <strong>${esc(nombreConcepto(c.concepto))}</strong>${c.reservaNumero ? ` de la reserva N.º ${esc(c.reservaNumero)}` : ""}.</p>
      <p>Medio: ${esc(nombreMedio(c.medio))}${c.referencia ? ` · Ref. ${esc(c.referencia)}` : ""} · Fecha: ${esc(fmtFechaHora(c.fecha))}</p>
      ${c.observaciones ? `<p>${esc(c.observaciones)}</p>` : ""}
      ${c.facturaPendiente ? `<p><em>Factura pendiente de emisión.</em></p>` : ""}
      ${c.anulado ? `<p><strong>ANULADO</strong>: ${esc(c.motivoAnulacion || "")}</p>` : ""}
      <p style="margin-top:56px">Firma: ______________________ Aclaración: ______________________</p>`,
  });
}

export async function imprimirReciboGarantia(ctx, g) {
  const vars = { cliente: g.clienteNombre || "", clienteCI: g.clienteCi || "", garantia: fmtNum(g.monto), numeroReserva: g.reservaNumero || "", empresa: ctx.empresa.nombre || "", fecha: fmtFecha((g.fecha || "").slice(0, 10)) };
  const movimientos = [
    ...(g.aplicaciones || []).map((a) => `<tr><td>${esc(fmtFecha(a.fecha || ""))}</td><td>Aplicada a cargos: ${esc(a.motivo || "")}</td><td style="text-align:right">${esc(fmtGs(a.monto))}</td></tr>`),
    ...(g.devoluciones || []).map((d) => `<tr><td>${esc(fmtFecha((d.fecha || "").slice(0, 10)))}</td><td>Devuelta (${esc(nombreMedio(d.medio))})</td><td style="text-align:right">${esc(fmtGs(d.monto))}</td></tr>`),
  ].join("");
  await imprimirHtml(ctx, {
    titulo: `Recibo de garantía ${g.numero}`,
    cuerpo: `${textoLegalHtml(ctx.params.textos?.reciboGarantia || "", vars)}
      <p>Medio: ${esc(nombreMedio(g.medio))}${g.referencia ? ` · Ref. ${esc(g.referencia)}` : ""}</p>
      ${movimientos ? `<h3>Movimientos</h3><table><tbody>${movimientos}</tbody></table><p>Saldo de garantía: <strong>${esc(fmtGs(disponibleGarantia(g)))}</strong></p>` : ""}
      <p><em>Documento no fiscal. La garantía no es un pago del alquiler.</em></p>
      <p style="margin-top:56px">Recibí conforme: ______________________ Aclaración: ______________________</p>`,
  });
}

export async function imprimirCierre(ctx, caja, resumen) {
  const filas = (resumen.detalle || caja.detalle || []).map((d) => `<tr><td>${esc(nombreMedio(d.medio))}</td><td style="text-align:right">${esc(fmtGs(d.esperado))}</td><td style="text-align:right">${esc(fmtGs(d.contado))}</td><td style="text-align:right">${esc(fmtGs(d.diferencia))}</td></tr>`).join("");
  await imprimirHtml(ctx, {
    titulo: `Cierre de caja ${fmtFecha(caja.fecha)}`,
    cuerpo: `<p>Sucursal: ${esc(caja.sucursalNombre || caja.sucursalId || "")} · Abrió: ${esc(caja.abiertaPor || "")} · Cerró: ${esc(caja.cerradaPor || ctx.usuario.email)}</p>
      <p>Efectivo inicial: ${esc(fmtGs(caja.saldoInicial || 0))} · Ingresos: ${esc(fmtGs(resumen.ingresos || 0))} · Egresos: ${esc(fmtGs(resumen.egresos || 0))}</p>
      <table><thead><tr><th>Medio</th><th style="text-align:right">Esperado</th><th style="text-align:right">Contado</th><th style="text-align:right">Diferencia</th></tr></thead><tbody>${filas}</tbody></table>
      <p><strong>Diferencia total: ${esc(fmtGs(resumen.diferencia || 0))}</strong></p>
      <p><em>Las garantías recibidas y devueltas están incluidas en el efectivo, pero no son ventas.</em></p>
      <p style="margin-top:56px">Firma: ______________________</p>`,
  });
}
