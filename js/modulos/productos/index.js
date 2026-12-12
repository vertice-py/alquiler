// Accesorios y productos por cantidad: artículos con stock por sucursal, movimientos (compra, ajuste,
// pérdida, traslado) y kits/combos.
//   #/productos · #/productos?vista=movimientos · #/productos?vista=kits

import { FORM_PRODUCTO, FORM_MOVIMIENTO, FORM_KIT, CATEGORIAS_PRODUCTO } from "./formulario.js";
import { stockEn, stockTotal, bajoMinimo, opMovimientoStock, cantidadConSigno, MOTIVOS_STOCK, disponibleKit, precioSueltoKit, validarItemsKit } from "./servicio.js";
import { abrirFormulario, renderFormulario } from "../../nucleo/formulario.js";
import { tablaEditable } from "../../nucleo/tablaEditable.js";
import { encabezado, renderTabla, cargando, estadoVacio, toast, insignia, pedirMotivo, abrirModal, icon, kpis, boton } from "../../nucleo/ui.js";
import { esc, fmtGs, fmtFechaHora, uid } from "../../nucleo/utils.js";
import { traducirError } from "../../nucleo/auth.js";

const nombreCat = (c) => CATEGORIAS_PRODUCTO.find((x) => x.value === c)?.label || c || "—";
const nombreMotivo = (m) => MOTIVOS_STOCK.find((x) => x.value === m)?.label || m || "";

export default {
  async montar(cont, ctx) {
    const vista = ["movimientos", "kits"].includes(ctx.parametrosRuta?.vista) ? ctx.parametrosRuta.vista : "productos";
    cont.innerHTML = `
      ${encabezado("Accesorios y productos", "Artículos que se manejan por cantidad (carteras, aros, enaguas, corbatas…), con stock por sucursal y combos. Las prendas únicas con QR están en Prendas.")}
      <div class="tabs mb" role="tablist">
        <button type="button" class="tab ${vista === "productos" ? "activo" : ""}" data-vista="productos">${icon("tag")}<span>Artículos</span></button>
        <button type="button" class="tab ${vista === "movimientos" ? "activo" : ""}" data-vista="movimientos">${icon("list")}<span>Movimientos de stock</span></button>
        <button type="button" class="tab ${vista === "kits" ? "activo" : ""}" data-vista="kits">${icon("layers")}<span>Kits y combos</span></button>
      </div>
      <div data-cuerpo>${cargando()}</div>`;
    cont.querySelectorAll("[data-vista]").forEach((b) => b.addEventListener("click", () => { if (b.dataset.vista !== vista) ctx.navegar(b.dataset.vista === "productos" ? "productos" : `productos?vista=${b.dataset.vista}`); }));
    const cuerpo = cont.querySelector("[data-cuerpo]");
    try {
      if (vista === "movimientos") await vistaMovimientos(cuerpo, ctx);
      else if (vista === "kits") await vistaKits(cuerpo, ctx);
      else await vistaProductos(cuerpo, ctx);
    } catch (e) {
      console.error(e);
      cuerpo.innerHTML = estadoVacio("No se pudo cargar", traducirError(e));
    }
  },
};

const rutaP = (ctx) => `empresas/${ctx.empresa.id}/productos`;
const nombreSuc = (ctx, id) => (ctx.sucursales || []).find((s) => s.id === id)?.nombre || id || "—";

