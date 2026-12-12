// Acceso a datos del catálogo público (sin inicio de sesión).
// Firebase: sólo lee publico/{e}/catalogo, publico/{e}/fotos y publico/{e}/seguimiento/{código+CI} y sólo
// CREA publico/{e}/solicitudes/{id} con los campos que permiten las reglas. Nunca lee datos de clientas.
// Modo local (pruebas en la misma PC): lee y escribe el localStorage del sistema ("va:datos").

import { obtenerConfigFirebase, FIREBASE_SDK } from "../nucleo/firebase-config.js";
import { permiteModoLocal, TIENDA_POR_DEFECTO } from "../nucleo/entorno.js";

const CLAVE_LOCAL = "va:datos";
export const CAMPOS_SOLICITUD = ["tipo", "nombre", "telefono", "email", "modeloId", "modeloNombre", "talle", "fechaEvento", "evento", "preferenciaCita", "mensaje"];
export const MAXIMOS = { nombre: 80, telefono: 20, email: 100, modeloId: 40, modeloNombre: 120, talle: 12, fechaEvento: 10, evento: 120, preferenciaCita: 60, mensaje: 600 };

/** Deja sólo los campos permitidos, recortados a su tamaño máximo; los vacíos no se envían. */
export function limpiarSolicitud(d) {
  const out = {};
  for (const k of CAMPOS_SOLICITUD) {
    const v = String(d[k] ?? "").trim();
    if (!v) continue;
    out[k] = MAXIMOS[k] ? v.slice(0, MAXIMOS[k]) : v;
  }
  if (!["cita", "prereserva", "consulta"].includes(out.tipo)) out.tipo = "consulta";
  if (!out.nombre || out.nombre.length < 2) throw new Error("Escribí tu nombre.");
  if (!out.telefono || out.telefono.replace(/\D/g, "").length < 6) throw new Error("Escribí un número de WhatsApp válido.");
  if (out.fechaEvento && !/^\d{4}-\d{2}-\d{2}$/.test(out.fechaEvento)) delete out.fechaEvento;
  if (out.email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(out.email)) throw new Error("El correo no es válido.");
  return out;
}

function empresaLocal(datos) {
  for (const k of Object.keys(datos)) {
    const m = k.match(/^publico\/([^/]+)\/catalogo$/);
    if (m) return m[1];
  }
  return "";
}

export async function conectar() {
  const params = new URLSearchParams(location.search);
  const limpiar = (v) => String(v || "").replace(/[^A-Za-z0-9_-]/g, "").slice(0, 60);
  // Orden: el enlace (?e=), la tienda por defecto de este ambiente, y la última empresa abierta en esta PC.
  let empresa = limpiar(params.get("e")) || limpiar(TIENDA_POR_DEFECTO) || limpiar(localStorage.getItem("va:empresa"));
  const cfg = obtenerConfigFirebase();
  // Modo local sólo en la PC del desarrollador (mismo criterio que la aplicación).
  const local = permiteModoLocal() && localStorage.getItem("va:modo") === "local";
  if (!cfg || local) {
    if (!local) throw new Error("El catálogo no está disponible en este momento.");
    const leer = () => { try { return JSON.parse(localStorage.getItem(CLAVE_LOCAL) || "{}"); } catch { return {}; } };
    if (!empresa) empresa = empresaLocal(leer());
    const col = (c) => leer()[`publico/${empresa}/${c}`] || {};
    return {
      modo: "local",
      empresa,
      async listar(c) { return Object.entries(col(c)).map(([id, d]) => ({ ...d, id })); },
      async obtener(c, id) { const d = col(c)[id]; return d ? { ...d, id } : null; },
      async crearSolicitud(doc) {
        const datos = leer();
        const ruta = `publico/${empresa}/solicitudes`;
        const id = `web${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
        (datos[ruta] ||= {})[id] = { ...doc, estado: "nueva", creada: new Date().toISOString() };
        localStorage.setItem(CLAVE_LOCAL, JSON.stringify(datos));
        return id;
      },
    };
  }
  const [appMod, fs] = await Promise.all([import(`${FIREBASE_SDK}/firebase-app.js`), import(`${FIREBASE_SDK}/firebase-firestore.js`)]);
  const app = appMod.getApps().find((a) => a.name === "portal") || appMod.initializeApp(cfg, "portal");
  const db = fs.getFirestore(app);
  const ref = (c) => fs.collection(db, "publico", empresa, c);
  const leerDoc = (d) => {
    const out = { ...d.data(), id: d.id };
    for (const [k, v] of Object.entries(out)) if (v && typeof v.toDate === "function") out[k] = v.toDate().toISOString();
    return out;
  };
  return {
    modo: "firebase",
    empresa,
    async listar(c) { return (await fs.getDocs(ref(c))).docs.map(leerDoc); },
    async obtener(c, id) { const s = await fs.getDoc(fs.doc(db, "publico", empresa, c, id)); return s.exists() ? leerDoc(s) : null; },
    async crearSolicitud(doc) {
      const r = await fs.addDoc(ref("solicitudes"), { ...doc, estado: "nueva", creada: fs.serverTimestamp() });
      return r.id;
    },
  };
}

// ---------- Disponibilidad (sin datos de personas: sólo rangos, talle e id opaco de unidad) ----------
const sumar = (iso, n) => {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
const norm = (t) => String(t || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

/** Unidades del modelo por talle (usa unidadesPorTalle si el sistema lo publicó; si no, 1 por talle). */
export function unidadesPorTalle(modelo) {
  if (modelo.unidadesPorTalle && Object.keys(modelo.unidadesPorTalle).length) return modelo.unidadesPorTalle;
  return Object.fromEntries((modelo.talles || []).map((t) => [t, 1]));
}

/**
 * ¿Hay al menos una unidad libre del talle para esa fecha? Se exige margen (2 días antes, 3 después)
 * para prueba final y limpieza; la tienda confirma igual.
 */
export function libreEnFecha(modelo, fecha, talle = "") {
  if (!fecha) return true;
  const desde = sumar(fecha, -2), hasta = sumar(fecha, 3);
  const porTalle = unidadesPorTalle(modelo);
  const talles = talle ? Object.keys(porTalle).filter((t) => norm(t) === norm(talle)) : Object.keys(porTalle);
  if (!talles.length) return false;
  return talles.some((t) => {
    const ocupadas = new Set((modelo.bloqueos || []).filter((b) => norm(b.talle) === norm(t) && b.desde <= hasta && desde <= b.hasta).map((b, i) => b.unidad || `#${i}`));
    return ocupadas.size < Number(porTalle[t] || 0);
  });
}

/** Talles con unidad libre para la fecha. */
export function tallesLibres(modelo, fecha) {
  return Object.keys(unidadesPorTalle(modelo)).filter((t) => libreEnFecha(modelo, fecha, t));
}
