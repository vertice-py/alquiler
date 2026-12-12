// Clientas y clientes: lista + ficha completa (datos, medidas, historial).
// MÓDULO DE REFERENCIA: los demás módulos siguen esta misma estructura
//   index.js (pantalla) · formulario.js (campos con ayuda) · servicio.js (reglas puras) · otros (pantallas secundarias)

import { FORM_CLIENTE } from "./formulario.js";
import { panelMedidas } from "./medidas.js";
import { calcularScore, nivelScore, nombreCompleto, duplicado, HISTORIAL_VACIO } from "./servicio.js";
import { vistaLista } from "../../nucleo/lista.js";
import { renderFormulario } from "../../nucleo/formulario.js";
import { abrirModal, insignia, icon, toast, kpis, renderTabla, cargando } from "../../nucleo/ui.js";
import { esc, fmtFecha, fmtGs } from "../../nucleo/utils.js";
import { enlaceWhatsApp, botonRespuestas, conectarRespuestas } from "../../nucleo/whatsapp.js";

function resumen(c) {
  return `${nombreCompleto(c)} · ${c.documento || ""}`;
}

async function antesDeGuardar(ctx, datos, fila, todas) {
  const otro = duplicado(todas, datos, fila?.id);
  if (otro) throw new Error(`Ya existe una ficha con el documento ${datos.documento}: ${nombreCompleto(otro)}.`);
  const historial = { ...HISTORIAL_VACIO, ...(fila?.historial || {}) };
  if (datos.listaNegra && !ctx.puede("clientes.aprobar")) {
    if (!fila?.listaNegra) throw new Error("Poner o sacar de la lista negra requiere el permiso Autorizar en Clientas.");
  }
  if (!datos.listaNegra && fila?.listaNegra && !ctx.puede("clientes.aprobar")) throw new Error("Sacar de la lista negra requiere el permiso Autorizar en Clientas.");
  if (!datos.listaNegra) datos.motivoListaNegra = "";
  return { ...datos, historial, score: calcularScore(historial, datos), nombreBusqueda: `${nombreCompleto(datos)} ${datos.documento}`.toLowerCase() };
}

