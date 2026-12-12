// Reportes y análisis: elegí el reporte, el período y la sucursal; se ven indicadores, un gráfico de barras y
// la tabla, que se exporta a CSV (Excel) o se imprime.

import * as R from "./servicio.js";
import { barrasSVG } from "./graficos.js";
import { filasLibroIva } from "../facturacion/servicio.js";
import { encabezado, boton, renderTabla, kpis, cargando, estadoVacio, toast, opciones } from "../../nucleo/ui.js";
import { esc, fmtGs, fmtFecha, hoyISO, toCSV, descargarCSV } from "../../nucleo/utils.js";
import { imprimirVista } from "../../nucleo/imprimir.js";

const REPORTES = [
  { id: "ocupacion", titulo: "Ocupación", desc: "Días comprometidos de cada prenda (reserva + prueba + lavado) y % del inventario ocupado los fines de semana.", usa: ["unidades", "bloqueos"], fn: (d, f) => R.ocupacion(d, f) },
  { id: "roi", titulo: "ROI por prenda, modelo o talle", desc: "Costo de compra contra ingresos y mantenimiento acumulados. Sugiere pasar a outlet. Usa toda la vida de la prenda (no depende de las fechas).", usa: ["unidades"], fn: (d, f) => R.roi(d, f, f.agrupar || "unidad"), agrupar: true },
  { id: "rotacion", titulo: "Rotación", desc: "Cuántas veces se alquiló cada prenda y cada modelo en el período (por fecha del evento).", usa: ["reservas", "unidades"], fn: (d, f) => R.rotacion(d, f) },
  { id: "mantenimiento", titulo: "Costo de mantenimiento por ciclo", desc: "Taller, lavandería y tintorería del período dividido por las devoluciones (ciclos) del período.", usa: ["ordenesTaller", "entregas"], fn: (d, f) => R.mantenimiento(d, f) },
  { id: "garantias", titulo: "Garantías e índice de retención", desc: "Qué porcentaje de las garantías se aplicó a daños, cuánto se retuvo y cuánto sigue en custodia.", usa: ["garantias"], fn: (d, f) => R.garantias(d, f) },
  { id: "atrasos", titulo: "Atrasos en devoluciones", desc: "Devoluciones con atraso del período, multas y reservas que siguen afuera vencidas.", usa: ["entregas", "reservas"], fn: (d, f) => R.atrasos(d, f, hoyISO()) },
  { id: "cobrar", titulo: "Cuentas por cobrar", desc: "Saldos de reservas, facturas a crédito y ventas sin cobrar, por antigüedad (al día de hoy).", usa: ["reservas", "facturas", "ventas", "cobros"], fn: (d, f) => R.cuentasPorCobrar(d, f, hoyISO()) },
  { id: "ingresos", titulo: "Ingresos por tipo y temporada", desc: "Cobros del período por concepto, por mes y por temporada (la garantía no es ingreso).", usa: ["cobros"], fn: (d, f, ctx) => R.ingresos(d, f, ctx.params?.tarifas?.temporadas || []) },
  { id: "ranking", titulo: "Ranking de modelos", desc: "Modelos más alquilados y que más facturan en el período.", usa: ["reservas"], fn: (d, f) => R.rankingModelos(d, f) },
  { id: "libroIva", titulo: "Libro IVA ventas", desc: "Facturas y notas de crédito del período, listo para tu contador (CSV).", usa: ["facturas", "notasCredito"], fn: (d, f) => libroIva(d, f) },
];

// Colección → [ruta, permiso de lectura]
const FUENTES = {
  unidades: ["unidades", "catalogo"], bloqueos: ["bloqueos", "reservas"], reservas: ["reservas", "reservas"], ordenesTaller: ["ordenesTaller", "taller"],
  entregas: ["entregas", "entregas"], garantias: ["garantias", "caja"], cobros: ["cobros", "caja"], facturas: ["facturas", "facturacion"],
  notasCredito: ["notasCredito", "facturacion"], ventas: ["ventas", "ventas"],
};

