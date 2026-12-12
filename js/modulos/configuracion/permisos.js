// Roles y permisos: matriz módulo × acción por rol. Se guarda en empresas/{e}/config/roles,
// que es lo que leen las reglas de Firestore para autorizar cada operación.

import { MODULOS, ACCIONES, ROLES_DEFECTO } from "../../modulos.js";
import { icon, toast, abrirModal, confirmar } from "../../nucleo/ui.js";
import { esc, normalizar } from "../../nucleo/utils.js";

export default {
  id: "permisos",
  titulo: "Roles y permisos",
  icono: "key",
  soloAdmin: true,
  descripcion: "Qué puede hacer cada rol en cada módulo. El rol Administrador siempre puede todo.",
  montar(cont, ctx) {
    const roles = structuredClone(ctx.roles);
    delete roles.admin;
    let actual = Object.keys(roles)[0];
    const modulos = MODULOS.filter((m) => !m.soloAdmin && !m.fijo);
    const pintar = () => {
      const r = roles[actual];
      cont.innerHTML = `
        <div class="roles-barra">
          <div class="chips">${Object.entries(roles).map(([id, x]) => `<button type="button" class="chip ${id === actual ? "activo" : ""}" data-rol="${esc(id)}">${esc(x.nombre)}</button>`).join("")}</div>
          <button type="button" class="btn btn-fantasma btn-chico" data-nuevo>${icon("plus")}<span>Nuevo rol</span></button>
        </div>
        <div class="form-grid">
          <div class="campo span-2" data-ayuda="Nombre visible del rol (aparece al asignarlo a un usuario)."><label>Nombre del rol</label><input type="text" data-nombre value="${esc(r.nombre)}" maxlength="40"></div>
          <div class="campo span-2" data-ayuda="Para qué sirve este rol; ayuda a quien asigna usuarios."><label>Descripción</label><input type="text" data-desc value="${esc(r.descripcion || "")}" maxlength="120"></div>
        </div>
        <div class="tabla-scroll"><table class="tabla matriz-permisos">
          <thead><tr><th>Módulo</th>${Object.entries(ACCIONES).map(([a, n]) => `<th class="centro">${esc(n)}</th>`).join("")}<th class="centro">Todo</th></tr></thead>
          <tbody>${modulos.map((m) => `<tr><td data-ayuda="${esc(m.descripcion || m.nombre)}"><strong>${esc(m.nombre)}</strong></td>${Object.keys(ACCIONES).map((a) => (m.acciones.includes(a) ? `<td class="centro"><input type="checkbox" data-p="${m.id}.${a}" ${r.permisos[`${m.id}.${a}`] ? "checked" : ""} aria-label="${esc(m.nombre)}: ${esc(ACCIONES[a])}"></td>` : '<td class="centro tenue">—</td>')).join("")}<td class="centro"><input type="checkbox" data-todo="${m.id}" aria-label="Todo ${esc(m.nombre)}"></td></tr>`).join("")}</tbody>
        </table></div>
        <p class="ayuda">"Ver" en Clientas habilita ver cédulas, fotos de documento y medidas (datos personales). "Autorizar" permite aprobar excepciones: ajustes no reversibles, clientas con score bajo, descuentos.</p>
        <div class="config-pie">
          ${ROLES_DEFECTO[actual] ? `<button type="button" class="btn btn-fantasma" data-restaurar>${icon("undo")}<span>Volver a los permisos por defecto</span></button>` : `<button type="button" class="btn btn-fantasma peligro" data-borrar>${icon("trash")}<span>Quitar este rol</span></button>`}
          <button type="button" class="btn btn-primario" data-guardar>${icon("check")}<span>Guardar roles</span></button>
        </div>`;
      cont.querySelectorAll("[data-rol]").forEach((b) => b.addEventListener("click", () => { leer(); actual = b.dataset.rol; pintar(); }));
      cont.querySelectorAll("[data-todo]").forEach((c) => c.addEventListener("change", () => cont.querySelectorAll(`[data-p^="${c.dataset.todo}."]`).forEach((x) => (x.checked = c.checked))));
      cont.querySelector("[data-nuevo]").addEventListener("click", () => {
        leer();
        abrirModal({
          titulo: "Nuevo rol",
          ancho: "sm",
          contenido: `<div class="campo"><label for="nr">Nombre</label><input id="nr" maxlength="40" placeholder="Ej.: Modista externa"></div><div class="campo"><label for="nc">Copiar permisos de</label><select id="nc">${Object.entries(roles).map(([id, x]) => `<option value="${esc(id)}">${esc(x.nombre)}</option>`).join("")}<option value="">(ninguno)</option></select></div>`,
          acciones: [{ texto: "Cancelar" }, { texto: "Crear", clase: "btn-primario", onClick: ({ cuerpo }) => {
            const nombre = cuerpo.querySelector("#nr").value.trim();
            if (!nombre) throw new Error("Escribí el nombre del rol.");
            const id = normalizar(nombre).replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "").slice(0, 30) || `rol_${Date.now()}`;
            if (roles[id] || id === "admin") throw new Error("Ya existe un rol con ese nombre.");
            const base = cuerpo.querySelector("#nc").value;
            roles[id] = { nombre, descripcion: "", permisos: base ? { ...roles[base].permisos } : {} };
            actual = id;
            pintar();
          } }],
        });
      });
      cont.querySelector("[data-restaurar]")?.addEventListener("click", () => { roles[actual] = structuredClone(ROLES_DEFECTO[actual]); pintar(); });
      cont.querySelector("[data-borrar]")?.addEventListener("click", async () => {
        if (!(await confirmar(`¿Quitar el rol "${roles[actual].nombre}"? Los usuarios que lo tengan quedarán sin permisos hasta que les asignes otro.`, { peligro: true, textoOk: "Quitar" }))) return;
        delete roles[actual];
        actual = Object.keys(roles)[0];
        pintar();
      });
      cont.querySelector("[data-guardar]").addEventListener("click", async (e) => {
        const b = e.currentTarget;
        b.disabled = true;
        try {
          leer();
          await ctx.guardarRoles({ ...roles });
          toast("Roles guardados. Los cambios rigen desde el próximo ingreso de cada usuario.");
        } catch (err) {
          toast(err, "error", 6000);
        } finally {
          b.disabled = false;
        }
      });
    };
    const leer = () => {
      const r = roles[actual];
      if (!r || !cont.querySelector("[data-nombre]")) return;
      r.nombre = cont.querySelector("[data-nombre]").value.trim() || r.nombre;
      r.descripcion = cont.querySelector("[data-desc]").value.trim();
      r.permisos = {};
      cont.querySelectorAll("[data-p]").forEach((c) => { if (c.checked) r.permisos[c.dataset.p] = true; });
    };
    pintar();
  },
};
