// Permisos en el navegador. Son una comodidad (ocultan botones y avisan antes de fallar):
// la seguridad real la imponen las reglas de Firestore, generadas desde el mismo registro.

import { MODULOS, EFECTOS_DE_COLECCION, todosLosPermisos } from "../modulos.js";

export const ACCIONES_ESCRITURA = ["crear", "editar", "anular"];

// Colección lógica de una ruta: "empresas/e/clientes" → "clientes"; "publico/e/catalogo" → "publico/catalogo".
export function coleccionDeRuta(ruta) {
  let m = ruta.match(/^empresas\/[^/]+\/([^/]+)$/);
  if (m) return m[1];
  m = ruta.match(/^publico\/[^/]+\/([^/]+)$/);
  if (m) return `publico/${m[1]}`;
  if (ruta === "empresas") return "empresa";
  return null;
}

/**
 * Crea las funciones de permisos para la sesión.
 * estado: { esAdmin, superadmin, permisos: { "modulo.accion": true } }
 */
export function crearPermisos(estado) {
  const puede = (permiso) => {
    if (estado.esAdmin || estado.superadmin || permiso === "imprimir") return true;
    return Boolean(estado.permisos?.[permiso]);
  };

  // ¿Puede hacer "accion" (crear | editar | anular) sobre la colección de esta ruta?
  const permisoParaRuta = (accion, ruta) => {
    if (estado.esAdmin || estado.superadmin) return true;
    const col = coleccionDeRuta(ruta);
    if (!col) return false;
    if (col === "empresa" || col === "usuarios") return false; // sólo administradores
    if (col === "config" || col === "sucursales" || col === "secretos") return puede("configuracion.editar");
    // Registro de ejecuciones de integraciones: lo escribe quien dispara el evento (cualquier usuario de la empresa).
    if (col === "integracionesLog") return accion === "crear";
    // Dueño o módulo con efecto lateral sobre la colección (ver "afecta" en js/modulos.js).
    // Los campos permitidos a un efecto lateral los controlan las reglas de Firestore.
    const efectos = EFECTOS_DE_COLECCION[col] || [];
    return efectos.some(({ mod, crear }) => {
      if (accion === "crear") return crear && (puede(`${mod}.crear`) || puede(`${mod}.editar`));
      if (accion === "anular") return puede(`${mod}.anular`) || puede(`${mod}.editar`);
      return puede(`${mod}.crear`) || puede(`${mod}.editar`) || puede(`${mod}.aprobar`);
    });  };

  return { puede, permisoParaRuta };
}

export function permisosDeRol(roles, rol, esAdmin) {
  if (esAdmin) return Object.fromEntries(todosLosPermisos().map((p) => [p, true]));
  return { ...(roles?.[rol]?.permisos || {}) };
}

export function moduloVisible(modId, puede, esAdmin) {
  const m = MODULOS.find((x) => x.id === modId);
  if (!m) return false;
  if (m.soloAdmin) return esAdmin;
  if (m.fijo) return true;
  return puede(`${m.id}.ver`);
}
