// Modelos de prenda: alta/modificación, fotos, precios por temporada, trajes por piezas y publicación
// en el catálogo web (publico/{e}/catalogo/{modeloId} + copia de las fotos en publico/{e}/fotos).

import { FORM_MODELO } from "./formulario.js";
import { bloqueosPublicos } from "../reservas/servicio.js";
import { componentesDesdeValores, valoresDesdeComponentes, listaDesdeTexto, datosPublicosModelo, precioParaFecha, garantiaSugerida, ESTADOS_FUERA_DE_CIRCULACION } from "./servicio.js";
import { abrirFormulario } from "../../nucleo/formulario.js";
import { obtenerImagen } from "../../nucleo/imagen.js";
import { renderTabla, cargando, estadoVacio, toast, insignia, pedirMotivo, abrirModal, icon, kpis, boton } from "../../nucleo/ui.js";
import { esc, fmtGs, uid, hoyISO } from "../../nucleo/utils.js";
import { TIPOS_PRENDA, TIPOS_EVENTO, ESTADOS_UNIDAD } from "../../config.js";
import { traducirError } from "../../nucleo/auth.js";

const nombreTipo = (t) => TIPOS_PRENDA.find((x) => x.value === t)?.label || t || "—";
const FOTOS = ["foto1", "foto2", "foto3", "foto4"];

/** Documento guardado → valores del formulario. */
function aValores(m) {
  return {
    ...m,
    coloresTexto: (m.colores || []).join(", "),
    precioBase: m.precios?.base ?? null,
    precioOpcionCompra: m.precios?.opcionCompra ?? null,
    precioVenta: m.precios?.venta ?? null,
    precioTemporadaAlta: m.precioTemporadaAlta ?? null,
    ...Object.fromEntries(FOTOS.map((f, i) => [f, m.fotos?.[i] || ""])),
    ...valoresDesdeComponentes(m.componentes || []),
  };
}

/** Valores del formulario → documento. */
function aDocumento(ctx, v) {
  const temporadas = ctx.params?.tarifas?.temporadas || [];
  const alta = Number(v.precioTemporadaAlta) || 0;
  const doc = {
    codigo: v.codigo || "",
    nombre: v.nombre,
    tipo: v.tipo,
    disenador: v.disenador || "",
    evento: v.evento || "",
    colores: listaDesdeTexto(v.coloresTexto),
    descripcion: v.descripcion || "",
    esConjunto: v.tipo === "traje" && v.esConjunto === true,
    componentes: v.tipo === "traje" && v.esConjunto === true ? componentesDesdeValores(v) : [],
    precios: { base: Number(v.precioBase) || 0, opcionCompra: Number(v.precioOpcionCompra) || 0, venta: Number(v.precioVenta) || 0 },
    precioTemporadaAlta: alta || null,
    preciosTemporada: alta ? Object.fromEntries(temporadas.map((t) => [t.id, alta])) : {},
    valorReposicion: Number(v.valorReposicion) || 0,
    limiteUsos: Number(v.limiteUsos) || null,
    fotos: FOTOS.map((f) => v[f]).filter(Boolean),
    publicar: v.publicar === true,
    mostrarPrecioVenta: v.mostrarPrecioVenta === true,
    descripcionPublica: v.descripcionPublica || "",
    activo: v.activo !== false,
    nombreBusqueda: `${v.nombre} ${v.codigo || ""}`.toLowerCase(),
  };
  if (doc.esConjunto && !doc.componentes.length) throw new Error("Un traje por piezas necesita al menos una pieza incluida u opcional.");
  return doc;
}

/**
 * Operaciones para publicar (o despublicar) un modelo en el catálogo web.
 * Copia las fotos que falten a publico/{e}/fotos (mismo id) y escribe publico/{e}/catalogo/{id} fusionando
 * (no toca "bloqueos", que mantiene reservas). Si no está publicado y nunca lo estuvo, no hace nada.
 */