function libroIva({ facturas = [], notasCredito = [] }, f) {
  const dentro = (x) => (!f.desde || x.fecha >= f.desde) && (!f.hasta || x.fecha <= f.hasta) && (!f.sucursalId || !x.sucursalId || x.sucursalId === f.sucursalId);
  const filas = filasLibroIva(facturas.filter(dentro), notasCredito.filter(dentro));
  const s = (c) => filas.reduce((a, x) => a + (Number(x[c]) || 0), 0);
  return {
    filas,
    kpis: [
      { titulo: "Total facturado (neto)", valor: s("total"), dinero: true, tono: "ok" },
      { titulo: "IVA 10 %", valor: s("iva10"), dinero: true, tono: "info" },
      { titulo: "IVA 5 %", valor: s("iva5"), dinero: true, tono: "neutro" },
      { titulo: "Comprobantes", valor: String(filas.length), tono: "neutro" },
    ],
    grafico: [],
    columnas: [["fecha", "Fecha", "fecha"], ["tipo", "Tipo"], ["numero", "Número"], ["timbrado", "Timbrado"], ["ruc", "RUC/CI"], ["razonSocial", "Razón social"], ["gravada10", "Gravada 10 %", "gs"], ["iva10", "IVA 10 %", "gs"], ["gravada5", "Gravada 5 %", "gs"], ["iva5", "IVA 5 %", "gs"], ["exenta", "Exenta", "gs"], ["total", "Total", "gs"], ["condicion", "Condición"], ["cdc", "CDC"]],
  };
}

function mesActual() {
  const h = hoyISO();
  const d = new Date(`${h.slice(0, 7)}-01T12:00:00`);
  d.setMonth(d.getMonth() + 1);
  d.setDate(0);
  return { desde: `${h.slice(0, 7)}-01`, hasta: d.toISOString().slice(0, 10) };
}

