// Envío a SIFEN por el puente local, con conciliación.
// Problema a evitar: el puente envía y SIFEN aprueba, pero el navegador se cierra antes de guardar la respuesta.
// Solución: ANTES de enviar se guarda en la factura el CDC (se calcula acá, es determinístico) y el documento
// exacto que se envía, con estado "enviando". Si no llega la respuesta, "Consultar" pregunta a SIFEN por ese CDC
// y deja la factura aprobada o pendiente (para reintentar con el mismo documento y el mismo CDC).

import { armarDocumentoElectronico, puente, configSifen } from "../../nucleo/sifen.js";
import { calcularCDC, comprobanteSifen, estadoDeRespuesta, estadoDeConsulta } from "./servicio.js";

const COL = { factura: "facturas", notaCredito: "notasCredito" };

function rutaDe(ctx, tipo) {
  return `empresas/${ctx.empresa.id}/${COL[tipo]}`;
}

async function guardarSifen(ctx, tipo, doc, sifen, accion) {
  const nuevo = { ...(doc.sifen || {}), ...sifen };
  await ctx.db.guardar(rutaDe(ctx, tipo), { sifen: nuevo }, doc.id, { modulo: "facturacion", accion, resumen: `${tipo === "factura" ? "Factura" : "NC"} ${doc.numero} · SIFEN ${nuevo.estado}` });
  doc.sifen = nuevo;
  return nuevo;
}

/** Arma (o reutiliza) el documento electrónico y su CDC. */
export function prepararDocumento(ctx, doc, tipo, persona = null) {
  if (doc.sifen?.documento) {
    try {
      return { documento: JSON.parse(doc.sifen.documento), cdc: doc.sifen.cdc };
    } catch {
      /* se vuelve a armar */
    }
  }
  const cfg = configSifen(ctx);
  const documento = armarDocumentoElectronico(ctx, comprobanteSifen(doc, tipo === "factura" ? "FACTURA" : "NOTA_CREDITO"), persona);
  const [establecimiento, punto, numero] = String(doc.numero).split("-");
  const cdc = calcularCDC({
    tipoDE: tipo === "factura" ? 1 : 5,
    ruc: ctx.empresa.ruc,
    dv: ctx.empresa.dv,
    establecimiento,
    punto,
    numero,
    tipoContribuyente: Number(cfg.tipoContribuyente) || 2,
    fecha: doc.fecha,
    tipoEmision: 1,
    codigoSeguridad: documento.data.codigoSeguridadAleatorio,
  });
  return { documento, cdc };
}

/** Envía (o reenvía) a SIFEN. Devuelve el nuevo estado sifen. */
export async function enviar(ctx, doc, tipo = "factura", persona = null) {
  const cfg = configSifen(ctx);
  if (cfg.modo !== "puente") throw new Error("SIFEN no está configurado (Configuración → SIFEN). La factura vale con timbrado impreso.");
  if (doc.anulado || doc.estado === "anulada") throw new Error("El comprobante está anulado.");
  if (doc.sifen?.estado === "aprobado") throw new Error("Ya está aprobado por SIFEN.");
  if (!ctx.empresa?.ruc || ctx.empresa.dv === undefined || ctx.empresa.dv === "") throw new Error("Cargá el RUC y el DV de la empresa (Configuración → General).");
  if (tipo === "notaCredito" && !doc.facturaCdc) throw new Error("La factura de esta nota de crédito no tiene CDC: primero tiene que estar aprobada en SIFEN.");
  // Rechazado: se arma de nuevo (otro código de seguridad, otro CDC). Pendiente/enviando: mismo documento y CDC.
  const base = doc.sifen?.estado === "rechazado" ? { ...doc, sifen: { ...doc.sifen, documento: "" } } : doc;
  const { documento, cdc } = prepararDocumento(ctx, base, tipo, persona);
  // 1) Dejar constancia ANTES de enviar.
  await guardarSifen(ctx, tipo, doc, { estado: "enviando", cdc, documento: JSON.stringify(documento), enviadoEn: new Date().toISOString(), intentos: (doc.sifen?.intentos || 0) + 1, mensaje: "" }, "envío a SIFEN");
  // 2) Enviar.
  let resp;
  try {
    resp = await puente.emitir(ctx, documento);
  } catch (e) {
    await guardarSifen(ctx, tipo, doc, { estado: "enviando", mensaje: String(e.message || e).slice(0, 300) }, "envío a SIFEN sin respuesta");
    throw new Error(`${e.message || e} Quedó como "enviando": tocá "Consultar SIFEN" para saber si llegó antes de reenviar.`);
  }
  // 3) Guardar la respuesta.
  const estado = estadoDeRespuesta(resp);
  return guardarSifen(ctx, tipo, doc, {
    estado,
    cdc: resp.cdc || cdc,
    qr: resp.qr || "",
    codigo: resp.codigo || "",
    mensaje: String(resp.mensaje || resp.estado || "").slice(0, 300),
    ...(estado === "aprobado" ? { aprobadoEn: new Date().toISOString() } : {}),
  }, `respuesta SIFEN: ${estado}`);
}

/** Consulta a SIFEN por el CDC guardado (conciliación). */
export async function consultar(ctx, doc, tipo = "factura") {
  if (!doc.sifen?.cdc) throw new Error("Este comprobante no tiene CDC: todavía no se intentó enviar.");
  const resp = await puente.consultarCDC(ctx, doc.sifen.cdc);
  const estado = estadoDeConsulta(resp);
  return guardarSifen(ctx, tipo, doc, {
    estado,
    mensaje: String(resp.estado || resp.mensaje || "").slice(0, 300),
    consultadoEn: new Date().toISOString(),
    ...(estado === "aprobado" && !doc.sifen?.aprobadoEn ? { aprobadoEn: new Date().toISOString() } : {}),
  }, `consulta SIFEN: ${estado}`);
}

/** Evento de cancelación en SIFEN (dentro de las 48 h de aprobada). */
export async function cancelarEnSifen(ctx, doc, motivo, tipo = "factura") {
  const resp = await puente.cancelar(ctx, doc.sifen.cdc, motivo);
  const texto = `${resp.estado || ""} ${resp.mensaje || ""}`;
  if (!/aprob|registr/i.test(texto) && resp.codigo !== "0600") throw new Error(`SIFEN no aceptó la cancelación: ${texto.trim() || resp.codigo || "sin respuesta"}`);
  return guardarSifen(ctx, tipo, doc, { estado: "cancelado", mensaje: texto.trim().slice(0, 300), canceladoEn: new Date().toISOString() }, "cancelación en SIFEN");
}
