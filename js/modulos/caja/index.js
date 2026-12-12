// Caja y cobros: caja del día (apertura, movimientos, egresos, cierre con arqueo), cobros de reservas y
// garantías (pasivo con recibo no fiscal: se aplican a daños o se devuelven).

import { FORM_APERTURA_CAJA, FORM_COBRO, FORM_COBRO_VENTA, FORM_GARANTIA, FORM_APLICAR_GARANTIA, FORM_DEVOLVER_GARANTIA, FORM_EGRESO } from "./formulario.js";
import { disponibleGarantia, totalesCaja, cierreCaja, garantiaSugerida, MEDIOS_CAJA } from "./servicio.js";
import { cajaDeHoy, movimientosDeCaja, abrirCaja, cerrarCaja, reabrirCaja, cobrar, anularCobro, recibirGarantia, aplicarGarantiaACargos, devolverGarantiaACliente, registrarEgreso } from "./operaciones.js";
import { imprimirReciboCobro, imprimirReciboGarantia, imprimirCierre, nombreMedio, nombreConcepto } from "./recibos.js";
import { abrirFormulario } from "../../nucleo/formulario.js";
import { encabezado, boton, cargando, insignia, icon, toast, renderTabla, kpis, pedirMotivo, abrirModal, estadoVacio } from "../../nucleo/ui.js";
import { esc, fmtGs, fmtNum, fmtFecha, fmtFechaHora, hoyISO, parseNum } from "../../nucleo/utils.js";
import { enlacePlantilla } from "../../nucleo/whatsapp.js";

const R = (ctx, col) => ctx.rutaEmpresa(col);
const ESTADO_G = { retenida: ["Retenida", "info"], devuelta: ["Devuelta", "ok"], aplicada: ["Aplicada", "aviso"], parcial: ["Aplicada en parte", "aviso"] };

async function leerReserva(ctx, id) {
  const r = await ctx.db.obtener(R(ctx, "reservas"), id);
  if (!r) throw new Error("Elegí una reserva de la lista.");
  return { ...r, id };
}

function avisoResultado(aviso, texto) {
  if (aviso) toast(aviso, "error", 8000);
  else toast(texto);
}

