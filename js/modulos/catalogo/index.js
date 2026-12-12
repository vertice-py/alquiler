// Prendas: pestañas Unidades (cada prenda física con QR) y Modelos (lo que se ofrece en el catálogo).
//   #/catalogo              → unidades
//   #/catalogo?vista=modelos
//   #/catalogo?id=<unidadId> → abre la ficha de esa unidad
//   #/catalogo?codigo=V-000123 → busca por código QR y abre la ficha

import { encabezado, icon } from "../../nucleo/ui.js";
import { montarUnidades } from "./unidades.js";
import { montarModelos } from "./modelos.js";

export default {
  async montar(cont, ctx) {
    const vista = ctx.parametrosRuta?.vista === "modelos" ? "modelos" : "unidades";
    cont.innerHTML = `
      ${encabezado("Prendas", "Cada prenda física tiene su código QR, sus medidas, su estado y su rentabilidad. Los modelos agrupan las prendas iguales y son lo que se publica en el catálogo web.")}
      <div class="tabs mb" role="tablist">
        <button type="button" class="tab ${vista === "unidades" ? "activo" : ""}" data-vista="unidades">${icon("qr")}<span>Prendas físicas</span></button>
        <button type="button" class="tab ${vista === "modelos" ? "activo" : ""}" data-vista="modelos">${icon("layers")}<span>Modelos</span></button>
      </div>
      <div data-cuerpo></div>`;
    cont.querySelectorAll("[data-vista]").forEach((b) =>
      b.addEventListener("click", () => {
        if (b.dataset.vista === vista) return;
        ctx.navegar(b.dataset.vista === "modelos" ? "catalogo?vista=modelos" : "catalogo");
      })
    );
    const cuerpo = cont.querySelector("[data-cuerpo]");
    if (vista === "modelos") await montarModelos(cuerpo, ctx);
    else await montarUnidades(cuerpo, ctx, { abrirId: ctx.parametrosRuta?.id || "", abrirCodigo: ctx.parametrosRuta?.codigo || "" });
  },
};
