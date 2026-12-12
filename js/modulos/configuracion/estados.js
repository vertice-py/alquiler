// Máquina de estados de las unidades: qué cambios de estado se permiten.

import { ESTADOS_UNIDAD, TRANSICIONES_DEFECTO } from "../../config.js";
import { icon, insignia } from "../../nucleo/ui.js";
import { esc } from "../../nucleo/utils.js";
import { botonGuardar } from "./_editor.js";

export default {
  id: "estados",
  titulo: "Estados de las prendas",
  icono: "layers",
  descripcion: "Qué cambios de estado están permitidos para cada prenda física. Evita, por ejemplo, entregar una prenda que está en reparación.",
  montar(cont, ctx, { soloVer }) {
    const t = structuredClone(ctx.params.transiciones);
    const ids = Object.keys(ESTADOS_UNIDAD);
    cont.innerHTML = `<p class="ayuda">Fila = estado actual; columna = estado al que puede pasar. Las casillas grises son cambios que el sistema necesita y no se pueden quitar.</p>
      <div class="tabla-scroll"><table class="tabla matriz-permisos"><thead><tr><th>Desde \\ Hacia</th>${ids.map((h) => `<th class="centro vertical"><span>${esc(ESTADOS_UNIDAD[h].nombre)}</span></th>`).join("")}</tr></thead>
      <tbody>${ids.map((d) => `<tr><td>${insignia(ESTADOS_UNIDAD[d].nombre, ESTADOS_UNIDAD[d].tono === "peligro" ? "error" : ESTADOS_UNIDAD[d].tono)}</td>${ids.map((h) => {
        if (d === h) return '<td class="centro tenue">·</td>';
        const fijo = (TRANSICIONES_DEFECTO[d] || []).includes(h) && ["alquilada", "lista_retiro", "en_inspeccion"].some((x) => x === d || x === h);
        const on = (t[d] || []).includes(h);
        return `<td class="centro"><input type="checkbox" data-d="${d}" data-h="${h}" ${on || fijo ? "checked" : ""} ${fijo || soloVer ? "disabled" : ""} aria-label="${esc(ESTADOS_UNIDAD[d].nombre)} a ${esc(ESTADOS_UNIDAD[h].nombre)}"></td>`;
      }).join("")}</tr>`).join("")}</tbody></table></div>
      ${soloVer ? "" : `<button type="button" class="btn btn-fantasma btn-chico" data-defecto>${icon("undo")}<span>Volver a la tabla por defecto</span></button>`}`;
    cont.querySelector("[data-defecto]")?.addEventListener("click", () => {
      cont.querySelectorAll("[data-d]").forEach((c) => { if (!c.disabled) c.checked = (TRANSICIONES_DEFECTO[c.dataset.d] || []).includes(c.dataset.h); });
    });
    botonGuardar(cont, soloVer, async () => {
      const nuevo = Object.fromEntries(ids.map((d) => [d, []]));
      cont.querySelectorAll("[data-d]").forEach((c) => { if (c.checked) nuevo[c.dataset.d].push(c.dataset.h); });
      await ctx.guardarParametros("transiciones", nuevo);
    });
  },
};