// ---------- Pestaña: caja del día ----------
async function pestanaDia(panel, ctx, refrescar) {
  const caja = await cajaDeHoy(ctx);
  if (!caja) {
    panel.innerHTML = `<div class="card">${estadoVacio("La caja de hoy no está abierta", "Contá el efectivo inicial y abrí la caja para empezar a cobrar.", ctx.puede("caja.crear") ? boton("Abrir caja", { icono: "wallet", clase: "btn-primario", accion: "abrir" }) : "")}</div>`;
    panel.querySelector('[data-accion="abrir"]')?.addEventListener("click", () => abrirFormulario(ctx, FORM_APERTURA_CAJA, {
      titulo: `Abrir caja · ${ctx.sucursal?.nombre || "sucursal"} · ${fmtFecha(hoyISO())}`, ancho: "md", textoGuardar: "Abrir caja",
      alGuardar: async (v) => { await abrirCaja(ctx, v); toast("Caja abierta."); refrescar(); },
    }));
    return;
  }
  const movs = (await movimientosDeCaja(ctx, caja.id)).sort((a, b) => String(b._creadoEn || "").localeCompare(String(a._creadoEn || "")));
  const t = totalesCaja(caja, movs);
  const abierta = caja.estado === "abierta";
  panel.innerHTML = `
    <div class="barra-acciones">
      ${insignia(abierta ? "Caja abierta" : "Caja cerrada", abierta ? "ok" : "neutro")}
      <span class="tenue">Abrió ${esc(caja.abiertaPor || "")} · ${esc(fmtFechaHora(caja.abiertaEn || ""))}</span>
      <span class="relleno"></span>
      ${abierta && ctx.puede("caja.crear") ? boton("Egreso", { icono: "upload", accion: "egreso", titulo: "Registrar una salida de plata (pagos a la tintorería, compras chicas, retiros)." }) : ""}
      ${abierta && ctx.puede("caja.editar") ? boton("Cerrar caja", { icono: "check", clase: "btn-primario", accion: "cerrar" }) : ""}
      ${!abierta ? boton("Imprimir cierre", { icono: "printer", accion: "imprimir" }) : ""}
      ${!abierta && ctx.puede("caja.aprobar") ? boton("Reabrir", { icono: "undo", accion: "reabrir" }) : ""}
    </div>
    ${kpis([
      { titulo: "Efectivo inicial", valor: fmtGs(caja.saldoInicial || 0), icono: "wallet", tono: "neutro" },
      { titulo: "Ingresos", valor: fmtGs(t.ingresos), icono: "download", tono: "ok" },
      { titulo: "Egresos", valor: fmtGs(t.egresos), icono: "upload", tono: "aviso" },
      { titulo: "Efectivo esperado", valor: fmtGs(t.efectivoEsperado), icono: "dollar", tono: "info" },
      ...(caja.estado === "cerrada" ? [{ titulo: "Diferencia del arqueo", valor: fmtGs(caja.diferencia || 0), icono: "alert", tono: caja.diferencia ? "error" : "ok" }] : []),
    ])}
    <div class="card"><h3>Por medio de pago</h3><div data-medios></div></div>
    <div class="card"><h3>Movimientos del día</h3><div data-movs></div></div>`;
  renderTabla(panel.querySelector("[data-medios]"), {
    buscar: false,
    columnas: [
      { titulo: "Medio", campo: "medio", valor: (f) => nombreMedio(f.medio) },
      { titulo: "Ingresos", campo: "ingresos", alinear: "der", formato: (v) => esc(fmtGs(v)) },
      { titulo: "Egresos", campo: "egresos", alinear: "der", formato: (v) => esc(fmtGs(v)) },
      { titulo: "Neto", campo: "neto", alinear: "der", formato: (v) => `<strong>${esc(fmtGs(v))}</strong>` },
    ],
    filas: Object.entries(t.porMedio).map(([medio, x]) => ({ medio, ...x })),
    vacio: "Sin movimientos.",
  });
  renderTabla(panel.querySelector("[data-movs]"), {
    columnas: [
      { titulo: "Hora", campo: "_creadoEn", formato: (v) => esc(v ? new Date(v).toLocaleTimeString("es-PY", { hour: "2-digit", minute: "2-digit" }) : "") },
      { titulo: "Tipo", campo: "tipo", formato: (v, m) => insignia(v === "egreso" ? "Egreso" : "Ingreso", v === "egreso" ? "aviso" : "ok") + (m.pasivo ? ` ${insignia("Garantía", "acento")}` : "") },
      { titulo: "Concepto", campo: "concepto" },
      { titulo: "Medio", campo: "medio", valor: (m) => nombreMedio(m.medio) },
      { titulo: "Monto", campo: "monto", alinear: "der", formato: (v, m) => (m.anulado ? `<s>${esc(fmtGs(v))}</s> ${insignia("Anulado", "error")}` : esc(fmtGs(v))) },
      { titulo: "Por", campo: "_por" },
    ],
    filas: movs,
    vacio: "Todavía no hay movimientos hoy.",
  });
  panel.querySelector('[data-accion="egreso"]')?.addEventListener("click", () => abrirFormulario(ctx, FORM_EGRESO, {
    titulo: "Egreso de caja", ancho: "md", alGuardar: async (v) => { await registrarEgreso(ctx, v); toast("Egreso registrado."); refrescar(); },
  }));
  panel.querySelector('[data-accion="cerrar"]')?.addEventListener("click", () => dialogoCierre(ctx, caja, movs, refrescar));
  panel.querySelector('[data-accion="imprimir"]')?.addEventListener("click", () => imprimirCierre(ctx, caja, caja));
  panel.querySelector('[data-accion="reabrir"]')?.addEventListener("click", async () => {
    const motivo = await pedirMotivo("¿Reabrir la caja de hoy? El cierre anterior queda en la auditoría.", { titulo: "Reabrir caja", textoOk: "Reabrir", obligatorio: true });
    if (motivo === null) return;
    await reabrirCaja(ctx, caja, motivo);
    refrescar();
  });
}

