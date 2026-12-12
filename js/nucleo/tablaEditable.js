// Tabla editable en línea (para listas dentro de un formulario: temporadas, tabla de daños, líneas de una reserva…).
// Cada columna puede llevar "ayuda" (doble clic / F1 sobre la celda la muestra, igual que en los formularios).

import { esc, fmtNum, parseNum } from "./utils.js";
import { icon, opciones } from "./ui.js";

/**
 * columnas: [{ id, etiqueta, tipo: "texto"|"numero"|"dinero"|"fecha"|"seleccion"|"casilla", opciones?, ancho?, ayuda?, soloLectura? }]
 * Devuelve { filas(): [...], setFilas(filas) }
 */
export function tablaEditable(cont, { columnas, filas = [], nuevaFila = () => ({}), permitirAgregar = true, permitirQuitar = true, soloLectura = false, alCambiar, textoAgregar = "Agregar fila" }) {
  let datos = filas.map((f) => ({ ...f }));
  const celda = (c, v, i) => {
    const ro = soloLectura || c.soloLectura;
    const comun = `data-fila="${i}" data-col="${esc(c.id)}" ${ro ? "disabled" : ""}`;
    switch (c.tipo) {
      case "seleccion": return `<select ${comun}>${opciones(typeof c.opciones === "function" ? c.opciones() : c.opciones || [], v, { vacio: "—" })}</select>`;
      case "casilla": return `<input type="checkbox" ${comun} ${v ? "checked" : ""}>`;
      case "numero": return `<input type="number" step="any" ${comun} value="${esc(v ?? "")}">`;
      case "dinero": return `<input type="text" inputmode="numeric" class="input-dinero" ${comun} value="${v === undefined || v === null || v === "" ? "" : fmtNum(v)}">`;
      case "fecha": return `<input type="date" ${comun} value="${esc(v ?? "")}">`;
      default: return `<input type="text" ${comun} value="${esc(v ?? "")}">`;
    }
  };
  const pintar = () => {
    cont.innerHTML = `<div class="tabla-editable"><table class="tabla"><thead><tr>${columnas.map((c) => `<th style="${c.ancho ? `width:${esc(c.ancho)}` : ""}" ${c.ayuda ? `data-ayuda="${esc(c.ayuda)}" data-titulo="${esc(c.etiqueta)}"` : ""}>${esc(c.etiqueta)}${c.ayuda ? ' <span class="marca-ayuda">?</span>' : ""}</th>`).join("")}${permitirQuitar && !soloLectura ? "<th></th>" : ""}</tr></thead>
      <tbody>${datos.length ? datos.map((f, i) => `<tr>${columnas.map((c) => `<td ${c.ayuda ? `data-ayuda="${esc(c.ayuda)}" data-titulo="${esc(c.etiqueta)}"` : ""}>${celda(c, f[c.id], i)}</td>`).join("")}${permitirQuitar && !soloLectura ? `<td class="acciones"><button type="button" class="btn-icon peligro" data-quitar="${i}" title="Quitar fila">${icon("trash")}</button></td>` : ""}</tr>`).join("") : `<tr><td class="vacio" colspan="${columnas.length + 1}">Sin filas.</td></tr>`}</tbody></table>
      ${permitirAgregar && !soloLectura ? `<button type="button" class="btn btn-fantasma btn-chico" data-agregar>${icon("plus")}<span>${esc(textoAgregar)}</span></button>` : ""}</div>`;
    cont.querySelectorAll("[data-col]").forEach((inp) => {
      const leer = () => {
        const c = columnas.find((x) => x.id === inp.dataset.col);
        const i = Number(inp.dataset.fila);
        let v = inp.value;
        if (c.tipo === "casilla") v = inp.checked;
        else if (c.tipo === "numero") v = inp.value === "" ? null : Number(inp.value);
        else if (c.tipo === "dinero") v = inp.value.trim() === "" ? null : parseNum(inp.value);
        datos[i][c.id] = v;
        alCambiar?.(datos);
      };
      inp.addEventListener("change", leer);
      inp.addEventListener("input", leer);
      if (inp.classList.contains("input-dinero")) inp.addEventListener("blur", () => { if (inp.value.trim() !== "") inp.value = fmtNum(parseNum(inp.value)); });
    });
    cont.querySelectorAll("[data-quitar]").forEach((b) => b.addEventListener("click", () => { datos.splice(Number(b.dataset.quitar), 1); pintar(); alCambiar?.(datos); }));
    cont.querySelector("[data-agregar]")?.addEventListener("click", () => { datos.push({ ...nuevaFila() }); pintar(); alCambiar?.(datos); });
  };
  pintar();
  return {
    filas: () => datos.map((f) => ({ ...f })),
    setFilas(n) { datos = n.map((f) => ({ ...f })); pintar(); },
  };
}