// ---------------------------------------------------------------- Artículos
async function vistaProductos(cont, ctx) {
  const puede = (a) => ctx.puede(`productos.${a}`);
  let filtros = { categoria: "", uso: "", bajo: false, verAnulados: false };
  cont.innerHTML = `
    <div data-kpis></div>
    <div class="card filtros no-imprimir">
      <label>Categoría<select data-f="categoria"><option value="">Todas</option>${CATEGORIAS_PRODUCTO.map((c) => `<option value="${esc(c.value)}">${esc(c.label)}</option>`).join("")}</select></label>
      <label>Uso<select data-f="uso"><option value="">Todos</option><option value="alquiler">Se alquila</option><option value="venta">Se vende</option></select></label>
      <label class="switch switch-chico"><input type="checkbox" data-f="bajo"><span class="switch-pista"></span><span class="switch-texto">Bajo mínimo</span></label>
      <label class="switch switch-chico"><input type="checkbox" data-f="verAnulados"><span class="switch-pista"></span><span class="switch-texto">Ver anulados</span></label>
      <span class="flex-1"></span>
      ${puede("crear") || puede("editar") ? boton("Movimiento", { icono: "layers", accion: "mov", titulo: "Compra, ajuste, pérdida o traslado" }) : ""}
      ${puede("crear") ? boton("Nuevo artículo", { icono: "plus", clase: "btn-primario", accion: "nuevo" }) : ""}
    </div>
    <div class="card" data-tabla>${cargando()}</div>`;
  let productos = [];
  let tabla;
  const sucs = ctx.sucursales || [];

  const visibles = () => {
    const bajos = new Set(bajoMinimo(productos, sucs).map((b) => b.producto.id));
    return productos
      .filter((p) => (filtros.verAnulados ? true : !p.anulado))
      .filter((p) => !filtros.categoria || p.categoria === filtros.categoria)
      .filter((p) => !filtros.uso || (filtros.uso === "alquiler" ? p.alquilable : p.vendible))
      .filter((p) => !filtros.bajo || bajos.has(p.id))
      .sort((a, b) => String(a.nombre).localeCompare(String(b.nombre), "es"));
  };

  async function recargar() {
    productos = await ctx.db.listar(rutaP(ctx), { fresco: true });
    const activos = productos.filter((p) => !p.anulado && p.activo !== false);
    const bajos = bajoMinimo(activos, sucs);
    cont.querySelector("[data-kpis]").innerHTML = kpis([
      { titulo: "Artículos activos", valor: String(activos.length), icono: "tag", tono: "info" },
      { titulo: "Unidades en stock", valor: String(activos.reduce((s, p) => s + stockTotal(p), 0)), icono: "box", tono: "ok" },
      { titulo: "Valor del stock (costo)", valor: fmtGs(activos.reduce((s, p) => s + stockTotal(p) * (Number(p.costo) || 0), 0)), icono: "dollar", tono: "neutro" },
      { titulo: "Bajo mínimo", valor: String(bajos.length), icono: "alert", tono: bajos.length ? "aviso" : "ok" },
    ]);
    const bajosIds = new Set(bajos.map((b) => `${b.producto.id}|${b.sucursalId}`));
    if (!tabla) {
      tabla = renderTabla(cont.querySelector("[data-tabla]"), {
        vacio: "Todavía no hay artículos. Empezá con \"Nuevo artículo\".",
        filaClase: (p) => (p.anulado ? "fila-anulada" : ""),
        columnas: [
          { titulo: "Código", campo: "codigo", formato: (v) => `<span class="mono">${esc(v)}</span>` },
          { titulo: "Artículo", campo: "nombre", formato: (v, p) => `<strong>${esc(v)}</strong>${p.color ? ` <small class="tenue">${esc(p.color)}</small>` : ""}${p.activo === false ? ` ${insignia("Inactivo", "aviso")}` : ""}${p.anulado ? ` ${insignia("Anulado", "error")}` : ""}` },
          { titulo: "Categoría", campo: "categoria", valor: (p) => nombreCat(p.categoria) },
          { titulo: "Uso", campo: "alquilable", ordenable: false, formato: (v, p) => `${p.alquilable ? insignia("Alquiler", "info") : ""}${p.vendible ? insignia("Venta", "ok") : ""}` },
          { titulo: "Alquiler", campo: "precioAlquiler", alinear: "der", formato: (v, p) => (p.alquilable ? esc(fmtGs(v || 0)) : "") },
          { titulo: "Venta", campo: "precioVenta", alinear: "der", formato: (v, p) => (p.vendible ? esc(fmtGs(v || 0)) : "") },
          {
            titulo: "Stock", campo: "stock", alinear: "der", valor: (p) => stockTotal(p),
            formato: (v, p) => (sucs.length > 1 ? sucs.map((s) => `<span class="stock-chip ${bajosIds.has(`${p.id}|${s.id}`) ? "bajo" : ""}" title="${esc(s.nombre)}">${esc(s.nombre.slice(0, 12))}: <strong>${esc(String(stockEn(p, s.id)))}</strong></span>`).join("") : `<span class="stock-chip ${sucs[0] && bajosIds.has(`${p.id}|${sucs[0].id}`) ? "bajo" : ""}"><strong>${esc(String(v))}</strong></span>`),
          },
        ],
        filas: visibles(),
        acciones: [
          ...(puede("crear") || puede("editar") ? [{ icono: "layers", titulo: "Movimiento de stock", visible: (p) => !p.anulado, onClick: (p) => movimiento(p) }] : []),
          ...(puede("editar") ? [{ icono: "edit", titulo: "Modificar", visible: (p) => !p.anulado, onClick: (p) => editar(p) }] : []),
          ...(puede("anular") ? [{ icono: "ban", titulo: "Anular", peligro: true, visible: (p) => !p.anulado, onClick: (p) => anular(p) }] : []),
        ],
        alClick: (p) => fichaProducto(ctx, p),
      });
    } else tabla.setFilas(visibles());
  }

  const editar = (fila = null) =>
    abrirFormulario(ctx, FORM_PRODUCTO, {
      titulo: fila ? "Modificar artículo" : "Nuevo artículo",
      valores: fila || { alquilable: true, activo: true, iva: "10", sucursalInicial: ctx.sucursal?.id || sucs[0]?.id || "" },
      ancho: "lg",
      alGuardar: async (v) => {
        const codigo = String(v.codigo || "").trim().toUpperCase();
        if (codigo && productos.some((p) => p.id !== fila?.id && !p.anulado && String(p.codigo).toUpperCase() === codigo)) throw new Error(`El código ${codigo} ya lo tiene otro artículo.`);
        const doc = {
          codigo, nombre: v.nombre, categoria: v.categoria || "", color: v.color || "", talle: v.talle || "",
          alquilable: v.alquilable === true, vendible: v.vendible === true,
          precioAlquiler: Number(v.precioAlquiler) || 0, precioVenta: Number(v.precioVenta) || 0, costo: Number(v.costo) || 0,
          valorReposicion: Number(v.valorReposicion) || 0, iva: v.iva || "10", stockMinimo: Number(v.stockMinimo) || 0,
          notas: v.notas || "", activo: v.activo !== false, nombreBusqueda: `${v.nombre} ${codigo}`.toLowerCase(),
        };
        if (!doc.alquilable && !doc.vendible) throw new Error("Marcá si el artículo se alquila, se vende o ambas.");
        if (fila) {
          await ctx.db.guardar(rutaP(ctx), doc, fila.id, { modulo: "productos", accion: "modificación de artículo", resumen: doc.nombre });
        } else {
          const id = uid();
          const producto = { id, ...doc, stock: {} };
          const ops = [{ ruta: rutaP(ctx), id, doc: { ...doc, stock: {} }, nuevo: true }];
          const inicial = Number(v.stockInicial) || 0;
          if (inicial > 0) {
            const suc = v.sucursalInicial || ctx.sucursal?.id || sucs[0]?.id;
            if (!suc) throw new Error("Elegí la sucursal del stock inicial.");
            const movs = opMovimientoStock(ctx, producto, suc, inicial, "compra", { tipo: "alta" }, { nota: "Stock inicial" });
            ops[0].doc.stock = movs[0].doc.stock;
            ops.push(movs[1]);
          }
          await ctx.db.escribir(ops, { modulo: "productos", accion: "alta de artículo", resumen: `${doc.nombre}${inicial ? ` · stock inicial ${inicial}` : ""}` });
        }
        toast("Artículo guardado.");
        await recargar();
      },
    });

  const movimiento = (producto = null) =>
    abrirFormulario(ctx, FORM_MOVIMIENTO, {
      titulo: "Movimiento de stock",
      valores: { motivo: "compra", sucursalId: ctx.sucursal?.id || sucs[0]?.id || "", productoId: producto?.id || "", productoIdTexto: producto ? `${producto.nombre}${producto.codigo ? ` (${producto.codigo})` : ""}` : "" },
      ancho: "md",
      alGuardar: async (v) => {
        const p = await ctx.db.obtener(rutaP(ctx), v.productoId);
        if (!p) throw new Error("Elegí el artículo de la lista.");
        const prod = { ...p, id: v.productoId };
        const ops = [];
        if (v.motivo === "traslado") {
          ops.push(...opMovimientoStock(ctx, prod, v.sucursalId, -Math.abs(v.cantidad), "traslado", { tipo: "traslado", destino: v.sucursalDestino }, { nota: v.nota }));
          const destino = opMovimientoStock(ctx, prod, v.sucursalDestino, Math.abs(v.cantidad), "traslado", { tipo: "traslado", origen: v.sucursalId }, { nota: v.nota });
          ops.splice(0, 1); // el stock final de ambos lados queda en el segundo op de producto
          ops.push(...destino);
        } else {
          ops.push(...opMovimientoStock(ctx, prod, v.sucursalId, cantidadConSigno(v.motivo, v.cantidad), v.motivo, { tipo: "manual" }, { nota: v.nota, permitirNegativo: false }));
        }
        await ctx.db.escribir(ops, { modulo: "productos", accion: `movimiento de stock: ${nombreMotivo(v.motivo)}`, resumen: `${p.nombre} · ${v.cantidad} · ${nombreSuc(ctx, v.sucursalId)}${v.motivo === "traslado" ? ` → ${nombreSuc(ctx, v.sucursalDestino)}` : ""}` });
        toast("Stock actualizado.");
        await recargar();
      },
    });

  async function anular(p) {
    if (stockTotal(p) > 0) return toast(`Todavía hay ${stockTotal(p)} unidades en stock. Registrá la baja con un movimiento antes de anular.`, "aviso", 6000);
    const motivo = await pedirMotivo(`¿Anular "${p.nombre}"? No se borra: queda registrado quién lo anuló y por qué.`, { titulo: "Anular artículo", textoOk: "Anular", obligatorio: true });
    if (motivo === null) return;
    await ctx.db.anular(rutaP(ctx), p.id, motivo, { modulo: "productos", resumen: p.nombre });
    toast("Artículo anulado.");
    await recargar();
  }

  cont.querySelector('[data-accion="nuevo"]')?.addEventListener("click", () => editar());
  cont.querySelector('[data-accion="mov"]')?.addEventListener("click", () => movimiento());
  cont.querySelectorAll("[data-f]").forEach((inp) => inp.addEventListener("change", () => { filtros = { ...filtros, [inp.dataset.f]: inp.type === "checkbox" ? inp.checked : inp.value }; tabla?.setFilas(visibles()); }));
  await recargar();
}

