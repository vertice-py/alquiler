// Ficha de una reserva: resumen, prendas y ajustes, plan de pruebas, historial de fechas y acciones
// (confirmar, modificar, cambiar fecha, cancelar, ajustes, imprimir contrato y pagaré, WhatsApp, reemplazos).

import { FORM_AJUSTE, FORM_CAMBIO_FECHA, TIPOS_RESERVA } from "./formulario.js";
import { ESTADOS_RESERVA, ajustesPendientes, puedeCambiarFecha, calcularCancelacion, sugerirReemplazos } from "./servicio.js";
import { cargarDatos, cancelarReserva, cambiarFecha, agregarAjuste, autorizarAjuste, actualizarPruebas, rangoLinea, guardarReserva } from "./operaciones.js";
import { imprimirContrato, imprimirPagare, enlaceConfirmacion, valorReposicion } from "./imprimir.js";
import { abrirEditor } from "./editor.js";
import { abrirFormulario } from "../../nucleo/formulario.js";
import { abrirModal, insignia, icon, kpis, toast, pedirMotivo, confirmar } from "../../nucleo/ui.js";
import { esc, fmtGs, fmtFecha, hoyISO } from "../../nucleo/utils.js";
import { ESTADOS_UNIDAD } from "../../config.js";

const ESTADOS_EDITABLES = ["presupuesto", "confirmada", "en_ajuste", "lista"];

