// Cierre de sesión automático: por inactividad (30 min por defecto, con aviso 1 min antes y botón
// "Seguir conectado") y por duración máxima de la sesión (12 h). Se configura por empresa en Plataforma → Sesión.
// La actividad y el cierre se comparten entre pestañas: moverse en una pestaña mantiene viva la sesión en las
// demás, y cerrar en una cierra todas.

import { SESION_DEFECTO } from "../config.js";

const CLAVE_ACTIVIDAD = "va:actividad";
const CLAVE_INICIO = "va:sesionInicio";
const CLAVE_CIERRE = "va:sesionCierre";

export function configSesion(params) {
  const c = { ...SESION_DEFECTO, ...(params?.sesion || {}) };
  return {
    inactividadMin: Math.max(1, Math.min(480, Number(c.inactividadMin) || SESION_DEFECTO.inactividadMin)),
    avisoSeg: Math.max(10, Math.min(600, Number(c.avisoSeg) || SESION_DEFECTO.avisoSeg)),
    maxHoras: Math.max(1, Math.min(72, Number(c.maxHoras) || SESION_DEFECTO.maxHoras)),
  };
}

/**
 * Decide qué hacer (puro, se prueba con node).
 * Devuelve { accion: "nada" | "avisar" | "cerrar", motivo, restanteSeg }.
 */
export function evaluarSesion({ ahora, ultimaActividad, inicio, cfg }) {
  const c = configSesion({ sesion: cfg });
  const finMax = Number(inicio) + c.maxHoras * 3600_000;
  if (inicio && ahora >= finMax) return { accion: "cerrar", motivo: "duracion", restanteSeg: 0 };
  const finInact = Number(ultimaActividad) + c.inactividadMin * 60_000;
  const restante = Math.ceil((finInact - ahora) / 1000);
  if (restante <= 0) return { accion: "cerrar", motivo: "inactividad", restanteSeg: 0 };
  const restanteMax = inicio ? Math.ceil((finMax - ahora) / 1000) : Infinity;
  const r = Math.min(restante, restanteMax);
  if (r <= c.avisoSeg) return { accion: "avisar", motivo: restanteMax < restante ? "duracion" : "inactividad", restanteSeg: r };
  return { accion: "nada", motivo: "", restanteSeg: r };
}

const leerNum = (k) => Number(localStorage.getItem(k) || 0);

/** Marca el inicio de una sesión nueva (al ingresar). */
export function marcarInicioSesion() {
  const ahora = Date.now();
  if (!leerNum(CLAVE_INICIO)) localStorage.setItem(CLAVE_INICIO, String(ahora));
  localStorage.setItem(CLAVE_ACTIVIDAD, String(ahora));
}

export function olvidarSesion() {
  localStorage.removeItem(CLAVE_INICIO);
  localStorage.removeItem(CLAVE_ACTIVIDAD);
}

let instalado = null;

/**
 * Activa el control. obtenerConfig() → params.sesion actual; alCerrar(motivo) cierra la sesión (Firebase y caché).
 * Devuelve detener().
 */
export function instalarCierreSesion({ obtenerConfig, alCerrar }) {
  instalado?.detener();
  marcarInicioSesion();
  let aviso = null;
  let ultimoToque = 0;
  const canal = typeof BroadcastChannel !== "undefined" ? new BroadcastChannel("va-sesion") : null;

  const tocar = () => {
    const ahora = Date.now();
    if (ahora - ultimoToque < 10_000) return;
    ultimoToque = ahora;
    localStorage.setItem(CLAVE_ACTIVIDAD, String(ahora));
  };
  const eventos = ["pointerdown", "keydown", "wheel", "touchstart", "scroll"];
  eventos.forEach((e) => window.addEventListener(e, tocar, { passive: true, capture: true }));

  const quitarAviso = () => { aviso?.remove(); aviso = null; };
  const cerrar = async (motivo, avisarOtras = true) => {
    // Primero se avisa a las otras pestañas (el canal se cierra en detener()).
    if (avisarOtras) {
      try { canal?.postMessage({ tipo: "cerrar", motivo }); } catch { /* canal cerrado */ }
      localStorage.setItem(CLAVE_CIERRE, `${Date.now()}:${motivo}`);
    }
    detener();
    quitarAviso();
    olvidarSesion();
    try { sessionStorage.setItem("va:motivoCierre", motivo); } catch { /* */ }
    try {
      await alCerrar(motivo);
    } catch {
      location.reload(); // si algo falla al cerrar, recargar deja la sesión sin datos en memoria
    }
  };

  const mostrarAviso = async (seg) => {
    const { icon } = await import("./ui.js");
    if (!aviso) {
      aviso = document.createElement("div");
      aviso.className = "aviso-sesion";
      aviso.setAttribute("role", "alertdialog");
      aviso.innerHTML = `<div class="aviso-sesion-caja">${icon("clock")}<div><strong>Tu sesión se va a cerrar</strong><p data-seg></p></div><button type="button" class="btn btn-primario" data-seguir>Seguir conectado</button></div>`;
      aviso.querySelector("[data-seguir]").addEventListener("click", () => { ultimoToque = 0; tocar(); quitarAviso(); });
      document.body.appendChild(aviso);
    }
    aviso.querySelector("[data-seg]").textContent = `Por falta de actividad, en ${seg} segundo(s). Tus datos ya están guardados.`;
  };

  const revisar = () => {
    const r = evaluarSesion({ ahora: Date.now(), ultimaActividad: leerNum(CLAVE_ACTIVIDAD) || Date.now(), inicio: leerNum(CLAVE_INICIO), cfg: obtenerConfig() });
    if (r.accion === "cerrar") return cerrar(r.motivo);
    if (r.accion === "avisar") {
      if (r.motivo === "duracion") return mostrarAviso(r.restanteSeg).then(() => { aviso?.querySelector("[data-seguir]")?.remove(); aviso.querySelector("[data-seg]").textContent = `Se alcanzó la duración máxima de la sesión: se cierra en ${r.restanteSeg} segundo(s). Volvé a ingresar.`; });
      return mostrarAviso(r.restanteSeg);
    }
    quitarAviso();
  };
  const intervalo = setInterval(revisar, 1000);

  const alStorage = (e) => {
    if (e.key === CLAVE_CIERRE && e.newValue) cerrar(String(e.newValue).split(":")[1] || "otra", false);
    if (e.key === CLAVE_ACTIVIDAD) quitarAviso();
  };
  window.addEventListener("storage", alStorage);
  if (canal) canal.onmessage = (m) => { if (m.data?.tipo === "cerrar") cerrar(m.data.motivo || "otra", false); };

  function detener() {
    clearInterval(intervalo);
    eventos.forEach((e) => window.removeEventListener(e, tocar, { capture: true }));
    window.removeEventListener("storage", alStorage);
    canal?.close();
    if (instalado?.detener === detener) instalado = null;
  }
  instalado = { detener, cerrarAhora: (m = "manual") => cerrar(m) };
  return instalado;
}

/** Cierre manual (botón "Cerrar sesión"): también cierra las demás pestañas. */
export function cerrarEnTodasLasPestanas() {
  if (instalado) return instalado.cerrarAhora("manual");
  return null;
}

export const MOTIVOS_CIERRE = {
  inactividad: "Se cerró la sesión por inactividad.",
  duracion: "Se cerró la sesión porque alcanzó la duración máxima. Volvé a ingresar.",
  otra: "Se cerró la sesión desde otra pestaña.",
  manual: "",
};