async function fichaProducto(ctx, p) {
  const cont = document.createElement("div");
  cont.innerHTML = `
    <div class="ficha-cab"><div class="ficha-titulo"><h2>${esc(p.nombre)}</h2><p class="tenue">${esc(p.codigo || "")} · ${esc(nombreCat(p.categoria))}${p.color ? ` · ${esc(p.color)}` : ""}</p></div></div>
    ${kpis([
      { titulo: "Stock total", valor: String(stockTotal(p)), icono: "box", tono: "info" },
      ...(p.alquilable ? [{ titulo: "Alquiler", valor: fmtGs(p.precioAlquiler || 0), icono: "tag", tono: "acento" }] : []),
      ...(p.vendible ? [{ titulo: "Venta", valor: fmtGs(p.precioVenta || 0), icono: "cart", tono: "ok" }] : []),
      { titulo: "Reposición", valor: fmtGs(p.valorReposicion || 0), icono: "shield", tono: "neutro" },
    ])}
    <p class="mt">${(ctx.sucursales || []).map((s) => `<span class="stock-chip">${esc(s.nombre)}: <strong>${esc(String(stockEn(p, s.id)))}</strong></span>`).join("")}</p>
    <h3 class="card-titulo mt">${icon("list")} Últimos movimientos</h3><div data-t>${cargando()}</div>`;
  abrirModal({ titulo: "Artículo", ancho: "lg", contenido: cont, acciones: [{ texto: "Cerrar" }] });
  const movs = await ctx.db.listar(`empresas/${ctx.empresa.id}/movimientosStock`, { donde: [["productoId", "==", p.id]], fresco: true }).catch(() => []);
  movs.sort((a, b) => String(b.fecha || b._en).localeCompare(String(a.fecha || a._en)));
  renderTabla(cont.querySelector("[data-t]"), {
    buscar: false,
    vacio: "Sin movimientos.",
    porPagina: 50,
    columnas: [
      { titulo: "Fecha", campo: "fecha", formato: (v, m) => esc(fmtFechaHora(v || m._en)) },
      { titulo: "Motivo", campo: "motivo", valor: (m) => nombreMotivo(m.motivo) },
      { titulo: "Sucursal", campo: "sucursalId", valor: (m) => nombreSuc(ctx, m.sucursalId) },
      { titulo: "Cantidad", campo: "cantidad", alinear: "der", formato: (v) => `<span class="${v < 0 ? "texto-error" : "texto-ok"}">${esc(v > 0 ? `+${v}` : String(v))}</span>` },
      { titulo: "Queda", campo: "stockResultante", alinear: "der" },
      { titulo: "Detalle", campo: "nota", valor: (m) => [m.nota, m.ref?.numero].filter(Boolean).join(" · ") },
      { titulo: "Por", campo: "_por" },
    ],
    filas: movs,
  });
}