export async function opsPublicacion(ctx, modelo, unidades) {
  const rutaCat = `publico/${ctx.empresa.id}/catalogo`;
  const rutaFotos = `publico/${ctx.empresa.id}/fotos`;
  const previo = await ctx.db.obtener(rutaCat, modelo.id).catch(() => null);
  if (!modelo.publicar && !previo) return [];
  const datos = datosPublicosModelo(modelo, unidades, ctx.params?.tarifas);
  // Ocupación sin datos de personas (fechas y talle), para que el catálogo web filtre por fecha desde el primer día.
  const bloqueos = await ctx.db.listar(`empresas/${ctx.empresa.id}/bloqueos`, { donde: [["modeloId", "==", modelo.id]], fresco: true }).catch(() => []);
  Object.assign(datos, bloqueosPublicos(bloqueos, unidades, modelo.id, hoyISO()));
  const ops = [];
  if (datos.activo) {
    // El catálogo web lista con miniaturas (van en el mismo documento del modelo) y pide la foto grande
    // (publico/{e}/fotos/{id}) sólo al abrir la ficha.
    const validas = [];
    const minis = [];
    for (const fotoId of datos.fotos) {
      const ya = await ctx.db.obtener(rutaFotos, fotoId).catch(() => null);
      const original = await ctx.db.obtener(`empresas/${ctx.empresa.id}/imagenes`, fotoId).catch(() => null);
      if (!original?.dataUrl || original.anulado) continue;
      const vigente = ya && !ya.anulado && ya.dataUrl && ya.dataUrl === original.dataUrl;
      if (!vigente) ops.push({ ruta: rutaFotos, id: fotoId, doc: { dataUrl: original.dataUrl, ancho: original.ancho || 0, alto: original.alto || 0, mini: original.mini || "", modeloId: modelo.id } });
      validas.push(fotoId);
      minis.push(original.mini || "");
    }
    datos.fotos = validas;
    datos.minis = minis;
  }
  ops.push({ ruta: rutaCat, id: modelo.id, doc: datos });
  return ops;
}

// «Describir desde la foto» con Gemini (si la empresa lo activó): propone nombre, descripciones, colores y tipo
// a partir de la foto 1. No guarda nada: completa el formulario para revisar.
async function botonDescribir(ctx, api) {
  const { iaDisponible, describirPrenda } = await import("../plataforma/ia.js");
  if (!iaDisponible(ctx)) return;
  const b = document.createElement("button");
  b.type = "button";
  b.className = "btn btn-secundario btn-chico boton-ia-form";
  b.innerHTML = `<span>✦ Describir desde la foto</span>`;
  b.title = "Gemini mira la foto 1 y propone nombre, descripción, colores y tipo. Revisá antes de guardar.";
  api.raiz.before(b);
  b.addEventListener("click", async () => {
    const fotoId = api.valores().foto1;
    if (!fotoId) return toast("Subí primero la foto 1.", "aviso");
    b.disabled = true;
    b.querySelector("span").textContent = "✦ Mirando la foto…";
    try {
      const url = await obtenerImagen(ctx, `empresas/${ctx.empresa.id}/imagenes`, fotoId);
      const r = await describirPrenda(ctx, url);
      const v = api.valores();
      if (!v.nombre && r.nombre) api.set("nombre", r.nombre);
      if (r.descripcion) api.set("descripcionPublica", r.descripcion);
      const interna = [r.tela && `Tela: ${r.tela}`, r.detalles && `Detalles: ${r.detalles}`].filter(Boolean).join(". ");
      if (interna && !v.descripcion) api.set("descripcion", interna);
      const campoColor = api.def.campos.find((c) => /^colores/.test(c.id || ""));
      if (campoColor && Array.isArray(r.colores) && r.colores.length && !v[campoColor.id]) api.set(campoColor.id, r.colores.join(", "));
      if (r.tipo && api.def.campos.find((c) => c.id === "tipo")?.opciones?.some?.((o) => o.value === r.tipo)) api.set("tipo", r.tipo);
      toast("Listo: revisá lo que propuso Gemini antes de guardar.", "ok", 6000);
    } catch (e) {
      toast(e.message || e, "aviso", 8000);
    } finally {
      b.disabled = false;
      b.querySelector("span").textContent = "✦ Describir desde la foto";
    }
  });
}

