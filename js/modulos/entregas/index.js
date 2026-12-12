// Entregas y devoluciones: tablero del día (para entregar, para recibir, atrasadas, delivery en camino)
// e historial. Check-out en salida.js, check-in en devolucion.js.

import { abrirSalida, confirmarConPin } from "./salida.js";
import { abrirDevolucion, mostrarCascada } from "./devolucion.js";
import { ruta, leerUnidades } from "./datos.js";
import { encabezado, boton, cargando, insignia, icon, toast, renderTabla, kpis, estadoVacio } from "../../nucleo/ui.js";
import { esc, fmtFecha, fmtFechaHora, fmtGs, fmtNum, hoyISO } from "../../nucleo/utils.js";
import { escanearCodigo } from "../../nucleo/qr.js";
import { enlacePlantilla } from "../../nucleo/whatsapp.js";
import { imprimirHtml } from "../../nucleo/imprimir.js";
import { obtenerImagen } from "../../nucleo/imagen.js";

const PARA_ENTREGAR = ["confirmada", "en_ajuste", "lista"];

function variables(ctx, r) {
  return {
    cliente: r.clienteNombre || "", numeroReserva: r.numero || "", empresa: ctx.empresa.nombre || "",
    fechaDevolucion: fmtFecha(r.fechas?.devolucion || ""), fechaRetiro: fmtFecha(r.fechas?.retiro || ""),
    saldo: fmtNum(r.saldo || 0), atrasoPorDia: fmtNum(ctx.params.penalidades?.atrasoPorDia || 0),
  };
}

function tarjetaReserva(ctx, r, tipo, hoy) {
  const atrasada = tipo === "recibir" && r.fechas?.devolucion < hoy;
  const tel = r.telefono || "";
  const wa = tipo === "recibir" && tel ? `<a class="btn btn-whatsapp btn-chico" target="_blank" rel="noopener noreferrer" href="${esc(enlacePlantilla(ctx, atrasada ? "atraso" : "devolucion", tel, variables(ctx, r)))}" title="Recordatorio por WhatsApp">${icon("whatsapp")}</a>`
    : tipo === "entregar" && tel ? `<a class="btn btn-whatsapp btn-chico" target="_blank" rel="noopener noreferrer" href="${esc(enlacePlantilla(ctx, "retiro", tel, variables(ctx, r)))}" title="Avisar que está lista">${icon("whatsapp")}</a>` : "";
  const fecha = tipo === "entregar" ? r.fechas?.retiro : r.fechas?.devolucion;
  return `<div class="tarjeta-op ${atrasada ? "tarjeta-alerta" : ""}">
    <div class="tarjeta-op-cab"><strong>${esc(r.numero || "")}</strong>${insignia(r.entrega?.modo === "delivery" ? "Delivery" : "Tienda", r.entrega?.modo === "delivery" ? "acento" : "neutro")}${atrasada ? insignia("Atrasada", "error") : ""}</div>
    <div>${esc(r.clienteNombre || "")}</div>
    <small class="tenue">${esc((r.lineas || []).map((l) => l.codigo || l.descripcion).filter(Boolean).join(", "))}</small>
    <small class="tenue">${tipo === "entregar" ? "Retiro" : "Devolución"} ${esc(fmtFecha(fecha || ""))}${Number(r.saldo) > 0 ? ` · saldo ${esc(fmtGs(r.saldo))}` : ""}</small>
    <div class="tarjeta-op-acciones">${wa}
      ${tipo === "entregar" && ctx.puede("entregas.crear") ? `<button type="button" class="btn btn-primario btn-chico" data-salida="${esc(r.id)}">${icon("truck")}<span>Entregar</span></button>` : ""}
      ${tipo === "recibir" && ctx.puede("entregas.crear") ? `<button type="button" class="btn btn-primario btn-chico" data-devolucion="${esc(r.id)}">${icon("undo")}<span>Recibir</span></button>` : ""}
    </div>
  </div>`;
}

