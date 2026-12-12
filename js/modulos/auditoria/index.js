// Auditoría: consulta del registro inborrable (empresas/{e}/auditoria). Sólo lectura.

import { MODULOS } from "../../modulos.js";
import { renderTabla, encabezado, abrirModal, cargando, estadoVacio, insignia, opciones } from "../../nucleo/ui.js";
import { esc, fmtFechaHora, hoyISO, sumarDias } from "../../nucleo/utils.js";
import { describirCambio } from "../../nucleo/auditoria.js";
import { traducirError } from "../../nucleo/auth.js";

const valorHtml = (v) => (v === null || v === undefined ? '<span class="tenue">—</span>' : typeof v === "object" ? `<code>${esc(JSON.stringify(v))}</code>` : esc(v));

function detalle(reg) {
  abrirModal({
    titulo: `${reg.accion || "Cambio"} · ${fmtFechaHora(reg.fecha)}`,
    ancho: "lg",
    contenido: `<p><strong>${esc(reg.nombre || reg.usuario)}</strong> &lt;${esc(reg.usuario)}&gt; · módulo ${esc(MODULOS.find((m) => m.id === reg.modulo)?.nombre || reg.modulo || "—")}${reg.resumen ? ` · ${esc(reg.resumen)}` : ""}</p>
      <p class="ayuda">Hora del servidor (no la de la computadora de quien hizo el cambio). Este registro no se puede modificar ni borrar.</p>
      ${(reg.cambios || []).map((c) => `<h4 class="mt">${esc(c.operacion === "alta" ? "Alta" : "Modificación")} · <code>${esc(c.clave)}</code></h4>
        ${c.despues && Object.keys(c.despues).length ? `<table class="tabla"><thead><tr><th>Campo</th><th>Antes</th><th>Después</th></tr></thead><tbody>${Object.keys(c.despues).map((k) => `<tr><td>${esc(k)}</td><td>${valorHtml(c.antes?.[k])}</td><td>${valorHtml(c.despues[k])}</td></tr>`).join("")}</tbody></table>` : '<p class="tenue">Sin detalle de campos (dato reservado o imagen).</p>'}`).join("")}`,
    acciones: [{ texto: "Cerrar" }],
  });
}

export default {
  async montar(cont, ctx) {
    const desde0 = sumarDias(hoyISO(), -7);
    cont.innerHTML = `${encabezado("Auditoría", "Registro de todo lo que se cargó, modificó o anuló: quién, cuándo y qué cambió.")}
      <div class="card filtros">
        <div class="form-grid">
          <div class="campo" data-ayuda="Desde qué día mostrar. Se traen hasta 1000 registros por consulta."><label for="a-desde">Desde</label><input type="date" id="a-desde" value="${desde0}"></div>
          <div class="campo" data-ayuda="Hasta qué día (inclusive)."><label for="a-hasta">Hasta</label><input type="date" id="a-hasta" value="${hoyISO()}"></div>
          <div class="campo" data-ayuda="Filtrar por el módulo donde se hizo el cambio."><label for="a-mod">Módulo</label><select id="a-mod">${opciones(MODULOS.map((m) => ({ value: m.id, label: m.nombre })), "", { vacio: "Todos" })}</select></div>
          <div class="campo" data-ayuda="Correo de la persona (o parte de él)."><label for="a-usr">Usuario</label><input type="text" id="a-usr" placeholder="correo"></div>
        </div>
      </div>
      <div class="card" data-tabla>${cargando()}</div>`;
    let tabla;
    const cargar = async () => {
      const desde = cont.querySelector("#a-desde").value || desde0;
      const hasta = cont.querySelector("#a-hasta").value || hoyISO();
      let filas = await ctx.db.listar(`empresas/${ctx.empresa.id}/auditoria`, { donde: [["fechaCliente", ">=", desde]], ordenar: ["fechaCliente", "desc"], limite: 1000, fresco: true });
      filas = filas.filter((f) => String(f.fechaCliente).slice(0, 10) <= hasta);
      const mod = cont.querySelector("#a-mod").value;
      const usr = cont.querySelector("#a-usr").value.trim().toLowerCase();
      if (mod) filas = filas.filter((f) => f.modulo === mod);
      if (usr) filas = filas.filter((f) => String(f.usuario).includes(usr));
      filas.sort((a, b) => String(b.fecha || b.fechaCliente).localeCompare(String(a.fecha || a.fechaCliente)));
      const columnas = [
        { titulo: "Fecha y hora", campo: "fecha", formato: (v, f) => esc(fmtFechaHora(v || f.fechaCliente)) },
        { titulo: "Usuario", campo: "usuario", formato: (v, f) => `${esc(f.nombre || v)}<br><small class="tenue">${esc(v)}</small>` },
        { titulo: "Módulo", campo: "modulo", formato: (v) => insignia(MODULOS.find((m) => m.id === v)?.nombre || v || "—", "neutro") },
        { titulo: "Acción", campo: "accion" },
        { titulo: "Detalle", campo: "resumen", buscar: (f) => `${f.resumen} ${(f.cambios || []).map(describirCambio).join(" ")}`, formato: (v, f) => `${esc(v || "")}${(f.cambios || []).length ? `<br><small class="tenue">${esc((f.cambios || []).map(describirCambio).join(" · ").slice(0, 160))}</small>` : ""}` },
      ];
      if (!tabla) tabla = renderTabla(cont.querySelector("[data-tabla]"), { columnas, filas, alClick: detalle, porPagina: 100, vacio: "No hay cambios registrados en ese período." });
      else tabla.setFilas(filas);
    };
    cont.querySelectorAll(".filtros input, .filtros select").forEach((i) => i.addEventListener("change", () => cargar().catch((e) => (cont.querySelector("[data-tabla]").innerHTML = estadoVacio("No se pudo cargar", traducirError(e))))));
    await cargar().catch((e) => (cont.querySelector("[data-tabla]").innerHTML = estadoVacio("No se pudo cargar", traducirError(e))));
  },
};