function resumenModelo(m) {
  return `${m.nombre}${m.codigo ? ` (${m.codigo})` : ""}`;
}

async function guardarModelo(ctx, valores, fila, unidades) {
  const doc = aDocumento(ctx, valores);
  const id = fila?.id || uid();
  const modelo = { ...fila, ...doc, id };
  const ops = [{ ruta: `empresas/${ctx.empresa.id}/modelos`, id, doc, nuevo: !fila }];
  // Si cambió el tipo o el nombre, las unidades llevan una copia (para listar sin cruzar datos).
  if (fila && (fila.nombre !== doc.nombre || fila.tipo !== doc.tipo)) {
    for (const u of unidades.filter((x) => x.modeloId === id && !x.anulado).slice(0, 300)) ops.push({ ruta: `empresas/${ctx.empresa.id}/unidades`, id: u.id, doc: { modeloNombre: doc.nombre, tipo: doc.tipo } });
  }
  ops.push(...(await opsPublicacion(ctx, modelo, unidades)));
  await ctx.db.escribir(ops, { modulo: "catalogo", accion: fila ? "modificación de modelo" : "alta de modelo", resumen: resumenModelo(doc) });
  return id;
}

async function fichaModelo(ctx, m, unidades) {
  const propias = unidades.filter((u) => u.modeloId === m.id && !u.anulado);
  const porEstado = {};
  for (const u of propias) porEstado[u.estado || "disponible"] = (porEstado[u.estado || "disponible"] || 0) + 1;
  const ingresos = propias.reduce((s, u) => s + (Number(u.ingresosAcum) || 0), 0);
  const costo = propias.reduce((s, u) => s + (Number(u.costo) || 0) + (Number(u.costosAcum) || 0), 0);
  const hoy = hoyISO();
  const precioHoy = precioParaFecha(m, hoy, ctx.params?.tarifas);
  const cont = document.createElement("div");
  cont.innerHTML = `
    <div class="ficha-cab">
      <div class="modelo-fotos" data-fotos>${(m.fotos || []).map(() => `<div class="modelo-foto">${cargando("")}</div>`).join("") || `<div class="modelo-foto vacia">${icon("image")}</div>`}</div>
      <div class="ficha-titulo">
        <h2>${esc(m.nombre)}</h2>
        <p class="tenue">${esc(nombreTipo(m.tipo))}${m.codigo ? ` · ${esc(m.codigo)}` : ""}${m.disenador ? ` · ${esc(m.disenador)}` : ""}</p>
        <div class="chips">${m.publicar ? insignia("En el catálogo web", "acento") : insignia("No publicado", "neutro")}${m.activo === false ? insignia("Inactivo", "aviso") : ""}${m.esConjunto ? insignia("Traje por piezas", "info") : ""}${(m.colores || []).map((c) => insignia(c, "neutro")).join("")}</div>
      </div>
    </div>
    ${kpis([
      { titulo: "Prendas físicas", valor: String(propias.length), icono: "hanger", tono: "info" },
      { titulo: "Disponibles", valor: String(porEstado.disponible || 0), icono: "check", tono: "ok" },
      { titulo: "Precio hoy", valor: `${fmtGs(precioHoy.precio)}${precioHoy.temporada ? ` <small>${esc(precioHoy.temporada)}</small>` : ""}`, icono: "tag", tono: "acento" },
      { titulo: "Garantía sugerida", valor: fmtGs(garantiaSugerida(m, ctx.params?.tarifas)), icono: "shield", tono: "neutro" },
      { titulo: "Ingresos vs. costo", valor: `${fmtGs(ingresos)} <small>/ ${fmtGs(costo)}</small>`, icono: "chart", tono: ingresos >= costo && costo ? "ok" : "aviso" },
    ])}
    ${m.esConjunto ? `<p class="mt"><strong>Piezas:</strong> ${(m.componentes || []).map((c) => esc(`${c.rol}${c.obligatorio ? "" : " (opcional)"}`)).join(", ")}</p>` : ""}
    <h3 class="card-titulo mt">${icon("list")} Prendas de este modelo</h3>
    <div data-t></div>`;
  const modal = abrirModal({
    titulo: "Modelo",
    ancho: "xl",
    contenido: cont,
    acciones: [
      ...(ctx.puede("catalogo.crear") ? [{ texto: "Agregar prenda física", icono: "plus", onClick: () => { ctx.navegar(`catalogo?nuevaDe=${encodeURIComponent(m.id)}`); } }] : []),
      { texto: "Cerrar" },
    ],
  });
  renderTabla(cont.querySelector("[data-t]"), {
    buscar: false,
    vacio: "Todavía no hay prendas físicas de este modelo.",
    columnas: [
      { titulo: "Código", campo: "codigo", formato: (v) => `<strong>${esc(v)}</strong>` },
      { titulo: "Pieza", campo: "rolComponente" },
      { titulo: "Talle", campo: "talle" },
      { titulo: "Color", campo: "color" },
      { titulo: "Estado", campo: "estado", formato: (v) => insignia(ESTADOS_UNIDAD[v || "disponible"]?.nombre || v, ESTADOS_UNIDAD[v || "disponible"]?.tono) },
      { titulo: "Usos", campo: "usos", alinear: "der" },
    ],
    filas: propias,
    alClick: (u) => { modal.cerrar(); ctx.navegar(`catalogo?id=${encodeURIComponent(u.id)}`); },
  });
  const caja = cont.querySelector("[data-fotos]");
  if ((m.fotos || []).length) {
    const urls = await Promise.all(m.fotos.map((f) => obtenerImagen(ctx, `empresas/${ctx.empresa.id}/imagenes`, f)));
    caja.innerHTML = urls.map((u) => (u ? `<div class="modelo-foto"><img src="${esc(u)}" alt=""></div>` : "")).join("") || `<div class="modelo-foto vacia">${icon("image")}</div>`;
  }
}