// ---------------------------------------------------------------- Movimientos
async function vistaMovimientos(cont, ctx) {
  cont.innerHTML = `
    <div class="card filtros no-imprimir">
      <label>Motivo<select data-f="motivo"><option value="">Todos</option>${MOTIVOS_STOCK.map((m) => `<option value="${esc(m.value)}">${esc(m.label)}</option>`).join("")}</select></label>
      <label>Desde<input type="date" data-f="desde"></label>
      <label>Hasta<input type="date" data-f="hasta"></label>
    </div>
    <div class="card" data-tabla>${cargando()}</div>`;
  const movs = (await ctx.db.listar(`empresas/${ctx.empresa.id}/movimientosStock`, { fresco: true })).sort((a, b) => String(b.fecha || b._en).localeCompare(String(a.fecha || a._en)));
  let f = { motivo: "", desde: "", hasta: "" };
  const visibles = () => movs.filter((m) => (!f.motivo || m.motivo === f.motivo) && (!f.desde || String(m.fecha).slice(0, 10) >= f.desde) && (!f.hasta || String(m.fecha).slice(0, 10) <= f.hasta));
  const tabla = renderTabla(cont.querySelector("[data-tabla]"), {
    vacio: "Todavía no hay movimientos de stock.",
    columnas: [
      { titulo: "Fecha", campo: "fecha", formato: (v, m) => esc(fmtFechaHora(v || m._en)) },
      { titulo: "Artículo", campo: "productoNombre", formato: (v, m) => `<strong>${esc(v)}</strong> <small class="tenue mono">${esc(m.codigo || "")}</small>` },
      { titulo: "Motivo", campo: "motivo", valor: (m) => nombreMotivo(m.motivo) },
      { titulo: "Sucursal", campo: "sucursalId", valor: (m) => nombreSuc(ctx, m.sucursalId) },
      { titulo: "Cantidad", campo: "cantidad", alinear: "der", formato: (v) => `<span class="${v < 0 ? "texto-error" : "texto-ok"}">${esc(v > 0 ? `+${v}` : String(v))}</span>` },
      { titulo: "Queda", campo: "stockResultante", alinear: "der" },
      { titulo: "Detalle", campo: "nota", valor: (m) => [m.nota, m.ref?.numero].filter(Boolean).join(" · ") },
      { titulo: "Por", campo: "_por" },
    ],
    filas: visibles(),
  });
  cont.querySelectorAll("[data-f]").forEach((inp) => inp.addEventListener("change", () => { f = { ...f, [inp.dataset.f]: inp.value }; tabla.setFilas(visibles()); }));
}

