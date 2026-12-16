// Pestaña Integraciones: Gemini (IA), Google Maps, conectores HTTP/Webhook por evento, puente local y envío de
// ventas a Vértice ERP / Contable. Ninguna clave secreta se guarda en el navegador ni en la base.
import { renderFormulario, abrirFormulario } from "../../nucleo/formulario.js";
import { icon, toast, insignia, renderTabla, confirmar, abrirModal } from "../../nucleo/ui.js";
import { esc, fmtGs, fmtFechaHora } from "../../nucleo/utils.js";
import { configMapas, mapasActivos, cargarMaps, enlaceMaps } from "../../nucleo/mapas.js";
import { configSifen } from "../../nucleo/sifen.js";
import { FORM_IA, FORM_MAPAS, FORM_INTEGRACION, FORM_EXPORTAR_VERTICE } from "./formulario.js";
import { configIA, iaDisponible, preguntar, ultimoModeloIA } from "./ia.js";
import { modeloGeminiVigente } from "../../config.js";
import { EVENTOS, validarIntegracion, paqueteVentasVertice } from "./servicio.js";
import { ejecutarIntegracion, olvidarIntegraciones } from "./eventos.js";

const nombreEvento = (id) => EVENTOS.find((e) => e.id === id)?.nombre || id;

function botonGuardar(texto = "Guardar") {
  return `<div class="acciones-form"><button class="btn btn-primario" data-guardar>${icon("check")}<span>${texto}</span></button><span class="ayuda" data-estado></span></div>`;
}

async function conBoton(ev, fn) {
  const b = ev.currentTarget;
  b.disabled = true;
  try { await fn(b); } catch (e) { toast(e.message || e, "error", 8000); } finally { b.disabled = false; }
}

