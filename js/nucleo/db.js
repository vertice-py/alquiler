// Acceso a datos. Dos adaptadores con la misma interfaz: Firestore y "modo local" (localStorage, para probar).
// Reglas de oro:
//  - Toda escritura de negocio pasa por db.guardar / db.escribir: van en UN lote con su registro de auditoría.
//  - No hay borrado físico de datos de negocio: se anula (db.anular) con motivo.
//  - Las únicas escrituras sin auditoría son los contadores (db.siguienteNumero) y accesos/{email} (db.escribirAcceso).

import { uid } from "./utils.js";
import { AHORA, esAhora, armarLoteAuditado } from "./auditoria.js";

const CLAVE_LOCAL = "va:datos";
const TTL_CACHE = 60_000;

let adaptador = null;
let usuario = null;
let permiso = () => true;
const cache = new Map();

function separarRutaDoc(rutaDoc) {
  const partes = rutaDoc.split("/");
  return { ruta: partes.slice(0, -1).join("/"), id: partes[partes.length - 1] };
}

function cumple(doc, [campo, op, valor]) {
  const v = doc[campo];
  switch (op) {
    case "==": return v === valor;
    case "!=": return v !== valor;
    case ">=": return v >= valor;
    case "<=": return v <= valor;
    case ">": return v > valor;
    case "<": return v < valor;
    case "in": return Array.isArray(valor) && valor.includes(v);
    case "array-contains": return Array.isArray(v) && v.includes(valor);
    default: return true;
  }
}

function resolverAhoraLocal(doc) {
  const out = {};
  const hora = new Date().toISOString();
  for (const [k, v] of Object.entries(doc)) out[k] = esAhora(v) ? hora : v;
  return out;
}

function crearAdaptadorLocal() {
  // Se relee localStorage antes de cada operación: si hay dos pestañas abiertas, ninguna pisa
  // con una copia vieja lo que guardó la otra (cada escritura parte de lo último guardado).
  let datos = {};
  const recargar = () => {
    try {
      datos = JSON.parse(localStorage.getItem(CLAVE_LOCAL) || "{}");
    } catch {
      datos = {};
    }
  };
  recargar();
  const persistir = () => {
    try {
      localStorage.setItem(CLAVE_LOCAL, JSON.stringify(datos));
    } catch {
      throw new Error("El almacenamiento del navegador está lleno. En modo local caben pocos datos: usá Firebase.");
    }
  };
  const col = (ruta) => (datos[ruta] ||= {});
  return {
    tipo: "local",
    async siguiente(ruta, id, minimo) {
      recargar();
      const actual = Number(col(ruta)[id]?.proximo || 0);
      const n = Math.max(actual, Number(minimo) || 1);
      col(ruta)[id] = { proximo: n + 1 };
      persistir();
      return n;
    },
    async listar(ruta, { donde = [], limite = 0, ordenar } = {}) {
      recargar();
      const r = Object.entries(datos[ruta] || {}).map(([id, d]) => ({ ...d, id })).filter((d) => donde.every((w) => cumple(d, w)));
      if (ordenar) r.sort((a, b) => String(a[ordenar[0]] ?? "").localeCompare(String(b[ordenar[0]] ?? "")) * (ordenar[1] === "desc" ? -1 : 1));
      return limite ? r.slice(0, limite) : r;
    },
    async obtener(ruta, id) {
      recargar();
      const d = datos[ruta]?.[id];
      return d ? { ...d, id } : null;
    },
    async escribirSinAuditoria(ruta, id, doc, fusionar) {
      recargar();
      // Igual que set(..., { merge: true }) de Firestore: los mapas anidados se fusionan.
      const previo = col(ruta)[id] || {};
      const nuevo = resolverAhoraLocal(doc);
      if (fusionar) for (const [k, v] of Object.entries(nuevo)) if (v && typeof v === "object" && !Array.isArray(v) && previo[k] && typeof previo[k] === "object") nuevo[k] = { ...previo[k], ...v };
      col(ruta)[id] = fusionar ? { ...previo, ...nuevo } : nuevo;
      persistir();
    },
    async lote(operaciones) {
      recargar();
      for (const op of operaciones) {
        const doc = resolverAhoraLocal(op.doc || {});
        if (op.tipo === "set") col(op.ruta)[op.id] = doc;
        else if (op.tipo === "merge") col(op.ruta)[op.id] = fusionarDocs(col(op.ruta)[op.id] || {}, doc);
      }
      persistir();
    },
  };
}