async function imprimirComprobante(ctx, e) {
  const firma = e.firmaId ? await obtenerImagen(ctx, ruta(ctx, "imagenesPrivadas"), e.firmaId) : "";
  const filas = (e.items || []).map((i) => `<tr><td>${esc(i.codigo || "")}</td><td>${esc(i.descripcion || "")}</td><td style="text-align:right">${esc(String(i.cantidad || 1))}</td>${e.tipo === "devolucion" ? `<td>${esc(i.estado || "")}</td><td style="text-align:right">${esc(fmtGs((i.danos || []).reduce((s, d) => s + (Number(d.monto) || 0), 0)))}</td>` : ""}</tr>`).join("");
  const cuerpo = `
    <p><strong>${e.tipo === "salida" ? "Entrega" : "Devolución"} N.º ${esc(e.numero)}</strong> · Reserva ${esc(e.reservaNumero || "")} · ${esc(fmtFechaHora(e.fecha))}</p>
    <p>Clienta: ${esc(e.clienteNombre || "")}${e.retiraNombre ? ` · Retira: ${esc(e.retiraNombre)} (C.I. ${esc(e.retiraCi || "")})` : ""}${e.modo === "delivery" ? ` · Delivery: ${esc(e.chofer?.nombre || "")} ${esc(e.chofer?.chapa || "")}` : ""}</p>
    <table><thead><tr><th>Código</th><th>Descripción</th><th style="text-align:right">Cant.</th>${e.tipo === "devolucion" ? "<th>Estado</th><th style=\"text-align:right\">Cargo</th>" : ""}</tr></thead><tbody>${filas}</tbody></table>
    ${e.tipo === "devolucion" ? `<p>Días de atraso: ${esc(String(e.atrasoDias || 0))} · Multa: ${esc(fmtGs(e.multaAtraso || 0))} · Daños: ${esc(fmtGs(e.totalDanos || 0))} · <strong>Total cargos: ${esc(fmtGs(e.totalCargos || 0))}</strong></p>` : ""}
    ${e.observaciones ? `<p>Observaciones: ${esc(e.observaciones)}</p>` : ""}
    ${firma ? `<p>Firma de quien recibe:</p><img src="${esc(firma)}" alt="Firma" style="max-width:320px;border-bottom:1px solid #999">` : `<p style="margin-top:48px">Firma: ______________________ Aclaración: ______________________</p>`}`;
  await imprimirHtml(ctx, { titulo: e.tipo === "salida" ? "Comprobante de entrega" : "Comprobante de devolución", cuerpo });
}

