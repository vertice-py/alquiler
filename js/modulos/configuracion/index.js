// Configuración: una pestaña por archivo de esta carpeta. Cada pestaña exporta
// default { id, titulo, icono, descripcion, soloAdmin?, montar(contenedor, ctx) }.

import { encabezado, icon, cargando, estadoVacio } from "../../nucleo/ui.js";
import { esc } from "../../nucleo/utils.js";
import { traducirError } from "../../nucleo/auth.js";

const PESTANAS = [
  ["general", () => import("./general.js")],
  ["sucursales", () => import("./sucursales.js")],
  ["permisos", () => import("./permisos.js")],
  ["camposObligatorios", () => import("./camposObligatorios.js")],
  ["numeracion", () => import("./numeracion.js")],
  ["tarifas", () => import("./tarifas.js")],
  ["buffers", () => import("./buffers.js")],
  ["penalidades", () => import("./penalidades.js")],
  ["politicas", () => import("./politicas.js")],
  ["textos", () => import("./textos.js")],
  ["plantillas", () => import("./plantillas.js")],
  ["respuestas", () => import("./respuestas.js")],
  ["estados", () => import("./estados.js")],
  ["sifen", () => import("./sifen.js")],
];

export default {
  async montar(cont, ctx) {
    const mods = await Promise.all(PESTANAS.map(([, f]) => f().then((m) => m.default)));
    const visibles = mods.filter((m) => !m.soloAdmin || ctx.esAdmin);
    let actual = ctx.parametrosRuta?.tab && visibles.some((m) => m.id === ctx.parametrosRuta.tab) ? ctx.parametrosRuta.tab : visibles[0].id;
    const soloVer = !ctx.puede("configuracion.editar");
    cont.innerHTML = `${encabezado("Configuración", `Todo lo que el sistema hace a su manera se ajusta acá, para ${esc(ctx.empresa.nombre)}.${soloVer ? " Estás en modo consulta." : ""}`)}
      <div class="config-layout">
        <nav class="config-menu" aria-label="Secciones de configuración">${visibles.map((m) => `<button type="button" class="config-item" data-tab="${m.id}">${icon(m.icono || "settings")}<span>${esc(m.titulo)}</span></button>`).join("")}</nav>
        <section class="config-panel card" data-panel></section>
      </div>`;
    const panel = cont.querySelector("[data-panel]");
    const abrir = async (id) => {
      actual = id;
      history.replaceState(null, "", `#/configuracion?tab=${id}`);
      cont.querySelectorAll(".config-item").forEach((b) => b.classList.toggle("activo", b.dataset.tab === id));
      const m = visibles.find((x) => x.id === id);
      panel.innerHTML = cargando();
      try {
        panel.innerHTML = `<div class="config-cab"><h2>${esc(m.titulo)}</h2>${m.descripcion ? `<p class="subtitulo">${esc(m.descripcion)}</p>` : ""}</div><div data-cuerpo></div>`;
        await m.montar(panel.querySelector("[data-cuerpo]"), ctx, { soloVer });
      } catch (e) {
        console.error(e);
        panel.innerHTML = estadoVacio("No se pudo abrir", traducirError(e));
      }
    };
    cont.querySelectorAll(".config-item").forEach((b) => b.addEventListener("click", () => abrir(b.dataset.tab)));
    await abrir(actual);
  },
};