function crearAdaptadorFirestore(fb) {
  const { firestore: db, fsMod: f } = fb;
  const limpiar = (doc) => {
    const out = {};
    for (const [k, v] of Object.entries(doc)) {
      if (v === undefined || k === "id") continue;
      out[k] = esAhora(v) ? f.serverTimestamp() : v;
    }
    return out;
  };
  // Los Timestamp de Firestore se devuelven como texto ISO para que el resto del sistema trabaje igual en ambos modos.
  const leer = (d) => {
    const out = { ...d.data(), id: d.id };
    for (const [k, v] of Object.entries(out)) if (v && typeof v.toDate === "function") out[k] = v.toDate().toISOString();
    return out;
  };
  return {
    tipo: "firebase",
    async siguiente(ruta, id, minimo) {
      const ref = f.doc(db, ruta, id);
      return f.runTransaction(db, async (t) => {
        const snap = await t.get(ref);
        const actual = Number(snap.exists() ? snap.data().proximo || 0 : 0);
        const n = Math.max(actual, Number(minimo) || 1);
        t.set(ref, { proximo: n + 1 });
        return n;
      });
    },
    async listar(ruta, { donde = [], limite = 0, ordenar } = {}) {
      const r = donde.map(([c, op, v]) => f.where(c, op, v));
      if (ordenar) r.push(f.orderBy(ordenar[0], ordenar[1] || "asc"));
      if (limite) r.push(f.limit(limite));
      const snap = await f.getDocs(r.length ? f.query(f.collection(db, ruta), ...r) : f.collection(db, ruta));
      return snap.docs.map(leer);
    },
    async obtener(ruta, id) {
      const snap = await f.getDoc(f.doc(db, ruta, id));
      return snap.exists() ? leer(snap) : null;
    },
    async escribirSinAuditoria(ruta, id, doc, fusionar) {
      await f.setDoc(f.doc(db, ruta, id), limpiar(doc), fusionar ? { merge: true } : undefined);
    },
    async lote(operaciones) {
      if (operaciones.length > 450) throw new Error("Demasiados cambios en una sola operación (máximo 450).");
      const batch = f.writeBatch(db);
      for (const op of operaciones) {
        const ref = f.doc(db, op.ruta, op.id);
        if (op.tipo === "set") batch.set(ref, limpiar(op.doc));
        else if (op.tipo === "merge") batch.set(ref, limpiar(op.doc), { merge: true });
      }
      await batch.commit();
    },
  };
}

// Modo local: traza de qué colecciones escribe cada módulo (para comprobar el campo "afecta" de
// js/modulos.js contra lo que el código hace de verdad). Se consulta con exportarTraza().
const TRAZA = new Map();
try {
  for (const t of JSON.parse(localStorage.getItem("va:traza") || "[]")) TRAZA.set(`${t.modulo}|${t.col}`, { ...t, campos: new Set(t.campos) });
} catch { /* sin traza previa */ }
function registrarTraza(meta, operaciones, anteriores) {
  for (const o of operaciones) {
    const m = o.ruta.match(/^empresas\/[^/]+\/([^/]+)$/) || o.ruta.match(/^publico\/[^/]+\/([^/]+)$/);
    const col = o.ruta.startsWith("publico/") ? `publico/${m?.[1]}` : m?.[1] || "empresa";
    const previo = anteriores.get(`${o.ruta}/${o.id}`);
    const campos = previo ? Object.keys(o.doc).filter((k) => !k.startsWith("_") && JSON.stringify(o.doc[k]) !== JSON.stringify(previo[k])) : ["*alta*"];
    const clave = `${meta.modulo || "?"}|${col}`;
    const t = TRAZA.get(clave) || { modulo: meta.modulo || "?", col, crea: false, campos: new Set() };
    if (!previo) t.crea = true;
    campos.forEach((c) => t.campos.add(c));
    TRAZA.set(clave, t);
  }
  try {
    localStorage.setItem("va:traza", JSON.stringify([...TRAZA.values()].map((t) => ({ ...t, campos: [...t.campos] }))));
  } catch { /* lleno: la traza es sólo para pruebas */ }
}

