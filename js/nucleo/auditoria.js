// Auditoría inborrable. Toda escritura de negocio viaja en un lote atómico junto con UN documento
// empresas/{e}/auditoria/{idAud}. Cada documento escrito lleva _aud (id de ese registro), _por (email)
// y _en (hora del servidor). Las reglas de Firestore rechazan la escritura si el registro de auditoría
// no se crea en el mismo lote, con el mismo usuario y la misma hora, y si no menciona ese documento.
// El registro de auditoría no se puede modificar ni borrar.

import { uid } from "./utils.js";

// Marca de "hora del servidor": el adaptador la cambia por serverTimestamp() (Firestore) o por la hora local.
export const AHORA = Object.freeze({ __ahora: true });
export const esAhora = (v) => v && typeof v === "object" && v.__ahora === true;

const LIMITE_TEXTO = 1500;
const CAMPOS_SISTEMA = new Set(["_aud", "_por", "_en", "_creadoPor", "_creadoEn"]);

// Clave con la que la auditoría identifica un documento dentro de su empresa.
//   empresas/{e}            → "empresa"
//   empresas/{e}/col/id     → "col/id"
//   publico/{e}/col/id      → "publico/col/id"
export function claveAuditoria(ruta, id) {
  let m = ruta.match(/^empresas\/([^/]+)\/([^/]+)$/);
  if (m) return { empresa: m[1], clave: `${m[2]}/${id}`, coleccion: m[2] };
  m = ruta.match(/^publico\/([^/]+)\/([^/]+)$/);
  if (m) return { empresa: m[1], clave: `publico/${m[2]}/${id}`, coleccion: `publico/${m[2]}` };
  if (ruta === "empresas") return { empresa: id, clave: "empresa", coleccion: "empresa" };
  return null;
}

// Reduce valores grandes (fotos en data URL, textos muy largos) para no inflar el registro.
function compactar(v) {
  if (typeof v === "string") {
    if (v.startsWith("data:")) return "[imagen]";
    return v.length > LIMITE_TEXTO ? `${v.slice(0, LIMITE_TEXTO)}…` : v;
  }
  if (esAhora(v)) return "(hora del servidor)";
  if (Array.isArray(v)) return v.length > 60 ? `[${v.length} elementos]` : v.map(compactar);
  if (v && typeof v === "object") {
    if (typeof v.toDate === "function") return v.toDate().toISOString();
    const o = {};
    for (const [k, x] of Object.entries(v)) o[k] = compactar(x);
    return o;
  }
  return v;
}

// Diferencia campo a campo (primer nivel). Devuelve { antes, despues } sólo con lo que cambió.
export function diferencia(anterior, nuevo, { reemplazo = false } = {}) {
  const antes = {};
  const despues = {};
  const claves = new Set([...Object.keys(nuevo || {}), ...(reemplazo ? Object.keys(anterior || {}) : [])]);
  for (const k of claves) {
    if (CAMPOS_SISTEMA.has(k) || k === "id") continue;
    const a = anterior ? anterior[k] : undefined;
    const b = nuevo ? nuevo[k] : undefined;
    if (JSON.stringify(compactar(a)) === JSON.stringify(compactar(b))) continue;
    if (a !== undefined) antes[k] = compactar(a);
    despues[k] = b === undefined ? null : compactar(b);
  }
  return { antes, despues };
}

/**
 * Arma el lote auditado.
 * ops: [{ ruta, id?, doc, nuevo?, reemplazar? }] + anteriores (Map clave → doc previo o null)
 * meta: { modulo, accion, resumen, sinDetalle }
 * Devuelve { empresa, idAud, operaciones: [{ tipo: "set"|"merge", ruta, id, doc }], ids }
 */
export function armarLoteAuditado(ops, meta, { usuario, anteriores }) {
  if (!ops.length) throw new Error("No hay nada para guardar.");
  const idAud = uid();
  const email = String(usuario?.email || "").toLowerCase();
  let empresa = null;
  const operaciones = [];
  const rutas = [];
  const cambios = [];
  for (const o of ops) {
    const id = o.id || uid();
    const k = claveAuditoria(o.ruta, id);
    if (!k) throw new Error(`Ruta no auditable: ${o.ruta}`);
    if (empresa && empresa !== k.empresa) throw new Error("Un lote auditado no puede mezclar empresas.");
    empresa = k.empresa;
    const anterior = anteriores?.get(`${o.ruta}/${id}`) || null;
    const esNuevo = o.nuevo ?? !anterior;
    // Lo público (publico/{e}/…) lo lee cualquiera: no lleva correos del personal ni horas internas,
    // sólo el id del registro de auditoría (que sí guarda quién y cuándo, y sólo lo ve quien tiene auditoria.ver).
    const publico = o.ruta.startsWith("publico/");
    const sello = publico ? { _aud: idAud } : { _aud: idAud, _por: email, _en: AHORA };
    // Al reemplazar un documento que ya existe se conserva quién y cuándo lo creó (las reglas no dejan cambiarlo).
    const conservar = !esNuevo && !publico && o.reemplazar && anterior?._creadoPor ? { _creadoPor: anterior._creadoPor, ...(anterior._creadoEn !== undefined ? { _creadoEn: anterior._creadoEn } : {}) } : {};
    const alta = esNuevo && !publico ? { _creadoPor: email, _creadoEn: new Date().toISOString() } : conservar;
    const { id: _x, ...sinId } = o.doc || {};
    const limpio = publico ? Object.fromEntries(Object.entries(sinId).filter(([k]) => !CAMPOS_SISTEMA.has(k))) : sinId;
    operaciones.push({ tipo: esNuevo || o.reemplazar ? "set" : "merge", ruta: o.ruta, id, doc: { ...limpio, ...alta, ...sello } });
    rutas.push(k.clave);
    if (!meta.sinDetalle) {
      const d = diferencia(anterior, limpio, { reemplazo: Boolean(o.reemplazar) });
      cambios.push({ clave: k.clave, operacion: esNuevo ? "alta" : "modificación", ...d });
    } else cambios.push({ clave: k.clave, operacion: esNuevo ? "alta" : "modificación" });
  }
  operaciones.push({
    tipo: "set",
    ruta: `empresas/${empresa}/auditoria`,
    id: idAud,
    doc: {
      usuario: email,
      nombre: usuario?.nombre || "",
      fecha: AHORA,
      fechaCliente: new Date().toISOString(),
      modulo: meta.modulo || "",
      accion: meta.accion || "",
      resumen: String(meta.resumen || "").slice(0, 300),
      rutas,
      cambios,
    },
  });
  return { empresa, idAud, operaciones, ids: operaciones.slice(0, -1).map((o) => o.id) };
}

// Texto legible de un registro de auditoría (para listados).
export function describirCambio(c) {
  const campos = Object.keys(c.despues || {});
  if (c.operacion === "alta") return `Alta de ${c.clave}`;
  if (!campos.length) return `Sin cambios en ${c.clave}`;
  return `${c.clave}: ${campos.slice(0, 6).join(", ")}${campos.length > 6 ? "…" : ""}`;
}
