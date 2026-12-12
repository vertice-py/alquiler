// Pedidos web: lo que llega del catálogo público (pedidos de cita, pre-reservas y consultas).
// Se atienden creando una cita o una reserva precargada, o se rechazan con motivo.

import { abrirCita } from "../agenda/citas.js";
import { encabezado, renderTabla, insignia, cargando, icon, estadoVacio, toast, pedirMotivo, abrirModal } from "../../nucleo/ui.js";
import { esc, fmtFecha, fmtFechaHora } from "../../nucleo/utils.js";
import { enlaceWhatsApp, botonRespuestas, conectarRespuestas } from "../../nucleo/whatsapp.js";
import { traducirError } from "../../nucleo/auth.js";

export const TIPOS_SOLICITUD = { cita: "Pedido de cita", prereserva: "Pre-reserva", consulta: "Consulta" };
export const ESTADOS_SOLICITUD = {
  nueva: { nombre: "Nueva", tono: "acento" },
  atendida: { nombre: "Atendida", tono: "ok" },
  rechazada: { nombre: "Rechazada", tono: "neutro" },
};

export default {
  async montar(cont, ctx) {
    let filtro = "nueva";
    let todas = [];
    let tabla;
    const ruta = ctx.rutaPublica("solicitudes");
    const puede = ctx.puede("solicitudes.editar");

    cont.innerHTML = `${encabezado("Pedidos web", "Lo que las clientas piden desde el catálogo público. Atendelos lo antes posible: la fecha que piden puede ocuparse en la tienda.")}
      ${ctx.params.general?.portalActivo ? "" : `<div class="alerta alerta-aviso">${icon("info")}<span>El catálogo público está desactivado: activalo en Configuración → General para recibir pedidos.</span></div>`}
      <div class="tabs" role="tablist">${Object.entries(ESTADOS_SOLICITUD).map(([k, v]) => `<button type="button" class="tab ${k === filtro ? "activo" : ""}" data-f="${k}">${esc(v.nombre)}</button>`).join("")}<button type="button" class="tab" data-f="todas">Todas</button></div>
      <div class="card" data-cuerpo>${cargando()}</div>`;
    const cuerpo = cont.querySelector("[data-cuerpo]");

    const visibles = () => todas.filter((s) => filtro === "todas" || (s.estado || "nueva") === filtro).sort((a, b) => String(b.creada || "").localeCompare(String(a.creada || "")));
    const recargar = async () => {
      todas = await ctx.db.listar(ruta, { fresco: true });
      if (!tabla) {
        tabla = renderTabla(cuerpo, {
          vacio: "No hay pedidos con este filtro.",
          alClick: (s) => abrir(s),
          columnas: [
            { titulo: "Llegó", campo: "creada", formato: (v) => esc(fmtFechaHora(v)) },
            { titulo: "Tipo", campo: "tipo", formato: (v) => insignia(TIPOS_SOLICITUD[v] || v, v === "prereserva" ? "acento" : "info") },
            { titulo: "Nombre", campo: "nombre" },
            { titulo: "WhatsApp", campo: "telefono" },
            { titulo: "Modelo", campo: "modeloNombre", formato: (v, s) => `${esc(v || "")}${s.talle ? ` · talle ${esc(s.talle)}` : ""}` },
            { titulo: "Evento", campo: "fechaEvento", formato: (v, s) => `${esc(fmtFecha(v) || "")}${s.evento ? `<br><small class="tenue">${esc(s.evento)}</small>` : ""}` },
            { titulo: "Estado", campo: "estado", formato: (v) => insignia(ESTADOS_SOLICITUD[v || "nueva"]?.nombre || v, ESTADOS_SOLICITUD[v || "nueva"]?.tono || "neutro") },
          ],
          filas: visibles(),
        });
      } else tabla.setFilas(visibles());
    };

    const marcar = (s, doc) => ({ ruta, id: s.id, doc: { ...doc, atendidaPor: ctx.usuario.email, atendidaEn: new Date().toISOString() } });

    function abrir(s) {
      const caja = document.createElement("div");
      const nueva = (s.estado || "nueva") === "nueva";
      caja.innerHTML = `
        <dl class="datos-lista">
          <dt>Tipo</dt><dd>${esc(TIPOS_SOLICITUD[s.tipo] || s.tipo)}</dd>
          <dt>Nombre</dt><dd>${esc(s.nombre || "")}</dd>
          <dt>WhatsApp</dt><dd>${esc(s.telefono || "")}</dd>
          ${s.email ? `<dt>Correo</dt><dd>${esc(s.email)}</dd>` : ""}
          ${s.modeloNombre ? `<dt>Modelo</dt><dd>${esc(s.modeloNombre)}${s.talle ? ` · talle ${esc(s.talle)}` : ""}</dd>` : ""}
          ${s.fechaEvento ? `<dt>Fecha del evento</dt><dd>${esc(fmtFecha(s.fechaEvento))}</dd>` : ""}
          ${s.evento ? `<dt>Evento</dt><dd>${esc(s.evento)}</dd>` : ""}
          ${s.preferenciaCita ? `<dt>Prefiere</dt><dd>${esc(s.preferenciaCita)}</dd>` : ""}
          ${s.mensaje ? `<dt>Mensaje</dt><dd>${esc(s.mensaje)}</dd>` : ""}
          <dt>Llegó</dt><dd>${esc(fmtFechaHora(s.creada))}</dd>
          ${s.atendidaPor ? `<dt>Atendió</dt><dd>${esc(s.atendidaPor)} · ${esc(fmtFechaHora(s.atendidaEn))}${s.resultado ? ` · ${esc(s.resultado)}` : ""}</dd>` : ""}
          ${s.motivoRechazo ? `<dt>Motivo de rechazo</dt><dd>${esc(s.motivoRechazo)}</dd>` : ""}
        </dl>
        <div class="fila-botones">
          ${s.telefono ? `<a class="btn btn-whatsapp btn-chico" target="_blank" rel="noopener noreferrer" href="${esc(enlaceWhatsApp(s.telefono, `Hola ${s.nombre || ""}! Te escribimos de ${ctx.empresa?.nombre || ""} por tu pedido en nuestro catálogo.`))}">${icon("whatsapp")}<span>Escribirle</span></a>${botonRespuestas(s.telefono)}` : ""}
          ${nueva && puede ? `<button type="button" class="btn btn-secundario btn-chico" data-x="cita">${icon("clock")}<span>Agendar cita</span></button>` : ""}
          ${nueva && puede && ctx.puede("reservas.crear") ? `<button type="button" class="btn btn-primario btn-chico" data-x="reserva">${icon("calendar")}<span>Crear reserva</span></button>` : ""}
          ${nueva && puede ? `<button type="button" class="btn btn-peligro btn-chico" data-x="rechazar">${icon("ban")}<span>Rechazar</span></button>` : ""}
        </div>`;
      conectarRespuestas(caja, ctx, { cliente: s.nombre || "" });
      const m = abrirModal({ titulo: TIPOS_SOLICITUD[s.tipo] || "Pedido web", ancho: "md", contenido: caja, acciones: [{ texto: "Cerrar" }] });
      caja.querySelectorAll("[data-x]").forEach((b) => b.addEventListener("click", async () => {
        try {
          if (b.dataset.x === "cita") {
            m.cerrar();
            abrirCita(ctx, {
              valores: { nombre: s.nombre, telefono: s.telefono, tipo: s.tipo === "prereserva" ? "prueba" : "medicion", motivo: [s.modeloNombre, s.talle && `talle ${s.talle}`, s.evento].filter(Boolean).join(" · ").slice(0, 120), notas: [s.preferenciaCita && `Prefiere: ${s.preferenciaCita}`, s.mensaje].filter(Boolean).join("\n").slice(0, 600), origen: "web" },
              opsExtra: (idCita) => [marcar(s, { estado: "atendida", resultado: "cita", citaId: idCita })],
              meta: { modulo: "solicitudes", accion: "pedido web → cita", resumen: `${s.nombre} · ${s.telefono}` },
              alGuardar: recargar,
            });
          } else if (b.dataset.x === "reserva") {
            // El pedido se marca atendido recién cuando se guarda la reserva (mismo lote, en Reservas).
            m.cerrar();
            ctx.navegar(`reservas?solicitud=${encodeURIComponent(s.id)}`);
          } else if (b.dataset.x === "rechazar") {
            const motivo = await pedirMotivo("¿Rechazar este pedido? Avisale a la persona por WhatsApp con el motivo.", { titulo: "Rechazar pedido", textoOk: "Rechazar", obligatorio: true });
            if (motivo === null) return;
            await ctx.db.escribir([marcar(s, { estado: "rechazada", motivoRechazo: motivo })], { modulo: "solicitudes", accion: "pedido web rechazado", resumen: `${s.nombre} · ${motivo}` });
            m.cerrar();
            toast("Pedido rechazado.");
            await recargar();
          }
        } catch (e) {
          toast(e, "error", 6000);
        }
      }));
    }

    cont.querySelectorAll("[data-f]").forEach((b) => b.addEventListener("click", () => {
      filtro = b.dataset.f;
      cont.querySelectorAll("[data-f]").forEach((x) => x.classList.toggle("activo", x === b));
      tabla?.setFilas(visibles());
    }));
    try {
      await recargar();
    } catch (e) {
      console.error(e);
      cuerpo.innerHTML = estadoVacio("No se pudo cargar", traducirError(e));
    }
  },
};
