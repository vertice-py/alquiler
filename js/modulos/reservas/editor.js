// Editor de reserva (nueva o modificación): cabecera con ayuda por campo, líneas de prendas, trajes por
// piezas, accesorios y kits, chequeo de disponibilidad y exclusividad en vivo, totales y confirmación.

import { FORM_RESERVA } from "./formulario.js";
import { FORM_CLIENTE } from "../clientes/formulario.js";
import { cargarDatos, revisarLineas, totalesDe, guardarReserva, rangoLinea } from "./operaciones.js";
import { disponible, conflictoExclusividad, normalizarEvento } from "./servicio.js";
import { precioParaFecha, garantiaSugerida, buscarUnidades } from "../catalogo/servicio.js";
import { impedimentosParaReservar, nombreCompleto, calcularScore, HISTORIAL_VACIO } from "../clientes/servicio.js";
import { renderFormulario, abrirFormulario } from "../../nucleo/formulario.js";
import { abrirModal, confirmar, toast, icon, insignia, opciones } from "../../nucleo/ui.js";
import { esc, fmtGs, fmtNum, parseNum, uid } from "../../nucleo/utils.js";
import { TIPOS_PRENDA, COMPONENTES_TRAJE, ESTADOS_UNIDAD } from "../../config.js";

const FUERA = ["vendida", "baja", "perdida", "outlet"];
const nombreTipo = (t) => TIPOS_PRENDA.find((x) => x.value === t)?.label || t || "";
const nombreRol = (r) => COMPONENTES_TRAJE.find((x) => x.value === r)?.label || r || "";

/** Cabecera del formulario ↔ documento de reserva. */
function valoresDesdeReserva(r) {
  return {
    clienteId: r.clienteId, clienteIdTexto: r.clienteNombre || "", tipo: r.tipo || "alquiler",
    eventoNombre: r.evento?.nombre || "", eventoInstitucion: r.evento?.institucion || "", eventoTipo: r.evento?.tipo || "", eventoLugar: r.evento?.lugar || "",
    fechaEvento: r.fechas?.evento || "", fechaPrueba: r.fechas?.prueba || "", horaPrueba: r.horaPrueba || "", fechaRetiro: r.fechas?.retiro || "", fechaDevolucion: r.fechas?.devolucion || "",
    entregaModo: r.entrega?.modo || "tienda", direccionEntrega: r.entrega?.direccion || "", direccionEntregaLat: r.entrega?.lat ?? null, direccionEntregaLng: r.entrega?.lng ?? null,
    extras: r.totales?.extras || "", descuento: r.totales?.descuento || "", motivoDescuento: r.motivoDescuento || "",
    garantiaManual: r.garantiaManual ?? "", precioCompra: r.precioCompra || "", observaciones: r.observaciones || "",
  };
}
function reservaDesdeValores(base, v, lineas) {
  return {
    ...base,
    clienteId: v.clienteId, tipo: v.tipo || "alquiler",
    evento: { nombre: v.eventoNombre || "", institucion: v.eventoInstitucion || "", tipo: v.eventoTipo || "", lugar: v.eventoLugar || "", fecha: v.fechaEvento || "" },
    fechas: { evento: v.fechaEvento || "", prueba: v.fechaPrueba || "", retiro: v.fechaRetiro || "", devolucion: v.fechaDevolucion || "" },
    horaPrueba: v.horaPrueba || "",
    entrega: { ...(base.entrega || {}), modo: v.entregaModo || "tienda", direccion: v.entregaModo === "delivery" ? v.direccionEntrega || "" : "", lat: v.entregaModo === "delivery" ? v.direccionEntregaLat ?? null : null, lng: v.entregaModo === "delivery" ? v.direccionEntregaLng ?? null : null },
    totales: { ...(base.totales || {}), extras: Number(v.extras) || 0, descuento: Number(v.descuento) || 0 },
    motivoDescuento: v.motivoDescuento || "",
    garantiaManual: v.garantiaManual === "" || v.garantiaManual === null || v.garantiaManual === undefined ? null : Number(v.garantiaManual),
    precioCompra: Number(v.precioCompra) || 0,
    observaciones: v.observaciones || "",
    lineas,
  };
}