// Fusión como set(..., { merge: true }): los mapas anidados se combinan, el resto lo pisa el último.
const esMapa = (v) => v && typeof v === "object" && !Array.isArray(v) && !v.__ahora;
function fusionarDocs(a = {}, b = {}) {
  const out = { ...a };
  for (const [k, v] of Object.entries(b)) out[k] = esMapa(v) && esMapa(out[k]) ? fusionarDocs(out[k], v) : v;
  return out;
}

function invalidar(ruta) {
  for (const k of cache.keys()) if (k === ruta || k.startsWith(`${ruta}?`)) cache.delete(k);
}

function exigir(accion, ruta) {
  if (!permiso(accion, ruta)) {
    const nombres = { crear: "cargar registros", editar: "modificar registros", anular: "anular registros" };
    throw new Error(`Tu usuario no tiene permiso para ${nombres[accion] || accion} en ${ruta.split("/").slice(-1)[0]}.`);
  }
}

export const db = {
  get modo() {
    return adaptador?.tipo;
  },

  iniciar({ modo, fb }) {
    adaptador = modo === "firebase" ? crearAdaptadorFirestore(fb) : crearAdaptadorLocal();
    cache.clear();
  },

  setUsuario(u) {
    usuario = u;
  },

  // fn(accion, ruta) => boolean. La define app.js según el rol (crear | editar | anular).
  setPermisos(fn) {
    permiso = fn;
  },

  limpiarCache() {
    cache.clear();
  },

  // opciones: { donde: [[campo, op, valor]], fresco, limite, ordenar: [campo, "asc"|"desc"] }
  async listar(ruta, opciones = {}) {
    const clave = `${ruta}?${JSON.stringify([opciones.donde || [], opciones.limite || 0, opciones.ordenar || null])}`;
    const hit = cache.get(clave);
    let datos;
    if (hit && Date.now() - hit.ts < TTL_CACHE && !opciones.fresco) datos = hit.datos;
    else {
      datos = await adaptador.listar(ruta, opciones);
      cache.set(clave, { ts: Date.now(), datos });
    }
    return datos.map((d) => ({ ...d }));
  },

  async obtener(ruta, id) {
    if (!id) return null;
    return adaptador.obtener(ruta, id);
  },

  async leerDoc(rutaDoc) {
    const { ruta, id } = separarRutaDoc(rutaDoc);
    return adaptador.obtener(ruta, id);
  },

  /**
   * Escritura auditada de un documento. Devuelve el id.
   * meta: { modulo, accion, resumen, sinDetalle, reemplazar }
   */
  async guardar(ruta, datos, id = null, meta = {}) {
    const [nuevoId] = await this.escribir([{ ruta, id, doc: datos, reemplazar: meta.reemplazar }], meta);
    return nuevoId;
  },

  /**
   * Varias escrituras en UN lote atómico con UN registro de auditoría.
   * ops: [{ ruta, id?, doc, nuevo?, reemplazar? }]  (nuevo se deduce si no se indica)
   * meta: { modulo, accion, resumen, sinDetalle }
   * Devuelve los ids en el mismo orden que ops.
   */
  async escribir(opsOriginales, meta = {}) {
    // Dos cambios al mismo documento en un lote (p. ej. caja actualiza el saldo de la reserva y
    // facturación le agrega la factura) se unen en uno: Firestore evalúa cada escritura por separado.
    const ops = [];
    const posicion = [];
    const indice = new Map();
    for (const o of opsOriginales) {
      const k = o.id ? `${o.ruta}/${o.id}` : null;
      if (k && indice.has(k)) {
        const previo = ops[indice.get(k)];
        previo.doc = fusionarDocs(previo.doc, o.doc);
        previo.nuevo = previo.nuevo || o.nuevo;
        previo.reemplazar = previo.reemplazar || o.reemplazar;
        posicion.push(indice.get(k));
        continue;
      }
      if (k) indice.set(k, ops.length);
      posicion.push(ops.length);
      ops.push({ ...o });
    }
    const anteriores = new Map();
    for (const o of ops) {
      if (!o.id) continue;
      const previo = await adaptador.obtener(o.ruta, o.id).catch(() => null);
      anteriores.set(`${o.ruta}/${o.id}`, previo);
    }
    for (const o of ops) {
      const existe = o.id && anteriores.get(`${o.ruta}/${o.id}`);
      const accion = o.doc?.anulado === true && existe && !existe.anulado ? "anular" : existe ? "editar" : "crear";
      exigir(accion, o.ruta);
    }
    const lote = armarLoteAuditado(ops, meta, { usuario, anteriores });
    if (adaptador.tipo === "local") registrarTraza(meta, lote.operaciones.slice(0, -1), anteriores);
    await adaptador.lote(lote.operaciones);
    for (const r of new Set(lote.operaciones.map((o) => o.ruta))) invalidar(r);
    return posicion.map((i) => lote.ids[i]);
  },

  // Anulación (no hay borrado): marca anulado con motivo, quién y cuándo.
  async anular(ruta, id, motivo, meta = {}) {
    if (!String(motivo || "").trim()) throw new Error("Indicá el motivo de la anulación.");
    return this.guardar(ruta, { anulado: true, motivoAnulacion: String(motivo).trim(), anuladoPor: usuario?.email || "", anuladoEn: new Date().toISOString() }, id, { accion: "anulación", ...meta });
  },

  // Próximo número de una serie (empresas/{e}/contadores/{serie}), sin saltos ni repetidos.
  async siguienteNumero(empresaId, serie, minimo = 1) {
    return adaptador.siguiente(`empresas/${empresaId}/contadores`, serie, minimo);
  },

  // Sólo para accesos/{email} (índice de empresas por usuario) y la ficha de último ingreso.
  async escribirAcceso(email, doc, fusionar = true) {
    await adaptador.escribirSinAuditoria("accesos", String(email).toLowerCase(), doc, fusionar);
    invalidar("accesos");
  },

  // Copias entre ambientes y restauración de respaldos: fija un contador (sólo sube; lo controlan las reglas).
  async escribirContador(empresaId, serie, proximo) {
    await adaptador.escribirSinAuditoria(`empresas/${empresaId}/contadores`, serie, { proximo: Math.max(2, Math.trunc(Number(proximo) || 0)) }, false);
    invalidar(`empresas/${empresaId}/contadores`);
  },

  // Utilidad para pruebas y respaldos en modo local.
  exportarLocal() {
    return localStorage.getItem(CLAVE_LOCAL) || "{}";
  },

  exportarTraza() {
    return [...TRAZA.values()].map((t) => ({ ...t, campos: [...t.campos].sort() }));
  },
};

