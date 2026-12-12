// Seguimiento de una reserva desde la web: código de 10 caracteres (impreso en el contrato) + últimos 4
// dígitos de la cédula. Sólo muestra estado y fechas: nada de nombres, montos ni prendas.

import { esc, fmtFecha } from "../nucleo/utils.js";

export function vistaSeguimiento(cont, conexion) {
  cont.innerHTML = `
    <form class="p-form p-angosto" novalidate>
      <h2>Mi reserva</h2>
      <p class="p-pista">Ingresá el código de seguimiento que figura en tu contrato y los últimos 4 números de tu cédula.</p>
      <div class="p-grid">
        <label>Código de seguimiento<input name="codigo" maxlength="10" required autocomplete="off" placeholder="Ej.: K7M2Q9XRTA" style="text-transform:uppercase"></label>
        <label>Últimos 4 de la cédula<input name="ci" maxlength="4" inputmode="numeric" required autocomplete="off"></label>
      </div>
      <div class="p-error" role="alert" hidden></div>
      <button type="submit" class="p-btn">Consultar</button>
      <div data-res></div>
    </form>`;
  const form = cont.querySelector("form");
  const error = cont.querySelector(".p-error");
  let intentos = 0;
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    error.hidden = true;
    const codigo = String(form.codigo.value || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
    const ci = String(form.ci.value || "").replace(/\D/g, "");
    const res = cont.querySelector("[data-res]");
    try {
      if (++intentos > 8) throw new Error("Demasiados intentos. Probá más tarde.");
      if (codigo.length !== 10 || ci.length !== 4) throw new Error("Revisá el código (10 caracteres) y los 4 números de la cédula.");
      const d = await conexion.obtener("seguimiento", `${codigo}${ci}`);
      if (!d) throw new Error("No encontramos una reserva con esos datos.");
      const f = d.fechas || {};
      res.innerHTML = `<div class="p-seguimiento">
        <p class="p-estado">${esc(d.estadoNombre || d.estado || "")}</p>
        <dl>
          ${f.prueba ? `<dt>Prueba</dt><dd>${esc(fmtFecha(f.prueba))}</dd>` : ""}
          ${f.retiro ? `<dt>Retiro</dt><dd>${esc(fmtFecha(f.retiro))}</dd>` : ""}
          ${f.evento ? `<dt>Evento</dt><dd>${esc(fmtFecha(f.evento))}</dd>` : ""}
          ${f.devolucion ? `<dt>Devolución</dt><dd>${esc(fmtFecha(f.devolucion))}</dd>` : ""}
        </dl>
        ${(d.pruebas || []).length ? `<h3>Plan de pruebas</h3><ul>${d.pruebas.map((p) => `<li class="${p.hecha ? "hecha" : ""}">${p.hecha ? "✓" : "○"} ${esc(p.nombre)} · ${esc(fmtFecha(p.fecha))}</li>`).join("")}</ul>` : ""}
        <p class="p-pista">Actualizado: ${esc(fmtFecha(d.actualizado))}</p>
      </div>`;
    } catch (err) {
      res.innerHTML = "";
      error.textContent = err.message || String(err);
      error.hidden = false;
    }
  });
}