export default {
  async montar(cont, ctx) {
    let fecha = ctx.parametrosRuta?.fecha || hoyISO();
    cont.innerHTML = `${encabezado("Entregas y devoluciones", "Retiros y devoluciones del día con checklist por QR, fotos, firma y delivery con PIN.", `<input type="date" class="input-fecha" data-fecha value="${esc(fecha)}" title="Día que querés ver. Por defecto, hoy.">${boton("Ruta del día", { icono: "truck", accion: "ruta", titulo: "Mapa con las entregas y retiros por delivery de este día y el recorrido para el chofer en Google Maps." })}${boton("Escanear prenda", { icono: "scan", accion: "escanear", titulo: "Escaneá una prenda para abrir su entrega o devolución." })}`)}
      <div data-kpis></div>
      <div class="tablero-columnas">
        <section class="card"><h3>${icon("truck")} Para entregar</h3><div data-entregar>${cargando()}</div></section>
        <section class="card"><h3>${icon("undo")} Para recibir</h3><div data-recibir>${cargando()}</div></section>
        <section class="card"><h3>${icon("bolt")} Delivery en camino</h3><div data-camino>${cargando()}</div></section>
      </div>
      <section class="card"><h3>${icon("list")} Últimos movimientos</h3><div data-historial>${cargando()}</div></section>`;

    let paradasDelDia = [];
    const cargar = async () => {
      const [reservas, entregas] = await Promise.all([
        ctx.db.listar(ruta(ctx, "reservas"), { fresco: true }).catch(() => []),
        ctx.db.listar(ruta(ctx, "entregas"), { fresco: true }).catch(() => []),
      ]);
      const vivas = reservas.filter((r) => !r.anulado);
      const entregar = vivas.filter((r) => PARA_ENTREGAR.includes(r.estado) && r.fechas?.retiro && r.fechas.retiro <= fecha).sort((a, b) => String(a.fechas.retiro).localeCompare(b.fechas.retiro));
      const recibir = vivas.filter((r) => r.estado === "retirada" && r.fechas?.devolucion && r.fechas.devolucion <= fecha).sort((a, b) => String(a.fechas.devolucion).localeCompare(b.fechas.devolucion));
      const enCalle = vivas.filter((r) => r.estado === "retirada");
      const camino = entregas.filter((e) => !e.anulado && e.tipo === "salida" && e.estado === "en_camino");
      const atrasadas = recibir.filter((r) => r.fechas.devolucion < hoyISO());
      // Paradas del delivery para la "Ruta del día": entregas a domicilio de esta fecha y retiros de devoluciones.
      const esDel = (r) => r.entrega?.modo === "delivery";
      paradasDelDia = [
        ...entregar.filter((r) => esDel(r) && r.fechas.retiro === fecha).map((r) => ({ titulo: `Entregar ${r.numero || ""}`, detalle: r.clienteNombre || "", direccion: r.entrega?.direccion || "", lat: r.entrega?.lat, lng: r.entrega?.lng })),
        ...camino.map((e) => ({ titulo: `En camino ${e.numero || ""}`, detalle: e.clienteNombre || "", direccion: e.direccion || "", lat: e.lat, lng: e.lng })),
        ...recibir.filter((r) => esDel(r) && r.fechas.devolucion === fecha).map((r) => ({ titulo: `Retirar ${r.numero || ""}`, detalle: r.clienteNombre || "", direccion: r.entrega?.direccion || "", lat: r.entrega?.lat, lng: r.entrega?.lng })),
      ];
      cont.querySelector("[data-kpis]").innerHTML = kpis([
        { titulo: "Para entregar", valor: String(entregar.length), icono: "truck", tono: "info" },
        { titulo: "Para recibir", valor: String(recibir.length), icono: "undo", tono: "info" },
        { titulo: "Atrasadas", valor: String(atrasadas.length), icono: "clock", tono: atrasadas.length ? "error" : "ok" },
        { titulo: "En la calle", valor: String(enCalle.length), icono: "hanger", tono: "neutro" },
      ]);
      const pintar = (sel, lista, tipo, vacio) => {
        const n = cont.querySelector(sel);
        n.innerHTML = lista.length ? lista.map((r) => tarjetaReserva(ctx, r, tipo, hoyISO())).join("") : estadoVacio("Nada pendiente", vacio);
      };
      pintar("[data-entregar]", entregar, "entregar", "No hay retiros para esta fecha.");
      pintar("[data-recibir]", recibir, "recibir", "No hay devoluciones pendientes para esta fecha.");
      const porId = Object.fromEntries(reservas.map((r) => [r.id, r]));
      cont.querySelector("[data-camino]").innerHTML = camino.length
        ? camino.map((e) => `<div class="tarjeta-op"><div class="tarjeta-op-cab"><strong>${esc(e.numero)}</strong>${insignia("En camino", "acento")}</div><div>${esc(e.clienteNombre || "")}</div><small class="tenue">${esc(e.chofer?.nombre || "")} ${esc(e.chofer?.chapa || "")} · ${esc(e.direccion || "")}</small><div class="tarjeta-op-acciones"><button type="button" class="btn btn-primario btn-chico" data-pin="${esc(e.id)}">${icon("key")}<span>Confirmar con PIN</span></button></div></div>`).join("")
        : estadoVacio("Sin deliveries", "No hay entregas por delivery pendientes de confirmar.");
      cont.querySelectorAll("[data-salida]").forEach((b) => b.addEventListener("click", () => abrirSalida(ctx, b.dataset.salida, cargar)));
      cont.querySelectorAll("[data-devolucion]").forEach((b) => b.addEventListener("click", () => abrirDevolucion(ctx, b.dataset.devolucion, cargar)));
      cont.querySelectorAll("[data-pin]").forEach((b) => b.addEventListener("click", () => {
        const e = camino.find((x) => x.id === b.dataset.pin);
        confirmarConPin(ctx, e, porId[e.reservaId], cargar);
      }));
      const historial = entregas.filter((e) => !e.anulado).sort((a, b) => String(b.fecha).localeCompare(String(a.fecha))).slice(0, 200);
      renderTabla(cont.querySelector("[data-historial]"), {
        vacio: "Todavía no hay entregas ni devoluciones.",
        columnas: [
          { titulo: "Número", campo: "numero" },
          { titulo: "Fecha", campo: "fecha", formato: (v) => esc(fmtFechaHora(v)) },
          { titulo: "Tipo", campo: "tipo", formato: (v) => insignia(v === "salida" ? "Entrega" : "Devolución", v === "salida" ? "info" : "ok") },
          { titulo: "Reserva", campo: "reservaNumero" },
          { titulo: "Clienta", campo: "clienteNombre" },
          { titulo: "Modo", campo: "modo" },
          { titulo: "Cargos", campo: "totalCargos", alinear: "der", formato: (v) => (v ? esc(fmtGs(v)) : "") },
        ],
        filas: historial,
        acciones: [
          { icono: "printer", titulo: "Imprimir comprobante", onClick: (e) => imprimirComprobante(ctx, e) },
          { icono: "alert", titulo: "Ver reservas afectadas", visible: (e) => e.tipo === "devolucion" && (e.totalCargos > 0 || e.atrasoDias > 0), onClick: async (e) => {
            const ids = (e.items || []).filter((i) => i.tipo === "unidad" && (i.estado !== "ok" || e.atrasoDias > 0)).map((i) => i.unidadId);
            const us = await leerUnidades(ctx, ids);
            mostrarCascada(ctx, { id: e.reservaId }, Object.values(us).filter(Boolean));
          } },
        ],
      });
    };

    cont.querySelector("[data-fecha]").addEventListener("change", (e) => { fecha = e.target.value || hoyISO(); cargar(); });
    cont.querySelector('[data-accion="ruta"]').addEventListener("click", async () => {
      const { abrirModal } = await import("../../nucleo/ui.js");
      const { mapaParadas } = await import("../../nucleo/mapas.js");
      const div = document.createElement("div");
      abrirModal({ titulo: `Ruta del día · ${fmtFecha(fecha)}`, ancho: "lg", contenido: div });
      if (!paradasDelDia.length) { div.innerHTML = estadoVacio("Sin delivery", "No hay entregas ni retiros a domicilio para este día."); return; }
      const s = ctx.sucursal || {};
      await mapaParadas(div, ctx, paradasDelDia, { origen: s.direccion || s.direccionLat ? { direccion: s.direccion || "", lat: s.direccionLat, lng: s.direccionLng } : null });
    });
    cont.querySelector('[data-accion="escanear"]').addEventListener("click", async () => {
      const codigo = await escanearCodigo({ titulo: "Escanear prenda" });
      if (!codigo) return;
      const unidades = await ctx.db.listar(ruta(ctx, "unidades"));
      const u = unidades.find((x) => String(x.codigo || "").toUpperCase() === codigo.trim().toUpperCase());
      if (!u) return toast(`No hay ninguna prenda con el código ${codigo}.`, "error");
      const reservas = (await ctx.db.listar(ruta(ctx, "reservas"), { fresco: true })).filter((r) => !r.anulado && (r.lineas || []).some((l) => l.unidadId === u.id));
      const enCalle = reservas.find((r) => r.estado === "retirada");
      if (enCalle) return abrirDevolucion(ctx, enCalle.id, cargar);
      const proxima = reservas.filter((r) => PARA_ENTREGAR.includes(r.estado)).sort((a, b) => String(a.fechas?.retiro).localeCompare(String(b.fechas?.retiro)))[0];
      if (proxima) return abrirSalida(ctx, proxima.id, cargar);
      toast(`${u.codigo} (${u.estado}) no tiene una reserva para entregar ni para recibir.`, "info", 5000);
    });
    await cargar();
  },
};
