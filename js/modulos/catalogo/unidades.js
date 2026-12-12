// Prendas físicas (unidades): lista con filtros, escaneo de QR, alta (de a una o varias iguales),
// ficha con rentabilidad e historial, cambio de estado controlado y etiquetas QR.

import { FORM_UNIDAD, FORM_CAMBIO_ESTADO } from "./formulario.js";
import { buscarUnidades, roiUnidad, opCambiarEstadoUnidad, estadosSiguientes, codigoUnidad, ESTADOS_FUERA_DE_CIRCULACION } from "./servicio.js";
import { imprimirEtiquetas, htmlEtiqueta } from "./etiquetas.js";
import { opsPublicacion } from "./modelos.js";
import { abrirFormulario } from "../../nucleo/formulario.js";
import { obtenerImagen } from "../../nucleo/imagen.js";
import { siguienteNumero } from "../../nucleo/numeracion.js";
import { escanearCodigo, qrSVG } from "../../nucleo/qr.js";
import { renderTabla, cargando, estadoVacio, toast, insignia, pedirMotivo, abrirModal, icon, kpis, boton, confirmar } from "../../nucleo/ui.js";
import { esc, fmtGs, fmtFecha, fmtFechaHora, hoyISO, descargarCSV, toCSV } from "../../nucleo/utils.js";
import { TIPOS_PRENDA, ESTADOS_UNIDAD, COMPONENTES_TRAJE } from "../../config.js";
import { traducirError } from "../../nucleo/auth.js";

const MEDIDAS_U = ["busto", "cintura", "cadera", "largo"];
const nombreEstado = (e) => ESTADOS_UNIDAD[e || "disponible"]?.nombre || e;
const insigniaEstado = (e) => insignia(nombreEstado(e), ESTADOS_UNIDAD[e || "disponible"]?.tono || "neutro");
const nombreTipo = (t) => TIPOS_PRENDA.find((x) => x.value === t)?.label || t || "—";
const nombrePieza = (r) => COMPONENTES_TRAJE.find((c) => c.value === r)?.label || r || "";

function aValores(u) {
  return { ...u, ...Object.fromEntries(MEDIDAS_U.map((m) => [`m_${m}`, u.medidas?.[m] ?? null])) };
}

function resumenUnidad(u) {
  return `${u.codigo || ""} · ${u.modeloNombre || ""}${u.talle ? ` T${u.talle}` : ""}`;
}