function dialogoCierre(ctx, caja, movs, refrescar) {
  const t = totalesCaja(caja, movs);
  const medios = [...new Set(["efectivo", ...Object.keys(t.porMedio)])].filter((m) => MEDIOS_CAJA.includes(m) || t.porMedio[m]);
  const cont = document.createElement("div");
  cont.innerHTML = `
    <p class="ayuda">${icon("info")} Contá el efectivo de la caja y sumá los vouchers / comprobantes de cada medio. Escribí lo que contaste: el sistema compara con lo esperado.</p>
    <table class="tabla"><thead><tr><th>Medio</th><th class="der">Esperado</th><th class="der">Contado</th><th class="der">Diferencia</th></tr></thead><tbody>
      ${medios.map((m) => `<tr><td>${esc(nombreMedio(m))}</td><td class="der">${esc(fmtGs(m === "efectivo" ? t.efectivoEsperado : t.porMedio[m]?.neto || 0))}</td>
        <td class="der"><input class="input-dinero" data-contado="${esc(m)}" inputmode="numeric" value="" title="Lo que contaste en ${esc(nombreMedio(m))}. Ejemplo: 1.250.000"></td><td class="der" data-dif="${esc(m)}">—</td></tr>`).join("")}
    </tbody></table>
    <div class="campo"><label for="obs-cierre">Observaciones</label><input id="obs-cierre" maxlength="300" title="Explicá cualquier diferencia. Ejemplo: faltan 10.000 de vuelto mal dado."></div>
    <p data-total class="totales-caja"></p>`;
  const leer = () => Object.fromEntries([...cont.querySelectorAll("[data-contado]")].map((i) => [i.dataset.contado, parseNum(i.value) || 0]));
  const act = () => {
    const c = cierreCaja(caja, movs, leer());
    for (const d of c.detalle) { const n = cont.querySelector(`[data-dif="${d.medio}"]`); if (n) n.innerHTML = d.diferencia ? `<span class="${d.diferencia < 0 ? "texto-error" : "texto-ok"}">${esc(fmtGs(d.diferencia))}</span>` : "0"; }
    cont.querySelector("[data-total]").innerHTML = `<strong>Diferencia total: ${esc(fmtGs(c.diferencia))}</strong>`;
  };
  cont.querySelectorAll("[data-contado]").forEach((i) => i.addEventListener("input", act));
  act();
  abrirModal({
    titulo: "Cierre de caja (arqueo)", ancho: "lg", contenido: cont,
    acciones: [{ texto: "Cancelar" }, { texto: "Cerrar caja", clase: "btn-primario", onClick: async () => {
      const r = await cerrarCaja(ctx, caja, leer(), cont.querySelector("#obs-cierre").value);
      toast(r.diferencia ? `Caja cerrada con diferencia de ${fmtGs(r.diferencia)}.` : "Caja cerrada sin diferencias.", r.diferencia ? "error" : "ok", 6000);
      await imprimirCierre(ctx, { ...caja, cerradaPor: ctx.usuario.email }, r);
      refrescar();
    } }],
  });
}

