// Taller y lavandería: tablero por urgencia (la fecha límite sale de la próxima reserva de la prenda),
// órdenes de trabajo, tintorería externa y cierre con costo que suma al ROI de la prenda.

import { FORM_ORDEN_TALLER, FORM_TERMINAR_ORDEN } from "./formulario.js";
import { TIPOS_ORDEN, ESTADOS_ORDEN, urgencia, noLlega, fechaLimite, estadoDuranteOrden, estadoAlTerminar } from "./servicio.js";
import { ruta, opsCambioEstado, bloqueosDeUnidad } from "../entregas/datos.js";
import { abrirFormulario } from "../../nucleo/formulario.js";
import { encabezado, boton, cargando, insignia, icon, toast, renderTabla, kpis, pedirMotivo, estadoVacio } from "../../nucleo/ui.js";
import { esc, fmtFecha, fmtGs, hoyISO } from "../../nucleo/utils.js";
import { siguienteNumero } from "../../nucleo/numeracion.js";
import { imprimirHtml } from "../../nucleo/imprimir.js";

const COLUMNAS = [
  { clave: "vencida", titulo: "Vencidas" },
  { clave: "hoy", titulo: "Para hoy" },
  { clave: "manana", titulo: "Para mañana" },
  { clave: "semana", titulo: "Esta semana" },
  { clave: "despues", titulo: "Más adelante" },
];
const tipoNombre = (t) => TIPOS_ORDEN.find((x) => x.value === t)?.label || t;
const abierta = (o) => !o.anulado && ["pendiente", "en_proceso"].includes(o.estado);

async function leerUnidad(ctx, id) {
  const u = await ctx.db.obtener(ruta(ctx, "unidades"), id).catch(() => null);
  return u ? { ...u, id } : null;
}

/** Próximo retiro de la prenda (para decidir si queda lista para retiro al terminar). */
async function proximoRetiro(ctx, unidadId, hoy) {
  const bloqueos = (await bloqueosDeUnidad(ctx, unidadId)).filter((b) => !b.anulado && b.activo !== false && String(b.hasta) >= hoy).sort((a, b) => String(a.desde).localeCompare(String(b.desde)));
  for (const bl of bloqueos) {
    const r = await ctx.db.obtener(ruta(ctx, "reservas"), bl.reservaId).catch(() => null);
    // Sólo cuentan reservas que todavía no retiraron (las devueltas o cerradas ya no esperan la prenda).
    if (r && !r.anulado && !["cancelada", "retirada", "devuelta", "cerrada"].includes(r.estado)) return r.fechas?.retiro || bl.desde;
  }
  return "";
}

async function guardarOrden(ctx, datos, orden) {
  const hoy = hoyISO();
  const u = await leerUnidad(ctx, datos.unidadId);
  if (!u) throw new Error("Elegí una prenda de la lista.");
  if (datos.tipo === "ajuste" && datos.reversible === false && ctx.params.politicas?.ajusteNoReversibleRequiereAprobacion !== false && !ctx.puede("reservas.aprobar")) {
    throw new Error("Un ajuste no reversible necesita la autorización de una encargada (permiso Autorizar en Reservas).");
  }
  let limite = datos.fechaLimite;
  let proximaReservaId = orden?.proximaReservaId || "";
  if (!limite) {
    const l = fechaLimite((await bloqueosDeUnidad(ctx, u.id)).filter((b) => !b.anulado), { hoy, excluirReserva: datos.tipo === "ajuste" ? "" : orden?.reservaId || "" });
    limite = l.fecha;
    proximaReservaId = l.reservaId;
  }
  const doc = { ...datos, codigo: u.codigo || "", modeloNombre: u.modeloNombre || "", fechaLimite: limite, proximaReservaId, costo: Number(datos.costo) || 0, sucursalId: orden?.sucursalId || ctx.sucursal?.id || "" };
  if (doc.tipo === "ajuste" && doc.reversible === false) doc.aprobadoPor = ctx.usuario.email;
  if (orden) {
    await ctx.db.guardar(ruta(ctx, "ordenesTaller"), doc, orden.id, { modulo: "taller", accion: "modificación de orden de taller", resumen: `${orden.numero} · ${u.codigo}` });
    return;
  }
  const { numero } = await siguienteNumero(ctx, "ordenTaller");
  await ctx.db.guardar(ruta(ctx, "ordenesTaller"), { ...doc, numero, estado: "pendiente" }, null, { modulo: "taller", accion: "alta de orden de taller", resumen: `${numero} · ${u.codigo} · ${tipoNombre(doc.tipo)}` });
  toast(`Orden ${numero} creada (límite ${fmtFecha(limite)}).`);
}

