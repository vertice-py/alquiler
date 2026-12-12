// Facturación: facturas, pendientes de facturar (cobros y ventas), notas de crédito, SIFEN y Libro IVA.

import { FORM_FACTURA, FORM_NOTA_CREDITO, COLUMNAS_LINEAS } from "./formulario.js";
import {
  calcularIva, cobroFacturable, opFacturaDesdeCobro, opFacturaManual, opNotaCredito, puedeAnular, opsAnularFactura,
  disponibleParaNC, receptorDeCliente, filasLibroIva, ESTADOS_SIFEN, CONCEPTOS,
} from "./servicio.js";
import { enviar, consultar, cancelarEnSifen } from "./sifenEnvio.js";
import { imprimirComprobante } from "./imprimir.js";
import { abrirFormulario } from "../../nucleo/formulario.js";
import { tablaEditable } from "../../nucleo/tablaEditable.js";
import { configSifen } from "../../nucleo/sifen.js";
import { encabezado, boton, renderTabla, insignia, abrirModal, toast, cargando, pedirMotivo, confirmar, icon, kpis, estadoVacio } from "../../nucleo/ui.js";
import { esc, fmtGs, fmtFecha, hoyISO, toCSV, descargarCSV } from "../../nucleo/utils.js";
import { dispararEvento } from "../plataforma/eventos.js";

const ins = (sifen) => {
  const e = ESTADOS_SIFEN[sifen?.estado || "no_aplica"] || ESTADOS_SIFEN.no_aplica;
  return insignia(e.nombre, e.tono);
};
const normLinea = (l) => ({ ...l, cantidad: Number(l.cantidad) || 0, precio: Number(l.precio) || 0, iva: l.iva === "" || l.iva === null || l.iva === undefined ? 10 : Number(l.iva) });

function htmlTotales(t) {
  return `<div class="fac-totales">
    <span>Gravado 10 %: <strong>${esc(fmtGs(t.total10))}</strong></span>
    <span>IVA 10 %: <strong>${esc(fmtGs(t.iva10))}</strong></span>
    ${t.total5 ? `<span>Gravado 5 %: <strong>${esc(fmtGs(t.total5))}</strong></span><span>IVA 5 %: <strong>${esc(fmtGs(t.iva5))}</strong></span>` : ""}
    ${t.exenta ? `<span>Exentas: <strong>${esc(fmtGs(t.exenta))}</strong></span>` : ""}
    <span class="fac-total">Total: <strong>${esc(fmtGs(t.total))}</strong></span></div>`;
}

