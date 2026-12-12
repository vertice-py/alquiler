// Usuarios de la empresa: empresas/{e}/usuarios/{email}. Al guardar también se actualiza el índice
// accesos/{email} (para que la persona vea esta empresa al ingresar).

import { FORM_USUARIO } from "./formulario.js";
import { abrirFormulario } from "../../nucleo/formulario.js";
import { renderTabla, encabezado, boton, insignia, toast, cargando, estadoVacio } from "../../nucleo/ui.js";
import { fmtFechaHora } from "../../nucleo/utils.js";
import { traducirError } from "../../nucleo/auth.js";

export default {
  async montar(cont, ctx) {
    cont.innerHTML = `${encabezado("Usuarios", "Quién entra al sistema, con qué rol y en qué sucursal. Cada persona ingresa con su cuenta de Google.", ctx.esAdmin ? boton("Nuevo usuario", { icono: "plus", clase: "btn-primario", accion: "nuevo" }) : "")}<div class="card" data-tabla>${cargando()}</div>`;
    const ruta = `empresas/${ctx.empresa.id}/usuarios`;
    let tabla;
    const cargar = async () => {
      const filas = (await ctx.db.listar(ruta, { fresco: true })).sort((a, b) => String(a.nombre).localeCompare(String(b.nombre), "es"));
      const columnas = [
        { titulo: "Nombre", campo: "nombre" },
        { titulo: "Correo", campo: "email" },
        { titulo: "Rol", campo: "rol", formato: (v) => insignia(ctx.roles[v]?.nombre || v, v === "admin" ? "acento" : "info") },
        { titulo: "Sucursal", campo: "sucursal", formato: (v) => (v ? ctx.sucursales.find((s) => s.id === v)?.nombre || "—" : "Todas") },
        { titulo: "Acceso", campo: "activo", formato: (v) => (v === false ? insignia("Sin acceso", "error") : insignia("Activo", "ok")) },
        { titulo: "Modificado", campo: "_en", formato: (v, f) => `${fmtFechaHora(v)} · ${f._por || ""}` },
      ];
      if (!tabla) tabla = renderTabla(cont.querySelector("[data-tabla]"), { columnas, filas, alClick: (f) => editar(f), acciones: ctx.esAdmin ? [{ icono: "edit", titulo: "Modificar", onClick: (f) => editar(f) }] : [] });
      else tabla.setFilas(filas);
    };
    const editar = (fila = null) => {
      if (!ctx.esAdmin) return;
      abrirFormulario(ctx, FORM_USUARIO, {
        titulo: fila ? `Usuario: ${fila.nombre}` : "Nuevo usuario",
        valores: fila ? { ...fila, sucursal: fila.sucursales?.[0] || "" } : { activo: true, rol: "vendedora" },
        alGuardar: async (d) => {
          const email = String(d.email).trim().toLowerCase();
          if (fila && email !== fila.id) throw new Error("El correo no se puede cambiar. Desactivá este usuario y creá uno nuevo.");
          if (fila?.id === String(ctx.usuario.email).toLowerCase() && (d.rol !== "admin" || d.activo === false)) throw new Error("No podés quitarte a vos misma/o el rol de administrador ni el acceso.");
          const doc = { email, nombre: d.nombre, rol: d.rol, telefono: d.telefono || "", activo: d.activo !== false, sucursales: d.sucursal ? [d.sucursal] : [] };
          await ctx.db.guardar(ruta, doc, email, { modulo: "usuarios", accion: fila ? "modificación de usuario" : "alta de usuario", resumen: `${d.nombre} <${email}> · ${d.rol}` });
          // Índice de empresas por usuario (no auditado: sólo dice en qué empresas buscar su ficha).
          await ctx.db.escribirAcceso(email, { empresas: { [ctx.empresa.id]: { nombre: ctx.empresa.nombre, rol: d.rol, activo: d.activo !== false } }, _empresa: ctx.empresa.id });
          toast(fila ? "Usuario actualizado." : `Usuario creado. Ya puede ingresar con ${email}.`);
          await cargar();
        },
      });
    };
    cont.querySelector('[data-accion="nuevo"]')?.addEventListener("click", () => editar());
    await cargar().catch((e) => { cont.querySelector("[data-tabla]").innerHTML = estadoVacio("No se pudo cargar", traducirError(e)); });
  },
};
