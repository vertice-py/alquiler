// Impresión de la reserva: contrato de locación y pagaré a la vista (textos de Configuración → Textos)
// y enlaces de WhatsApp con la plantilla de confirmación.

import { imprimirHtml, textoLegalHtml } from "../../nucleo/imprimir.js";
import { enlacePlantilla } from "../../nucleo/whatsapp.js";
import { esc, fmtGs, fmtNum, fmtFecha, hoyISO, numeroALetras, MESES } from "../../nucleo/utils.js";
import { TEXTOS_DEFECTO } from "../../config.js";

function fechaLarga(iso) {
  const [a, m, d] = String(iso || "").split("-").map(Number);
  if (!a) return "";
  return `${d} de ${String(MESES[m - 1] || m).toLowerCase()} de ${a}`;
}

/** Valor de reposición total de las prendas (unidad.valorReposicion o modelo.valorReposicion). */
export function valorReposicion(reserva, unidades = [], modelos = []) {
  return (reserva.lineas || []).reduce((s, l) => {
    if (l.valorReposicion) return s + Number(l.valorReposicion) * (Number(l.cantidad) || 1);
    const u = unidades.find((x) => x.id === l.unidadId);
    const m = modelos.find((x) => x.id === (u?.modeloId || l.modeloId));
    return s + (Number(u?.valorReposicion || m?.valorReposicion) || 0) * (Number(l.cantidad) || 1);
  }, 0);
}

/** Variables de los textos legales y plantillas (ver VARIABLES_TEXTO en config.js). */
export function variablesReserva(ctx, reserva, clienta = {}, extra = {}) {
  const t = reserva.totales || {};
  const rep = Number(extra.valorReposicion) || 0;
  return {
    empresa: ctx.empresa?.razonSocial || ctx.empresa?.nombre || "",
    empresaRuc: [ctx.empresa?.ruc, ctx.empresa?.dv].filter((v) => v !== undefined && v !== null && v !== "").join("-"), // el DV puede ser 0
    empresaDireccion: ctx.empresa?.direccion || "",
    ciudad: ctx.params.general?.ciudad || "",
    fecha: fmtFecha(hoyISO()),
    fechaLetras: fechaLarga(hoyISO()),
    cliente: reserva.clienteNombre || "",
    clienteCI: clienta.documento || reserva.clienteCi || "",
    clienteDireccion: clienta.direccion || "",
    clienteTelefono: clienta.telefono || reserva.telefono || "",
    numeroReserva: reserva.numero || "",
    prendas: (reserva.lineas || []).map((l) => `${l.descripcion || ""} (${l.codigo || ""}${l.talle ? `, talle ${l.talle}` : ""})${Number(l.cantidad) > 1 ? ` x${l.cantidad}` : ""}`).join("; "),
    evento: [reserva.evento?.nombre, reserva.evento?.institucion].filter(Boolean).join(" — "),
    fechaEvento: fmtFecha(reserva.fechas?.evento),
    fechaRetiro: fmtFecha(reserva.fechas?.retiro),
    fechaDevolucion: fmtFecha(reserva.fechas?.devolucion),
    fechaPrueba: fmtFecha(reserva.fechas?.prueba) || "a coordinar",
    horaPrueba: reserva.horaPrueba || "",
    precio: fmtNum(t.total || 0),
    sena: fmtNum(t.sena || 0),
    saldo: fmtNum(Math.max(0, (t.total || 0) - (Number(reserva.pagado) || 0))),
    garantia: fmtNum(t.garantia || 0),
    valorReposicion: fmtNum(rep),
    valorReposicionLetras: rep ? numeroALetras(rep) : "",
    atrasoPorDia: fmtGs(ctx.params.penalidades?.atrasoPorDia || 0),
  };
}

function tablaLineas(reserva) {
  const filas = (reserva.lineas || []).map((l) => `<tr><td>${esc(l.codigo || "")}</td><td>${esc(l.descripcion || "")}</td><td>${esc(l.talle || "")}</td><td>${esc(l.color || "")}</td><td class="der">${esc(fmtNum(l.cantidad || 1))}</td><td class="der">${esc(fmtNum(l.precio || 0))}</td></tr>`).join("");
  const t = reserva.totales || {};
  return `<table class="tabla"><thead><tr><th>Código</th><th>Prenda / producto</th><th>Talle</th><th>Color</th><th class="der">Cant.</th><th class="der">Precio</th></tr></thead><tbody>${filas}</tbody>
    <tfoot>
      ${t.recargoDias ? `<tr><td colspan="5">Recargo por ${esc(t.diasExtra)} día(s) extra</td><td class="der">${esc(fmtNum(t.recargoDias))}</td></tr>` : ""}
      ${t.extras ? `<tr><td colspan="5">Extras</td><td class="der">${esc(fmtNum(t.extras))}</td></tr>` : ""}
      ${t.descuento ? `<tr><td colspan="5">Descuento</td><td class="der">-${esc(fmtNum(t.descuento))}</td></tr>` : ""}
      <tr><th colspan="5">Total (IVA incluido)</th><th class="der">${esc(fmtNum(t.total || 0))}</th></tr>
      <tr><td colspan="5">Seña</td><td class="der">${esc(fmtNum(t.sena || 0))}</td></tr>
      <tr><td colspan="5">Garantía (no fiscal, se devuelve)</td><td class="der">${esc(fmtNum(t.garantia || 0))}</td></tr>
    </tfoot></table>`;
}

export async function imprimirContrato(ctx, reserva, clienta, extra) {
  const vars = variablesReserva(ctx, reserva, clienta, extra);
  const ajustes = (reserva.lineas || []).flatMap((l) => (l.ajustes || []).map((a) => `<li>${esc(l.codigo)}: ${esc(a.descripcion)}${a.medida ? ` (${esc(a.medida)})` : ""} — ${a.reversible ? "reversible" : "<strong>NO reversible</strong>"}</li>`));
  const cuerpo = `${tablaLineas(reserva)}
    ${ajustes.length ? `<h3>Ajustes acordados</h3><ul>${ajustes.join("")}</ul>` : ""}
    ${textoLegalHtml(ctx.params.textos?.contrato || TEXTOS_DEFECTO.contrato, vars)}`;
  await imprimirHtml(ctx, { titulo: `Contrato ${reserva.numero || ""}`, cuerpo });
}

export async function imprimirPagare(ctx, reserva, clienta, extra) {
  const vars = variablesReserva(ctx, reserva, clienta, extra);
  if (!extra?.valorReposicion) throw new Error("Las prendas no tienen valor de reposición cargado (Prendas → modelo o unidad).");
  await imprimirHtml(ctx, { titulo: "", conMembrete: false, cuerpo: textoLegalHtml(ctx.params.textos?.pagare || TEXTOS_DEFECTO.pagare, vars) });
}

export function enlaceConfirmacion(ctx, reserva, clienta, extra) {
  return enlacePlantilla(ctx, "confirmacion", clienta?.telefono || reserva.telefono, variablesReserva(ctx, reserva, clienta, extra));
}