export default {
  id: "integraciones",
  titulo: "Integraciones",
  icono: "link",
  descripcion: "Conectá el sistema con Gemini, Google Maps, otros sistemas (webhooks) y Vértice ERP / Contable.",
  async montar(cont, ctx) {
    cont.innerHTML = `
      <section class="bloque-integracion" data-ia><h3>✦ Gemini (inteligencia artificial)</h3><div data-f></div>${botonGuardar()}
        <p class="ayuda">Funciona con <strong>Firebase AI Logic</strong>: la clave de Gemini queda en Google y no en el navegador. Paso único en la consola de Firebase del proyecto: <em>AI Logic → Comenzar → Gemini Developer API</em>.</p>
        <button class="btn btn-secundario btn-chico" data-probar-ia>${icon("bolt")}<span>Probar Gemini</span></button></section>
      <section class="bloque-integracion" data-maps><h3>${icon("search")} Google Maps</h3><div data-f></div>${botonGuardar()}
        <div class="alerta alerta-aviso">${icon("shield")}<span>La clave de Maps es de navegador y cualquiera puede verla: restringila en Google Cloud → Credenciales a <strong>referente HTTP https://vertice-py.github.io/*</strong> y a las APIs «Maps JavaScript API» y «Geocoding API». Sin restricción, otros podrían usar tu cuota.</span></div>
        <button class="btn btn-secundario btn-chico" data-probar-maps>${icon("bolt")}<span>Probar el mapa</span></button><div class="mapa mapa-chico" data-mapa-prueba hidden></div></section>
      <section class="bloque-integracion"><h3>${icon("bolt")} Conectores HTTP / Webhook</h3>
        <p>Cuando pasa algo en el sistema se avisa a otro sistema (Zapier, Make, n8n, una planilla, tu ERP): ${EVENTOS.map((e) => `<code>${esc(e.id)}</code>`).join(", ")}.</p>
        <div data-webhooks></div></section>
      <section class="bloque-integracion"><h3>${icon("key")} Puente local</h3>
        <p>El <strong>puente</strong> es un programa chico que corre en una PC de la tienda (herramientas/puente). Hace lo que un navegador no puede: firmar y enviar facturas a SIFEN con el certificado .p12, y reenviar pedidos a destinos de una <strong>lista blanca</strong> agregando claves secretas que sólo él conoce.</p>
        <p>Dirección configurada: <strong>${esc(configSifen(ctx).urlPuente || "— (Configuración → SIFEN)")}</strong></p></section>
      <section class="bloque-integracion"><h3>${icon("file")} Enviar ventas a Vértice ERP / Contable</h3>
        <p>Genera un archivo con las facturas y notas de crédito del período (formato <code>vertice-paquete</code>) para importarlo en el libro IVA de Vértice ERP o Vértice Contable. No incluye datos personales más allá de RUC/CI y razón social.</p>
        <div data-f-vertice></div><div class="acciones-form"><button class="btn btn-secundario" data-vertice>${icon("download")}<span>Generar archivo</span></button></div></section>
      <section class="bloque-integracion"><h3>${icon("list")} Últimas ejecuciones</h3><div data-log></div></section>`;

    // ---- Gemini ----
    const ia = configIA(ctx);
    const fIA = renderFormulario(cont.querySelector("[data-ia] [data-f]"), FORM_IA, ctx, ia);
    cont.querySelector("[data-ia] [data-guardar]").addEventListener("click", (ev) => conBoton(ev, async () => {
      const v = fIA.leer();
      await ctx.guardarParametros("ia", { activa: Boolean(v.activa), modelo: modeloGeminiVigente(v.modelo), temperatura: Number(v.temperatura) || 0.4 });
      toast("Gemini guardado.");
    }));
    cont.querySelector("[data-probar-ia]").addEventListener("click", (ev) => conBoton(ev, async () => {
      if (!iaDisponible(ctx)) throw new Error(ctx.modo === "local" ? "Gemini no funciona en modo local." : "Activá Gemini y guardá primero.");
      const inicio = Date.now();
      const r = await preguntar(ctx, "Prueba de conexión: escribí una frase corta de bienvenida para los clientes de la tienda.");
      const seg = ((Date.now() - inicio) / 1000).toFixed(1);
      toast(`Gemini conectado (${ultimoModeloIA() || "?"}, ${seg} s): ${r.slice(0, 160)}`, "ok", 9000);
    }));

    // ---- Google Maps ----
    const cm = configMapas(ctx);
    const fM = renderFormulario(cont.querySelector("[data-maps] [data-f]"), FORM_MAPAS, ctx, { activo: cm.activo, clave: cm.clave, centroLat: cm.centro.lat, centroLng: cm.centro.lng, zoom: cm.zoom });
    cont.querySelector("[data-maps] [data-guardar]").addEventListener("click", (ev) => conBoton(ev, async () => {
      const v = fM.leer();
      const clave = String(v.clave || "").trim();
      if (v.activo && !/^[A-Za-z0-9_-]{20,}$/.test(clave)) throw new Error("La clave de Maps no parece válida.");
      await ctx.guardarParametros("mapas", { activo: Boolean(v.activo), clave, centro: { lat: Number(v.centroLat) || cm.centro.lat, lng: Number(v.centroLng) || cm.centro.lng }, zoom: Number(v.zoom) || 13 });
      toast("Google Maps guardado. Si cambiaste la clave, recargá la página para que tome la nueva.", "ok", 7000);
    }));
    cont.querySelector("[data-probar-maps]").addEventListener("click", (ev) => conBoton(ev, async () => {
      const caja = cont.querySelector("[data-mapa-prueba]");
      if (!mapasActivos(ctx)) {
        toast("Maps no está activo: sin clave el sistema usa enlaces a Google Maps.", "aviso");
        window.open(enlaceMaps({ direccion: ctx.sucursal?.direccion || "Asunción" }), "_blank", "noopener");
        return;
      }
      caja.hidden = false;
      const maps = await cargarMaps(ctx);
      const c = configMapas(ctx);
      new maps.Map(caja, { center: c.centro, zoom: c.zoom, streetViewControl: false, mapTypeControl: false });
      toast("Mapa cargado correctamente.");
    }));

    // ---- Webhooks ----
    const pintarWebhooks = async () => {
      const lista = (await ctx.db.listar(ctx.rutaEmpresa("integraciones"), { fresco: true })).filter((i) => !i.anulado);
      const caja = cont.querySelector("[data-webhooks]");
      renderTabla(caja, {
        buscar: false,
        vacio: "Todavía no hay conectores.",
        extraBarra: `<button class="btn btn-primario btn-chico" data-nuevo>${icon("plus")}<span>Nuevo conector</span></button>`,
        columnas: [
          { titulo: "Nombre", campo: "nombre" },
          { titulo: "Evento", valor: (i) => nombreEvento(i.evento) },
          { titulo: "Destino", formato: (_, i) => `<small>${esc(String(i.url || "").replace(/^https:\/\//, "").slice(0, 48))}</small>` },
          { titulo: "Envío", valor: (i) => (i.modo === "directo" ? "Directo" : "Puente") },
          { titulo: "Estado", formato: (_, i) => insignia(i.activo === false ? "Pausado" : "Activo", i.activo === false ? "neutro" : "ok") },
        ],
        filas: lista,
        acciones: [
          { icono: "edit", titulo: "Modificar", onClick: (i) => editar(i) },
          { icono: "bolt", titulo: "Probar", onClick: (i) => probar(i) },
          { icono: "layers", titulo: "Duplicar", onClick: (i) => editar({ ...i, id: null, nombre: `${i.nombre} (copia)` }) },
          { icono: "ban", titulo: "Anular", onClick: async (i) => { if (await confirmar(`¿Anular «${i.nombre}»?`)) { await ctx.db.anular(ctx.rutaEmpresa("integraciones"), i.id, "Anulado desde Plataforma", { modulo: "plataforma" }); olvidarIntegraciones(); pintarWebhooks(); } } },
        ],
      });
      caja.querySelector("[data-nuevo]")?.addEventListener("click", () => editar(null));
    };
    const editar = (i) => abrirFormulario(ctx, FORM_INTEGRACION, {
      titulo: i?.id ? "Modificar conector" : "Nuevo conector",
      valores: i || { tipo: "webhook", activo: true, metodo: "POST", modo: "puente", evento: EVENTOS[0].id },
      alGuardar: async (v) => {
        const doc = { ...v, tipo: "webhook", url: String(v.url || "").trim() };
        const errores = validarIntegracion(doc);
        if (errores.length) throw new Error(errores.join(" "));
        await ctx.db.guardar(ctx.rutaEmpresa("integraciones"), doc, i?.id || null, { modulo: "plataforma", accion: i?.id ? "modificación de conector" : "alta de conector", resumen: doc.nombre });
        olvidarIntegraciones();
        toast("Conector guardado.");
        pintarWebhooks();
      },
    });
    const probar = async (i) => {
      const r = await ejecutarIntegracion(ctx, i, i.evento, { prueba: true, numero: "PRUEBA-0001", clienteNombre: "Clienta de prueba", total: 100000, fechaEvento: new Date().toISOString().slice(0, 10) });
      if (r.exito) toast(`Respuesta ${r.status}: OK.`, "ok", 6000);
      else toast(`No funcionó: ${r.error || `respuesta ${r.status}`}`, "error", 9000);
      pintarLog();
    };
    await pintarWebhooks();

    // ---- Vértice ERP / Contable ----
    const hoy = new Date();
    const desde = new Date(hoy.getFullYear(), hoy.getMonth() - 1, 1).toISOString().slice(0, 10);
    const hasta = new Date(hoy.getFullYear(), hoy.getMonth(), 0).toISOString().slice(0, 10);
    const fV = renderFormulario(cont.querySelector("[data-f-vertice]"), FORM_EXPORTAR_VERTICE, ctx, { desde, hasta });
    cont.querySelector("[data-vertice]").addEventListener("click", (ev) => conBoton(ev, async () => {
      const v = fV.leer();
      const [facturas, notasCredito] = await Promise.all([ctx.db.listar(ctx.rutaEmpresa("facturas"), { fresco: true }), ctx.db.listar(ctx.rutaEmpresa("notasCredito"), { fresco: true })]);
      const p = paqueteVentasVertice({ empresa: ctx.empresa, desde: v.desde, hasta: v.hasta, facturas, notasCredito });
      const url = URL.createObjectURL(new Blob([JSON.stringify(p, null, 1)], { type: "application/json" }));
      const a = document.createElement("a");
      a.href = url;
      a.download = `ventas-alquiler-${v.desde}-a-${v.hasta}.vertice.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
      toast(`Archivo generado: ${p.totales.documentos} documento(s), total ${fmtGs(p.totales.total)}.`, "ok", 7000);
    }));

    // ---- Registro ----
    const pintarLog = async () => {
      const log = (await ctx.db.listar(ctx.rutaEmpresa("integracionesLog"), { fresco: true }).catch(() => [])).sort((a, b) => String(b.fecha || "").localeCompare(String(a.fecha || ""))).slice(0, 50);
      renderTabla(cont.querySelector("[data-log]"), {
        buscar: false,
        vacio: "Sin ejecuciones todavía.",
        columnas: [
          { titulo: "Fecha", valor: (l) => fmtFechaHora(l.fecha) },
          { titulo: "Conector", campo: "nombre" },
          { titulo: "Evento", valor: (l) => nombreEvento(l.evento) },
          { titulo: "Resultado", formato: (_, l) => insignia(l.exito ? `OK${l.status ? ` ${l.status}` : ""}` : "Error", l.exito ? "ok" : "error") },
          { titulo: "Detalle", formato: (_, l) => `<small>${esc(l.error || l.respuesta || "").slice(0, 120)}</small>` },
        ],
        filas: log,
        alClick: (l) => abrirModal({ titulo: "Ejecución", contenido: `<pre class="pre-chico">${esc(JSON.stringify(l, null, 2))}</pre>` }),
      });
    };
    await pintarLog();
  },
};