// ---------- Pestaña: cobros ----------
async function pestanaCobros(panel, ctx, refrescar) {
  const cobros = (await ctx.db.listar(R(ctx, "cobros"), { fresco: true }).catch(() => [])).sort((a, b) => String(b.fecha).localeCompare(String(a.fecha)));
  const hoy = hoyISO();
  const deHoy = cobros.filter((c) => !c.anulado && String(c.fecha).slice(0, 10) === hoy);
  panel.innerHTML = `<div class="barra-acciones"><span class="relleno"></span>${ctx.puede("caja.crear") ? boton("Nuevo cobro", { icono: "plus", clase: "btn-primario", accion: "cobro" }) : ""}</div>
    ${kpis([
      { titulo: "Cobrado hoy", valor: fmtGs(deHoy.reduce((s, c) => s + c.monto, 0)), icono: "dollar", tono: "ok" },
      { titulo: "Cobros hoy", valor: String(deHoy.length), icono: "receipt", tono: "info" },
      { titulo: "Sin factura", valor: String(cobros.filter((c) => !c.anulado && c.facturaPendiente).length), icono: "alert", tono: cobros.some((c) => !c.anulado && c.facturaPendiente) ? "aviso" : "ok" },
    ])}
    <div class="card" data-tabla></div>`;
  renderTabla(panel.querySelector("[data-tabla]"), {
    columnas: [
      { titulo: "Recibo", campo: "numero" },
      { titulo: "Fecha", campo: "fecha", formato: (v) => esc(fmtFechaHora(v)) },
      { titulo: "Reserva", campo: "reservaNumero" },
      { titulo: "Clienta", campo: "clienteNombre" },
      { titulo: "Concepto", campo: "concepto", valor: (c) => nombreConcepto(c.concepto) },
      { titulo: "Medio", campo: "medio", valor: (c) => nombreMedio(c.medio) },
      { titulo: "Monto", campo: "monto", alinear: "der", formato: (v) => esc(fmtGs(v)), total: true },
      { titulo: "Factura", campo: "facturaPendiente", formato: (v, c) => (c.anulado ? insignia("Anulado", "error") : c.facturaId ? insignia("Facturado", "ok") : c.facturarAlRetiro ? insignia("Al retiro", "neutro") : v ? insignia("Pendiente", "aviso") : "") },
    ],
    filas: cobros,
    totales: true,
    filaClase: (c) => (c.anulado ? "fila-anulada" : ""),
    acciones: [
      { icono: "printer", titulo: "Imprimir recibo", onClick: (c) => imprimirReciboCobro(ctx, c) },
      ...(ctx.puede("caja.anular") ? [{ icono: "ban", titulo: "Anular", peligro: true, visible: (c) => !c.anulado, onClick: async (c) => {
        const motivo = await pedirMotivo(`¿Anular el recibo ${c.numero} por ${fmtGs(c.monto)}? El saldo vuelve a la reserva${c.facturaId ? " y la factura hay que anularla con una nota de crédito en Facturación" : ""}.`, { titulo: "Anular cobro", textoOk: "Anular", obligatorio: true });
        if (motivo === null) return;
        try { await anularCobro(ctx, c, motivo); toast("Cobro anulado."); refrescar(); } catch (e) { toast(e, "error", 6000); }
      } }] : []),
    ],
  });
  panel.querySelector('[data-accion="cobro"]')?.addEventListener("click", () => nuevoCobro(ctx, {}, refrescar));
}

export function nuevoCobro(ctx, valores = {}, alTerminar) {
  let reserva = null;
  abrirFormulario(ctx, FORM_COBRO, {
    titulo: "Nuevo cobro",
    ancho: "lg",
    valores: { concepto: "saldo", medio: "efectivo", ...valores },
    alCambiar: async (campo, v, api) => {
      if (campo !== "reservaId" || !v.reservaId) return;
      reserva = await leerReserva(ctx, v.reservaId).catch(() => null);
      if (!reserva) return;
      const senaPend = Math.max(0, (Number(reserva.totales?.sena) || 0) - (Number(reserva.senaPagada) || 0));
      const concepto = reserva.estado === "presupuesto" || (senaPend > 0 && !(Number(reserva.pagado) > 0)) ? "sena" : Number(reserva.cargos?.danos) > 0 ? "dano" : Number(reserva.cargos?.multaAtraso) > 0 ? "multa" : "saldo";
      api.set("concepto", concepto);
      api.set("monto", concepto === "sena" && senaPend ? Math.min(senaPend, Number(reserva.saldo) || senaPend) : Number(reserva.saldo) || 0);
    },
    textoGuardar: "Cobrar",
    alGuardar: async (v) => {
      reserva = await leerReserva(ctx, v.reservaId);
      const { cobro, aviso } = await cobrar(ctx, v, reserva);
      avisoResultado(aviso, `Cobro ${cobro.numero} registrado.`);
      await imprimirReciboCobro(ctx, cobro).catch(() => {});
      alTerminar?.();
    },
  });
}