// ---------------------------------------------------------------- Kits
async function vistaKits(cont, ctx) {
  const puede = (a) => ctx.puede(`productos.${a}`);
  const rutaK = `empresas/${ctx.empresa.id}/kits`;
  cont.innerHTML = `
    <div class="card filtros no-imprimir"><p class="tenue flex-1">Un kit agrupa accesorios que se alquilan juntos con un precio de combo. Al reservar se agrega el kit y en la entrega se escanea cada artículo por separado.</p>
      ${puede("crear") ? boton("Nuevo kit", { icono: "plus", clase: "btn-primario", accion: "nuevo" }) : ""}</div>
    <div class="card" data-tabla>${cargando()}</div>`;
  let kits = [];
  let productos = [];
  let tabla;
  const sucId = ctx.sucursal?.id || ctx.sucursales?.[0]?.id || "";

  async function recargar() {
    [kits, productos] = await Promise.all([ctx.db.listar(rutaK, { fresco: true }), ctx.db.listar(rutaP(ctx), { fresco: true })]);
    const filas = kits.filter((k) => !k.anulado).sort((a, b) => String(a.nombre).localeCompare(String(b.nombre), "es"));
    if (!tabla) {
      tabla = renderTabla(cont.querySelector("[data-tabla]"), {
        vacio: "Todavía no hay kits.",
        columnas: [
          { titulo: "Kit", campo: "nombre", formato: (v, k) => `<strong>${esc(v)}</strong>${k.activo === false ? ` ${insignia("Inactivo", "aviso")}` : ""}` },
          { titulo: "Contiene", campo: "items", valor: (k) => (k.items || []).map((i) => `${i.cantidad > 1 ? `${i.cantidad}× ` : ""}${productos.find((p) => p.id === i.productoId)?.nombre || "?"}`).join(", ") },
          { titulo: "Precio combo", campo: "precioAlquiler", alinear: "der", formato: (v) => esc(fmtGs(v || 0)) },
          { titulo: "Sueltos", campo: "id", alinear: "der", valor: (k) => precioSueltoKit(k, productos), formato: (v) => `<span class="tenue">${esc(fmtGs(v))}</span>` },
          { titulo: "Se pueden armar", campo: "id", alinear: "der", valor: (k) => disponibleKit(k, productos, sucId), formato: (v) => insignia(String(v), v > 0 ? "ok" : "aviso") },
        ],
        filas,
        acciones: [
          ...(puede("editar") ? [{ icono: "edit", titulo: "Modificar", onClick: (k) => editar(k) }] : []),
          ...(puede("anular") ? [{ icono: "ban", titulo: "Anular", peligro: true, onClick: (k) => anular(k) }] : []),
        ],
        alClick: (k) => (puede("editar") ? editar(k) : null),
      });
    } else tabla.setFilas(filas);
  }

  function editar(kit = null) {
    const caja = document.createElement("div");
    caja.innerHTML = `<p class="pista-ayuda">${icon("info")}<span>Doble clic (o F1) sobre un campo para ver qué cargar.</span></p><div data-f></div><h3 class="card-titulo mt">${icon("list")} Artículos del kit</h3><div data-items></div><p class="tenue mt" data-suelto></p>`;
    const alquilables = productos.filter((p) => !p.anulado && p.activo !== false && p.alquilable);
    const f = renderFormulario(caja.querySelector("[data-f]"), FORM_KIT, ctx, kit || { activo: true });
    const actualizarSuelto = (filas) => { caja.querySelector("[data-suelto]").textContent = `Sueltos costarían ${fmtGs(precioSueltoKit({ items: filas }, productos))}.`; };
    const items = tablaEditable(caja.querySelector("[data-items]"), {
      columnas: [
        { id: "productoId", etiqueta: "Artículo", tipo: "seleccion", opciones: alquilables.map((p) => ({ value: p.id, label: `${p.nombre}${p.codigo ? ` (${p.codigo})` : ""}` })), ayuda: "Accesorio que forma parte del combo. Sólo aparecen los marcados como \"Se alquila\"." },
        { id: "cantidad", etiqueta: "Cantidad", tipo: "numero", ancho: "110px", ayuda: "Cuántas unidades de ese artículo lleva el kit." },
      ],
      filas: kit?.items?.length ? kit.items : [{ productoId: "", cantidad: 1 }],
      nuevaFila: () => ({ productoId: "", cantidad: 1 }),
      textoAgregar: "Agregar artículo",
      alCambiar: actualizarSuelto,
    });
    actualizarSuelto(items.filas());
    abrirModal({
      titulo: kit ? "Modificar kit" : "Nuevo kit",
      ancho: "lg",
      contenido: caja,
      acciones: [
        { texto: "Cancelar" },
        {
          texto: "Guardar", clase: "btn-primario", icono: "check",
          onClick: async () => {
            const v = f.leer();
            const lista = validarItemsKit(items.filas(), productos);
            const doc = { nombre: v.nombre, precioAlquiler: Number(v.precioAlquiler) || 0, descripcion: v.descripcion || "", activo: v.activo !== false, items: lista };
            await ctx.db.guardar(rutaK, doc, kit?.id || null, { modulo: "productos", accion: kit ? "modificación de kit" : "alta de kit", resumen: doc.nombre });
            toast("Kit guardado.");
            await recargar();
          },
        },
      ],
    });
  }

  async function anular(k) {
    const motivo = await pedirMotivo(`¿Anular el kit "${k.nombre}"?`, { titulo: "Anular kit", textoOk: "Anular", obligatorio: true });
    if (motivo === null) return;
    await ctx.db.anular(rutaK, k.id, motivo, { modulo: "productos", resumen: k.nombre });
    toast("Kit anulado.");
    await recargar();
  }

  cont.querySelector('[data-accion="nuevo"]')?.addEventListener("click", () => editar());
  await recargar();
}