export async function abrirDetalle(ctx, reservaId, { alCambiar } = {}) {
  let datos = await cargarDatos(ctx);
  let r = datos.reservas.find((x) => x.id === reservaId);
  if (!r) return toast("No se encontró la reserva.", "error");
  const cont = document.createElement("div");
  const modal = abrirModal({ titulo: `Reserva ${r.numero || ""}`, ancho: "xl", contenido: cont, acciones: [{ texto: "Cerrar" }] });

  const recargar = async () => {
    datos = await cargarDatos(ctx);
    r = datos.reservas.find((x) => x.id === reservaId);
    pintar();
    alCambiar?.();
  };
  const ejecutar = (fn) => async (e) => {
    const b = e?.currentTarget;
    if (b) b.disabled = true;
    try {
      await fn();
    } catch (err) {
      toast(err, "error", 8000);
    } finally {
      if (b) b.disabled = false;
    }
  };
  const clienta = () => datos.clientes.find((c) => c.id === r.clienteId) || {};
  const extra = () => ({ valorReposicion: valorReposicion(r, datos.unidades, datos.modelos) });

  function acciones() {
    const b = [];
    const editable = ESTADOS_EDITABLES.includes(r.estado);
    if (r.estado === "presupuesto" && ctx.puede("reservas.crear")) b.push(["confirmar", "check", "Confirmar", "btn-primario"]);
    if (editable && (ctx.puede("reservas.editar") || ctx.puede("reservas.crear"))) b.push(["editar", "edit", "Modificar", "btn-secundario"]);
    if (editable && r.estado !== "presupuesto" && ctx.puede("reservas.editar")) b.push(["fecha", "calendar", "Cambiar fecha", "btn-secundario"]);
    if (editable && ctx.puede("reservas.editar")) b.push(["ajuste", "scissors", "Agregar ajuste", "btn-secundario"]);
    b.push(["contrato", "printer", "Contrato", "btn-secundario"]);
    b.push(["pagare", "file", "Pagaré", "btn-secundario"]);
    if (editable && ctx.puede("reservas.anular")) b.push(["cancelar", "ban", "Cancelar reserva", "btn-peligro"]);
    return b;
  }

  function pintar() {
    const c = clienta();
    const est = ESTADOS_RESERVA[r.estado] || { nombre: r.estado, tono: "neutro" };
    const t = r.totales || {};
    const pend = ajustesPendientes(r);
    const tel = c.telefono || r.telefono;
    cont.innerHTML = `
      <div class="ficha-cab">
        <div class="ficha-titulo">
          <h2>${esc(r.numero || "")} · ${esc(r.clienteNombre || "")}</h2>
          <p class="tenue">${esc(TIPOS_RESERVA.find((x) => x.value === r.tipo)?.label || r.tipo || "")} · ${esc(r.evento?.nombre || "Evento")}${r.evento?.institucion ? ` — ${esc(r.evento.institucion)}` : ""} · ${esc(fmtFecha(r.fechas?.evento))}</p>
          <div class="chips">${insignia(est.nombre, est.tono)}${r.entrega?.modo === "delivery" ? insignia("Delivery", "info") : ""}${pend.length ? insignia(`${pend.length} ajuste(s) sin autorizar`, "aviso") : ""}${r.exclusividadAutorizadaPor ? insignia("Exclusividad autorizada", "aviso") : ""}${r.codigoSeguimiento ? insignia(`Seguimiento ${r.codigoSeguimiento}`, "neutro") : ""}</div>
        </div>
        <div class="ficha-acciones">${tel && r.estado !== "presupuesto" ? `<a class="btn btn-whatsapp btn-chico" target="_blank" rel="noopener noreferrer" href="${esc(enlaceConfirmacion(ctx, r, c, extra()))}">${icon("whatsapp")}<span>Enviar confirmación</span></a>` : ""}</div>
      </div>
      ${kpis([
        { titulo: "Total", valor: esc(fmtGs(t.total || 0)), icono: "dollar", tono: "info" },
        { titulo: "Pagado", valor: esc(fmtGs(r.pagado || 0)), icono: "wallet", tono: "ok" },
        { titulo: "Saldo", valor: esc(fmtGs(r.saldo ?? t.total ?? 0)), icono: "alert", tono: r.saldo ? "aviso" : "ok" },
        { titulo: "Garantía", valor: esc(fmtGs(t.garantia || 0)), icono: "shield", tono: "neutro", detalle: "No se factura" },
      ])}
      <div class="fila-botones reserva-acciones">${acciones().map(([a, i, txt, cl]) => `<button type="button" class="btn ${cl} btn-chico" data-a="${a}">${icon(i)}<span>${esc(txt)}</span></button>`).join("")}</div>
      <div class="grid-2">
        <div class="card"><div class="card-titulo">${icon("calendar")}<span>Fechas</span></div>
          <dl class="datos-lista">
            <dt>Prueba</dt><dd>${esc(fmtFecha(r.fechas?.prueba) || "—")} ${esc(r.horaPrueba || "")}</dd>
            <dt>Retiro</dt><dd>${esc(fmtFecha(r.fechas?.retiro) || "—")}</dd>
            <dt>Evento</dt><dd>${esc(fmtFecha(r.fechas?.evento) || "—")}</dd>
            <dt>Devolución</dt><dd>${esc(fmtFecha(r.fechas?.devolucion) || "—")}</dd>
            <dt>Entrega</dt><dd>${r.entrega?.modo === "delivery" ? `Delivery · ${esc(r.entrega.direccion || "")}` : "En la tienda"}</dd>
          </dl>
          ${(r.historialFechas || []).length ? `<p class="tenue">Cambios de fecha: ${(r.historialFechas || []).map((h) => `${esc(fmtFecha(h.de?.evento))} → ${esc(fmtFecha(h.a?.evento))} (${esc(h.motivo || "")})`).join("; ")}</p>` : ""}
          ${r.cancelacion ? `<div class="alerta alerta-error">${icon("ban")}<span>Cancelada el ${esc(fmtFecha(r.cancelacion.fecha))}: ${esc(r.cancelacion.motivo || "")}. Devolver ${esc(fmtGs(r.cancelacion.devolver || 0))} · retener ${esc(fmtGs(r.cancelacion.retener || 0))} (lo gestiona Caja).</span></div>` : ""}
        </div>
        <div class="card"><div class="card-titulo">${icon("star")}<span>Pruebas</span></div><div data-pruebas></div></div>
      </div>
      <div class="card"><div class="card-titulo">${icon("hanger")}<span>Prendas, accesorios y ajustes</span></div>
        <div class="tabla-scroll"><table class="tabla"><thead><tr><th>Código</th><th>Descripción</th><th>Talle</th><th>Color</th><th>Estado prenda</th><th class="der">Precio</th><th>Ajustes</th><th></th></tr></thead><tbody>
        ${(r.lineas || []).map((l, i) => {
          const u = datos.unidades.find((x) => x.id === l.unidadId);
          const eu = u ? ESTADOS_UNIDAD[u.estado || "disponible"] : null;
          return `<tr><td><strong>${esc(l.codigo || "")}</strong>${l.grupo ? `<br><small class="tenue">${esc(l.grupo)}</small>` : ""}</td><td>${esc(l.descripcion || "")}${Number(l.cantidad) > 1 ? ` ×${esc(l.cantidad)}` : ""}</td><td>${esc(l.talle || "")}</td><td>${esc(l.color || "")}</td>
            <td>${eu ? insignia(eu.nombre, eu.tono === "peligro" ? "error" : eu.tono) : ""}</td><td class="der">${esc(fmtGs(l.precio || 0))}</td>
            <td>${(l.ajustes || []).map((a, j) => `<div class="ajuste">${esc(a.descripcion)}${a.medida ? ` (${esc(a.medida)})` : ""} ${a.reversible ? insignia("reversible", "ok") : a.aprobadoPor ? insignia("NO reversible · autorizado", "aviso") : `${insignia("NO reversible · sin autorizar", "error")}${ctx.puede("reservas.aprobar") ? ` <button type="button" class="btn btn-fantasma btn-chico" data-autorizar="${i}:${j}">Autorizar</button>` : ""}`}</div>`).join("") || '<span class="tenue">—</span>'}</td>
            <td>${u && ESTADOS_EDITABLES.includes(r.estado) && ["en_reparacion", "en_lavanderia", "en_inspeccion", "perdida", "baja"].includes(u.estado) ? `<button type="button" class="btn btn-fantasma btn-chico" data-reemplazo="${i}">${icon("undo")}<span>Reemplazos</span></button>` : ""}</td></tr>`;
        }).join("")}</tbody></table></div>
      </div>
      ${r.observaciones ? `<div class="card"><div class="card-titulo">${icon("info")}<span>Observaciones</span></div><p>${esc(r.observaciones)}</p></div>` : ""}`;

    pintarPruebas();
    cont.querySelectorAll("[data-a]").forEach((b) => b.addEventListener("click", ejecutar(() => accion(b.dataset.a))));
    cont.querySelectorAll("[data-autorizar]").forEach((b) => b.addEventListener("click", ejecutar(async () => {
      const [i, j] = b.dataset.autorizar.split(":").map(Number);
      await autorizarAjuste(ctx, r, i, j);
      toast("Ajuste autorizado.");
      await recargar();
    })));
    cont.querySelectorAll("[data-reemplazo]").forEach((b) => b.addEventListener("click", () => mostrarReemplazos(Number(b.dataset.reemplazo))));
  }

  function pintarPruebas() {
    const div = cont.querySelector("[data-pruebas]");
    const pruebas = r.pruebas || [];
    if (!pruebas.length) {
      div.innerHTML = `<p class="tenue">${r.fechas?.prueba ? `Prueba: ${esc(fmtFecha(r.fechas.prueba))} ${esc(r.horaPrueba || "")}` : "Sin pruebas agendadas."}</p>`;
      return;
    }
    const puede = ctx.puede("reservas.editar") && ESTADOS_EDITABLES.includes(r.estado);
    div.innerHTML = `<ul class="plan-pruebas">${pruebas.map((p, i) => `<li class="${p.hecha ? "hecha" : p.fecha < hoyISO() ? "vencida" : ""}"><label class="casilla"><input type="checkbox" data-p="${i}" ${p.hecha ? "checked" : ""} ${puede ? "" : "disabled"}> <strong>${esc(p.nombre || p.tipo)}</strong></label> <input type="date" data-pf="${i}" value="${esc(p.fecha || "")}" ${puede ? "" : "disabled"}></li>`).join("")}</ul>`;
    const guardarPlan = ejecutar(async () => {
      const nuevas = pruebas.map((p, i) => ({ ...p, hecha: div.querySelector(`[data-p="${i}"]`).checked, fecha: div.querySelector(`[data-pf="${i}"]`).value || p.fecha }));
      await actualizarPruebas(ctx, r, nuevas);
      toast("Plan de pruebas actualizado.");
      await recargar();
    });
    div.querySelectorAll("input").forEach((x) => x.addEventListener("change", guardarPlan));
  }

  function mostrarReemplazos(i) {
    const l = r.lineas[i];
    const u = datos.unidades.find((x) => x.id === l.unidadId);
    const rg = rangoLinea(ctx, l, u, r.fechas);
    const lista = sugerirReemplazos(datos.unidades, datos.bloqueos, u, rg.desde, rg.hasta);
    const caja = document.createElement("div");
    caja.innerHTML = lista.length
      ? `<p class="tenue">Prendas libres del ${esc(fmtFecha(rg.desde))} al ${esc(fmtFecha(rg.hasta))}, de la más parecida a la menos.</p><table class="tabla"><thead><tr><th>Código</th><th>Modelo</th><th>Talle</th><th>Color</th><th>Por qué</th><th></th></tr></thead><tbody>${lista.map((x) => `<tr><td><strong>${esc(x.unidad.codigo || "")}</strong></td><td>${esc(x.unidad.modeloNombre || "")}</td><td>${esc(x.unidad.talle || "")}</td><td>${esc(x.unidad.color || "")}</td><td>${esc(x.motivo)}</td><td>${ctx.puede("reservas.editar") ? `<button type="button" class="btn btn-primario btn-chico" data-u="${esc(x.unidad.id)}">Usar esta</button>` : ""}</td></tr>`).join("")}</tbody></table>`
      : `<p>No hay prendas libres del mismo tipo para esas fechas.</p>`;
    const m = abrirModal({ titulo: `Reemplazos para ${l.codigo}`, ancho: "lg", contenido: caja, acciones: [{ texto: "Cerrar" }] });
    caja.querySelectorAll("[data-u]").forEach((b) => b.addEventListener("click", ejecutar(async () => {
      const nu = datos.unidades.find((x) => x.id === b.dataset.u);
      const lineas = r.lineas.map((x, k) => (k === i ? { ...x, unidadId: nu.id, codigo: nu.codigo || "", talle: nu.talle || "", color: nu.color || "", modeloId: nu.modeloId || x.modeloId, reemplazaA: x.codigo, ajustes: [] } : x));
      await guardarReserva(ctx, { ...r, lineas }, { confirmar: false });
      toast(`Se reemplazó ${l.codigo} por ${nu.codigo}. Avisale a la clienta.`);
      m.cerrar();
      await recargar();
    })));
  }

  async function accion(a) {
    if (a === "editar") {
      modal.cerrar();
      return abrirEditor(ctx, { reserva: r, alTerminar: () => { alCambiar?.(); abrirDetalle(ctx, r.id, { alCambiar }); } });
    }
    if (a === "confirmar") {
      modal.cerrar();
      return abrirEditor(ctx, { reserva: r, alTerminar: () => { alCambiar?.(); abrirDetalle(ctx, r.id, { alCambiar }); } });
    }
    if (a === "contrato") return imprimirContrato(ctx, r, clienta(), extra());
    if (a === "pagare") return imprimirPagare(ctx, r, clienta(), extra());
    if (a === "fecha") {
      const no = puedeCambiarFecha(r, ctx.params.politicas, hoyISO());
      if (no && !ctx.puede("reservas.aprobar")) throw new Error(no);
      if (no && !(await confirmar(`${no}\n\n¿Autorizás el cambio igual?`, { titulo: "Excepción a la política", textoOk: "Autorizar" }))) return;
      return abrirFormulario(ctx, FORM_CAMBIO_FECHA, {
        titulo: "Cambio de fecha", ancho: "md",
        valores: { fechaEvento: r.fechas?.evento, fechaRetiro: r.fechas?.retiro, fechaDevolucion: r.fechas?.devolucion },
        alGuardar: async (d) => {
          await cambiarFecha(ctx, r.id, d);
          toast("Fechas cambiadas.");
          await recargar();
        },
      });
    }
    if (a === "ajuste") {
      return abrirFormulario(ctx, FORM_AJUSTE, {
        titulo: "Agregar ajuste", ancho: "md",
        valores: { reversible: true, _lineas: (r.lineas || []).map((l, i) => ({ value: String(i), label: `${l.codigo} · ${l.descripcion}` })).filter((_, i) => r.lineas[i].tipo === "unidad") },
        alGuardar: async (d) => {
          const aj = await agregarAjuste(ctx, r, d);
          toast(aj.reversible || aj.aprobadoPor ? "Ajuste agregado." : "Ajuste NO reversible agregado: falta la autorización de la encargada.", aj.reversible || aj.aprobadoPor ? "ok" : "aviso", 6000);
          await recargar();
        },
      });
    }
    if (a === "cancelar") {
      const calc = calcularCancelacion(r, ctx.params.politicas, hoyISO());
      const motivo = await pedirMotivo(`¿Cancelar la reserva ${r.numero}? Se liberan las prendas.\n\nPagado: ${fmtGs(r.pagado || 0)}. Según la política (faltan ${calc.diasAntes} días) corresponde devolver ${fmtGs(calc.devolver)} y retener ${fmtGs(calc.retener)}. ${calc.texto}`, { titulo: "Cancelar reserva", textoOk: "Cancelar reserva", obligatorio: true });
      if (motivo === null) return;
      await cancelarReserva(ctx, r.id, motivo);
      toast("Reserva cancelada.");
      await recargar();
    }
  }

  pintar();
  return modal;
}
