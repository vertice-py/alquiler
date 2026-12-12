// Ayudante de las pestañas de configuración: pinta un formulario de una sección de parámetros
// con un botón Guardar que reemplaza la sección completa (auditado por ctx.guardarParametros).

import { renderFormulario } from "../../nucleo/formulario.js";
import { icon, toast } from "../../nucleo/ui.js";

/**
 * opciones: { seccion, formulario, valores, aValor: (vals) => valorDeLaSeccion, extra?: (cont) => api con leer(), soloVer }
 */
export function editorSeccion(cont, ctx, { seccion, formulario, valores, aValor, soloVer, alGuardar }) {
  cont.innerHTML = `<div data-form></div><div class="config-pie">${soloVer ? "" : `<button type="button" class="btn btn-primario" data-guardar>${icon("check")}<span>Guardar cambios</span></button>`}</div>`;
  const api = renderFormulario(cont.querySelector("[data-form]"), formulario, ctx, valores, { soloLectura: soloVer });
  cont.querySelector("[data-guardar]")?.addEventListener("click", async (e) => {
    const b = e.currentTarget;
    b.disabled = true;
    try {
      const vals = api.leer();
      if (alGuardar) await alGuardar(vals);
      else await ctx.guardarParametros(seccion, aValor ? aValor(vals) : vals);
      toast("Configuración guardada.");
    } catch (err) {
      toast(err, "error", 6000);
    } finally {
      b.disabled = false;
    }
  });
  return api;
}

/** Botón guardar suelto (para pestañas con tablas editables). */
export function botonGuardar(cont, soloVer, alGuardar) {
  if (soloVer) return;
  const pie = document.createElement("div");
  pie.className = "config-pie";
  pie.innerHTML = `<button type="button" class="btn btn-primario">${icon("check")}<span>Guardar cambios</span></button>`;
  cont.appendChild(pie);
  const b = pie.querySelector("button");
  b.addEventListener("click", async () => {
    b.disabled = true;
    try {
      await alGuardar();
      toast("Configuración guardada.");
    } catch (err) {
      toast(err, "error", 6000);
    } finally {
      b.disabled = false;
    }
  });
}