/**
 * Abre el editor. opciones: { reserva (para modificar), valores (cabecera inicial, p. ej. desde un pedido web), alTerminar(id) }
 */
export async function abrirEditor(ctx, { reserva = null, valores = {}, alTerminar } = {}) {
  let datos = await cargarDatos(ctx);
  const base = reserva ? JSON.parse(JSON.stringify(reserva)) : { estado: "presupuesto" };
  let lineas = (base.lineas || []).map((l) => ({ ...l, _k: uid() }));
  const editandoConfirmada = reserva && reserva.estado !== "presupuesto";
  const puedeCrear = ctx.puede("reservas.crear") || ctx.puede("reservas.editar");

  const cont = document.createElement("div");
  cont.className = "editor-reserva";
  cont.innerHTML = `
    <p class="pista-ayuda">${icon("info")}<span>Doble clic (o F1) sobre un campo para ver qué cargar. Primero elegí la clienta y la fecha del evento: así el sistema te muestra qué prendas están libres.</span></p>
    <div class="fila-botones fin">${ctx.puede("clientes.crear") ? `<button type="button" class="btn btn-fantasma btn-chico" data-nueva-clienta>${icon("plus")}<span>Nueva clienta</span></button>` : ""}</div>
    <div data-cabecera></div>
    <div class="card-titulo mt">${icon("hanger")}<span>Prendas y productos</span></div>
    <div class="fila-botones">
      <button type="button" class="btn btn-secundario btn-chico" data-agregar="unidad">${icon("hanger")}<span>Agregar prenda</span></button>
      <button type="button" class="btn btn-secundario btn-chico" data-agregar="traje">${icon("layers")}<span>Traje por piezas</span></button>
      <button type="button" class="btn btn-secundario btn-chico" data-agregar="producto">${icon("tag")}<span>Accesorio / producto</span></button>
      <button type="button" class="btn btn-secundario btn-chico" data-agregar="kit">${icon("box")}<span>Kit</span></button>
      <button type="button" class="btn btn-fantasma btn-chico" data-agregar="scan">${icon("scan")}<span>Escanear QR</span></button>
    </div>
    <div data-lineas class="reserva-lineas"></div>
    <div data-alertas></div>
    <div data-totales class="reserva-totales"></div>`;

  const acciones = [{ texto: "Cancelar" }];
  if (puedeCrear && !editandoConfirmada) acciones.push({ texto: reserva ? "Guardar presupuesto" : "Guardar como presupuesto", icono: "file", onClick: () => guardar(false) });
  if (puedeCrear) acciones.push({ texto: editandoConfirmada ? "Guardar cambios" : "Confirmar reserva", clase: "btn-primario", icono: "check", onClick: () => guardar(!editandoConfirmada) });
  const modal = abrirModal({ titulo: reserva ? `Reserva ${reserva.numero || ""}` : "Nueva reserva", ancho: "xl", contenido: cont, acciones });

  const cab = renderFormulario(cont.querySelector("[data-cabecera]"), FORM_RESERVA, ctx, { ...valoresDesdeReserva(base), ...valores }, {
    alCambiar: (campo) => {
      if (campo === "fechaEvento") repreciar();
      pintar();
    },
  });

  const actual = () => reservaDesdeValores(base, cab.valores(), lineas.map(({ _k, ...l }) => l));
  const fechas = () => actual().fechas;
  const clienta = () => datos.clientes.find((c) => c.id === cab.valores().clienteId);

  function repreciar() {
    const f = cab.valores().fechaEvento;
    if (!f) return;
    for (const l of lineas) {
      if (l.tipo !== "unidad" || l.precioManual || l.componenteSinPrecio) continue;
      const m = datos.modelos.find((x) => x.id === l.modeloId);
      if (m) l.precio = precioParaFecha(m, f, ctx.params.tarifas).precio;
    }
  }

  function estadoLinea(l) {
    if (l.tipo !== "unidad") return "";
    const u = datos.unidades.find((x) => x.id === l.unidadId);
    if (!u) return insignia("No existe", "error");
    if (FUERA.includes(u.estado)) return insignia(ESTADOS_UNIDAD[u.estado]?.nombre || u.estado, "error");
    const f = fechas();
    if (!f.evento) return insignia("Falta fecha", "neutro");
    const r = rangoLinea(ctx, l, u, f);
    const d = disponible(datos.bloqueos, u.id, r.desde, r.hasta, base.id);
    return d.libre ? `${insignia("Libre", "ok")}<small class="tenue"> ${esc(r.desde.slice(5))} → ${esc(r.hasta.slice(5))}</small>` : insignia("Ocupada", "error");
  }

  function pintarLineas() {
    const div = cont.querySelector("[data-lineas]");
    if (!lineas.length) {
      div.innerHTML = `<p class="tenue vacio-lineas">Todavía no agregaste prendas.</p>`;
      return;
    }
    div.innerHTML = `<div class="tabla-scroll"><table class="tabla"><thead><tr><th>Código</th><th>Descripción</th><th>Talle</th><th>Color</th><th class="der">Cant.</th><th class="der">Precio</th><th class="der">Garantía</th><th>Disponibilidad</th><th></th></tr></thead><tbody>
      ${lineas.map((l) => `<tr data-k="${esc(l._k)}">
        <td><strong>${esc(l.codigo || "")}</strong>${l.grupo ? `<br><small class="tenue">${esc(l.grupo)}</small>` : ""}</td>
        <td>${esc(l.descripcion || "")}${(l.ajustes || []).length ? `<br><small>${esc(l.ajustes.length)} ajuste(s)</small>` : ""}</td>
        <td>${esc(l.talle || "")}</td><td>${esc(l.color || "")}</td>
        <td class="der">${l.tipo === "unidad" ? "1" : `<input type="number" min="1" step="1" class="input-chico" data-cant value="${esc(l.cantidad || 1)}">`}</td>
        <td class="der"><input type="text" inputmode="numeric" class="input-dinero input-chico" data-precio value="${esc(fmtNum(l.precio || 0))}"></td>
        <td class="der">${esc(fmtNum(l.garantia || 0))}</td>
        <td>${estadoLinea(l)}</td>
        <td class="acciones"><button type="button" class="btn-icon peligro" data-quitar title="Quitar">${icon("trash")}</button></td>
      </tr>`).join("")}</tbody></table></div>`;
    div.querySelectorAll("tr[data-k]").forEach((tr) => {
      const l = lineas.find((x) => x._k === tr.dataset.k);
      tr.querySelector("[data-quitar]").addEventListener("click", () => {
        lineas = l.grupo ? lineas.filter((x) => x.grupo !== l.grupo) : lineas.filter((x) => x !== l);
        pintar();
      });
      tr.querySelector("[data-precio]").addEventListener("change", (e) => { l.precio = parseNum(e.target.value) || 0; l.precioManual = true; pintar(); });
      tr.querySelector("[data-cant]")?.addEventListener("change", (e) => { l.cantidad = Math.max(1, Math.round(Number(e.target.value) || 1)); pintar(); });
    });
  }

  function pintarAlertas() {
    const r = actual();
    const div = cont.querySelector("[data-alertas]");
    const avisos = [];
    const c = clienta();
    if (c) {
      for (const x of impedimentosParaReservar(c, ctx.params.politicas)) avisos.push(["error", x]);
    }
    if (r.fechas.evento && lineas.length) {
      const { problemas, exclusividad } = revisarLineas(ctx, { ...r, id: base.id }, datos);
      for (const p of problemas) avisos.push(["error", p]);
      for (const p of exclusividad) avisos.push(["aviso", `Exclusividad: ${p}`]);
    }
    if (r.fechas.retiro && r.fechas.evento && r.fechas.retiro > r.fechas.evento) avisos.push(["error", "El retiro es después del evento."]);
    div.innerHTML = avisos.length ? `<div class="alertas-reserva">${avisos.map(([t, m]) => `<div class="alerta alerta-${t}">${icon(t === "error" ? "alert" : "info")}<span>${esc(m)}</span></div>`).join("")}</div>` : "";
  }

  function pintarTotales() {
    const t = totalesDe(ctx, actual());
    cont.querySelector("[data-totales]").innerHTML = `
      <div><span>Alquiler</span><strong>${esc(fmtGs(t.alquiler))}</strong></div>
      ${t.diasExtra ? `<div><span>${esc(t.diasExtra)} día(s) extra</span><strong>${esc(fmtGs(t.recargoDias))}</strong></div>` : ""}
      ${t.extras ? `<div><span>Extras</span><strong>${esc(fmtGs(t.extras))}</strong></div>` : ""}
      ${t.descuento ? `<div><span>Descuento</span><strong>-${esc(fmtGs(t.descuento))}</strong></div>` : ""}
      <div class="total"><span>Total (IVA incl.)</span><strong>${esc(fmtGs(t.total))}</strong></div>
      <div><span>Seña sugerida (${esc(ctx.params.politicas?.senaPct ?? 30)}%)</span><strong>${esc(fmtGs(t.sena))}</strong></div>
      <div><span>Garantía (no se factura)</span><strong>${esc(fmtGs(t.garantia))}</strong></div>`;
  }

  function pintar() {
    pintarLineas();
    pintarAlertas();
    pintarTotales();
  }

  function lineaUnidad(u, extra = {}) {
    const m = datos.modelos.find((x) => x.id === u.modeloId) || {};
    const f = cab.valores().fechaEvento;
    return {
      _k: uid(), tipo: "unidad", unidadId: u.id, modeloId: u.modeloId || "", codigo: u.codigo || "", tipoPrenda: u.tipo || m.tipo || "",
      descripcion: `${m.nombre || u.modeloNombre || "Prenda"}${u.rolComponente ? ` — ${nombreRol(u.rolComponente)}` : ""}`,
      talle: u.talle || "", color: u.color || "", cantidad: 1,
      precio: f ? precioParaFecha(m, f, ctx.params.tarifas).precio : Number(m.precios?.base) || 0,
      garantia: garantiaSugerida({ valorReposicion: u.valorReposicion || m.valorReposicion }, { ...ctx.params.tarifas, garantiaMinima: 0 }),
      valorReposicion: Number(u.valorReposicion || m.valorReposicion) || 0,
      ajustes: [],
      ...extra,
    };
  }

  function estadoUnidadParaFechas(u) {
    const f = fechas();
    if (FUERA.includes(u.estado) || u.anulado) return { ok: false, texto: ESTADOS_UNIDAD[u.estado]?.nombre || "Fuera de circulación", tono: "error" };
    if (lineas.some((l) => l.unidadId === u.id)) return { ok: false, texto: "Ya agregada", tono: "neutro" };
    if (!f.evento) return { ok: true, texto: ESTADOS_UNIDAD[u.estado || "disponible"]?.nombre || "", tono: "neutro" };
    const r = rangoLinea(ctx, {}, u, f);
    const d = disponible(datos.bloqueos, u.id, r.desde, r.hasta, base.id);
    if (!d.libre) return { ok: false, texto: `Ocupada ${d.choques[0].desde.slice(5)}→${d.choques[0].hasta.slice(5)}`, tono: "error" };
    const ev = cab.valores().eventoNombre;
    const exc = ev ? conflictoExclusividad(datos.bloqueos, normalizarEvento(ev, f.evento), u.modeloId, u.color, { modo: ctx.params.politicas?.exclusividadPorEvento || "modelo", excluirReservaId: base.id }) : [];
    if (exc.length) return { ok: true, texto: "Libre · mismo modelo en el evento", tono: "aviso" };
    return { ok: true, texto: "Libre", tono: "ok" };
  }

  function elegirUnidad() {
    const caja = document.createElement("div");
    const tipos = [...new Set(datos.unidades.map((u) => u.tipo).filter(Boolean))];
    caja.innerHTML = `
      <div class="filtros-linea">
        <input type="search" data-f="texto" placeholder="Código, modelo, color…" aria-label="Buscar">
        <select data-f="tipo"><option value="">Todos los tipos</option>${tipos.map((t) => `<option value="${esc(t)}">${esc(nombreTipo(t))}</option>`).join("")}</select>
        <input type="text" data-f="talle" placeholder="Talle" maxlength="8" aria-label="Talle">
        <input type="text" data-f="color" placeholder="Color" maxlength="30" aria-label="Color">
        <label class="casilla"><input type="checkbox" data-f="libres" checked> Sólo libres para la fecha</label>
      </div>
      <div data-res class="lista-unidades"></div>`;
    const m = abrirModal({ titulo: "Agregar prenda", ancho: "lg", contenido: caja, acciones: [{ texto: "Cerrar" }] });
    const pintarRes = () => {
      const f = Object.fromEntries([...caja.querySelectorAll("[data-f]")].map((x) => [x.dataset.f, x.type === "checkbox" ? x.checked : x.value]));
      const lista = buscarUnidades(datos.unidades, { texto: f.texto, tipo: f.tipo, talle: f.talle, color: f.color, soloCirculacion: true })
        .filter((u) => !u.rolComponente || f.texto)
        .map((u) => ({ u, e: estadoUnidadParaFechas(u) }))
        .filter((x) => !f.libres || x.e.ok)
        .slice(0, 80);
      caja.querySelector("[data-res]").innerHTML = lista.length
        ? `<table class="tabla"><thead><tr><th>Código</th><th>Modelo</th><th>Tipo</th><th>Talle</th><th>Color</th><th>Estado</th><th></th></tr></thead><tbody>${lista.map(({ u, e }) => `<tr><td><strong>${esc(u.codigo || "")}</strong></td><td>${esc(u.modeloNombre || "")}${u.rolComponente ? ` · ${esc(nombreRol(u.rolComponente))}` : ""}</td><td>${esc(nombreTipo(u.tipo))}</td><td>${esc(u.talle || "")}</td><td>${esc(u.color || "")}</td><td>${insignia(e.texto, e.tono)}</td><td>${e.ok ? `<button type="button" class="btn btn-primario btn-chico" data-id="${esc(u.id)}">${icon("plus")}<span>Agregar</span></button>` : ""}</td></tr>`).join("")}</tbody></table>`
        : `<p class="tenue">No hay prendas que coincidan${f.libres ? " libres para esas fechas" : ""}.</p>`;
      caja.querySelectorAll("[data-id]").forEach((b) => b.addEventListener("click", () => {
        const u = datos.unidades.find((x) => x.id === b.dataset.id);
        lineas.push(lineaUnidad(u));
        pintar();
        toast(`${u.codigo} agregada.`);
        pintarRes();
      }));
    };
    caja.querySelectorAll("[data-f]").forEach((x) => x.addEventListener("input", pintarRes));
    pintarRes();
    return m;
  }

  function elegirTraje() {
    const conjuntos = datos.modelos.filter((m) => m.esConjunto && !m.anulado);
    if (!conjuntos.length) return toast("No hay modelos de traje (conjunto) cargados en Prendas.", "aviso");
    const caja = document.createElement("div");
    caja.innerHTML = `<div class="campo"><label>Modelo de traje</label><select data-modelo>${opciones(conjuntos.map((m) => ({ value: m.id, label: m.nombre })), "", { vacio: "Elegí el modelo" })}</select></div><div data-piezas></div>`;
    const pintarPiezas = () => {
      const m = conjuntos.find((x) => x.id === caja.querySelector("[data-modelo]").value);
      const div = caja.querySelector("[data-piezas]");
      if (!m) { div.innerHTML = ""; return; }
      const comps = (m.componentes || []).length ? m.componentes : COMPONENTES_TRAJE.map((c) => ({ rol: c.value, obligatorio: false }));
      div.innerHTML = `<p class="tenue">Cada pieza es una unidad con su propio QR y talle. Elegí una por pieza (las opcionales se pueden dejar vacías).</p>
        <div class="form-grid">${comps.map((c) => {
          const libres = datos.unidades.filter((u) => u.modeloId === m.id && u.rolComponente === c.rol).map((u) => ({ u, e: estadoUnidadParaFechas(u) })).filter((x) => x.e.ok);
          return `<div class="campo"><label>${esc(nombreRol(c.rol))}${c.obligatorio ? ' <span class="req">*</span>' : ""}</label><select data-rol="${esc(c.rol)}" data-obl="${c.obligatorio ? 1 : 0}">${opciones(libres.map(({ u }) => ({ value: u.id, label: `${u.codigo} · talle ${u.talle || "—"} · ${u.color || ""}` })), "", { vacio: libres.length ? "—" : "Sin piezas libres" })}</select></div>`;
        }).join("")}</div>`;
    };
    caja.querySelector("[data-modelo]").addEventListener("change", pintarPiezas);
    abrirModal({
      titulo: "Traje por piezas", ancho: "md", contenido: caja,
      acciones: [{ texto: "Cancelar" }, {
        texto: "Agregar traje", clase: "btn-primario", icono: "plus",
        onClick: () => {
          const m = conjuntos.find((x) => x.id === caja.querySelector("[data-modelo]").value);
          if (!m) throw new Error("Elegí el modelo.");
          const sel = [...caja.querySelectorAll("[data-rol]")];
          const falta = sel.find((s) => s.dataset.obl === "1" && !s.value);
          if (falta) throw new Error(`Falta elegir: ${nombreRol(falta.dataset.rol)}.`);
          const elegidas = sel.filter((s) => s.value).map((s) => datos.unidades.find((u) => u.id === s.value));
          if (!elegidas.length) throw new Error("Elegí al menos una pieza.");
          const grupo = `Traje ${lineas.filter((l) => l.grupo).map((l) => l.grupo).filter((g, i, a) => a.indexOf(g) === i).length + 1}`;
          const f = cab.valores().fechaEvento;
          const precio = f ? precioParaFecha(m, f, ctx.params.tarifas).precio : Number(m.precios?.base) || 0;
          // Precio, garantía y valor de reposición del conjunto van en la primera pieza (salvo que la pieza tenga valor propio).
          elegidas.forEach((u, i) => lineas.push(lineaUnidad(u, i === 0 ? { grupo, precio } : { grupo, precio: 0, componenteSinPrecio: true, garantia: 0, valorReposicion: Number(u.valorReposicion) || 0 })));
          pintar();
        },
      }],
    });
  }

  function elegirProducto() {
    const prods = datos.productos.filter((p) => !p.anulado && p.activo !== false && p.alquilable !== false);
    if (!prods.length) return toast("No hay accesorios o productos alquilables cargados.", "aviso");
    const caja = document.createElement("div");
    caja.innerHTML = `<div class="form-grid"><div class="campo ancho-2"><label>Producto</label><select data-p>${opciones(prods.map((p) => ({ value: p.id, label: `${p.codigo ? `${p.codigo} · ` : ""}${p.nombre} · ${fmtGs(p.precioAlquiler || 0)}` })), "", { vacio: "Elegí" })}</select></div><div class="campo"><label>Cantidad</label><input type="number" min="1" value="1" data-c></div></div>`;
    abrirModal({
      titulo: "Accesorio / producto", ancho: "md", contenido: caja,
      acciones: [{ texto: "Cancelar" }, {
        texto: "Agregar", clase: "btn-primario", icono: "plus",
        onClick: () => {
          const p = prods.find((x) => x.id === caja.querySelector("[data-p]").value);
          if (!p) throw new Error("Elegí el producto.");
          const cant = Math.max(1, Math.round(Number(caja.querySelector("[data-c]").value) || 1));
          const stock = Number(p.stock?.[ctx.sucursal?.id]) ;
          if (Number.isFinite(stock) && stock < cant) toast(`Atención: hay ${stock} en esta sucursal.`, "aviso");
          lineas.push({ _k: uid(), tipo: "producto", productoId: p.id, codigo: p.codigo || "", descripcion: p.nombre, cantidad: cant, precio: Number(p.precioAlquiler) || 0, garantia: 0, valorReposicion: Number(p.valorReposicion) || 0 });
          pintar();
        },
      }],
    });
  }

  function elegirKit() {
    const kits = datos.kits.filter((k) => !k.anulado);
    if (!kits.length) return toast("No hay kits cargados (Accesorios y productos → Kits).", "aviso");
    const caja = document.createElement("div");
    caja.innerHTML = `<div class="campo"><label>Kit</label><select data-k>${opciones(kits.map((k) => ({ value: k.id, label: `${k.nombre} · ${fmtGs(k.precioAlquiler || 0)}` })), "", { vacio: "Elegí" })}</select></div>`;
    abrirModal({
      titulo: "Kit de accesorios", ancho: "sm", contenido: caja,
      acciones: [{ texto: "Cancelar" }, {
        texto: "Agregar", clase: "btn-primario", icono: "plus",
        onClick: () => {
          const k = kits.find((x) => x.id === caja.querySelector("[data-k]").value);
          if (!k) throw new Error("Elegí el kit.");
          const items = (k.items || []).map((i) => ({ productoId: i.productoId, cantidad: Number(i.cantidad) || 1, nombre: datos.productos.find((p) => p.id === i.productoId)?.nombre || "" }));
          lineas.push({ _k: uid(), tipo: "kit", kitId: k.id, codigo: k.codigo || "KIT", descripcion: `${k.nombre} (${items.map((i) => `${i.cantidad}× ${i.nombre}`).join(", ")})`, items, cantidad: 1, precio: Number(k.precioAlquiler) || 0, garantia: 0 });
          pintar();
        },
      }],
    });
  }

  async function escanear() {
    try {
      const { escanearCodigo } = await import("../../nucleo/qr.js");
      const codigo = String((await escanearCodigo({ titulo: "Escaneá el QR de la prenda" })) || "").trim();
      if (!codigo) return;
      const u = datos.unidades.find((x) => (x.codigo || "").toUpperCase() === codigo.toUpperCase());
      if (!u) return toast(`No hay una prenda con el código ${codigo}.`, "error");
      const e = estadoUnidadParaFechas(u);
      if (!e.ok) return toast(`${u.codigo}: ${e.texto}.`, "error");
      lineas.push(lineaUnidad(u));
      pintar();
    } catch (err) {
      toast(err, "error");
    }
  }

  cont.querySelectorAll("[data-agregar]").forEach((b) => b.addEventListener("click", () => ({ unidad: elegirUnidad, traje: elegirTraje, producto: elegirProducto, kit: elegirKit, scan: escanear })[b.dataset.agregar]()));
  cont.querySelector("[data-nueva-clienta]")?.addEventListener("click", () => {
    abrirFormulario(ctx, FORM_CLIENTE, {
      titulo: "Nueva clienta", ancho: "xl", valores: { tipoDocumento: "ci", genero: "dama" },
      alGuardar: async (d) => {
        const doc = { ...d, historial: { ...HISTORIAL_VACIO }, score: calcularScore({}, d), nombreBusqueda: `${nombreCompleto(d)} ${d.documento || ""}`.toLowerCase() };
        const id = await ctx.db.guardar(ctx.rutaEmpresa("clientes"), doc, null, { modulo: "clientes", accion: "alta de clienta", resumen: `${nombreCompleto(d)} · ${d.documento || ""}` });
        datos = await cargarDatos(ctx);
        cab.set("clienteId", id);
        const t = cont.querySelector('[data-busqueda="clienteId"] .busqueda-texto');
        if (t) t.value = nombreCompleto(d);
        pintar();
        toast("Clienta creada.");
      },
    });
  });

  async function guardar(confirmarla) {
    const v = cab.leer(); // valida obligatorios (lanza Error y marca los campos)
    let r = reservaDesdeValores(base, v, lineas.map(({ _k, ...l }) => l));
    if (valores.solicitudId && !base.id) r.solicitudId = valores.solicitudId; // pedido web que origina la reserva
    const autorizacion = {};
    if (confirmarla || editandoConfirmada) {
      const c = clienta();
      const ci = c ? impedimentosParaReservar(c, ctx.params.politicas).find((x) => x.includes("cédula")) : "";
      if (ci) throw new Error(`${ci} Cargala en la ficha de la clienta (Clientas) o guardá la reserva como presupuesto.`);
      const imp = c ? impedimentosParaReservar(c, ctx.params.politicas).filter((x) => !x.includes("cédula")) : [];
      const { exclusividad } = revisarLineas(ctx, { ...r, id: base.id }, datos);
      if ((imp.length || exclusividad.length) && ctx.puede("reservas.aprobar")) {
        const ok = await confirmar(`Atención:\n${[...imp, ...exclusividad.map((x) => `Exclusividad: ${x}`)].join("\n")}\n\n¿Autorizás la reserva igual? Queda registrado a tu nombre.`, { titulo: "Autorizar excepción", textoOk: "Autorizar" });
        if (!ok) return false;
        autorizacion.impedimentos = imp.length > 0;
        autorizacion.exclusividad = exclusividad.length > 0;
      }
    }
    const id = await guardarReserva(ctx, r, { confirmar: confirmarla, autorizacion });
    toast(confirmarla ? "Reserva confirmada." : "Reserva guardada.");
    alTerminar?.(id);
  }

  pintar();
  return modal;
}