async function iniciar(ctx, o) {
  const u = await leerUnidad(ctx, o.unidadId);
  const ops = [{ ruta: ruta(ctx, "ordenesTaller"), id: o.id, doc: { estado: "en_proceso", iniciadaEn: new Date().toISOString(), iniciadaPor: ctx.usuario.email } }];
  const destino = estadoDuranteOrden(o.tipo);
  if (u && u.estado !== destino) ops.push(...opsCambioEstado(ctx, u, destino, `Orden ${o.numero}: ${tipoNombre(o.tipo)}`, { tipo: "ordenTaller", numero: o.numero }));
  await ctx.db.escribir(ops, { modulo: "taller", accion: "inicio de orden de taller", resumen: `${o.numero} · ${o.codigo}` });
  toast(`${o.numero} en proceso.`);
}

function terminar(ctx, o, todas, alTerminar) {
  abrirFormulario(ctx, FORM_TERMINAR_ORDEN, {
    titulo: `Terminar ${o.numero} · ${o.codigo}`,
    ancho: "md",
    valores: { costo: o.costo || 0, resultado: "ok" },
    textoGuardar: "Terminar",
    alGuardar: async (v) => {
      const hoy = hoyISO();
      const costo = Number(v.costo) || 0;
      const u = await leerUnidad(ctx, o.unidadId);
      const ops = [{ ruta: ruta(ctx, "ordenesTaller"), id: o.id, doc: { estado: "terminada", costo, terminadaEn: new Date().toISOString(), terminadaPor: ctx.usuario.email, notas: v.notas || "", resultado: v.resultado } }];
      if (u) {
        const otrasAbiertas = todas.filter((x) => x.id !== o.id && x.unidadId === o.unidadId && abierta(x));
        const extra = { costosAcum: (Number(u.costosAcum) || 0) + costo };
        const ref = { tipo: "ordenTaller", numero: o.numero };
        if (v.resultado !== "ok") ops.push(...opsCambioEstado(ctx, u, v.resultado, `Orden ${o.numero}: ${v.notas || "sin arreglo"}`, ref, extra));
        else if (!otrasAbiertas.length) {
          const destino = estadoAlTerminar(await proximoRetiro(ctx, u.id, hoy), hoy);
          ops.push(...opsCambioEstado(ctx, u, destino, `Orden ${o.numero} terminada`, ref, extra));
        } else {
          ops.push({ ruta: ruta(ctx, "unidades"), id: u.id, doc: extra });
        }
      }
      await ctx.db.escribir(ops, { modulo: "taller", accion: "fin de orden de taller", resumen: `${o.numero} · ${o.codigo} · ${fmtGs(costo)}` });
      toast(`${o.numero} terminada.`);
      alTerminar();
    },
  });
}

async function imprimirOrden(ctx, o) {
  await imprimirHtml(ctx, {
    titulo: `Orden de taller ${o.numero}`,
    cuerpo: `<table><tbody>
      <tr><th>Prenda</th><td>${esc(o.codigo || "")} ${esc(o.modeloNombre || "")}</td></tr>
      <tr><th>Trabajo</th><td>${esc(tipoNombre(o.tipo))}${o.tipo === "ajuste" ? (o.reversible === false ? " (NO reversible)" : " (reversible)") : ""}</td></tr>
      <tr><th>Detalle</th><td>${esc(o.descripcion || "")}</td></tr>
      <tr><th>Fecha límite</th><td><strong>${esc(fmtFecha(o.fechaLimite || ""))}</strong></td></tr>
      <tr><th>Asignada a</th><td>${esc(o.asignadoA || o.proveedor || "")}</td></tr>
      ${o.reservaNumero ? `<tr><th>Reserva de origen</th><td>${esc(o.reservaNumero)}</td></tr>` : ""}
      ${o.observaciones ? `<tr><th>Observaciones</th><td>${esc(o.observaciones)}</td></tr>` : ""}
    </tbody></table><p style="margin-top:40px">Recibido por: ______________________ Fecha: __________</p>`,
  });
}

