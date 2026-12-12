// Reservas: lista de contratos y calendario de ocupación por prenda.
// Rutas: #/reservas · #/reservas?id=<reserva> (abre la ficha) · #/reservas?solicitud=<pedido web> (nueva reserva precargada)

import { cargarDatos } from "./operaciones.js";
import { ESTADOS_RESERVA, ESTADOS_ACTIVOS, sumarDiasISO, seSuperponen } from "./servicio.js";
import { abrirEditor } from "./editor.js";
import { abrirDetalle } from "./detalle.js";
import { encabezado, boton, renderTabla, insignia, cargando, kpis, icon, estadoVacio, toast } from "../../nucleo/ui.js";
import { esc, fmtGs, fmtFecha, hoyISO, descargarCSV, toCSV } from "../../nucleo/utils.js";
import { traducirError } from "../../nucleo/auth.js";

const DIAS_CAL = 35;

export default {
  async montar(cont, ctx) {
    let datos = { reservas: [], bloqueos: [], unidades: [] };
    let vista = "lista";
    let filtroEstado = "activas";
    let inicioCal = sumarDiasISO(hoyISO(), -3);

    cont.innerHTML = `${encabezado("Reservas", "Contratos de alquiler: prendas, evento, fechas, ajustes y disponibilidad. Tocá una fila para ver la ficha.",
      `${ctx.puede("reservas.exportar") ? boton("Exportar", { icono: "download", accion: "exportar" }) : ""}${ctx.puede("reservas.crear") ? boton("Nueva reserva", { icono: "plus", clase: "btn-primario", accion: "nueva" }) : ""}`)}
      <div data-kpis></div>
      <div class="tabs" role="tablist">
        <button type="button" class="tab activo" data-vista="lista">${icon("list")}<span>Lista</span></button>
        <button type="button" class="tab" data-vista="calendario">${icon("calendar")}<span>Ocupación por prenda</span></button>
      </div>
      <div class="card" data-cuerpo>${cargando()}</div>`;
    const cuerpo = cont.querySelector("[data-cuerpo]");

    const recargar = async () => {
      datos = await cargarDatos(ctx);
      pintar();
    };
    const abrir = (id) => abrirDetalle(ctx, id, { alCambiar: recargar });
    const nueva = (valores = {}, alTerminar) => abrirEditor(ctx, { valores, alTerminar: async (id) => { await recargar(); alTerminar?.(id); abrir(id); } });

    function pintarKpis() {
      const hoy = hoyISO();
      const act = datos.reservas.filter((r) => ESTADOS_ACTIVOS.includes(r.estado));
      const semana = sumarDiasISO(hoy, 7);
      cont.querySelector("[data-kpis]").innerHTML = kpis([
        { titulo: "Reservas activas", valor: String(act.length), icono: "calendar", tono: "info" },
        { titulo: "Retiros en 7 días", valor: String(act.filter((r) => r.fechas?.retiro >= hoy && r.fechas?.retiro <= semana && r.estado !== "retirada").length), icono: "truck", tono: "aviso" },
        { titulo: "Devoluciones atrasadas", valor: String(act.filter((r) => r.estado === "retirada" && r.fechas?.devolucion < hoy).length), icono: "alert", tono: "error" },
        { titulo: "Saldo por cobrar", valor: esc(fmtGs(act.reduce((s, r) => s + (Number(r.saldo) || 0), 0))), icono: "wallet", tono: "ok" },
      ]);
    }

    function filasLista() {
      let r = datos.reservas.slice();
      if (filtroEstado === "activas") r = r.filter((x) => ESTADOS_ACTIVOS.includes(x.estado));
      else if (filtroEstado !== "todas") r = r.filter((x) => x.estado === filtroEstado);
      return r.sort((a, b) => String(a.fechas?.evento || "").localeCompare(String(b.fechas?.evento || "")));
    }

    function pintarLista() {
      const sel = `<select data-estado aria-label="Estado"><option value="activas">Activas</option><option value="todas">Todas</option>${Object.entries(ESTADOS_RESERVA).map(([k, v]) => `<option value="${k}">${esc(v.nombre)}</option>`).join("")}</select>`;
      const t = renderTabla(cuerpo, {
        extraBarra: sel,
        vacio: "No hay reservas con ese filtro.",
        alClick: (f) => abrir(f.id),
        columnas: [
          { titulo: "Número", campo: "numero", formato: (v) => `<strong>${esc(v || "")}</strong>` },
          { titulo: "Clienta", campo: "clienteNombre" },
          { titulo: "Evento", campo: "evento", valor: (r) => r.evento?.nombre || "", formato: (v, r) => `${esc(v)}${r.evento?.institucion ? `<br><small class="tenue">${esc(r.evento.institucion)}</small>` : ""}` },
          { titulo: "Fecha evento", campo: "fechaEvento", valor: (r) => r.fechas?.evento || "", formato: (v) => esc(fmtFecha(v)) },
          { titulo: "Retiro", campo: "retiro", valor: (r) => r.fechas?.retiro || "", formato: (v) => esc(fmtFecha(v)) },
          { titulo: "Devolución", campo: "devolucion", valor: (r) => r.fechas?.devolucion || "", formato: (v, r) => `${esc(fmtFecha(v))}${r.estado === "retirada" && v && v < hoyISO() ? ` ${insignia("Atrasada", "error")}` : ""}` },
          { titulo: "Prendas", campo: "lineas", alinear: "der", valor: (r) => (r.lineas || []).length },
          { titulo: "Total", campo: "total", alinear: "der", valor: (r) => r.totales?.total || 0, formato: (v) => esc(fmtGs(v)) },
          { titulo: "Saldo", campo: "saldo", alinear: "der", formato: (v) => esc(fmtGs(v || 0)) },
          { titulo: "Estado", campo: "estado", formato: (v) => insignia(ESTADOS_RESERVA[v]?.nombre || v || "", ESTADOS_RESERVA[v]?.tono || "neutro") },
        ],
        filas: filasLista(),
      });
      const s = cuerpo.querySelector("[data-estado]");
      s.value = filtroEstado;
      s.addEventListener("change", () => { filtroEstado = s.value; t.setFilas(filasLista()); });
    }

    function pintarCalendario() {
      const dias = Array.from({ length: DIAS_CAL }, (_, i) => sumarDiasISO(inicioCal, i));
      const fin = dias[dias.length - 1];
      const activos = datos.bloqueos.filter((b) => b.activo !== false && !b.anulado && seSuperponen(inicioCal, fin, b.desde, b.hasta));
      const ids = [...new Set(activos.map((b) => b.unidadId))];
      const unidades = ids.map((id) => datos.unidades.find((u) => u.id === id) || { id, codigo: "?" }).sort((a, b) => String(a.codigo).localeCompare(String(b.codigo)));
      const reservaDe = (id) => datos.reservas.find((r) => r.id === id) || {};
      const hoy = hoyISO();
      cuerpo.innerHTML = `
        <div class="cal-barra">
          <button type="button" class="btn btn-secundario btn-chico" data-mover="-14">${icon("undo")}<span>2 semanas antes</span></button>
          <input type="date" data-inicio value="${esc(inicioCal)}" aria-label="Desde">
          <button type="button" class="btn btn-secundario btn-chico" data-mover="14"><span>2 semanas después</span></button>
          <span class="tenue">Cada barra es el período bloqueado (con colchón antes y después del evento). Tocá una barra para abrir la reserva.</span>
        </div>
        ${unidades.length ? `<div class="cal-ocupacion" style="--dias:${DIAS_CAL}">
          <div class="cal-fila cal-cab"><div class="cal-prenda">Prenda</div>${dias.map((d, i) => `<div class="cal-dia ${d === hoy ? "hoy" : ""} ${[0, 6].includes(new Date(`${d}T12:00:00`).getDay()) ? "finde" : ""}" style="grid-column:${i + 2}" title="${esc(fmtFecha(d))}">${esc(d.slice(8))}</div>`).join("")}</div>
          ${unidades.map((u) => `<div class="cal-fila"><div class="cal-prenda"><strong>${esc(u.codigo || "")}</strong><small>${esc(u.modeloNombre || "")} ${esc(u.talle || "")}</small></div>
            ${dias.map((d, i) => `<div class="cal-dia ${d === hoy ? "hoy" : ""}" style="grid-column:${i + 2}"></div>`).join("")}
            ${activos.filter((b) => b.unidadId === u.id).map((b) => {
              const ini = Math.max(0, Math.round((new Date(`${b.desde}T12:00:00`) - new Date(`${inicioCal}T12:00:00`)) / 86400000));
              const fn = Math.min(DIAS_CAL - 1, Math.round((new Date(`${b.hasta}T12:00:00`) - new Date(`${inicioCal}T12:00:00`)) / 86400000));
              const r = reservaDe(b.reservaId);
              return `<button type="button" class="cal-barra-res estado-${esc(r.estado || "")}" style="grid-column:${ini + 2} / ${fn + 3}" data-r="${esc(b.reservaId)}" title="${esc(`${r.numero || ""} · ${r.clienteNombre || ""} · ${fmtFecha(b.desde)} → ${fmtFecha(b.hasta)}`)}">${esc(r.numero || "")} ${esc(r.clienteNombre || "")}</button>`;
            }).join("")}</div>`).join("")}
        </div>` : estadoVacio("Sin ocupación", "No hay prendas bloqueadas en estas fechas.")}`;
      cuerpo.querySelectorAll("[data-r]").forEach((b) => b.addEventListener("click", () => abrir(b.dataset.r)));
      cuerpo.querySelectorAll("[data-mover]").forEach((b) => b.addEventListener("click", () => { inicioCal = sumarDiasISO(inicioCal, Number(b.dataset.mover)); pintarCalendario(); }));
      cuerpo.querySelector("[data-inicio]").addEventListener("change", (e) => { if (e.target.value) { inicioCal = e.target.value; pintarCalendario(); } });
    }

    function pintar() {
      pintarKpis();
      if (vista === "lista") pintarLista();
      else pintarCalendario();
    }

    cont.querySelectorAll("[data-vista]").forEach((b) => b.addEventListener("click", () => {
      vista = b.dataset.vista;
      cont.querySelectorAll("[data-vista]").forEach((x) => x.classList.toggle("activo", x === b));
      pintar();
    }));
    cont.querySelector('[data-accion="nueva"]')?.addEventListener("click", () => nueva().catch((e) => toast(e, "error")));
    cont.querySelector('[data-accion="exportar"]')?.addEventListener("click", () => {
      const filas = filasLista().map((r) => ({ numero: r.numero, clienta: r.clienteNombre, ci: r.clienteCi, evento: r.evento?.nombre || "", institucion: r.evento?.institucion || "", fechaEvento: r.fechas?.evento, retiro: r.fechas?.retiro, devolucion: r.fechas?.devolucion, prendas: (r.lineas || []).map((l) => l.codigo).join(" "), total: r.totales?.total || 0, pagado: r.pagado || 0, saldo: r.saldo || 0, estado: r.estado }));
      descargarCSV(`reservas-${hoyISO()}.csv`, toCSV(filas, Object.keys(filas[0] || { numero: 1 }).map((k) => ({ titulo: k, campo: k }))));
    });

    try {
      await recargar();
    } catch (e) {
      console.error(e);
      cuerpo.innerHTML = estadoVacio("No se pudo cargar", traducirError(e));
      return;
    }

    // Accesos directos por URL.
    const p = ctx.parametrosRuta || {};
    if (p.id) abrir(p.id);
    else if (p.solicitud) {
      const s = await ctx.db.obtener(ctx.rutaPublica("solicitudes"), p.solicitud).catch(() => null);
      if (s) {
        const cli = datos.clientes.find((c) => String(c.telefono || "").replace(/\D/g, "").endsWith(String(s.telefono || "").replace(/\D/g, "").slice(-8)));
        nueva({
          clienteId: cli?.id || "", clienteIdTexto: cli ? `${cli.nombre || ""} ${cli.apellido || ""}`.trim() : "",
          eventoNombre: s.evento || "", fechaEvento: s.fechaEvento || "", solicitudId: s.id,
          observaciones: `Pedido web: ${s.nombre} · ${s.telefono}${s.email ? ` · ${s.email}` : ""}${s.modeloNombre ? ` · modelo ${s.modeloNombre}` : ""}${s.talle ? ` talle ${s.talle}` : ""}${s.mensaje ? `\n${s.mensaje}` : ""}`,
        });
      }
    }
  },
};