/** Cobro de una venta directa (llega desde Ventas con #/caja?ventaId=…). */
export async function cobroDeVenta(ctx, ventaId, alTerminar) {
  const venta = await ctx.db.obtener(R(ctx, "ventas"), ventaId);
  if (!venta || venta.anulado) return toast("No se encontró la venta (o está anulada).", "error", 6000);
  const cobros = await ctx.db.listar(R(ctx, "cobros"), { donde: [["ventaId", "==", ventaId]], fresco: true }).catch(() => []);
  const cobrado = cobros.filter((c) => !c.anulado && c.estado !== "anulado").reduce((s, c) => s + (Number(c.monto) || 0), 0);
  const pendiente = Math.max(0, (Number(venta.total) || 0) - cobrado);
  if (!pendiente) return toast(`La venta ${venta.numero} ya está cobrada.`, "info", 5000);
  abrirFormulario(ctx, FORM_COBRO_VENTA, {
    titulo: `Cobrar venta ${venta.numero} · pendiente ${fmtGs(pendiente)}`,
    ancho: "md",
    valores: { monto: pendiente, medio: "efectivo" },
    textoGuardar: "Cobrar",
    alGuardar: async (v) => {
      if (Number(v.monto) > pendiente) throw new Error(`El monto supera lo pendiente de la venta (${fmtGs(pendiente)}).`);
      const { cobro, aviso } = await cobrar(ctx, { ...v, concepto: "venta", ventaId, clienteId: venta.clienteId || "", clienteNombre: venta.clienteNombre || "" }, null);
      avisoResultado(aviso, `Cobro ${cobro.numero} registrado.`);
      await imprimirReciboCobro(ctx, cobro).catch(() => {});
      alTerminar?.();
    },
  });
}