export default {
  async montar(cont, ctx) {
    const filtros = { ...mesActual(), sucursalId: ctx.sucursal?.id || "", agrupar: "unidad" };
    let actual = REPORTES.find((r) => r.id === ctx.parametrosRuta?.reporte) || REPORTES[0];
    let resultado = null;
    const cache = {};
    const puedeExportar = ctx.puede("reportes.exportar");

    cont.innerHTML = `${encabezado("Reportes y análisis", "Indicadores del negocio con filtros por período y sucursal. Exportá cualquier tabla a CSV para abrirla en Excel.",
      `${boton("Imprimir", { icono: "printer", accion: "imprimir" })}${puedeExportar ? boton("Exportar CSV", { icono: "download", clase: "btn-primario", accion: "csv" }) : ""}`)}
      <div class="rep-layout">
        <nav class="rep-menu card" aria-label="Reportes">${REPORTES.map((r) => `<button type="button" class="rep-item" data-rep="${r.id}">${esc(r.titulo)}</button>`).join("")}</nav>
        <div class="rep-cuerpo" data-cuerpo>
          <div class="card rep-filtros no-imprimir">
            <label data-ayuda="Primer día del período a analizar." data-titulo="Desde">Desde <input type="date" data-f="desde" value="${esc(filtros.desde)}"></label>
            <label data-ayuda="Último día del período (inclusive)." data-titulo="Hasta">Hasta <input type="date" data-f="hasta" value="${esc(filtros.hasta)}"></label>
            <label data-ayuda="Limita el reporte a una sucursal. &quot;Todas&quot; suma todas las sucursales." data-titulo="Sucursal">Sucursal <select data-f="sucursalId">${opciones((ctx.sucursales || []).map((s) => ({ value: s.id, label: s.nombre })), filtros.sucursalId, { vacio: "Todas" })}</select></label>
            <label data-agrupar hidden data-ayuda="Ver el ROI por prenda individual, sumado por modelo o por talle." data-titulo="Agrupar">Agrupar <select data-f="agrupar">${opciones([{ value: "unidad", label: "Por prenda" }, { value: "modelo", label: "Por modelo" }, { value: "talle", label: "Por talle" }], filtros.agrupar)}</select></label>
            <span class="rep-atajos">
              <button type="button" class="btn btn-fantasma btn-chico" data-rango="mes">Este mes</button>
              <button type="button" class="btn btn-fantasma btn-chico" data-rango="anterior">Mes anterior</button>
              <button type="button" class="btn btn-fantasma btn-chico" data-rango="anio">Este año</button>
              <button type="button" class="btn btn-fantasma btn-chico" data-rango="proximos">Próximos 60 días</button>
            </span>
          </div>
          <div data-res>${cargando()}</div>
        </div>
      </div>`;
    const res = cont.querySelector("[data-res]");

    async function leer(clave) {
      if (cache[clave]) return cache[clave];
      const [col, permiso] = FUENTES[clave];
      if (!ctx.puede(`${permiso}.ver`)) return (cache[clave] = { sinPermiso: true, datos: [] });
      try {
        cache[clave] = { datos: await ctx.db.listar(ctx.rutaEmpresa(col)) };
      } catch {
        cache[clave] = { sinPermiso: true, datos: [] };
      }
      return cache[clave];
    }

    async function pintar() {
      cont.querySelectorAll("[data-rep]").forEach((b) => b.classList.toggle("activo", b.dataset.rep === actual.id));
      cont.querySelector("[data-agrupar]").hidden = !actual.agrupar;
      res.innerHTML = cargando();
      try {
        const fuentes = await Promise.all(actual.usa.map(async (k) => [k, await leer(k)]));
        const faltan = fuentes.filter(([, v]) => v.sinPermiso).map(([k]) => k);
        const datos = Object.fromEntries(fuentes.map(([k, v]) => [k, v.datos]));
        resultado = actual.fn(datos, filtros, ctx);
        const fmt = (tipo) => (tipo === "gs" ? (v) => esc(fmtGs(v || 0)) : tipo === "fecha" ? (v) => esc(v ? fmtFecha(v) : "") : undefined);
        res.innerHTML = `<div class="card rep-cab"><h2>${esc(actual.titulo)}</h2><p class="tenue">${esc(actual.desc)}</p>
            <p class="tenue rep-periodo">${esc(fmtFecha(filtros.desde))} al ${esc(fmtFecha(filtros.hasta))} · ${esc((ctx.sucursales || []).find((s) => s.id === filtros.sucursalId)?.nombre || "todas las sucursales")}</p>
            ${faltan.length ? `<p class="aviso">Tu rol no puede ver: ${esc(faltan.join(", "))}. El reporte puede salir incompleto.</p>` : ""}</div>
          ${kpis(resultado.kpis.map((k) => ({ ...k, valor: k.dinero ? fmtGs(k.valor) : esc(String(k.valor)) })))}
          ${barrasSVG(resultado.grafico, { titulo: actual.titulo, dinero: resultado.graficoDinero, sufijo: resultado.graficoSufijo || "" })}
          <div class="card" data-tabla></div>`;
        renderTabla(res.querySelector("[data-tabla]"), {
          vacio: "Sin datos para este período.",
          totales: true,
          columnas: resultado.columnas.map(([campo, titulo, tipo]) => ({ campo, titulo, ...(tipo === "gs" ? { alinear: "der", total: true } : {}), ...(fmt(tipo) ? { formato: fmt(tipo) } : {}) })),
          filas: resultado.filas,
        });
      } catch (e) {
        console.error(e);
        res.innerHTML = estadoVacio("No se pudo armar el reporte", String(e.message || e));
      }
    }

    function rango(tipo) {
      const h = hoyISO();
      if (tipo === "mes") Object.assign(filtros, mesActual());
      if (tipo === "anio") Object.assign(filtros, { desde: `${h.slice(0, 4)}-01-01`, hasta: `${h.slice(0, 4)}-12-31` });
      if (tipo === "anterior") {
        const d = new Date(`${h.slice(0, 7)}-01T12:00:00`);
        d.setDate(0);
        Object.assign(filtros, { desde: `${d.toISOString().slice(0, 7)}-01`, hasta: d.toISOString().slice(0, 10) });
      }
      if (tipo === "proximos") {
        const d = new Date(`${h}T12:00:00`);
        d.setDate(d.getDate() + 60);
        Object.assign(filtros, { desde: h, hasta: d.toISOString().slice(0, 10) });
      }
      cont.querySelector('[data-f="desde"]').value = filtros.desde;
      cont.querySelector('[data-f="hasta"]').value = filtros.hasta;
      pintar();
    }

    cont.querySelectorAll("[data-rep]").forEach((b) => b.addEventListener("click", () => { actual = REPORTES.find((r) => r.id === b.dataset.rep); pintar(); }));
    cont.querySelectorAll("[data-f]").forEach((i) => i.addEventListener("change", () => {
      filtros[i.dataset.f] = i.value;
      if (filtros.desde && filtros.hasta && filtros.desde > filtros.hasta) return toast("\"Desde\" es posterior a \"Hasta\".", "aviso");
      pintar();
    }));
    cont.querySelectorAll("[data-rango]").forEach((b) => b.addEventListener("click", () => rango(b.dataset.rango)));
    cont.querySelector('[data-accion="csv"]')?.addEventListener("click", () => {
      if (!resultado?.filas?.length) return toast("No hay filas para exportar.", "aviso");
      descargarCSV(`${actual.id}-${filtros.desde}-${filtros.hasta}.csv`, toCSV(resultado.filas, resultado.columnas.map(([campo, titulo]) => ({ campo, titulo }))));
    });
    cont.querySelector('[data-accion="imprimir"]')?.addEventListener("click", () => imprimirVista(ctx, cont.querySelector("[data-cuerpo]"), { titulo: actual.titulo, orientacion: "landscape" }));
    await pintar();
  },
};
