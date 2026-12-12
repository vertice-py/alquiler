import { definirFormulario } from "../../nucleo/formulario.js";
import { editorSeccion } from "./_editor.js";
import { puente, guardarTokenPuente, tokenPuente } from "../../nucleo/sifen.js";
import { icon, toast } from "../../nucleo/ui.js";
import { esc } from "../../nucleo/utils.js";

export const FORM_SIFEN = definirFormulario({
  id: "sifen",
  titulo: "Facturación electrónica (SIFEN)",
  modulo: "configuracion",
  campos: [
    { id: "modo", etiqueta: "Emisión", tipo: "seleccion", obligatorioBase: true, ancho: 2, opciones: [{ value: "ninguno", label: "Sin SIFEN (factura preimpresa / autoimpresor)" }, { value: "puente", label: "Factura electrónica por el puente SIFEN" }], ayuda: "SIFEN exige un certificado digital (.p12) y conexión segura (mTLS) que un navegador no puede hacer solo. Por eso se usa el \"puente\": un programa chico que corre en una PC de la tienda con el certificado (ver herramientas/sifen-puente/LEEME.md). Sin puente, el sistema numera con tu timbrado para factura preimpresa o autoimpresor." },
    { id: "ambiente", etiqueta: "Ambiente", tipo: "seleccion", obligatorioBase: true, opciones: [{ value: "test", label: "Pruebas (test)" }, { value: "prod", label: "Producción" }], ayuda: "Usá Pruebas hasta que la SET habilite tu RUC para producción." },
    { id: "urlPuente", etiqueta: "Dirección del puente", tipo: "texto", ancho: 2, ayuda: "Dónde escucha el puente. Si corre en la misma PC: http://localhost:8787", visible: (v) => v.modo === "puente" },
    { id: "codigoActividad", etiqueta: "Código de actividad económica", tipo: "texto", ayuda: "Código de tu actividad principal según tu RUC (por ejemplo, alquiler de efectos personales y enseres domésticos).", visible: (v) => v.modo === "puente" },
    { id: "timbradoFecha", etiqueta: "Fecha de inicio del timbrado", tipo: "fecha", ayuda: "Fecha de inicio de vigencia del timbrado electrónico.", visible: (v) => v.modo === "puente" },
    { id: "tipoContribuyente", etiqueta: "Tipo de contribuyente", tipo: "seleccion", opciones: [{ value: 1, label: "Persona física" }, { value: 2, label: "Persona jurídica" }], ayuda: "Según tu RUC.", visible: (v) => v.modo === "puente" },
    { id: "departamentoDescripcion", etiqueta: "Departamento", tipo: "texto", ayuda: "Departamento del establecimiento, como figura en el catálogo de SIFEN. Ej.: CAPITAL", visible: (v) => v.modo === "puente" },
    { id: "ciudadDescripcion", etiqueta: "Ciudad", tipo: "texto", ayuda: "Ciudad del establecimiento según el catálogo de SIFEN.", visible: (v) => v.modo === "puente" },
  ],
});

export default {
  id: "sifen",
  titulo: "Facturación electrónica",
  icono: "receipt",
  descripcion: "Conexión con SIFEN mediante el puente local con tu certificado.",
  async montar(cont, ctx, { soloVer }) {
    editorSeccion(cont, ctx, { seccion: "sifen", formulario: FORM_SIFEN, valores: ctx.params.sifen, soloVer });
    const token = soloVer ? "" : await tokenPuente(ctx, { fresco: true });
    cont.insertAdjacentHTML("beforeend", `<div class="config-bloque"><h3>Clave del puente</h3>
      <p class="ayuda">La clave que configuraste en el puente (config.json → token). Se guarda en una zona que sólo leen facturación y configuración; no aparece en la auditoría.</p>
      <div class="fila-botones"><input type="password" data-token value="${esc(token)}" autocomplete="off" placeholder="Clave del puente" ${soloVer ? "disabled" : ""}>
      ${soloVer ? "" : `<button type="button" class="btn btn-secundario" data-guardar-token>${icon("key")}<span>Guardar clave</span></button>`}
      <button type="button" class="btn btn-fantasma" data-probar>${icon("bolt")}<span>Probar conexión</span></button></div></div>`);
    cont.querySelector("[data-guardar-token]")?.addEventListener("click", async () => {
      try { await guardarTokenPuente(ctx, cont.querySelector("[data-token]").value.trim()); toast("Clave guardada."); } catch (e) { toast(e, "error"); }
    });
    cont.querySelector("[data-probar]").addEventListener("click", async () => {
      try { const r = await puente.estado(ctx); toast(`Puente en línea${r.version ? ` (v${r.version})` : ""}.`); } catch (e) { toast(e, "error", 7000); }
    });
  },
};