/**
 * Acceso a OTRO proyecto de Firebase (p. ej. producción leída desde el sandbox, o el sandbox escrito desde
 * producción) con la misma auditoría en lote. fb = resultado de iniciarFirebase(cfg, "prd"); usuario = { email, nombre }
 * de la sesión en ESE proyecto. No aplica los permisos del navegador: los controla el otro proyecto con sus reglas.
 */
export function crearAccesoRemoto(fb, usuario) {
  const ad = crearAdaptadorFirestore(fb);
  return {
    listar: (ruta, opciones = {}) => ad.listar(ruta, opciones),
    obtener: (ruta, id) => ad.obtener(ruta, id),
    async escribir(ops, meta = {}) {
      const anteriores = new Map();
      for (const o of ops) if (o.id) anteriores.set(`${o.ruta}/${o.id}`, await ad.obtener(o.ruta, o.id).catch(() => null));
      const lote = armarLoteAuditado(ops, meta, { usuario, anteriores });
      await ad.lote(lote.operaciones);
      return lote.ids;
    },
    escribirContador: (empresaId, serie, proximo) => ad.escribirSinAuditoria(`empresas/${empresaId}/contadores`, serie, { proximo: Math.max(2, Math.trunc(Number(proximo) || 0)) }, false),
    escribirAcceso: (email, doc) => ad.escribirSinAuditoria("accesos", String(email).toLowerCase(), doc, true),
    // Lectura paginada por id (para copiar colecciones grandes sin pasar el límite de memoria).
    async pagina(ruta, despuesDe = null, limite = 400) {
      const f = fb.fsMod;
      const r = [f.orderBy(f.documentId()), f.limit(limite)];
      if (despuesDe) r.splice(1, 0, f.startAfter(despuesDe));
      const snap = await f.getDocs(f.query(f.collection(fb.firestore, ruta), ...r));
      return snap.docs.map((d) => {
        const out = { ...d.data(), id: d.id };
        for (const [k, v] of Object.entries(out)) if (v && typeof v.toDate === "function") out[k] = v.toDate().toISOString();
        return out;
      });
    },
    async contar(ruta) {
      const f = fb.fsMod;
      try { return (await f.getCountFromServer(f.collection(fb.firestore, ruta))).data().count; } catch { return null; }
    },
  };
}

export { AHORA, uid };
