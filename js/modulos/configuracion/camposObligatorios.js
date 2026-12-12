// Perfiles de campos obligatorios: el administrador elige, formulario por formulario, qué campos
// hay que completar sí o sí. Los marcados "Siempre" son necesarios para que el sistema funcione.

import { FORMULARIOS, MODULOS } from "../../modulos.js";
import { esObligatorio } from "../../nucleo/formulario.js";
import { icon, toast, cargando } from "../../nucleo/ui.js";
import { esc } from "../../nucleo/utils.js";

export default {
  id: "camposObligatorios",
  titulo: "Campos obligatorios",
  icono: "check2",
  descripcion: "Elegí qué datos se exigen al cargar cada formulario. El cambio rige al instante para todos los usuarios.",
  async montar(cont, ctx, { soloVer }) {
    cont.innerHTML = cargando("Leyendo formularios…");
    const defs = [];
    for (const f of FORMULARIOS) {
      try {
        const m = await import(`../${f.archivo}`);
        if (m[f.exporta]) defs.push({ ...f, def: m[f.exporta] });
      } catch (e) {
        console.warn("Formulario no disponible", f.id, e);
      }
    }
    const estado = structuredClone(ctx.obligatorios || {});
    let actual = defs[0]?.id;
    const pintar = () => {
      const f = defs.find((x) => x.id === actual);
      const campos = f.def.campos.filter((c) => c.id && c.tipo !== "titulo");
      cont.innerHTML = `
        <div class="campo-obl-layout">
          <div class="lista-formularios">${defs.map((d) => `<button type="button" class="config-item ${d.id === actual ? "activo" : ""}" data-f="${esc(d.id)}"><span>${esc(d.titulo)}</span><small>${esc(MODULOS.find((m) => m.id === d.modulo)?.nombre || d.modulo)}</small></button>`).join("")}</div>
          <div>
            <table class="tabla"><thead><tr><th>Campo</th><th class="centro">Obligatorio</th><th>Qué se carga (ayuda que ve el usuario)</th></tr></thead>
            <tbody>${campos.map((c) => {
              const base = c.obligatorioBase;
              const marcado = esObligatorio({ obligatorios: estado }, f.def, c);
              return `<tr><td><strong>${esc(c.etiqueta)}</strong></td><td class="centro">${base ? '<span class="insignia insignia-neutro" title="Necesario para que el sistema funcione">Siempre</span>' : `<input type="checkbox" data-c="${esc(c.id)}" ${marcado ? "checked" : ""} ${soloVer ? "disabled" : ""} aria-label="Obligatorio: ${esc(c.etiqueta)}">`}</td><td class="tenue ayuda-corta">${esc(String(c.ayuda || "").split("\n")[0])}</td></tr>`;
            }).join("")}</tbody></table>
            ${soloVer ? "" : `<div class="config-pie"><button type="button" class="btn btn-fantasma" data-defecto>${icon("undo")}<span>Valores por defecto de este formulario</span></button><button type="button" class="btn btn-primario" data-guardar>${icon("check")}<span>Guardar</span></button></div>`}
          </div>
        </div>`;
      cont.querySelectorAll("[data-f]").forEach((b) => b.addEventListener("click", () => { actual = b.dataset.f; pintar(); }));
      cont.querySelectorAll("[data-c]").forEach((c) => c.addEventListener("change", () => { (estado[actual] ||= {})[c.dataset.c] = c.checked; }));
      cont.querySelector("[data-defecto]")?.addEventListener("click", () => { delete estado[actual]; pintar(); });
      cont.querySelector("[data-guardar]")?.addEventListener("click", async (e) => {
        const b = e.currentTarget;
        b.disabled = true;
        try {
          await ctx.guardarObligatorios(estado);
          toast("Campos obligatorios guardados.");
        } catch (err) {
          toast(err, "error", 6000);
        } finally {
          b.disabled = false;
        }
      });
    };
    if (!defs.length) cont.innerHTML = '<p class="ayuda">No hay formularios registrados.</p>';
    else pintar();
  },
};