export async function montarModelos(cont, ctx) {
  const puede = (a) => ctx.puede(`catalogo.${a}`);
  let filtros = { texto: "", tipo: "", web: "", verAnulados: false };
  cont.innerHTML = `
    <div class="card filtros no-imprimir">
      <label>Tipo<select data-f="tipo"><option value="">Todos</option>${TIPOS_PRENDA.map((t) => `<option value="${esc(t.value)}">${esc(t.label)}</option>`).join("")}</select></label>
      <label>Catálogo web<select data-f="web"><option value="">Todos</option><option value="si">Publicados</option><option value="no">No publicados</option></select></label>
      <label class="switch switch-chico"><input type="checkbox" data-f="verAnulados"><span class="switch-pista"></span><span class="switch-texto">Ver anulados</span></label>
      <span class="flex-1"></span>
      ${puede("crear") ? boton("Nuevo modelo", { icono: "plus", clase: "btn-primario", accion: "nuevo" }) : ""}
    </div>
    <div class="card" data-tabla>${cargando()}</div>`;
  let modelos = [];
  let unidades = [];
  let tabla;

  const visibles = () =>
    modelos
      .filter((m) => (filtros.verAnulados ? true : !m.anulado))
      .filter((m) => !filtros.tipo || m.tipo === filtros.tipo)
      .filter((m) => !filtros.web || (filtros.web === "si" ? m.publicar : !m.publicar))
      .sort((a, b) => String(a.nombre).localeCompare(String(b.nombre), "es"));

  const contar = (m) => {
    const p = unidades.filter((u) => u.modeloId === m.id && !u.anulado && !ESTADOS_FUERA_DE_CIRCULACION.includes(u.estado));
    return { total: p.length, disp: p.filter((u) => (u.estado || "disponible") === "disponible").length };
  };

  const editar = (fila = null) =>
    abrirFormulario(ctx, FORM_MODELO, {
      titulo: fila ? "Modificar modelo" : "Nuevo modelo",
      valores: fila ? aValores(fila) : { tipo: "fiesta", activo: true },
      ancho: "xl",
      alMontar: (api) => botonDescribir(ctx, api),
      alGuardar: async (v) => {
        const id = await guardarModelo(ctx, v, fila, unidades);
        toast(fila ? "Modelo guardado." : "Modelo creado. Ahora cargá sus prendas físicas.");
        await recargar();
        return id;
      },
    });

  const anular = async (m) => {
    const p = unidades.filter((u) => u.modeloId === m.id && !u.anulado);
    if (p.length) return toast(`Este modelo tiene ${p.length} prenda(s) física(s) activas. Anulá o dales de baja primero.`, "aviso", 6000);
    const motivo = await pedirMotivo("¿Anular este modelo? No se borra: queda registrado quién lo anuló y por qué.", { titulo: "Anular modelo", textoOk: "Anular", obligatorio: true });
    if (motivo === null) return;
    const ops = [{ ruta: `empresas/${ctx.empresa.id}/modelos`, id: m.id, doc: { anulado: true, motivoAnulacion: motivo, anuladoPor: ctx.usuario?.email || "", anuladoEn: new Date().toISOString(), publicar: false } }];
    ops.push(...(await opsPublicacion(ctx, { ...m, anulado: true, publicar: false }, unidades)));
    await ctx.db.escribir(ops, { modulo: "catalogo", accion: "anulación de modelo", resumen: resumenModelo(m) });
    toast("Modelo anulado.");
    await recargar();
  };

  async function recargar() {
    [modelos, unidades] = await Promise.all([
      ctx.db.listar(`empresas/${ctx.empresa.id}/modelos`, { fresco: true }),
      ctx.db.listar(`empresas/${ctx.empresa.id}/unidades`, { fresco: true }),
    ]);
    if (!tabla) {
      tabla = renderTabla(cont.querySelector("[data-tabla]"), {
        vacio: "Todavía no hay modelos. Empezá con \"Nuevo modelo\".",
        filaClase: (f) => (f.anulado ? "fila-anulada" : ""),
        columnas: [
          { titulo: "Modelo", campo: "nombre", formato: (v, m) => `<strong>${esc(v)}</strong>${m.codigo ? ` <small class="tenue">${esc(m.codigo)}</small>` : ""}${m.anulado ? ` ${insignia("Anulado", "error")}` : ""}` },
          { titulo: "Tipo", campo: "tipo", valor: (m) => nombreTipo(m.tipo) },
          { titulo: "Para", campo: "evento", valor: (m) => TIPOS_EVENTO.find((e) => e.value === m.evento)?.label || "" },
          { titulo: "Colores", campo: "colores", valor: (m) => (m.colores || []).join(", ") },
          { titulo: "Alquiler", campo: "precios", alinear: "der", valor: (m) => Number(m.precios?.base) || 0, formato: (v) => esc(fmtGs(v)) },
          { titulo: "Prendas", campo: "id", alinear: "der", valor: (m) => contar(m).total, formato: (v, m) => esc(`${contar(m).disp} disp. / ${v}`) },
          { titulo: "Web", campo: "publicar", formato: (v) => (v ? insignia("Publicado", "acento") : "") },
        ],
        filas: visibles(),
        acciones: [
          ...(puede("editar") ? [{ icono: "edit", titulo: "Modificar", visible: (m) => !m.anulado, onClick: (m) => editar(m) }] : []),
          ...(puede("anular") ? [{ icono: "ban", titulo: "Anular", peligro: true, visible: (m) => !m.anulado, onClick: (m) => anular(m).catch((e) => toast(e, "error", 6000)) }] : []),
        ],
        alClick: (m) => fichaModelo(ctx, m, unidades),
      });
    } else tabla.setFilas(visibles());
  }

  cont.querySelector('[data-accion="nuevo"]')?.addEventListener("click", () => editar());
  cont.querySelectorAll("[data-f]").forEach((inp) =>
    inp.addEventListener("change", () => {
      filtros = { ...filtros, [inp.dataset.f]: inp.type === "checkbox" ? inp.checked : inp.value };
      tabla?.setFilas(visibles());
    })
  );
  await recargar().catch((e) => {
    console.error(e);
    cont.querySelector("[data-tabla]").innerHTML = estadoVacio("No se pudo cargar", traducirError(e));
  });
}