export default {
  async montar(cont, ctx) {
    const ruta = (c) => ctx.rutaEmpresa(c);
    const sifenActivo = configSifen(ctx).modo === "puente";
    let tab = ctx.parametrosRuta?.tab || "facturas";
    let mes = hoyISO().slice(0, 7);
    let datos = { facturas: [], notas: [], cobros: [], ventas: [] };

    cont.innerHTML = `${encabezado("Facturación", sifenActivo ? "Facturas electrónicas SIFEN (por el puente) y notas de crédito. La garantía nunca se factura." : "Facturas con timbrado impreso y notas de crédito. Para facturar electrónicamente, configurá SIFEN. La garantía nunca se factura.",
      `${ctx.puede("facturacion.exportar") ? boton("Libro IVA ventas", { icono: "download", accion: "libro" }) : ""}${ctx.puede("facturacion.crear") ? boton("Nueva factura", { icono: "plus", clase: "btn-primario", accion: "nueva" }) : ""}`)}
      <div class="fac-barra no-imprimir">
        <div class="tabs" role="tablist">
          <button type="button" class="tab" data-tab="facturas">${icon("receipt")}<span>Facturas</span></button>
          <button type="button" class="tab" data-tab="pendientes">${icon("bell")}<span>Por facturar</span> <span class="contador" data-cont-pend></span></button>
          <button type="button" class="tab" data-tab="notas">${icon("undo")}<span>Notas de crédito</span></button>
        </div>
        <label class="fac-mes">Mes <input type="month" data-mes value="${esc(mes)}"></label>
      </div>
      <div data-kpis></div>
      <div class="card" data-panel>${cargando()}</div>`;
    const panel = cont.querySelector("[data-panel]");

    async function cargar() {
      const leer = (c) => ctx.db.listar(ruta(c), { fresco: true }).catch(() => []);
      const [facturas, notas, cobros, ventas] = await Promise.all([leer("facturas"), leer("notasCredito"), leer("cobros"), leer("ventas")]);
      datos = { facturas, notas, cobros, ventas };
    }

    const pendientes = () => {
      const pol = ctx.params.politicas || {};
      // Los cobros de una venta no se facturan sueltos: se factura la venta (una sola vez).
      const cobros = datos.cobros.filter((c) => !c.ventaId && cobroFacturable(c, pol)).map((c) => ({ ...c, _tipo: "cobro" }));
      const ventas = datos.ventas.filter((v) => !v.anulado && v.estado !== "anulada" && !v.facturaId && !datos.cobros.some((c) => c.ventaId === v.id && c.facturaId)).map((v) => ({ ...v, _tipo: "venta" }));
      return [...cobros, ...ventas].sort((a, b) => String(b.fecha || b._creadoEn).localeCompare(String(a.fecha || a._creadoEn)));
    };

    function pintarKpis() {
      const delMes = datos.facturas.filter((f) => String(f.fecha).startsWith(mes) && !f.anulado && f.estado !== "anulada");
      const ncMes = datos.notas.filter((x) => String(x.fecha).startsWith(mes) && !x.anulado);
      const t = delMes.reduce((a, f) => a + (Number(f.total) || 0), 0) - ncMes.reduce((a, x) => a + (Number(x.total) || 0), 0);
      const iva = delMes.reduce((a, f) => a + (Number(f.totales?.iva10) || 0) + (Number(f.totales?.iva5) || 0), 0) - ncMes.reduce((a, x) => a + (Number(x.totales?.iva10) || 0) + (Number(x.totales?.iva5) || 0), 0);
      const sinConfirmar = datos.facturas.filter((f) => ["pendiente", "enviando", "rechazado"].includes(f.sifen?.estado) && !f.anulado).length;
      cont.querySelector("[data-kpis]").innerHTML = kpis([
        { titulo: "Facturado en el mes (neto de NC)", valor: fmtGs(t), icono: "receipt", tono: "ok" },
        { titulo: "IVA débito del mes", valor: fmtGs(iva), icono: "dollar", tono: "info" },
        { titulo: "Por facturar", valor: String(pendientes().length), icono: "bell", tono: pendientes().length ? "aviso" : "ok" },
        ...(sifenActivo ? [{ titulo: "SIFEN sin aprobar", valor: String(sinConfirmar), icono: "alert", tono: sinConfirmar ? "error" : "ok" }] : []),
      ]);
      const pc = cont.querySelector("[data-cont-pend]");
      pc.textContent = pendientes().length || "";
    }

    function pintar() {
      cont.querySelectorAll("[data-tab]").forEach((b) => b.classList.toggle("activo", b.dataset.tab === tab));
      cont.querySelector(".fac-mes").hidden = tab === "pendientes";
      pintarKpis();
      if (tab === "facturas") pintarFacturas();
      else if (tab === "pendientes") pintarPendientes();
      else pintarNotas();
    }

    function pintarFacturas() {
      const filas = datos.facturas.filter((f) => String(f.fecha).startsWith(mes)).sort((a, b) => String(b.numero).localeCompare(String(a.numero)));
      renderTabla(panel, {
        vacio: "No hay facturas en este mes.",
        filaClase: (f) => (f.anulado || f.estado === "anulada" ? "fila-anulada" : ""),
        columnas: [
          { titulo: "Fecha", campo: "fecha", formato: (v) => esc(fmtFecha(v)) },
          { titulo: "Número", campo: "numero", formato: (v) => `<strong>${esc(v)}</strong>` },
          { titulo: "Cliente", campo: "razonSocial" },
          { titulo: "Documento", campo: "ruc", valor: (f) => (f.tipoDoc === "ruc" ? `${f.ruc}-${f.dv ?? ""}` : f.ruc || "—") },
          { titulo: "Condición", campo: "condicion", formato: (v) => esc(v === "credito" ? "Crédito" : "Contado") },
          { titulo: "Total", campo: "total", alinear: "der", total: true, formato: (v) => esc(fmtGs(v)) },
          { titulo: "SIFEN", campo: "sifen", ordenable: false, formato: (v) => ins(v) },
          { titulo: "", campo: "estado", ordenable: false, formato: (v, f) => (f.anulado || v === "anulada" ? insignia("Anulada", "error") : f.acreditado ? insignia(`NC ${fmtGs(f.acreditado)}`, "aviso") : "") },
        ],
        filas,
        acciones: [{ icono: "printer", titulo: "Imprimir", onClick: (f) => imprimirComprobante(ctx, f, "factura") }],
        alClick: (f) => abrirDetalle(f),
      });
    }

    function pintarNotas() {
      const filas = datos.notas.filter((x) => String(x.fecha).startsWith(mes)).sort((a, b) => String(b.numero).localeCompare(String(a.numero)));
      renderTabla(panel, {
        vacio: "No hay notas de crédito en este mes.",
        columnas: [
          { titulo: "Fecha", campo: "fecha", formato: (v) => esc(fmtFecha(v)) },
          { titulo: "Número", campo: "numero", formato: (v) => `<strong>${esc(v)}</strong>` },
          { titulo: "Factura", campo: "facturaNumero" },
          { titulo: "Cliente", campo: "razonSocial" },
          { titulo: "Motivo", campo: "motivo" },
          { titulo: "Total", campo: "total", alinear: "der", total: true, formato: (v) => esc(fmtGs(v)) },
          { titulo: "SIFEN", campo: "sifen", ordenable: false, formato: (v) => ins(v) },
        ],
        filas,
        acciones: [
          { icono: "printer", titulo: "Imprimir", onClick: (x) => imprimirComprobante(ctx, x, "notaCredito") },
          ...(sifenActivo && ctx.puede("facturacion.editar") ? [
            { icono: "upload", titulo: "Enviar a SIFEN", visible: (x) => ["pendiente", "rechazado"].includes(x.sifen?.estado), onClick: (x) => accionSifen(() => enviar(ctx, x, "notaCredito")) },
            { icono: "search", titulo: "Consultar SIFEN", visible: (x) => x.sifen?.estado === "enviando", onClick: (x) => accionSifen(() => consultar(ctx, x, "notaCredito")) },
          ] : []),
        ],
      });
    }

    function pintarPendientes() {
      const filas = pendientes();
      if (!filas.length) {
        panel.innerHTML = estadoVacio("Nada por facturar", (ctx.params.politicas?.facturarSena || "alCobrar") === "alRetiro" ? "Las señas se facturan junto con el saldo, al retiro." : "Cada cobro (seña, saldo, extras, multas, daños) y cada venta sin factura aparece acá.");
        return;
      }
      renderTabla(panel, {
        columnas: [
          { titulo: "Fecha", campo: "fecha", valor: (r) => r.fecha || String(r._creadoEn || "").slice(0, 10), formato: (v) => esc(fmtFecha(v)) },
          { titulo: "Origen", campo: "_tipo", formato: (v, r) => (v === "venta" ? insignia(`Venta ${r.numero || ""}`, "acento") : insignia(CONCEPTOS[r.concepto] || r.concepto || "Cobro", "info")) },
          { titulo: "Detalle", campo: "numero", valor: (r) => r.descripcion || r.reservaNumero || r.numero || "" },
          { titulo: "Cliente", campo: "clienteNombre" },
          { titulo: "Monto", campo: "monto", alinear: "der", total: true, valor: (r) => Number(r.monto ?? r.total) || 0, formato: (v) => esc(fmtGs(v)) },
        ],
        filas,
        acciones: ctx.puede("facturacion.crear") ? [{ icono: "receipt", titulo: "Facturar", onClick: (r) => (r._tipo === "venta" ? facturarVenta(r) : facturarCobro(r)) }] : [],
        alClick: (r) => ctx.puede("facturacion.crear") && (r._tipo === "venta" ? facturarVenta(r) : facturarCobro(r)),
      });
    }

    async function recargar() {
      await cargar();
      pintar();
    }

    async function accionSifen(fn) {
      try {
        const s = await fn();
        toast(`SIFEN: ${ESTADOS_SIFEN[s.estado]?.nombre || s.estado}${s.mensaje ? ` · ${s.mensaje}` : ""}`, s.estado === "aprobado" ? "ok" : s.estado === "rechazado" ? "error" : "aviso", 7000);
      } catch (e) {
        toast(e, "error", 8000);
      }
      await recargar();
    }

    async function guardarYMostrar(ops, factura, meta) {
      await ctx.db.escribir(ops, { modulo: "facturacion", ...meta });
      dispararEvento(ctx, "factura.emitida", { numero: factura.numero, fecha: factura.fecha || "", razonSocial: factura.razonSocial || "", total: factura.totales?.total ?? factura.total ?? null, iva10: factura.totales?.iva10 ?? null, origen: "facturacion" });
      toast(`Factura ${factura.numero} emitida.`);
      await recargar();
      if (sifenActivo) {
        const f = datos.facturas.find((x) => x.id === factura.id);
        if (f && await confirmar(`¿Enviar ahora la factura ${f.numero} a SIFEN?`, { titulo: "SIFEN", textoOk: "Enviar" })) await accionSifen(() => enviar(ctx, f, "factura", { id: f.clienteId, direccion: f.direccion, telefono: f.telefono, email: f.email }));
      }
    }

    async function facturarCobro(cobro) {
      try {
        const [reserva, cliente] = await Promise.all([
          cobro.reservaId ? ctx.db.obtener(ruta("reservas"), cobro.reservaId).catch(() => null) : null,
          cobro.clienteId ? ctx.db.obtener(ruta("clientes"), cobro.clienteId).catch(() => null) : null,
        ]);
        const senasPendientes = cobro.reservaId ? datos.cobros.filter((c) => c.reservaId === cobro.reservaId && c.concepto === "sena" && !c.facturaId && !c.anulado && c.estado !== "anulado") : [];
        const rec = receptorDeCliente(cliente || { nombre: cobro.clienteNombre });
        const vista = calcularIva([{ cantidad: 1, precio: cobro.monto, iva: 10 }, ...((ctx.params.politicas?.facturarSena === "alRetiro" && cobro.concepto === "saldo") ? senasPendientes.map((s) => ({ cantidad: 1, precio: s.monto, iva: 10 })) : [])]);
        if (!(await confirmar(`Se emite la factura a ${rec.razonSocial} (${rec.tipoDoc === "ruc" ? `RUC ${rec.ruc}-${rec.dv}` : rec.ruc ? `CI ${rec.ruc}` : "sin documento"}) por ${fmtGs(vista.total)} (IVA ${fmtGs(vista.totalIva)}).`, { titulo: "Facturar cobro", textoOk: "Emitir factura" }))) return;
        const { ops, factura } = await opFacturaDesdeCobro(ctx, cobro, reserva, cliente, { senasPendientes });
        await guardarYMostrar(ops, factura, { accion: "factura de cobro", resumen: `${factura.numero} · ${factura.razonSocial} · ${fmtGs(factura.total)}` });
      } catch (e) {
        toast(e, "error", 7000);
      }
    }

    async function facturarVenta(venta) {
      const cliente = venta.clienteId ? await ctx.db.obtener(ruta("clientes"), venta.clienteId).catch(() => null) : null;
      nuevaFactura({
        cliente,
        venta,
        lineas: (venta.lineas || []).map((l) => ({ descripcion: l.descripcion, cantidad: l.cantidad || 1, precio: l.precio, iva: 10 })),
      });
    }

    function nuevaFactura({ cliente = null, venta = null, lineas = [{ descripcion: "", cantidad: 1, precio: null, iva: 10 }] } = {}) {
      const rec = cliente ? receptorDeCliente(cliente) : { tipoDoc: "ci", ruc: "", dv: null, razonSocial: "" };
      let tabla;
      const valores = { clienteId: cliente?.id || "", clienteIdTexto: cliente ? `${cliente.nombre || ""} ${cliente.apellido || ""}`.trim() : "", ...rec, fecha: hoyISO(), condicion: "contado" };
      let clienteActual = cliente;
      abrirFormulario(ctx, FORM_FACTURA, {
        titulo: venta ? `Facturar venta ${venta.numero || ""}` : "Nueva factura",
        ancho: "xl",
        valores,
        textoGuardar: "Emitir factura",
        extra: `<h3 class="fac-sub">Líneas</h3><div data-lineas></div><div data-tot></div>`,
        alMontar: (api, modal) => {
          const contL = modal.overlay.querySelector("[data-lineas]");
          const contT = modal.overlay.querySelector("[data-tot]");
          const actualizar = (filas) => (contT.innerHTML = htmlTotales(calcularIva(filas.map(normLinea))));
          tabla = tablaEditable(contL, { columnas: COLUMNAS_LINEAS, filas: lineas, nuevaFila: () => ({ cantidad: 1, iva: 10 }), alCambiar: actualizar, textoAgregar: "Agregar línea" });
          actualizar(lineas);
        },
        alCambiar: async (campo, vals, api) => {
          if (campo !== "clienteId" || !vals.clienteId) return;
          clienteActual = await ctx.db.obtener(ruta("clientes"), vals.clienteId).catch(() => null);
          if (!clienteActual) return;
          const r = receptorDeCliente(clienteActual);
          api.set("tipoDoc", r.tipoDoc);
          api.set("ruc", r.ruc);
          api.set("dv", r.dv);
          api.set("razonSocial", r.razonSocial);
        },
        alGuardar: async (d) => {
          const filas = tabla.filas().map(normLinea).filter((l) => String(l.descripcion || "").trim() || l.precio);
          const receptor = { tipoDoc: d.tipoDoc, ruc: d.tipoDoc === "sinNombre" ? "" : String(d.ruc || "").replace(/-.*/, "").replace(/\D/g, ""), dv: d.tipoDoc === "ruc" ? Number(d.dv) : null, razonSocial: d.razonSocial };
          if (d.tipoDoc === "ruc" && (d.dv === "" || d.dv === null || d.dv === undefined)) throw new Error("Falta el DV del RUC.");
          const { ops, factura } = await opFacturaManual(ctx, { cliente: clienteActual?.id === d.clienteId ? clienteActual : d.clienteId ? { id: d.clienteId } : null, receptor, lineas: filas, condicion: d.condicion, vencimiento: d.vencimiento, fecha: d.fecha, observaciones: d.observaciones || "", venta });
          await guardarYMostrar(ops, factura, { accion: venta ? "factura de venta" : "factura manual", resumen: `${factura.numero} · ${factura.razonSocial} · ${fmtGs(factura.total)}` });
        },
      });
    }

    function abrirDetalle(f) {
      const anulada = f.anulado || f.estado === "anulada";
      const pa = puedeAnular(f);
      const est = f.sifen?.estado || "no_aplica";
      const ncs = datos.notas.filter((x) => x.facturaId === f.id);
      const div = document.createElement("div");
      div.innerHTML = `
        <div class="ficha-cab"><div class="ficha-titulo"><h2>Factura ${esc(f.numero)}</h2>
          <p class="tenue">${esc(fmtFecha(f.fecha))} · ${esc(f.razonSocial)} · ${f.condicion === "credito" ? `Crédito, vence ${esc(fmtFecha(f.vencimiento))}` : "Contado"} · Timbrado ${esc(f.timbrado || "")}</p>
          <div class="chips">${ins(f.sifen)}${anulada ? insignia("Anulada", "error") : ""}${f.origen?.numero ? insignia(`Origen ${f.origen.numero}`, "neutro") : ""}</div></div></div>
        ${f.sifen?.cdc ? `<p class="fac-cdc">CDC <code>${esc(f.sifen.cdc)}</code>${f.sifen.mensaje ? ` · ${esc(f.sifen.mensaje)}` : ""}</p>` : ""}
        ${anulada && f.motivoAnulacion ? `<p class="aviso">Anulada: ${esc(f.motivoAnulacion)}</p>` : ""}
        <div data-l></div>${htmlTotales(f.totales || calcularIva(f.lineas))}
        ${ncs.length ? `<h3 class="fac-sub">Notas de crédito</h3><ul>${ncs.map((x) => `<li>${esc(x.numero)} · ${esc(fmtFecha(x.fecha))} · ${esc(fmtGs(x.total))} · ${esc(x.motivo)}</li>`).join("")}</ul>` : ""}
        ${!anulada && !pa.ok ? `<p class="tenue">${icon("info")} ${esc(pa.motivo)}</p>` : ""}`;
      renderTabla(div.querySelector("[data-l]"), { buscar: false, columnas: [
        { titulo: "Cant.", campo: "cantidad", alinear: "der" }, { titulo: "Descripción", campo: "descripcion" },
        { titulo: "Precio", campo: "precio", alinear: "der", formato: (v) => esc(fmtGs(v)) }, { titulo: "IVA", campo: "iva", formato: (v) => esc(Number(v) ? `${v} %` : "Exenta") },
      ], filas: f.lineas || [] });
      const persona = { id: f.clienteId, direccion: f.direccion, telefono: f.telefono, email: f.email };
      const acciones = [{ texto: "Cerrar" }, { texto: "Imprimir", icono: "printer", onClick: () => { imprimirComprobante(ctx, f, "factura"); return false; } }];
      if (!anulada && sifenActivo && ctx.puede("facturacion.editar")) {
        if (["pendiente", "rechazado"].includes(est)) acciones.push({ texto: est === "rechazado" ? "Reenviar a SIFEN" : "Enviar a SIFEN", icono: "upload", clase: "btn-primario", onClick: () => accionSifen(() => enviar(ctx, f, "factura", persona)) });
        if (est === "enviando") acciones.push({ texto: "Consultar SIFEN", icono: "search", clase: "btn-primario", onClick: () => accionSifen(() => consultar(ctx, f, "factura")) });
        if (est === "pendiente" && f.sifen?.cdc) acciones.push({ texto: "Consultar SIFEN", icono: "search", onClick: () => accionSifen(() => consultar(ctx, f, "factura")) });
      }
      if (!anulada && ctx.puede("facturacion.crear") && disponibleParaNC(f) > 0 && ["no_aplica", "aprobado"].includes(est)) acciones.push({ texto: "Nota de crédito", icono: "undo", onClick: () => nuevaNC(f) });
      if (!anulada && pa.ok && ctx.puede("facturacion.anular")) acciones.push({ texto: "Anular", icono: "ban", clase: "btn-peligro", onClick: () => anular(f, pa) });
      abrirModal({ titulo: "Factura", ancho: "lg", contenido: div, acciones });
    }

    function nuevaNC(f) {
      abrirFormulario(ctx, FORM_NOTA_CREDITO, {
        titulo: `Nota de crédito sobre ${f.numero}`,
        valores: { motivoCodigo: 2, monto: disponibleParaNC(f) },
        textoGuardar: "Emitir nota de crédito",
        extra: `<p class="tenue">Disponible para acreditar: <strong>${esc(fmtGs(disponibleParaNC(f)))}</strong> de ${esc(fmtGs(f.total))}.</p>`,
        alGuardar: async (d) => {
          const { ops, nota } = await opNotaCredito(ctx, f, d.motivo, d.monto, { motivoCodigo: d.motivoCodigo });
          await ctx.db.escribir(ops, { modulo: "facturacion", accion: "nota de crédito", resumen: `${nota.numero} sobre ${f.numero} · ${fmtGs(nota.total)}` });
          toast(`Nota de crédito ${nota.numero} emitida.`);
          await recargar();
          const x = datos.notas.find((n) => n.id === nota.id);
          if (sifenActivo && x && x.sifen?.estado === "pendiente" && await confirmar("¿Enviar la nota de crédito a SIFEN ahora?", { titulo: "SIFEN", textoOk: "Enviar" })) await accionSifen(() => enviar(ctx, x, "notaCredito"));
        },
      });
      return true;
    }

    async function anular(f, pa) {
      const motivo = await pedirMotivo(pa.cancelarSifen ? `La factura ${f.numero} está aprobada en SIFEN: se envía el evento de cancelación y se anula. Los cobros vuelven a "Por facturar".` : `¿Anular la factura ${f.numero}? Los cobros o la venta vuelven a "Por facturar". No se borra: queda registrada como anulada.`, { titulo: "Anular factura", textoOk: "Anular", obligatorio: true });
      if (motivo === null) return false;
      try {
        if (pa.cancelarSifen) await cancelarEnSifen(ctx, f, motivo, "factura");
        await ctx.db.escribir([
          { ruta: ruta("facturas"), id: f.id, doc: { anulado: true, estado: "anulada", motivoAnulacion: motivo, anuladoEn: new Date().toISOString() } },
          ...opsAnularFactura(ctx, f),
        ], { modulo: "facturacion", accion: "anulación de factura", resumen: `${f.numero} · ${motivo}` });
        toast("Factura anulada.");
      } catch (e) {
        toast(e, "error", 7000);
      }
      await recargar();
      return true;
    }

    function libroIva() {
      const desde = `${mes}-01`;
      const filas = filasLibroIva(datos.facturas.filter((f) => String(f.fecha).startsWith(mes)), datos.notas.filter((x) => String(x.fecha).startsWith(mes)));
      if (!filas.length) return toast("No hay comprobantes en el mes.", "aviso");
      const csv = toCSV(filas, [
        { titulo: "Fecha", campo: "fecha" }, { titulo: "Tipo", campo: "tipo" }, { titulo: "Número", campo: "numero" }, { titulo: "Timbrado", campo: "timbrado" },
        { titulo: "RUC/CI", campo: "ruc" }, { titulo: "Razón social", campo: "razonSocial" }, { titulo: "Gravada 10%", campo: "gravada10" }, { titulo: "IVA 10%", campo: "iva10" },
        { titulo: "Gravada 5%", campo: "gravada5" }, { titulo: "IVA 5%", campo: "iva5" }, { titulo: "Exenta", campo: "exenta" }, { titulo: "Total", campo: "total" },
        { titulo: "Condición", campo: "condicion" }, { titulo: "CDC", campo: "cdc" },
      ]);
      descargarCSV(`libro-iva-ventas-${desde.slice(0, 7)}.csv`, csv);
    }

    cont.querySelectorAll("[data-tab]").forEach((b) => b.addEventListener("click", () => { tab = b.dataset.tab; pintar(); }));
    cont.querySelector("[data-mes]").addEventListener("change", (e) => { mes = e.target.value || hoyISO().slice(0, 7); pintar(); });
    cont.querySelector('[data-accion="nueva"]')?.addEventListener("click", () => nuevaFactura());
    cont.querySelector('[data-accion="libro"]')?.addEventListener("click", libroIva);
    try {
      await recargar();
      if (ctx.parametrosRuta?.cobroId) {
        const c = datos.cobros.find((x) => x.id === ctx.parametrosRuta.cobroId);
        if (c) facturarCobro(c);
      }
      if (ctx.parametrosRuta?.ventaId) {
        const v = datos.ventas.find((x) => x.id === ctx.parametrosRuta.ventaId);
        if (v) facturarVenta(v);
      }
    } catch (e) {
      console.error(e);
      panel.innerHTML = estadoVacio("No se pudo cargar", String(e.message || e));
    }
  },
};