function abrirFicha(ctx, cliente, api) {
  const nivel = nivelScore(cliente.score ?? calcularScore(cliente.historial, cliente));
  const h = { ...HISTORIAL_VACIO, ...(cliente.historial || {}) };
  const cont = document.createElement("div");
  cont.innerHTML = `
    <div class="ficha-cab">
      <div class="avatar grande">${esc(nombreCompleto(cliente).split(/\s+/).map((p) => p[0]).slice(0, 2).join("").toUpperCase())}</div>
      <div class="ficha-titulo">
        <h2>${esc(nombreCompleto(cliente))}</h2>
        <p class="tenue">${esc(cliente.tipoDocumento === "ruc" ? "RUC" : "CI")} ${esc(cliente.documento || "")} · ${esc(cliente.telefono || "sin teléfono")}</p>
        <div class="chips">${insignia(`Score ${cliente.score ?? "—"} · ${nivel.nombre}`, nivel.tono)}${cliente.listaNegra ? insignia("Lista negra", "error") : ""}${!cliente.ciFrenteId || !cliente.ciDorsoId ? insignia("Falta foto de CI", "aviso") : insignia("CI cargada", "ok")}${cliente.anulado ? insignia("Anulada", "error") : ""}</div>
      </div>
      <div class="ficha-acciones">${cliente.telefono ? `<a class="btn btn-whatsapp btn-chico" target="_blank" rel="noopener noreferrer" href="${esc(enlaceWhatsApp(cliente.telefono, `Hola ${cliente.nombre || ""}!`))}">${icon("whatsapp")}<span>WhatsApp</span></a>${botonRespuestas(cliente.telefono)}` : ""}</div>
    </div>
    ${kpis([
      { titulo: "Alquileres", valor: String(h.alquileres), icono: "hanger", tono: "info" },
      { titulo: "Compras", valor: String(h.compras), icono: "cart", tono: "ok" },
      { titulo: "Atrasos", valor: `${h.atrasos} <small>${h.diasAtraso} días</small>`, icono: "clock", tono: h.atrasos ? "aviso" : "ok" },
      { titulo: "Daños cobrados", valor: String(h.danos), icono: "alert", tono: h.danos ? "error" : "ok" },
      { titulo: "Total facturado", valor: fmtGs(h.montoTotal || 0), icono: "dollar", tono: "ok" },
    ])}
    <div class="tabs" role="tablist">
      <button type="button" class="tab activo" data-tab="datos">${icon("user")}<span>Datos</span></button>
      <button type="button" class="tab" data-tab="medidas">${icon("ruler")}<span>Medidas</span></button>
      <button type="button" class="tab" data-tab="historial">${icon("list")}<span>Historial</span></button>
    </div>
    <div data-panel class="ficha-panel"></div>`;
  conectarRespuestas(cont, ctx, { cliente: cliente.nombre || "" });
  const puedeEditar = ctx.puede("clientes.editar") && !cliente.anulado;
  const modal = abrirModal({ titulo: "Ficha de clienta", ancho: "xl", contenido: cont, acciones: [{ texto: "Cerrar" }] });
  const panel = cont.querySelector("[data-panel]");
  const tabs = {
    datos() {
      panel.innerHTML = `<p class="pista-ayuda">${icon("info")}<span>Doble clic (o F1) sobre un campo para ver qué cargar.</span></p><div data-f></div>${puedeEditar ? `<div class="config-pie"><button type="button" class="btn btn-primario" data-guardar>${icon("check")}<span>Guardar cambios</span></button></div>` : ""}`;
      const f = renderFormulario(panel.querySelector("[data-f]"), FORM_CLIENTE, ctx, cliente, { soloLectura: !puedeEditar });
      panel.querySelector("[data-guardar]")?.addEventListener("click", async (e) => {
        const b = e.currentTarget;
        b.disabled = true;
        try {
          const final = await antesDeGuardar(ctx, f.leer(), cliente, api.filas());
          await ctx.db.guardar(`empresas/${ctx.empresa.id}/clientes`, final, cliente.id, { modulo: "clientes", accion: "modificación de clienta", resumen: resumen(final) });
          Object.assign(cliente, final);
          toast("Ficha guardada.");
          await api.recargar();
        } catch (err) {
          toast(err, "error", 6000);
        } finally {
          b.disabled = false;
        }
      });
    },
    medidas() {
      panel.innerHTML = cargando();
      panelMedidas(panel, ctx, cliente);
    },
    async historial() {
      panel.innerHTML = cargando();
      // Las reservas, ventas y cobros los cargan sus módulos; acá sólo se listan los de esta persona.
      const leer = (col) => ctx.db.listar(`empresas/${ctx.empresa.id}/${col}`, { donde: [["clienteId", "==", cliente.id]] }).catch(() => []);
      const [reservas, ventas] = await Promise.all([leer("reservas"), leer("ventas")]);
      const filas = [
        ...reservas.map((r) => ({ fecha: r.fechaEvento || r.fecha, tipo: "Reserva", numero: r.numero, detalle: r.evento?.nombre || r.descripcion || "", total: r.total, estado: r.estado })),
        ...ventas.map((v) => ({ fecha: v.fecha, tipo: "Venta", numero: v.numero, detalle: v.descripcion || "", total: v.total, estado: v.anulado ? "anulada" : v.estado || "" })),
      ].sort((a, b) => String(b.fecha).localeCompare(String(a.fecha)));
      panel.innerHTML = "<div data-t></div>";
      renderTabla(panel.querySelector("[data-t]"), {
        buscar: false,
        vacio: "Sin movimientos todavía.",
        columnas: [
          { titulo: "Fecha", campo: "fecha", formato: (v) => esc(fmtFecha(v)) },
          { titulo: "Tipo", campo: "tipo" },
          { titulo: "Número", campo: "numero" },
          { titulo: "Detalle", campo: "detalle" },
          { titulo: "Total", campo: "total", alinear: "der", formato: (v) => esc(fmtGs(v || 0)) },
          { titulo: "Estado", campo: "estado", formato: (v) => insignia(v || "—", "neutro") },
        ],
        filas,
      });
    },
  };
  cont.querySelectorAll("[data-tab]").forEach((b) =>
    b.addEventListener("click", () => {
      cont.querySelectorAll("[data-tab]").forEach((x) => x.classList.toggle("activo", x === b));
      tabs[b.dataset.tab]();
    })
  );
  tabs.datos();
  return modal;
}

export default {
  montar(cont, ctx) {
    const api = vistaLista(cont, ctx, {
      titulo: "Clientas y clientes",
      subtitulo: "Fichas con documento, WhatsApp, medidas, historial y score. Tocá una fila para abrir la ficha completa.",
      modulo: "clientes",
      coleccion: "clientes",
      formulario: FORM_CLIENTE,
      tituloRegistro: "clienta",
      femenino: true,
      anchoModal: "xl",
      resumen,
      valoresNuevo: () => ({ tipoDocumento: "ci", genero: "dama" }),
      ordenar: (a, b) => nombreCompleto(a).localeCompare(nombreCompleto(b), "es"),
      antesDeGuardar: (d, fila, todas) => antesDeGuardar(ctx, d, fila, todas),
      alAbrir: (fila, api) => abrirFicha(ctx, fila, api),
      columnas: [
        { titulo: "Nombre", campo: "nombre", valor: (c) => nombreCompleto(c), formato: (v, c) => `<strong>${esc(v)}</strong>${c.listaNegra ? ` ${insignia("Lista negra", "error")}` : ""}` },
        { titulo: "Documento", campo: "documento" },
        { titulo: "WhatsApp", campo: "telefono" },
        { titulo: "Ciudad", campo: "ciudad" },
        { titulo: "Alquileres", campo: "historial", alinear: "der", valor: (c) => c.historial?.alquileres || 0 },
        { titulo: "Score", campo: "score", alinear: "der", valor: (c) => c.score ?? calcularScore(c.historial, c), formato: (v) => insignia(String(v), nivelScore(v).tono) },
        { titulo: "CI", campo: "ciFrenteId", ordenable: false, formato: (v, c) => (c.ciFrenteId && c.ciDorsoId ? insignia("Sí", "ok") : insignia("Falta", "aviso")) },
      ],
    });
    return api;
  },
};
