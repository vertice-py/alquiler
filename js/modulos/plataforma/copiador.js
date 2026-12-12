// Escritura de colecciones completas en el ambiente actual (copia desde producción o restauración de un respaldo).
// Cada lote va auditado por el núcleo (ctx.db.escribir); los contadores se fijan aparte (sólo suben).
import { limpiarSellos, anonimizarDoc, dividirEnLotes, TAMANO_LOTE } from "./servicio.js";

/** Ruta de una colección de empresa o pública. */
export function rutaColeccion(empresaId, coleccion, publica = false) {
  return publica ? `publico/${empresaId}/${coleccion}` : `empresas/${empresaId}/${coleccion}`;
}

/**
 * Escribe docs ([{ id, ...campos }]) en el ambiente actual. Devuelve cantidad escrita.
 * anonimizar: aplica anonimizarDoc según la colección. progreso(n) se llama después de cada lote.
 */
export async function escribirDocs(ctx, { empresaId, coleccion, publica = false, docs, anonimizar = false, origen = "copia", progreso }) {
  if (coleccion === "contadores") {
    let n = 0;
    for (const d of docs) {
      try { await ctx.db.escribirContador(empresaId, d.id, d.proximo); n++; } catch { /* el contador del destino ya está más adelante */ }
    }
    progreso?.(n);
    return n;
  }
  const ruta = rutaColeccion(empresaId, coleccion, publica);
  let n = 0;
  for (const lote of dividirEnLotes(docs, TAMANO_LOTE)) {
    const ops = lote.map((d) => {
      const limpio = limpiarSellos(anonimizar ? anonimizarDoc(coleccion, { ...d }) : d);
      if (coleccion === "usuarios") limpio.email = d.id;
      return { ruta, id: d.id, doc: limpio, reemplazar: true };
    });
    await ctx.db.escribir(ops, { modulo: "plataforma", accion: `${origen}: ${coleccion}`, resumen: `${ops.length} documento(s)`, sinDetalle: true });
    n += ops.length;
    progreso?.(n);
  }
  return n;
}

/** Reconstruye accesos/{email} (en qué empresas entra cada usuario) a partir de los usuarios copiados. */
export async function reconstruirAccesos(ctx, empresaId, nombreEmpresa, usuarios) {
  for (const u of usuarios) {
    if (!u.id || u.anulado) continue;
    try {
      await ctx.db.escribirAcceso(u.id, { empresas: { [empresaId]: { nombre: nombreEmpresa, rol: u.rol || "lectura", activo: u.activo !== false } }, _empresa: empresaId });
    } catch { /* sin permiso: lo hace el administrador general */ }
  }
}
