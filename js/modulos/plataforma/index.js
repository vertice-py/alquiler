// Plataforma (sólo administración): una pestaña por archivo de esta carpeta. Cada pestaña exporta
// default { id, titulo, icono, descripcion, montar(contenedor, ctx) }.

import { encabezado, icon, cargando, estadoVacio, insignia } from "../../nucleo/ui.js";
import { esc } from "../../nucleo/utils.js";
import { traducirError } from "../../nucleo/auth.js";
import { NOMBRE_ENTORNO, esSandbox } from "../../nucleo/entorno.js";

const PESTANAS = [
  ["ambiente", () => import("./ambiente.js")],
  ["copias", () => import("./copias.js")],
  ["integraciones", () => import("./integraciones.js")],
  ["imagenes", () => import("./imagenes.js")],
  ["sesion", () => import("./sesion.js")],
];

export default {
  async montar(cont, ctx) {
    if (!ctx.esAdmin) {
      cont.innerHTML = estadoVacio("Sólo administración", "La Plataforma la maneja la administración del sistema.");
      return;
    }
    const mods = await Promise.all(PESTANAS.map(([, f]) => f().then((m) => m.default)));
    let actual = ctx.parametrosRuta?.tab && mods.some((m) => m.id === ctx.parametrosRuta.tab) ? ctx.parametrosRuta.tab : mods[0].id;
    cont.innerHTML = `${encabezado("Plataforma", `Ambientes, copias de seguridad, integraciones, imágenes y sesión · ${esc(ctx.empresa.nombre)}`, insignia(NOMBRE_ENTORNO, esSandbox ? "aviso" : "ok"))}
      <div class="config-layout">
        <nav class="config-menu" aria-label="Secciones de plataforma">${mods.map((m) => `<button type="button" class="config-item" data-tab="${m.id}">${icon(m.icono || "settings")}<span>${esc(m.titulo)}</span></button>`).join("")}</nav>
        <section class="config-panel card" data-panel></section>
      </div>`;
    const panel = cont.querySelector("[data-panel]");
    const abrir = async (id) => {
      actual = id;
      history.replaceState(null, "", `#/plataforma?tab=${id}`);
      cont.querySelectorAll(".config-item").forEach((b) => b.classList.toggle("activo", b.dataset.tab === id));
      const m = mods.find((x) => x.id === id);
      panel.innerHTML = cargando();
      try {
        panel.innerHTML = `<div class="config-cab"><h2>${esc(m.titulo)}</h2>${m.descripcion ? `<p class="subtitulo">${esc(m.descripcion)}</p>` : ""}</div><div data-cuerpo></div>`;
        await m.montar(panel.querySelector("[data-cuerpo]"), ctx);
      } catch (e) {
        console.error(e);
        panel.innerHTML = estadoVacio("No se pudo abrir", traducirError(e));
      }
    };
    cont.querySelectorAll(".config-item").forEach((b) => b.addEventListener("click", () => abrir(b.dataset.tab)));
    await abrir(actual);
  },
};
