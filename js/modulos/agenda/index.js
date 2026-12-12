// Agenda: vista de día (por probador) y de semana, alta/modificación de citas y recordatorios de las
// próximas 48 horas por WhatsApp (enlace wa.me con la plantilla de Configuración → Plantillas).

import { abrirCita } from "./citas.js";
import { ESTADOS_CITA, TIPOS_CITA, paraRecordar, lunesDe, minutos } from "./servicio.js";
import { sumarDiasISO } from "../reservas/servicio.js";
import { encabezado, boton, insignia, cargando, icon, estadoVacio, toast, pedirMotivo, abrirModal } from "../../nucleo/ui.js";
import { esc, fmtFecha, hoyISO } from "../../nucleo/utils.js";
import { enlacePlantilla } from "../../nucleo/whatsapp.js";
import { traducirError } from "../../nucleo/auth.js";

const DIAS = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"];
const nombreTipo = (t) => TIPOS_CITA.find((x) => x.value === t)?.label || t || "";

export default {
  async montar(cont, ctx) {
    let vista = "dia";
    let fecha = ctx.parametrosRuta?.fecha || hoyISO();
    let citas = [];
    const probadores = Number(ctx.params.general?.probadores) || 1;
    const puedeEditar = ctx.puede("agenda.crear") || ctx.puede("agenda.editar");

    cont.innerHTML = `${encabezado("Agenda", "Mediciones, pruebas, retiros y devoluciones por probador. Doble clic en un hueco del día para agendar.", ctx.puede("agenda.crear") ? boton("Nueva cita", { icono: "plus", clase: "btn-primario", accion: "nueva" }) : "")}
      <div class="agenda-barra">
        <div class="tabs" role="tablist">
          <button type="button" class="tab activo" data-vista="dia">${icon("clock")}<span>Día</span></button>
          <button type="button" class="tab" data-vista="semana">${icon("calendar")}<span>Semana</span></button>
          <button type="button" class="tab" data-vista="recordatorios">${icon("whatsapp")}<span>Recordatorios 48 h</span></button>
        </div>
        <div class="agenda-nav">
          <button type="button" class="btn-icon" data-mover="-1" title="Anterior">‹</button>
          <input type="date" data-fecha aria-label="Fecha">
          <button type="button" class="btn-icon" data-mover="1" title="Siguiente">›</button>
          <button type="button" class="btn btn-fantasma btn-chico" data-hoy>Hoy</button>
        </div>
      </div>
      <div class="card" data-cuerpo>${cargando()}</div>`;
    const cuerpo = cont.querySelector("[data-cuerpo]");
    const inputFecha = cont.querySelector("[data-fecha]");

    const cargar = async () => {
      citas = (await ctx.db.listar(ctx.rutaEmpresa("citas"), { fresco: true })).filter((c) => !c.anulado);
    };
    const refrescar = async () => { await cargar(); pintar(); };
    const nueva = (valores = {}) => abrirCita(ctx, { valores: { fecha, ...valores }, alGuardar: refrescar });
    const editar = (c) => (puedeEditar ? abrirCita(ctx, { cita: c, alGuardar: refrescar }) : null);

    const tarjeta = (c) => `<div class="cita cita-${esc(c.tipo || "otro")} estado-${esc(c.estado || "pendiente")}" data-cita="${esc(c.id)}" title="${esc(`${c.hora} · ${c.clienteNombre || ""} · ${nombreTipo(c.tipo)}${c.motivo ? ` · ${c.motivo}` : ""}`)}">
        <strong>${esc(c.hora || "")}</strong> ${esc(c.clienteNombre || c.nombre || "")}
        <small>${esc(nombreTipo(c.tipo))}${c.numeroReserva ? ` · ${esc(c.numeroReserva)}` : ""}</small>
        ${insignia(ESTADOS_CITA[c.estado || "pendiente"]?.nombre || c.estado, ESTADOS_CITA[c.estado || "pendiente"]?.tono || "neutro")}
      </div>`;

    function pintarDia() {
      const delDia = citas.filter((c) => c.fecha === fecha).sort((a, b) => String(a.hora).localeCompare(String(b.hora)));
      const horas = [];
      for (let h = 8; h <= 20; h++) horas.push(`${String(h).padStart(2, "0")}:00`);
      const cols = Array.from({ length: probadores }, (_, i) => String(i + 1));
      const sinProb = delDia.filter((c) => !c.probador || Number(c.probador) > probadores);
      cuerpo.innerHTML = `<h3 class="agenda-titulo">${esc(fmtFecha(fecha))}</h3>
        <div class="agenda-dia" style="--cols:${cols.length}">
          <div class="agenda-h"></div>${cols.map((p) => `<div class="agenda-col-cab">Probador ${esc(p)}</div>`).join("")}
          ${horas.map((h) => `<div class="agenda-h">${esc(h)}</div>${cols.map((p) => {
            const aqui = delDia.filter((c) => String(c.probador) === p && minutos(c.hora) >= minutos(h) && minutos(c.hora) < minutos(h) + 60);
            return `<div class="agenda-celda" data-hueco="${esc(h)}" data-prob="${esc(p)}">${aqui.map(tarjeta).join("")}</div>`;
          }).join("")}`).join("")}
        </div>
        ${sinProb.length ? `<div class="card-titulo mt">Sin probador asignado</div><div class="agenda-lista">${sinProb.map(tarjeta).join("")}</div>` : ""}`;
      if (puedeEditar) cuerpo.querySelectorAll("[data-hueco]").forEach((c) => c.addEventListener("dblclick", (e) => { if (!e.target.closest("[data-cita]")) nueva({ hora: c.dataset.hueco, probador: c.dataset.prob }); }));
    }

    function pintarSemana() {
      const lunes = lunesDe(fecha);
      const dias = Array.from({ length: 7 }, (_, i) => sumarDiasISO(lunes, i));
      cuerpo.innerHTML = `<div class="agenda-semana">${dias.map((d, i) => {
        const delDia = citas.filter((c) => c.fecha === d).sort((a, b) => String(a.hora).localeCompare(String(b.hora)));
        return `<div class="agenda-semana-dia ${d === hoyISO() ? "hoy" : ""}" data-dia="${esc(d)}"><div class="agenda-semana-cab"><strong>${DIAS[i]}</strong> ${esc(d.slice(8))}/${esc(d.slice(5, 7))} <small>${delDia.length || ""}</small></div>${delDia.map(tarjeta).join("") || '<p class="tenue">—</p>'}</div>`;
      }).join("")}</div>`;
      if (puedeEditar) cuerpo.querySelectorAll("[data-dia]").forEach((c) => c.addEventListener("dblclick", (e) => { if (!e.target.closest("[data-cita]")) nueva({ fecha: c.dataset.dia }); }));
    }

    function pintarRecordatorios() {
      const lista = paraRecordar(citas, new Date(), 48);
      cuerpo.innerHTML = lista.length
        ? `<p class="tenue">Citas de las próximas 48 horas sin recordatorio. Tocá WhatsApp: se abre el mensaje listo para enviar; después marcá «Enviado».</p>
          <table class="tabla"><thead><tr><th>Fecha</th><th>Hora</th><th>Clienta</th><th>Tipo</th><th>WhatsApp</th><th></th></tr></thead><tbody>
          ${lista.map((c) => `<tr><td>${esc(fmtFecha(c.fecha))}</td><td>${esc(c.hora || "")}</td><td>${esc(c.clienteNombre || c.nombre || "")}</td><td>${esc(nombreTipo(c.tipo))}</td>
            <td>${c.telefono ? `<a class="btn btn-whatsapp btn-chico" target="_blank" rel="noopener noreferrer" href="${esc(enlacePlantilla(ctx, "recordatorioPrueba", c.telefono, { cliente: c.clienteNombre || c.nombre || "", fechaPrueba: fmtFecha(c.fecha), horaPrueba: c.hora || "" }))}">${icon("whatsapp")}<span>WhatsApp</span></a>` : '<span class="tenue">sin teléfono</span>'}</td>
            <td>${puedeEditar ? `<button type="button" class="btn btn-secundario btn-chico" data-enviado="${esc(c.id)}">${icon("check")}<span>Enviado</span></button>` : ""}</td></tr>`).join("")}</tbody></table>`
        : estadoVacio("Nada pendiente", "No hay citas en las próximas 48 horas sin recordatorio.");
      cuerpo.querySelectorAll("[data-enviado]").forEach((b) => b.addEventListener("click", async () => {
        b.disabled = true;
        try {
          await ctx.db.guardar(ctx.rutaEmpresa("citas"), { recordatorioEnviado: true, recordatorioEn: new Date().toISOString() }, b.dataset.enviado, { modulo: "agenda", accion: "recordatorio enviado", resumen: b.closest("tr").textContent.trim().slice(0, 80) });
          await refrescar();
        } catch (e) {
          toast(e, "error");
          b.disabled = false;
        }
      }));
    }

    function pintar() {
      inputFecha.value = fecha;
      if (vista === "dia") pintarDia();
      else if (vista === "semana") pintarSemana();
      else pintarRecordatorios();
      cuerpo.querySelectorAll("[data-cita]").forEach((t) => t.addEventListener("click", () => {
        const c = citas.find((x) => x.id === t.dataset.cita);
        if (c) acciones(c);
      }));
    }

    // Acciones rápidas sobre una cita: modificar, marcar hecha / no vino, cancelar, ir a la reserva.
    function acciones(c) {
      if (!puedeEditar) return;
      {
        const caja = document.createElement("div");
        caja.innerHTML = `<p><strong>${esc(c.hora || "")} · ${esc(c.clienteNombre || c.nombre || "")}</strong><br>${esc(nombreTipo(c.tipo))}${c.motivo ? ` · ${esc(c.motivo)}` : ""}${c.probador ? ` · probador ${esc(c.probador)}` : ""}</p>
          <div class="fila-botones">
            <button type="button" class="btn btn-secundario btn-chico" data-x="editar">${icon("edit")}<span>Modificar</span></button>
            <button type="button" class="btn btn-secundario btn-chico" data-x="hecha">${icon("check")}<span>Hecha</span></button>
            <button type="button" class="btn btn-secundario btn-chico" data-x="ausente">${icon("alert")}<span>No vino</span></button>
            ${c.reservaId ? `<button type="button" class="btn btn-fantasma btn-chico" data-x="reserva">${icon("calendar")}<span>Ver reserva</span></button>` : ""}
            <button type="button" class="btn btn-peligro btn-chico" data-x="cancelar">${icon("ban")}<span>Cancelar cita</span></button>
          </div>`;
        const m = abrirModal({ titulo: "Cita", ancho: "sm", contenido: caja, acciones: [{ texto: "Cerrar" }] });
        caja.querySelectorAll("[data-x]").forEach((b) => b.addEventListener("click", async () => {
          try {
            const x = b.dataset.x;
            if (x === "editar") { m.cerrar(); return editar(c); }
            if (x === "reserva") { m.cerrar(); return ctx.navegar(`reservas?id=${c.reservaId}`); }
            let estado = x;
            let motivo = "";
            if (x === "cancelar") {
              motivo = await pedirMotivo("¿Cancelar la cita?", { titulo: "Cancelar cita", textoOk: "Cancelar cita" });
              if (motivo === null) return;
              estado = "cancelada";
            }
            await ctx.db.guardar(ctx.rutaEmpresa("citas"), { estado, ...(motivo ? { motivoCancelacion: motivo } : {}) }, c.id, { modulo: "agenda", accion: `cita ${estado}`, resumen: `${c.fecha} ${c.hora} · ${c.clienteNombre || ""}` });
            m.cerrar();
            await refrescar();
          } catch (e) {
            toast(e, "error");
          }
        }));
      }
    }

    cont.querySelectorAll("[data-vista]").forEach((b) => b.addEventListener("click", () => {
      vista = b.dataset.vista;
      cont.querySelectorAll("[data-vista]").forEach((x) => x.classList.toggle("activo", x === b));
      pintar();
    }));
    cont.querySelectorAll("[data-mover]").forEach((b) => b.addEventListener("click", () => { fecha = sumarDiasISO(fecha, Number(b.dataset.mover) * (vista === "semana" ? 7 : 1)); pintar(); }));
    cont.querySelector("[data-hoy]").addEventListener("click", () => { fecha = hoyISO(); pintar(); });
    inputFecha.addEventListener("change", () => { if (inputFecha.value) { fecha = inputFecha.value; pintar(); } });
    cont.querySelector('[data-accion="nueva"]')?.addEventListener("click", () => nueva());

    try {
      await refrescar();
    } catch (e) {
      console.error(e);
      cuerpo.innerHTML = estadoVacio("No se pudo cargar", traducirError(e));
    }
  },
};