export default {
  async montar(cont, ctx) {
    let vista = "tablero";
    cont.innerHTML = `${encabezado("Taller y lavandería", "Órdenes ordenadas por urgencia según la próxima reserva de cada prenda.", `
      <div class="segmentado" role="tablist"><button type="button" class="activo" data-vista="tablero">Tablero</button><button type="button" data-vista="lista">Lista</button></div>
      ${ctx.puede("taller.crear") ? boton("Nueva orden", { icono: "plus", clase: "btn-primario", accion: "nueva" }) : ""}`)}
      <div data-kpis></div><div data-cuerpo>${cargando()}</div>`;

    let ordenes = [];
    const cargar = async () => {
      ordenes = await ctx.db.listar(ruta(ctx, "ordenesTaller"), { fresco: true }).catch(() => []);
      const hoy = hoyISO();
      const abiertas = ordenes.filter(abierta);
      const alertas = abiertas.filter((o) => noLlega(o, hoy));
      const costoMes = ordenes.filter((o) => o.estado === "terminada" && String(o.terminadaEn || "").slice(0, 7) === hoy.slice(0, 7)).reduce((s, o) => s + (Number(o.costo) || 0), 0);
      cont.querySelector("[data-kpis]").innerHTML = kpis([
        { titulo: "Abiertas", valor: String(abiertas.length), icono: "scissors", tono: "info" },
        { titulo: "Vencidas", valor: String(abiertas.filter((o) => urgencia(o, hoy).clave === "vencida").length), icono: "clock", tono: "error" },
        { titulo: "No llegan a tiempo", valor: String(alertas.length), icono: "alert", tono: alertas.length ? "error" : "ok" },
        { titulo: "Costo del mes", valor: fmtGs(costoMes), icono: "dollar", tono: "neutro" },
      ]);
      const cuerpo = cont.querySelector("[data-cuerpo]");
      if (vista === "tablero") {
        cuerpo.innerHTML = `${alertas.length ? `<div class="aviso-caja aviso-error">${icon("alert")}<span>${alertas.length} orden(es) no llegan a la fecha límite: ${alertas.map((o) => esc(`${o.numero} (${o.codigo})`)).join(", ")}. Priorizalas o buscá un reemplazo para la reserva.</span></div>` : ""}
          <div class="kanban">${COLUMNAS.map((col) => {
            const lista = abiertas.filter((o) => urgencia(o, hoy).clave === col.clave || (col.clave === "despues" && urgencia(o, hoy).clave === "sin")).sort((a, b) => String(a.fechaLimite).localeCompare(String(b.fechaLimite)));
            return `<section class="kanban-col kanban-${col.clave}"><h4>${esc(col.titulo)} <span class="tenue">${lista.length}</span></h4>${lista.map((o) => `
              <div class="tarjeta-op ${noLlega(o, hoy) ? "tarjeta-alerta" : ""}">
                <div class="tarjeta-op-cab"><strong>${esc(o.numero)}</strong>${insignia(ESTADOS_ORDEN[o.estado]?.nombre || o.estado, ESTADOS_ORDEN[o.estado]?.tono)}${noLlega(o, hoy) ? insignia("No llega", "error") : ""}</div>
                <div><code>${esc(o.codigo || "")}</code> ${esc(o.modeloNombre || "")}</div>
                <small>${esc(tipoNombre(o.tipo))}${o.proveedor ? ` · ${esc(o.proveedor)}` : ""}</small>
                <small class="tenue">${esc(o.descripcion || "")}</small>
                <small>${icon("clock")} ${esc(urgencia(o, hoy).nombre)} · límite ${esc(fmtFecha(o.fechaLimite || ""))}</small>
                <div class="tarjeta-op-acciones">
                  <button type="button" class="btn-icon" data-imprimir="${esc(o.id)}" title="Imprimir orden">${icon("printer")}</button>
                  ${ctx.puede("taller.editar") ? `<button type="button" class="btn-icon" data-editar="${esc(o.id)}" title="Modificar">${icon("edit")}</button>` : ""}
                  ${ctx.puede("taller.editar") && o.estado === "pendiente" ? `<button type="button" class="btn btn-secundario btn-chico" data-iniciar="${esc(o.id)}">Iniciar</button>` : ""}
                  ${ctx.puede("taller.editar") ? `<button type="button" class="btn btn-primario btn-chico" data-terminar="${esc(o.id)}">${icon("check")}<span>Terminar</span></button>` : ""}
                </div>
              </div>`).join("") || `<p class="tenue kanban-vacio">—</p>`}</section>`;
          }).join("")}</div>`;
      } else {
        cuerpo.innerHTML = `<div class="card" data-tabla></div>`;
        renderTabla(cuerpo.querySelector("[data-tabla]"), {
          columnas: [
            { titulo: "Número", campo: "numero" },
            { titulo: "Prenda", campo: "codigo" },
            { titulo: "Trabajo", campo: "tipo", valor: (o) => tipoNombre(o.tipo) },
            { titulo: "Límite", campo: "fechaLimite", formato: (v) => esc(fmtFecha(v || "")) },
            { titulo: "Estado", campo: "estado", formato: (v, o) => (o.anulado ? insignia("Anulada", "error") : insignia(ESTADOS_ORDEN[v]?.nombre || v, ESTADOS_ORDEN[v]?.tono)) },
            { titulo: "Asignada", campo: "asignadoA", valor: (o) => o.asignadoA || o.proveedor || "" },
            { titulo: "Costo", campo: "costo", alinear: "der", formato: (v) => esc(fmtGs(v || 0)), total: true },
          ],
          filas: ordenes.sort((a, b) => String(b.numero).localeCompare(String(a.numero))),
          totales: true,
          acciones: [
            { icono: "printer", titulo: "Imprimir", onClick: (o) => imprimirOrden(ctx, o) },
            ...(ctx.puede("taller.anular") ? [{ icono: "ban", titulo: "Anular", peligro: true, visible: (o) => abierta(o), onClick: async (o) => {
              const motivo = await pedirMotivo(`¿Anular la orden ${o.numero}?`, { titulo: "Anular orden", textoOk: "Anular", obligatorio: true });
              if (motivo === null) return;
              await ctx.db.escribir([{ ruta: ruta(ctx, "ordenesTaller"), id: o.id, doc: { anulado: true, estado: "cancelada", motivoAnulacion: motivo, anuladoPor: ctx.usuario.email, anuladoEn: new Date().toISOString() } }], { modulo: "taller", accion: "anulación de orden de taller", resumen: `${o.numero} · ${motivo}` });
              cargar();
            } }] : []),
          ],
        });
      }
      const buscar = (id) => ordenes.find((x) => x.id === id);
      cuerpo.querySelectorAll("[data-iniciar]").forEach((b) => b.addEventListener("click", async () => { try { await iniciar(ctx, buscar(b.dataset.iniciar)); cargar(); } catch (e) { toast(e, "error", 6000); } }));
      cuerpo.querySelectorAll("[data-terminar]").forEach((b) => b.addEventListener("click", () => terminar(ctx, buscar(b.dataset.terminar), ordenes, cargar)));
      cuerpo.querySelectorAll("[data-imprimir]").forEach((b) => b.addEventListener("click", () => imprimirOrden(ctx, buscar(b.dataset.imprimir))));
      cuerpo.querySelectorAll("[data-editar]").forEach((b) => b.addEventListener("click", () => {
        const o = buscar(b.dataset.editar);
        abrirFormulario(ctx, FORM_ORDEN_TALLER, { titulo: `Modificar ${o.numero}`, valores: { ...o, unidadIdTexto: `${o.codigo || ""} · ${o.modeloNombre || ""}` }, alGuardar: async (d) => { await guardarOrden(ctx, d, o); cargar(); } });
      }));
      if (!ordenes.length && vista === "tablero") cuerpo.insertAdjacentHTML("beforeend", estadoVacio("Sin órdenes", "Las órdenes se crean solas al recibir una devolución (lavandería, descostura, reparación) o a mano con \"Nueva orden\"."));
    };

    cont.querySelectorAll("[data-vista]").forEach((b) => b.addEventListener("click", () => {
      vista = b.dataset.vista;
      cont.querySelectorAll("[data-vista]").forEach((x) => x.classList.toggle("activo", x === b));
      cargar();
    }));
    cont.querySelector('[data-accion="nueva"]')?.addEventListener("click", () => abrirFormulario(ctx, FORM_ORDEN_TALLER, {
      titulo: "Nueva orden de taller",
      valores: { tipo: "lavanderia", reversible: true },
      alGuardar: async (d) => { await guardarOrden(ctx, d, null); cargar(); },
    }));
    await cargar();
  },
};