// ---------- Pestaña: garantías ----------
async function pestanaGarantias(panel, ctx, refrescar) {
  const lista = (await ctx.db.listar(R(ctx, "garantias"), { fresco: true }).catch(() => [])).sort((a, b) => String(b.fecha).localeCompare(String(a.fecha)));
  const vigentes = lista.filter((g) => !g.anulado && g.estado === "retenida");
  panel.innerHTML = `<div class="barra-acciones"><span class="tenue">${icon("info")} La garantía es plata de la clienta en custodia: no es venta ni se factura. Se factura sólo lo que se aplica a daños o multas.</span><span class="relleno"></span>${ctx.puede("caja.crear") ? boton("Recibir garantía", { icono: "plus", clase: "btn-primario", accion: "garantia" }) : ""}</div>
    ${kpis([
      { titulo: "Garantías retenidas (pasivo)", valor: fmtGs(vigentes.reduce((s, g) => s + disponibleGarantia(g), 0)), icono: "shield", tono: "info" },
      { titulo: "Vigentes", valor: String(vigentes.length), icono: "list", tono: "neutro" },
      { titulo: "Con cargos para resolver", valor: String(vigentes.filter((g) => Number(g.cargosPendientes) > 0).length), icono: "alert", tono: vigentes.some((g) => Number(g.cargosPendientes) > 0) ? "aviso" : "ok" },
      { titulo: "Listas para devolver", valor: String(vigentes.filter((g) => g.inspeccionada && !(Number(g.cargosPendientes) > 0)).length), icono: "undo", tono: "ok" },
    ])}
    <div class="card" data-tabla></div>`;
  renderTabla(panel.querySelector("[data-tabla]"), {
    columnas: [
      { titulo: "Número", campo: "numero" },
      { titulo: "Fecha", campo: "fecha", formato: (v) => esc(fmtFecha(String(v || "").slice(0, 10))) },
      { titulo: "Reserva", campo: "reservaNumero" },
      { titulo: "Clienta", campo: "clienteNombre" },
      { titulo: "Monto", campo: "monto", alinear: "der", formato: (v) => esc(fmtGs(v)) },
      { titulo: "Disponible", campo: "id", alinear: "der", valor: (g) => disponibleGarantia(g), formato: (v) => `<strong>${esc(fmtGs(v))}</strong>` },
      { titulo: "Cargos", campo: "cargosPendientes", alinear: "der", formato: (v) => (Number(v) > 0 ? insignia(fmtGs(v), "aviso") : "") },
      { titulo: "Estado", campo: "estado", formato: (v, g) => (g.anulado ? insignia("Anulada", "error") : insignia(ESTADO_G[v]?.[0] || v, ESTADO_G[v]?.[1]) + (g.estado === "retenida" && g.inspeccionada ? ` ${insignia("Inspeccionada", "ok")}` : "")) },
    ],
    filas: lista,
    filaClase: (g) => (g.anulado ? "fila-anulada" : ""),
    acciones: [
      { icono: "printer", titulo: "Imprimir recibo", onClick: (g) => imprimirReciboGarantia(ctx, g) },
      ...(ctx.puede("caja.editar") ? [
        { icono: "alert", titulo: "Aplicar a daños / multas", visible: (g) => g.estado === "retenida" && !g.anulado && disponibleGarantia(g) > 0, onClick: (g) => dialogoAplicar(ctx, g, refrescar) },
        { icono: "undo", titulo: "Devolver a la clienta", visible: (g) => g.estado === "retenida" && !g.anulado && disponibleGarantia(g) > 0, onClick: (g) => dialogoDevolver(ctx, g, refrescar) },
      ] : []),
    ],
  });
  panel.querySelector('[data-accion="garantia"]')?.addEventListener("click", () => nuevaGarantia(ctx, {}, refrescar));
}

export function nuevaGarantia(ctx, valores = {}, alTerminar) {
  abrirFormulario(ctx, FORM_GARANTIA, {
    titulo: "Recibir garantía",
    ancho: "lg",
    valores: { medio: "efectivo", ...valores },
    alCambiar: async (campo, v, api) => {
      if (campo !== "reservaId" || !v.reservaId) return;
      const r = await leerReserva(ctx, v.reservaId).catch(() => null);
      if (r) api.set("monto", Number(r.totales?.garantia) || garantiaSugerida(0, ctx.params.tarifas));
    },
    textoGuardar: "Registrar garantía",
    alGuardar: async (v) => {
      const r = await leerReserva(ctx, v.reservaId);
      const g = await recibirGarantia(ctx, v, r);
      toast(`Garantía ${g.numero} registrada.`);
      await imprimirReciboGarantia(ctx, { ...g, clienteCi: r.clienteCi || "" }).catch(() => {});
      alTerminar?.();
    },
  });
}

async function dialogoAplicar(ctx, g, refrescar) {
  const r = await ctx.db.obtener(R(ctx, "reservas"), g.reservaId).catch(() => null);
  const sugerido = Math.min(disponibleGarantia(g), Number(g.cargosPendientes) || Number(r?.saldo) || 0);
  abrirFormulario(ctx, FORM_APLICAR_GARANTIA, {
    titulo: `Aplicar garantía ${g.numero} (disponible ${fmtGs(disponibleGarantia(g))})`,
    ancho: "md",
    valores: { monto: sugerido, motivo: g.entregaDevolucion ? `Cargos de la devolución ${g.entregaDevolucion}` : "" },
    textoGuardar: "Aplicar",
    alGuardar: async (v) => {
      const { cobro, aviso } = await aplicarGarantiaACargos(ctx, g, v);
      avisoResultado(aviso, `Aplicado ${fmtGs(cobro.monto)} (recibo ${cobro.numero}).`);
      refrescar();
    },
  });
}

