// Ventas: venta directa de prendas (nuevas o de outlet) y de productos por cantidad.
// Al confirmar: la prenda pasa a "vendida" (con historial), el stock baja, la compra suma al historial de la
// clienta y la venta queda "por facturar" y "por cobrar" (Facturación y Caja).

import { FORM_VENTA, COLUMNAS_LINEAS_VENTA } from "./formulario.js";
import { motivoNoVendible, precioSugerido, stockDe, totalVenta, validarVenta, opsVenta, motivoNoAnulable, opsAnularVenta } from "./servicio.js";
import { datosPublicosModelo } from "../catalogo/servicio.js";
import { renderFormulario } from "../../nucleo/formulario.js";
import { tablaEditable } from "../../nucleo/tablaEditable.js";
import { siguienteNumero } from "../../nucleo/numeracion.js";
import { escanearCodigo } from "../../nucleo/qr.js";
import { imprimirHtml } from "../../nucleo/imprimir.js";
import { encabezado, boton, renderTabla, insignia, abrirModal, toast, cargando, pedirMotivo, icon, kpis, estadoVacio } from "../../nucleo/ui.js";
import { esc, fmtGs, fmtFecha, hoyISO, normalizar, uid } from "../../nucleo/utils.js";

export default {
  async montar(cont, ctx) {
    const ruta = (c) => ctx.rutaEmpresa(c);
    let ventas = [];
    let cobros = [];
    cont.innerHTML = `${encabezado("Ventas", "Venta de prendas nuevas, de outlet y de productos. Después se cobra en Caja y se factura en Facturación.", ctx.puede("ventas.crear") ? boton("Nueva venta", { icono: "plus", clase: "btn-primario", accion: "nueva" }) : "")}
      <div data-kpis></div><div class="card" data-tabla>${cargando()}</div>`;

    async function recargar() {
      [ventas, cobros] = await Promise.all([
        ctx.db.listar(ruta("ventas"), { fresco: true }),
        ctx.db.listar(ruta("cobros"), { fresco: true }).catch(() => []),
      ]);
      const mes = hoyISO().slice(0, 7);
      const vivas = ventas.filter((v) => !v.anulado);
      const delMes = vivas.filter((v) => String(v.fecha).startsWith(mes));
      const cobrado = (v) => cobros.filter((c) => c.ventaId === v.id && !c.anulado && c.estado !== "anulado").reduce((a, c) => a + (Number(c.monto) || 0), 0);
      cont.querySelector("[data-kpis]").innerHTML = kpis([
        { titulo: "Vendido en el mes", valor: fmtGs(delMes.reduce((a, v) => a + (Number(v.total) || 0), 0)), icono: "cart", tono: "ok" },
        { titulo: "Ventas del mes", valor: String(delMes.length), icono: "list", tono: "info" },
        { titulo: "Sin facturar", valor: String(vivas.filter((v) => !v.facturaId).length), icono: "receipt", tono: "aviso" },
        { titulo: "Saldo por cobrar", valor: fmtGs(vivas.reduce((a, v) => a + Math.max(0, (Number(v.total) || 0) - cobrado(v)), 0)), icono: "wallet", tono: "aviso" },
      ]);
      renderTabla(cont.querySelector("[data-tabla]"), {
        vacio: "Todavía no hay ventas.",
        filaClase: (v) => (v.anulado ? "fila-anulada" : ""),
        columnas: [
          { titulo: "Fecha", campo: "fecha", formato: (v) => esc(fmtFecha(v)) },
          { titulo: "Número", campo: "numero", formato: (v) => `<strong>${esc(v)}</strong>` },
          { titulo: "Cliente", campo: "clienteNombre", valor: (v) => v.clienteNombre || "Consumidor final" },
          { titulo: "Detalle", campo: "lineas", valor: (v) => (v.lineas || []).map((l) => l.codigo || l.descripcion).join(", ") },
          { titulo: "Total", campo: "total", alinear: "der", total: true, formato: (v) => esc(fmtGs(v)) },
          { titulo: "Cobrado", campo: "id", alinear: "der", valor: (v) => cobrado(v), formato: (x) => esc(fmtGs(x)) },
          { titulo: "Factura", campo: "facturaNumero", formato: (x, v) => (v.anulado ? insignia("Anulada", "error") : x ? esc(x) : insignia("Sin facturar", "aviso")) },
        ],
        filas: ventas.sort((a, b) => String(b.numero).localeCompare(String(a.numero))),
        alClick: (v) => detalle(v, cobrado(v)),
      });
    }

    function detalle(v, cobrado) {
      const div = document.createElement("div");
      div.innerHTML = `<div class="ficha-cab"><div class="ficha-titulo"><h2>Venta ${esc(v.numero)}</h2>
        <p class="tenue">${esc(fmtFecha(v.fecha))} · ${esc(v.clienteNombre || "Consumidor final")} · ${esc(v.canal || "tienda")}</p>
        <div class="chips">${v.anulado ? insignia("Anulada", "error") : ""}${v.facturaNumero ? insignia(`Factura ${v.facturaNumero}`, "ok") : insignia("Sin facturar", "aviso")}${insignia(`Cobrado ${fmtGs(cobrado)} de ${fmtGs(v.total)}`, cobrado >= v.total ? "ok" : "aviso")}</div></div></div>
        <div data-l></div>${v.observaciones ? `<p>${esc(v.observaciones)}</p>` : ""}${v.anulado ? `<p class="aviso">Anulada: ${esc(v.motivoAnulacion || "")}</p>` : ""}`;
      renderTabla(div.querySelector("[data-l]"), { buscar: false, columnas: [
        { titulo: "Cant.", campo: "cantidad", alinear: "der" }, { titulo: "Descripción", campo: "descripcion" },
        { titulo: "Precio", campo: "precio", alinear: "der", formato: (x) => esc(fmtGs(x)) },
      ], filas: v.lineas || [] });
      const acciones = [{ texto: "Cerrar" }, { texto: "Comprobante interno", icono: "printer", onClick: () => { imprimirInterno(v); return false; } }];
      if (!v.anulado && cobrado < v.total && ctx.puede("caja.crear")) acciones.push({ texto: "Cobrar", icono: "wallet", onClick: () => ctx.navegar(`caja?ventaId=${v.id}`) });
      if (!v.anulado && !v.facturaId && ctx.puede("facturacion.crear")) acciones.push({ texto: "Facturar", icono: "receipt", clase: "btn-primario", onClick: () => ctx.navegar(`facturacion?ventaId=${v.id}`) });
      if (!v.anulado && ctx.puede("ventas.anular")) acciones.push({ texto: "Anular", icono: "ban", clase: "btn-peligro", onClick: () => anular(v) });
      abrirModal({ titulo: "Venta", ancho: "lg", contenido: div, acciones });
    }

    function imprimirInterno(v) {
      const filas = (v.lineas || []).map((l) => `<tr><td class="num">${esc(l.cantidad)}</td><td>${esc(l.descripcion)}</td><td class="num">${esc(fmtGs(l.precio))}</td><td class="num">${esc(fmtGs(l.cantidad * l.precio))}</td></tr>`).join("");
      imprimirHtml(ctx, { titulo: `Comprobante interno de venta ${v.numero}`, cuerpo: `<p>Fecha: ${esc(fmtFecha(v.fecha))} · Cliente: ${esc(v.clienteNombre || "Consumidor final")}</p>
        <table><thead><tr><th class="num">Cant.</th><th>Descripción</th><th class="num">Precio</th><th class="num">Subtotal</th></tr></thead><tbody>${filas}</tbody>
        <tfoot><tr><td></td><td><strong>Total</strong></td><td></td><td class="num"><strong>${esc(fmtGs(v.total))}</strong></td></tr></tfoot></table>
        <p class="tenue">Documento sin valor fiscal. La factura se emite por separado.</p>` });
    }

    async function anular(v) {
      const motivo = motivoNoAnulable(v, cobros);
      if (motivo) { toast(motivo, "aviso", 7000); return false; }
      const m = await pedirMotivo(`¿Anular la venta ${v.numero}? Las prendas vuelven a su estado anterior y el stock se repone.`, { titulo: "Anular venta", textoOk: "Anular", obligatorio: true });
      if (m === null) return false;
      const [unidades, productos] = await Promise.all([ctx.db.listar(ruta("unidades"), { fresco: true }).catch(() => []), ctx.db.listar(ruta("productos"), { fresco: true }).catch(() => [])]);
      await ctx.db.escribir(opsAnularVenta(ctx, v, { unidades, productos: Object.fromEntries(productos.map((p) => [p.id, p])), motivo: m }), { modulo: "ventas", accion: "anulación de venta", resumen: `${v.numero} · ${m}` });
      toast("Venta anulada.");
      await recargar();
      return true;
    }

    async function nuevaVenta() {
      const suc = ctx.sucursal?.id || "";
      const [unidades, productos, modelos, bloqueos] = await Promise.all([
        ctx.db.listar(ruta("unidades"), { fresco: true }).catch(() => []),
        ctx.db.listar(ruta("productos"), { fresco: true }).catch(() => []),
        ctx.db.listar(ruta("modelos")).catch(() => []),
        ctx.db.listar(ruta("bloqueos"), { fresco: true }).catch(() => []),
      ]);
      const modeloDe = (id) => modelos.find((m) => m.id === id);
      const hoy = hoyISO();
      let lineas = [];
      const div = document.createElement("div");
      div.innerHTML = `<div data-f></div>
        <h3 class="fac-sub">Qué se vende</h3>
        <div class="venta-buscar no-imprimir"><input type="search" data-q placeholder="Código, modelo, talle o producto…" aria-label="Buscar prenda o producto">
          <button type="button" class="btn btn-secundario" data-escanear>${icon("scan")}<span>Escanear</span></button></div>
        <div class="venta-resultados" data-res hidden></div>
        <div data-lineas></div><div class="fac-totales"><span class="fac-total">Total: <strong data-total>Gs. 0</strong></span></div>`;
      const form = renderFormulario(div.querySelector("[data-f]"), FORM_VENTA, ctx, { fecha: hoy, canal: "tienda" });
      const contL = div.querySelector("[data-lineas]");
      const totalEl = div.querySelector("[data-total]");
      let tabla;
      const pintarLineas = () => {
        tabla = tablaEditable(contL, {
          columnas: COLUMNAS_LINEAS_VENTA.map((c) => (c.id === "cantidad" ? { ...c } : c)),
          filas: lineas,
          permitirAgregar: false,
          alCambiar: (filas) => { lineas = filas.map((l) => (l.tipo === "unidad" ? { ...l, cantidad: 1 } : l)); totalEl.textContent = fmtGs(totalVenta(lineas)); },
        });
        totalEl.textContent = fmtGs(totalVenta(lineas));
      };
      const leerFilas = () => { lineas = tabla.filas().map((l) => (l.tipo === "unidad" ? { ...l, cantidad: 1 } : l)); };
      const agregarUnidad = (u) => {
        leerFilas();
        const motivo = motivoNoVendible(u, bloqueos, hoy);
        if (motivo) return toast(`${u.codigo}: ${motivo}`, "aviso", 6000);
        if (lineas.some((l) => l.tipo === "unidad" && l.id === u.id)) return toast("Esa prenda ya está en la venta.", "aviso");
        const m = modeloDe(u.modeloId);
        lineas.push({ tipo: "unidad", id: u.id, codigo: u.codigo, modeloId: u.modeloId || "", descripcion: `${m?.nombre || u.modeloNombre || "Prenda"} · ${u.codigo} · talle ${u.talle || "—"}${u.estado === "outlet" ? " (outlet)" : ""}`, cantidad: 1, precio: precioSugerido(u, m) || null });
        pintarLineas();
      };
      const agregarProducto = (p) => {
        leerFilas();
        const ya = lineas.find((l) => l.tipo === "producto" && l.id === p.id);
        if (ya) ya.cantidad = (Number(ya.cantidad) || 0) + 1;
        else lineas.push({ tipo: "producto", id: p.id, codigo: p.codigo || "", descripcion: p.nombre, cantidad: 1, precio: Number(p.precioVenta) || null });
        pintarLineas();
      };
      const res = div.querySelector("[data-res]");
      div.querySelector("[data-q]").addEventListener("input", (e) => {
        const q = normalizar(e.target.value);
        if (q.length < 2) { res.hidden = true; return; }
        const us = unidades.filter((u) => !u.anulado && ["disponible", "outlet"].includes(u.estado || "disponible") && normalizar(`${u.codigo} ${u.modeloNombre || modeloDe(u.modeloId)?.nombre || ""} ${u.talle || ""} ${u.color || ""}`).includes(q)).slice(0, 12);
        const ps = productos.filter((p) => !p.anulado && p.vendible !== false && p.activo !== false && normalizar(`${p.codigo || ""} ${p.nombre}`).includes(q)).slice(0, 8);
        res.innerHTML = [...us.map((u) => `<button type="button" class="busqueda-item" data-u="${esc(u.id)}"><strong>${esc(u.codigo)} · ${esc(u.modeloNombre || modeloDe(u.modeloId)?.nombre || "")}</strong><small>Talle ${esc(u.talle || "—")} · ${esc(u.color || "")} · ${esc(u.estado || "disponible")} · ${esc(fmtGs(precioSugerido(u, modeloDe(u.modeloId))))}</small></button>`),
          ...ps.map((p) => `<button type="button" class="busqueda-item" data-p="${esc(p.id)}"><strong>${esc(p.nombre)}</strong><small>Stock ${esc(stockDe(p, suc))} · ${esc(fmtGs(p.precioVenta || 0))}</small></button>`)].join("") || `<div class="busqueda-vacio">Sin resultados (sólo prendas disponibles o en outlet).</div>`;
        res.hidden = false;
        res.querySelectorAll("[data-u]").forEach((b) => b.addEventListener("click", () => { agregarUnidad(unidades.find((u) => u.id === b.dataset.u)); res.hidden = true; e.target.value = ""; }));
        res.querySelectorAll("[data-p]").forEach((b) => b.addEventListener("click", () => { agregarProducto(productos.find((p) => p.id === b.dataset.p)); res.hidden = true; e.target.value = ""; }));
      });
      div.querySelector("[data-escanear]").addEventListener("click", async () => {
        const codigo = await escanearCodigo({ titulo: "Escanear prenda o producto" }).catch(() => null);
        if (!codigo) return;
        const c = String(codigo).trim().toUpperCase();
        const u = unidades.find((x) => String(x.codigo).toUpperCase() === c);
        if (u) return agregarUnidad(u);
        const p = productos.find((x) => String(x.codigo || "").toUpperCase() === c);
        if (p) return agregarProducto(p);
        toast(`No se encontró el código ${c}.`, "aviso");
      });
      pintarLineas();

      abrirModal({
        titulo: "Nueva venta",
        ancho: "xl",
        contenido: div,
        acciones: [
          { texto: "Cancelar" },
          {
            texto: "Confirmar venta", icono: "check", clase: "btn-primario",
            onClick: async () => {
              const cab = form.leer();
              leerFilas();
              const prodMap = Object.fromEntries(productos.map((p) => [p.id, p]));
              lineas = lineas.map((l) => ({ ...l, cantidad: Number(l.cantidad) || 0, precio: Number(l.precio) || 0 }));
              const err = validarVenta(lineas, { productos: prodMap, sucursalId: suc });
              if (err) throw new Error(err);
              const cliente = cab.clienteId ? await ctx.db.obtener(ruta("clientes"), cab.clienteId).catch(() => null) : null;
              const { numero } = await siguienteNumero(ctx, "venta");
              const id = uid();
              const total = totalVenta(lineas);
              const venta = {
                numero, fecha: cab.fecha, sucursalId: suc, canal: cab.canal || "tienda", observaciones: cab.observaciones || "",
                clienteId: cliente?.id || "", clienteNombre: cliente ? `${cliente.nombre || ""} ${cliente.apellido || ""}`.trim() : "",
                lineas: lineas.map((l) => ({ tipo: l.tipo, id: l.id, codigo: l.codigo || "", modeloId: l.modeloId || "", descripcion: l.descripcion, cantidad: l.cantidad, precio: l.precio })),
                total, estado: "pendiente", facturaId: "", facturaNumero: "",
              };
              const ops = opsVenta(ctx, { id, venta, unidades, productos: prodMap, cliente });
              await ctx.db.escribir(ops, { modulo: "ventas", accion: "venta", resumen: `${numero} · ${venta.clienteNombre || "Consumidor final"} · ${fmtGs(total)}` });
              await actualizarCatalogoPublico(venta, unidades, modelos);
              toast(`Venta ${numero} registrada.`);
              await recargar();
            },
          },
        ],
      });
    }

    // Los modelos publicados en el catálogo web reflejan que la prenda ya no está (sin datos de personas).
    async function actualizarCatalogoPublico(venta, unidades, modelos) {
      const ids = [...new Set(venta.lineas.filter((l) => l.tipo === "unidad" && l.modeloId).map((l) => l.modeloId))];
      for (const mid of ids) {
        const m = modelos.find((x) => x.id === mid);
        if (!m?.publicar) continue;
        const vendidas = new Set(venta.lineas.map((l) => l.id));
        const actuales = unidades.map((u) => (vendidas.has(u.id) ? { ...u, estado: "vendida" } : u));
        try {
          await ctx.db.guardar(ctx.rutaPublica("catalogo"), datosPublicosModelo(m, actuales, ctx.params.tarifas), mid, { modulo: "ventas", accion: "catálogo web tras venta", resumen: m.nombre });
        } catch (e) {
          console.warn("No se pudo actualizar el catálogo web", e);
        }
      }
    }

    cont.querySelector('[data-accion="nueva"]')?.addEventListener("click", () => nuevaVenta().catch((e) => toast(e, "error", 6000)));
    try {
      await recargar();
    } catch (e) {
      console.error(e);
      cont.querySelector("[data-tabla]").innerHTML = estadoVacio("No se pudo cargar", String(e.message || e));
    }
  },
};