export async function montarUnidades(cont, ctx, { abrirId = "", abrirCodigo = "" } = {}) {
  const puede = (a) => ctx.puede(`catalogo.${a}`);
  const limiteAlerta = Number(ctx.params?.politicas?.limiteUsosAlerta) || 8;
  let filtros = { texto: "", tipo: "", estado: "", talle: "", color: "", sucursalId: "", verBajas: false, soloOutlet: false };
  cont.innerHTML = `
    <div data-kpis></div>
    <div class="card filtros no-imprimir">
      <label>Tipo<select data-f="tipo"><option value="">Todos</option>${TIPOS_PRENDA.map((t) => `<option value="${esc(t.value)}">${esc(t.label)}</option>`).join("")}</select></label>
      <label>Estado<select data-f="estado"><option value="">Todos</option>${Object.entries(ESTADOS_UNIDAD).map(([k, v]) => `<option value="${esc(k)}">${esc(v.nombre)}</option>`).join("")}</select></label>
      <label>Talle<input data-f="talle" type="text" maxlength="10" placeholder="Ej.: M"></label>
      <label>Color<input data-f="color" type="text" maxlength="30" placeholder="Ej.: rojo"></label>
      ${(ctx.sucursales || []).length > 1 ? `<label>Sucursal<select data-f="sucursalId"><option value="">Todas</option>${ctx.sucursales.map((s) => `<option value="${esc(s.id)}">${esc(s.nombre)}</option>`).join("")}</select></label>` : ""}
      <label class="switch switch-chico"><input type="checkbox" data-f="soloOutlet"><span class="switch-pista"></span><span class="switch-texto">Sugeridas para outlet</span></label>
      <label class="switch switch-chico"><input type="checkbox" data-f="verBajas"><span class="switch-pista"></span><span class="switch-texto">Ver vendidas, bajas y anuladas</span></label>
      <span class="flex-1"></span>
      ${boton("Escanear", { icono: "scan", accion: "escanear", titulo: "Buscar una prenda por su código QR" })}
      ${boton("Etiquetas", { icono: "printer", accion: "etiquetas", titulo: "Imprimir etiquetas QR de las prendas filtradas" })}
      ${puede("exportar") ? boton("CSV", { icono: "download", accion: "csv", titulo: "Descargar la lista filtrada" }) : ""}
      ${puede("crear") ? boton("Nueva prenda", { icono: "plus", clase: "btn-primario", accion: "nuevo" }) : ""}
    </div>
    <div class="card" data-tabla>${cargando()}</div>`;

  let unidades = [];
  let modelos = [];
  let tabla;
  const rutaU = () => `empresas/${ctx.empresa.id}/unidades`;

  const visibles = () => {
    let r = buscarUnidades(unidades, {
      texto: filtros.texto,
      tipo: filtros.tipo,
      estado: filtros.estado || null,
      talle: filtros.talle,
      color: filtros.color,
      sucursalId: filtros.sucursalId,
      incluirAnuladas: filtros.verBajas,
      soloCirculacion: !filtros.verBajas && !["vendida", "baja", "perdida", "outlet"].includes(filtros.estado),
    });
    if (filtros.soloOutlet) r = r.filter((u) => roiUnidad(u, { limiteAlerta: u.limiteUsos || modeloDe(u)?.limiteUsos || limiteAlerta }).sugerirOutlet);
    return r.sort((a, b) => String(a.codigo).localeCompare(String(b.codigo), "es", { numeric: true }));
  };
  const modeloDe = (u) => modelos.find((m) => m.id === u.modeloId);
  const roiDe = (u) => roiUnidad(u, { limiteAlerta: u.limiteUsos || modeloDe(u)?.limiteUsos || limiteAlerta });

  const pintarKpis = () => {
    const activas = unidades.filter((u) => !u.anulado && !ESTADOS_FUERA_DE_CIRCULACION.includes(u.estado));
    const cuenta = (lista) => activas.filter((u) => lista.includes(u.estado || "disponible")).length;
    const outlet = activas.filter((u) => roiDe(u).sugerirOutlet).length;
    cont.querySelector("[data-kpis]").innerHTML = kpis([
      { titulo: "Prendas en circulación", valor: String(activas.length), icono: "hanger", tono: "info" },
      { titulo: "Disponibles", valor: String(cuenta(["disponible"])), icono: "check", tono: "ok" },
      { titulo: "Reservadas / listas", valor: String(cuenta(["reservada", "en_ajuste", "lista_retiro"])), icono: "calendar", tono: "acento" },
      { titulo: "En la calle", valor: String(cuenta(["alquilada"])), icono: "truck", tono: "info" },
      { titulo: "Taller / lavandería", valor: String(cuenta(["en_inspeccion", "en_lavanderia", "en_reparacion"])), icono: "scissors", tono: "aviso" },
      { titulo: "Sugeridas para outlet", valor: String(outlet), icono: "tag", tono: outlet ? "aviso" : "neutro" },
    ]);
  };

  async function recargar() {
    [unidades, modelos] = await Promise.all([ctx.db.listar(rutaU(), { fresco: true }), ctx.db.listar(`empresas/${ctx.empresa.id}/modelos`, { fresco: true })]);
    pintarKpis();
    if (!tabla) {
      tabla = renderTabla(cont.querySelector("[data-tabla]"), {
        vacio: "No hay prendas con estos filtros. Las prendas se cargan después de crear su modelo (pestaña Modelos).",
        filaClase: (u) => (u.anulado ? "fila-anulada" : ""),
        columnas: [
          { titulo: "Código", campo: "codigo", formato: (v) => `<strong class="mono">${esc(v)}</strong>` },
          { titulo: "Modelo", campo: "modeloNombre", formato: (v, u) => `${esc(v)}${u.rolComponente ? ` <small class="tenue">${esc(nombrePieza(u.rolComponente))}</small>` : ""}` },
          { titulo: "Tipo", campo: "tipo", valor: (u) => nombreTipo(u.tipo) },
          { titulo: "Talle", campo: "talle" },
          { titulo: "Color", campo: "color" },
          { titulo: "Estado", campo: "estado", valor: (u) => nombreEstado(u.estado), formato: (v, u) => `${insigniaEstado(u.estado)}${u.anulado ? ` ${insignia("Anulada", "error")}` : ""}` },
          { titulo: "Usos", campo: "usos", alinear: "der", valor: (u) => Number(u.usos) || 0, formato: (v, u) => { const r = roiDe(u); return `${esc(String(v))}${r.limite ? `<small class="tenue">/${esc(String(r.limite))}</small>` : ""}${r.sugerirOutlet ? ` ${insignia("outlet", "aviso")}` : ""}`; } },
          { titulo: "ROI", campo: "ingresosAcum", alinear: "der", valor: (u) => roiDe(u).roiPct ?? -9999, formato: (v, u) => { const r = roiDe(u); return r.roiPct === null ? '<span class="tenue">—</span>' : `<span class="${r.roiPct >= 0 ? "texto-ok" : "texto-error"}">${esc(`${r.roiPct} %`)}</span>`; } },
        ],
        filas: visibles(),
        acciones: [
          { icono: "printer", titulo: "Etiqueta QR", onClick: (u) => imprimirEtiquetas(ctx, [u]).catch((e) => toast(e, "error")) },
          ...(puede("editar") ? [{ icono: "edit", titulo: "Modificar", visible: (u) => !u.anulado, onClick: (u) => editar(u) }] : []),
        ],
        alClick: (u) => ficha(u),
      });
    } else tabla.setFilas(visibles());
  }

  // ---------- Alta / modificación ----------
  async function guardar(v, fila) {
    const modelo = modelos.find((m) => m.id === v.modeloId);
    if (!modelo) throw new Error("Elegí el modelo de la lista.");
    if (modelo.esConjunto && !v.rolComponente) throw new Error("Este modelo es un traje por piezas: indicá qué pieza es (saco, pantalón…).");
    if (modelo.esConjunto && !(modelo.componentes || []).some((c) => c.rol === v.rolComponente)) throw new Error(`El modelo no lleva la pieza "${nombrePieza(v.rolComponente)}". Revisá las piezas del modelo.`);
    const base = {
      modeloId: modelo.id,
      modeloNombre: modelo.nombre,
      tipo: modelo.tipo,
      rolComponente: modelo.esConjunto ? v.rolComponente : "",
      talle: String(v.talle || "").trim().toUpperCase(),
      color: String(v.color || "").trim(),
      sucursalId: v.sucursalId || ctx.sucursal?.id || "",
      ubicacion: v.ubicacion || "",
      medidas: Object.fromEntries(MEDIDAS_U.map((m) => [m, v[`m_${m}`] === "" || v[`m_${m}`] === undefined ? null : v[`m_${m}`]])),
      margenAjuste: v.margenAjuste || "",
      costo: Number(v.costo) || 0,
      fechaAlta: v.fechaAlta || hoyISO(),
      proveedor: v.proveedor || "",
      limiteUsos: Number(v.limiteUsos) || null,
      usos: Number(v.usos) || 0,
      ingresosAcum: Number(v.ingresosAcum) || 0,
      costosAcum: Number(v.costosAcum) || 0,
      foto: v.foto || "",
      notas: v.notas || "",
    };
    const codigoManual = String(v.codigo || "").trim().toUpperCase();
    const ocupado = (c, idPropio) => unidades.some((u) => u.id !== idPropio && !u.anulado && String(u.codigo).toUpperCase() === c);
    const ops = [];
    if (fila) {
      const codigo = codigoManual || fila.codigo;
      if (ocupado(codigo, fila.id)) throw new Error(`El código ${codigo} ya lo tiene otra prenda.`);
      ops.push({ ruta: rutaU(), id: fila.id, doc: { ...base, codigo } });
    } else {
      const cantidad = Math.max(1, Math.min(50, Number(v.cantidad) || 1));
      if (codigoManual && cantidad > 1) throw new Error("Con un código escrito a mano se carga de a una prenda. Dejá el código vacío para crear varias.");
      if (codigoManual && ocupado(codigoManual)) throw new Error(`El código ${codigoManual} ya lo tiene otra prenda.`);
      for (let i = 0; i < cantidad; i++) {
        let codigo = codigoManual;
        if (!codigo) {
          do {
            const { n } = await siguienteNumero(ctx, "unidad");
            codigo = codigoUnidad(modelo.tipo, n);
          } while (ocupado(codigo));
        }
        ops.push({ ruta: rutaU(), id: null, doc: { ...base, codigo, estado: "disponible", estadoDesde: new Date().toISOString() } });
      }
    }
    // El catálogo web muestra los talles y colores disponibles: se actualiza si el modelo está publicado.
    const futuras = [...unidades.filter((u) => !fila || u.id !== fila.id), ...ops.map((o) => ({ ...o.doc, id: o.id || "nuevo", modeloId: modelo.id }))];
    if (modelo.publicar) ops.push(...(await opsPublicacion(ctx, modelo, futuras)));
    const ids = await ctx.db.escribir(ops, {
      modulo: "catalogo",
      accion: fila ? "modificación de prenda" : ops.length > 1 && !fila ? "alta de prendas" : "alta de prenda",
      resumen: fila ? resumenUnidad({ ...fila, ...base }) : `${ops.filter((o) => o.ruta === rutaU()).map((o) => o.doc.codigo).join(", ")} · ${modelo.nombre}`,
    });
    return { ids, codigos: ops.filter((o) => o.ruta === rutaU()).map((o) => o.doc.codigo) };
  }

  function editar(fila = null, valoresIniciales = {}) {
    abrirFormulario(ctx, FORM_UNIDAD, {
      titulo: fila ? `Modificar prenda ${fila.codigo}` : "Nueva prenda física",
      valores: fila ? aValores(fila) : { cantidad: 1, fechaAlta: hoyISO(), sucursalId: ctx.sucursal?.id || "", ...valoresIniciales },
      ancho: "xl",
      alGuardar: async (v) => {
        const r = await guardar(v, fila);
        toast(fila ? "Prenda guardada." : `Creada(s): ${r.codigos.join(", ")}.`);
        await recargar();
        if (!fila && r.codigos.length && (await confirmar(`¿Imprimir ${r.codigos.length === 1 ? "la etiqueta QR" : `las ${r.codigos.length} etiquetas QR`} ahora?`, { titulo: "Etiquetas", textoOk: "Imprimir" }))) {
          await imprimirEtiquetas(ctx, unidades.filter((u) => r.codigos.includes(u.codigo)));
        }
      },
    });
  }

  // ---------- Cambio de estado manual ----------
  function cambiarEstado(u, sugerido = "") {
    const permitidos = estadosSiguientes(ctx.params, u.estado);
    if (!permitidos.length) return toast(`Desde "${nombreEstado(u.estado)}" no se puede pasar a ningún otro estado.`, "aviso");
    abrirFormulario(ctx, FORM_CAMBIO_ESTADO, {
      titulo: `Cambiar estado de ${u.codigo}`,
      valores: { _permitidos: permitidos, estado: permitidos.includes(sugerido) ? sugerido : "", motivo: sugerido === "outlet" ? roiDe(u).motivoOutlet : "" },
      ancho: "md",
      alGuardar: async (v) => {
        const ops = opCambiarEstadoUnidad(ctx, u, v.estado, v.motivo, { tipo: "manual" });
        const modelo = modeloDe(u);
        if (modelo?.publicar) ops.push(...(await opsPublicacion(ctx, modelo, unidades.map((x) => (x.id === u.id ? { ...x, estado: v.estado } : x)))));
        await ctx.db.escribir(ops, { modulo: "catalogo", accion: "cambio de estado de prenda", resumen: `${resumenUnidad(u)}: ${nombreEstado(u.estado)} → ${nombreEstado(v.estado)}` });
        toast("Estado actualizado.");
        await recargar();
      },
    });
  }

  async function anular(u) {
    const motivo = await pedirMotivo(`¿Anular la prenda ${u.codigo}? Usalo sólo si se cargó por error; si la prenda existió, pasala a "De baja" o "Perdida" con Cambiar estado.`, { titulo: "Anular prenda", textoOk: "Anular", obligatorio: true });
    if (motivo === null) return;
    await ctx.db.anular(rutaU(), u.id, motivo, { modulo: "catalogo", resumen: resumenUnidad(u) });
    toast("Prenda anulada.");
    await recargar();
  }

  // ---------- Ficha de la unidad ----------
  async function ficha(u) {
    const r = roiDe(u);
    const modelo = modeloDe(u);
    const cont2 = document.createElement("div");
    cont2.innerHTML = `
      <div class="ficha-cab">
        <div class="unidad-qr">${qrSVG(u.codigo || "", { tamano: 112 })}</div>
        <div class="ficha-titulo">
          <h2><span class="mono">${esc(u.codigo)}</span> · ${esc(u.modeloNombre || "")}</h2>
          <p class="tenue">${esc(nombreTipo(u.tipo))}${u.rolComponente ? ` · ${esc(nombrePieza(u.rolComponente))}` : ""} · Talle ${esc(u.talle || "—")} · ${esc(u.color || "")}${u.ubicacion ? ` · ${esc(u.ubicacion)}` : ""}</p>
          <div class="chips">${insigniaEstado(u.estado)}${u.anulado ? insignia("Anulada", "error") : ""}${r.sugerirOutlet ? insignia("Sugerida para outlet", "aviso") : ""}${u.estadoDesde ? `<span class="tenue chico">desde ${esc(fmtFechaHora(u.estadoDesde))}</span>` : ""}</div>
        </div>
        <div class="unidad-foto" data-foto></div>
      </div>
      ${r.sugerirOutlet ? `<div class="aviso aviso-aviso mb">${icon("alert")}<span>${esc(r.motivoOutlet)} Conviene pasarla a outlet (venta) o darla de baja.</span></div>` : ""}
      ${kpis([
        { titulo: "Usos", valor: `${r.usos}${r.limite ? ` <small>de ${r.limite}</small>` : ""}`, icono: "undo", tono: r.desgastePct >= 100 ? "aviso" : "info" },
        { titulo: "Costo de compra", valor: fmtGs(r.costo), icono: "dollar", tono: "neutro" },
        { titulo: "Ingresos", valor: fmtGs(r.ingresos), icono: "chart", tono: "ok" },
        { titulo: "Taller y tintorería", valor: fmtGs(r.costos), icono: "scissors", tono: "aviso" },
        { titulo: "ROI", valor: r.roiPct === null ? "—" : `${r.roiPct} %`, icono: "star", tono: r.roiPct === null ? "neutro" : r.roiPct >= 0 ? "ok" : "error" },
      ])}
      ${r.desgastePct !== null ? `<div class="barra-vida mt" title="Vida útil usada"><div style="width:${Math.min(100, r.desgastePct)}%"></div></div><p class="tenue chico">Vida útil usada: ${esc(String(r.desgastePct))} % · ${r.recuperado ? "ya recuperó su costo" : "todavía no recuperó su costo"}</p>` : ""}
      <div class="grid-2 mt">
        <div>
          <h3 class="card-titulo">${icon("ruler")} Medidas reales</h3>
          <p>${MEDIDAS_U.map((m) => `${esc(m[0].toUpperCase() + m.slice(1))}: <strong>${esc(u.medidas?.[m] ?? "—")}</strong>`).join(" · ")}</p>
          ${u.margenAjuste ? `<p class="tenue">Margen para ajustar: ${esc(u.margenAjuste)}</p>` : ""}
          ${u.notas ? `<p class="tenue">${esc(u.notas)}</p>` : ""}
        </div>
        <div>
          <h3 class="card-titulo">${icon("info")} Datos</h3>
          <p>Alta: ${esc(fmtFecha(u.fechaAlta))}${u.proveedor ? ` · ${esc(u.proveedor)}` : ""}<br>Valor de reposición: <strong>${esc(fmtGs(modelo?.valorReposicion || 0))}</strong></p>
        </div>
      </div>
      <h3 class="card-titulo mt">${icon("list")} Historial de estados</h3>
      <div data-hist>${cargando()}</div>`;
    const acciones = [];
    if (!u.anulado && puede("editar")) {
      acciones.push({ texto: "Cambiar estado", icono: "layers", onClick: ({ cerrar }) => { cerrar(); cambiarEstado(u); }, cierra: false });
      if (r.sugerirOutlet && estadosSiguientes(ctx.params, u.estado).includes("outlet")) acciones.push({ texto: "Pasar a outlet", icono: "tag", onClick: ({ cerrar }) => { cerrar(); cambiarEstado(u, "outlet"); }, cierra: false });
      acciones.push({ texto: "Modificar", icono: "edit", onClick: ({ cerrar }) => { cerrar(); editar(u); }, cierra: false });
    }
    if (!u.anulado && puede("anular")) acciones.push({ texto: "Anular", icono: "ban", clase: "btn-peligro", onClick: async ({ cerrar }) => { cerrar(); await anular(u); }, cierra: false });
    acciones.push({ texto: "Etiqueta QR", icono: "printer", onClick: () => imprimirEtiquetas(ctx, [u]), cierra: false });
    acciones.push({ texto: "Cerrar" });
    abrirModal({ titulo: "Prenda", ancho: "xl", contenido: cont2, acciones });

    const idFoto = u.foto || modelo?.fotos?.[0];
    if (idFoto) obtenerImagen(ctx, `empresas/${ctx.empresa.id}/imagenes`, idFoto).then((url) => { if (url) cont2.querySelector("[data-foto]").innerHTML = `<img src="${esc(url)}" alt="">`; });

    const hist = await ctx.db.listar(`empresas/${ctx.empresa.id}/historialUnidad`, { donde: [["unidadId", "==", u.id]], fresco: true }).catch(() => []);
    hist.sort((a, b) => String(b.fecha || b._en).localeCompare(String(a.fecha || a._en)));
    renderTabla(cont2.querySelector("[data-hist]"), {
      buscar: false,
      vacio: "Sin cambios de estado todavía.",
      columnas: [
        { titulo: "Fecha", campo: "fecha", formato: (v, h) => esc(fmtFechaHora(v || h._en)) },
        { titulo: "De", campo: "de", formato: (v) => insigniaEstado(v) },
        { titulo: "A", campo: "a", formato: (v) => insigniaEstado(v) },
        { titulo: "Motivo", campo: "motivo" },
        { titulo: "Origen", campo: "ref", valor: (h) => [h.ref?.tipo, h.ref?.numero].filter(Boolean).join(" ") },
        { titulo: "Por", campo: "_por" },
      ],
      filas: hist,
    });
  }

  async function porCodigo(codigo) {
    const c = String(codigo || "").trim().toUpperCase();
    if (!c) return;
    const u = unidades.find((x) => String(x.codigo).toUpperCase() === c && !x.anulado) || unidades.find((x) => String(x.codigo).toUpperCase() === c);
    if (!u) return toast(`No hay ninguna prenda con el código ${c}.`, "aviso");
    await ficha(u);
  }

  // ---------- Eventos ----------
  cont.querySelector('[data-accion="nuevo"]')?.addEventListener("click", () => editar());
  cont.querySelector('[data-accion="escanear"]')?.addEventListener("click", async () => porCodigo(await escanearCodigo({ titulo: "Escanear prenda" })));
  cont.querySelector('[data-accion="etiquetas"]')?.addEventListener("click", async () => {
    const lista = visibles();
    if (!lista.length) return toast("No hay prendas en la lista.", "aviso");
    const m = abrirModal({
      titulo: "Imprimir etiquetas QR",
      ancho: "md",
      contenido: `<p>Se imprimen las <strong>${lista.length}</strong> prendas de la lista (usá los filtros para elegir). Hoja A4 de 24 etiquetas (3 × 8, 70 × 37 mm).</p>
        <div class="campo" data-ayuda="Si la hoja de etiquetas autoadhesivas ya está empezada, indicá cuántas posiciones están usadas para empezar después." data-titulo="Saltear posiciones"><label for="et-desde">Saltear posiciones ya usadas</label><input id="et-desde" type="number" min="0" max="23" value="0"></div>
        <div class="etiqueta-muestra">${htmlEtiqueta(lista[0], ctx.empresa?.nombre || "")}</div>`,
      acciones: [{ texto: "Cancelar" }, { texto: "Imprimir", clase: "btn-primario", icono: "printer", onClick: ({ cuerpo }) => imprimirEtiquetas(ctx, lista, { desde: cuerpo.querySelector("#et-desde").value }) }],
    });
    return m;
  });
  cont.querySelector('[data-accion="csv"]')?.addEventListener("click", () => {
    const filas = visibles().map((u) => {
      const r = roiDe(u);
      return { codigo: u.codigo, modelo: u.modeloNombre, tipo: nombreTipo(u.tipo), pieza: nombrePieza(u.rolComponente), talle: u.talle, color: u.color, estado: nombreEstado(u.estado), usos: r.usos, limite: r.limite || "", costo: r.costo, ingresos: r.ingresos, gastos: r.costos, roi_pct: r.roiPct ?? "", alta: u.fechaAlta || "" };
    });
    descargarCSV(`prendas-${hoyISO()}.csv`, toCSV(filas, Object.keys(filas[0] || { codigo: "" }).map((campo) => ({ campo, titulo: campo }))));
  });
  cont.querySelectorAll("[data-f]").forEach((inp) => {
    const leer = () => {
      filtros = { ...filtros, [inp.dataset.f]: inp.type === "checkbox" ? inp.checked : inp.value };
      tabla?.setFilas(visibles());
    };
    inp.addEventListener("change", leer);
    if (inp.type === "text") inp.addEventListener("input", leer);
  });

  try {
    await recargar();
  } catch (e) {
    console.error(e);
    cont.querySelector("[data-tabla]").innerHTML = estadoVacio("No se pudo cargar", traducirError(e));
    return;
  }
  if (ctx.parametrosRuta?.nuevaDe && puede("crear")) editar(null, { modeloId: ctx.parametrosRuta.nuevaDe });
  else if (abrirId) {
    const u = unidades.find((x) => x.id === abrirId);
    if (u) ficha(u);
  } else if (abrirCodigo) porCodigo(abrirCodigo);
}