function dialogoDevolver(ctx, g, refrescar) {
  if (Number(g.cargosPendientes) > 0) toast(`Ojo: la devolución dejó cargos por ${fmtGs(g.cargosPendientes)}. Aplicalos antes de devolver.`, "error", 7000);
  abrirFormulario(ctx, FORM_DEVOLVER_GARANTIA, {
    titulo: `Devolver garantía ${g.numero}`,
    ancho: "md",
    valores: { monto: disponibleGarantia(g), medio: g.medio || "efectivo" },
    textoGuardar: "Devolver",
    alGuardar: async (v) => {
      const nueva = await devolverGarantiaACliente(ctx, g, v);
      toast(`Garantía ${nueva.estado === "devuelta" ? "devuelta" : "actualizada"}.`);
      const r = await ctx.db.obtener(R(ctx, "reservas"), g.reservaId).catch(() => null);
      if (r?.telefono) {
        const href = enlacePlantilla(ctx, "garantiaDevuelta", r.telefono, { cliente: g.clienteNombre || "", garantiaDevuelta: fmtNum(parseNum(v.monto) || v.monto), numeroReserva: g.reservaNumero || "", empresa: ctx.empresa.nombre || "" });
        abrirModal({ titulo: "Avisar a la clienta", ancho: "sm", contenido: `<p>¿Le avisás por WhatsApp que se le devolvió la garantía?</p><a class="btn btn-whatsapp" target="_blank" rel="noopener noreferrer" href="${esc(href)}">${icon("whatsapp")}<span>Enviar WhatsApp</span></a>`, acciones: [{ texto: "Cerrar" }] });
      }
      refrescar();
    },
  });
}

// ---------- Pantalla ----------
const PESTANAS = [
  { id: "dia", titulo: "Caja del día", icono: "wallet", fn: pestanaDia },
  { id: "cobros", titulo: "Cobros", icono: "receipt", fn: pestanaCobros },
  { id: "garantias", titulo: "Garantías", icono: "shield", fn: pestanaGarantias },
];

export default {
  async montar(cont, ctx) {
    let actual = ctx.parametrosRuta?.tab || "dia";
    cont.innerHTML = `${encabezado("Caja y cobros", `${esc(ctx.sucursal?.nombre || "")} · ${esc(fmtFecha(hoyISO()))}. Señas, saldos, multas, daños, garantías y cierre de caja.`)}
      <div class="tabs" role="tablist">${PESTANAS.map((p) => `<button type="button" class="tab ${p.id === actual ? "activo" : ""}" data-tab="${p.id}">${icon(p.icono)}<span>${esc(p.titulo)}</span></button>`).join("")}</div>
      <div data-panel></div>`;
    const panel = cont.querySelector("[data-panel]");
    const pintar = async () => {
      panel.innerHTML = cargando();
      try {
        await PESTANAS.find((p) => p.id === actual).fn(panel, ctx, pintar);
      } catch (e) {
        panel.innerHTML = `<div class="card">${estadoVacio("No se pudo cargar", esc(e.message || String(e)))}</div>`;
      }
    };
    cont.querySelectorAll("[data-tab]").forEach((b) => b.addEventListener("click", () => {
      actual = b.dataset.tab;
      cont.querySelectorAll("[data-tab]").forEach((x) => x.classList.toggle("activo", x === b));
      pintar();
    }));
    await pintar();
    if (ctx.parametrosRuta?.ventaId && ctx.puede("caja.crear")) {
      history.replaceState(null, "", "#/caja");
      await cobroDeVenta(ctx, ctx.parametrosRuta.ventaId, pintar);
    }
  },
};
