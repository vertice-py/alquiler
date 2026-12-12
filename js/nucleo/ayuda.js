// Ayuda contextual: doble clic sobre un campo (o su etiqueta) o F1 con el foco en él muestra
// un globo con la explicación de qué cargar. Los textos viven en la definición de cada formulario
// (propiedad "ayuda" de cada campo) y llegan al DOM en el atributo data-ayuda del contenedor .campo.

import { esc } from "./utils.js";

let globo = null;
let instalado = false;

export function cerrarAyuda() {
  globo?.remove();
  globo = null;
}

/** Muestra el globo de ayuda junto a un elemento. */
export function mostrarAyuda(ancla, { titulo = "", texto = "" }) {
  cerrarAyuda();
  if (!texto) return;
  globo = document.createElement("div");
  globo.className = "globo-ayuda";
  globo.setAttribute("role", "tooltip");
  // El texto admite párrafos separados por línea en blanco y viñetas con "- ".
  const html = String(texto)
    .split(/\n{2,}/)
    .map((p) => (p.trim().startsWith("- ") ? `<ul>${p.split("\n").map((l) => `<li>${esc(l.replace(/^- /, ""))}</li>`).join("")}</ul>` : `<p>${esc(p)}</p>`))
    .join("");
  globo.innerHTML = `<div class="globo-cab"><strong>${esc(titulo)}</strong><button type="button" class="btn-icon" aria-label="Cerrar ayuda">×</button></div><div class="globo-cuerpo">${html}</div><div class="globo-pie">Doble clic o F1 sobre cualquier campo para ver su ayuda · Esc para cerrar</div>`;
  document.body.appendChild(globo);
  globo.querySelector("button").addEventListener("click", cerrarAyuda);
  const r = ancla.getBoundingClientRect();
  const g = globo.getBoundingClientRect();
  let top = r.bottom + 8;
  if (top + g.height > innerHeight - 8) top = Math.max(8, r.top - g.height - 8);
  const left = Math.min(Math.max(8, r.left), innerWidth - g.width - 8);
  globo.style.top = `${top + scrollY}px`;
  globo.style.left = `${left + scrollX}px`;
}

function campoDe(nodo) {
  return nodo?.closest?.("[data-ayuda]") || null;
}

function abrirDesde(campo) {
  const etiqueta = campo.querySelector("label")?.textContent?.replace("*", "").replace("?", "").trim() || campo.dataset.titulo || "Ayuda";
  mostrarAyuda(campo.querySelector("input,select,textarea,.selector-imagen,.busqueda") || campo, { titulo: etiqueta, texto: campo.dataset.ayuda });
}

/** Se llama una vez al iniciar la app: escucha doble clic, F1, Esc y clics fuera. */
export function instalarAyuda() {
  if (instalado) return;
  instalado = true;
  document.addEventListener("dblclick", (e) => {
    const campo = campoDe(e.target);
    if (!campo) return;
    // En campos de texto el doble clic también selecciona una palabra: se respeta y además se muestra la ayuda.
    abrirDesde(campo);
  });
  document.addEventListener("click", (e) => {
    const marca = e.target.closest?.(".marca-ayuda");
    if (marca) {
      e.preventDefault();
      const campo = campoDe(marca);
      if (campo) abrirDesde(campo);
      return;
    }
    if (globo && !globo.contains(e.target)) cerrarAyuda();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "F1") {
      const campo = campoDe(document.activeElement);
      if (campo) {
        e.preventDefault();
        abrirDesde(campo);
      }
    } else if (e.key === "Escape" && globo) {
      cerrarAyuda();
      e.stopPropagation();
    }
  }, true);
  addEventListener("scroll", cerrarAyuda, true);
}
