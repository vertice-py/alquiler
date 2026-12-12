// Ambiente en el que corre el sistema: Producción (raíz del sitio) o Sandbox (/sandbox/ del mismo sitio, publicado desde la rama "sandbox").
// La configuración de Firebase sale SÓLO de este archivo: no se puede cambiar desde la pantalla ni desde el
// navegador. El modo local (datos guardados en el navegador, para probar) existe únicamente en la PC del
// desarrollador (localhost, 127.0.0.1, *.localhost o *.test).

export const REPO = "vertice-py/alquiler";
export const SITIO = "https://vertice-py.github.io/alquiler";

// Producción: proyecto vertice-alquiler.
export const FIREBASE_PRODUCCION = {
  apiKey: "AIzaSyCmWuEf3Xr0byiz8BRho1rODNt1hjAdL5g",
  authDomain: "vertice-alquiler.firebaseapp.com",
  projectId: "vertice-alquiler",
  storageBucket: "vertice-alquiler.firebasestorage.app",
  messagingSenderId: "977257743720",
  appId: "1:977257743720:web:0538885fe37fc82a8202dd",
};

// Sandbox: proyecto vertice-alquiler-sb.
export const FIREBASE_SANDBOX = {
  apiKey: "AIzaSyCnmKEFsm57wxFz1ikjOzweLNCIyTDInu0",
  authDomain: "vertice-alquiler-sb.firebaseapp.com",
  projectId: "vertice-alquiler-sb",
  storageBucket: "vertice-alquiler-sb.firebasestorage.app",
  messagingSenderId: "1091072301204",
  appId: "1:1091072301204:web:523c921e78811253bc7c81",
};

/** "sandbox" si la ruta contiene /sandbox/, si no "produccion". */
export function detectarEntorno(ruta = typeof location !== "undefined" ? location.pathname : "/") {
  return /(^|\/)sandbox(\/|$)/.test(String(ruta)) ? "sandbox" : "produccion";
}

export const ENTORNO = detectarEntorno();
export const esSandbox = ENTORNO === "sandbox";
export const NOMBRE_ENTORNO = esSandbox ? "Sandbox" : "Producción";

export function configuracionValida(cfg) {
  return Boolean(cfg && cfg.apiKey && cfg.projectId && cfg.appId && !/^TU_/.test(String(cfg.apiKey)) && !/^TU_/.test(String(cfg.appId)) && !/^TU_/.test(String(cfg.projectId)));
}

export const firebaseConfig = esSandbox ? FIREBASE_SANDBOX : FIREBASE_PRODUCCION;
export const firebaseConfigProduccion = FIREBASE_PRODUCCION;
export const firebaseConfigSandbox = FIREBASE_SANDBOX;

// Clave de sitio (pública) de reCAPTCHA Enterprise registrada en App Check de cada proyecto Firebase.
// App Check está aplicado a Firebase AI Logic (Gemini): sin esta clave la IA no responde.
export const RECAPTCHA_ENTERPRISE = {
  produccion: "6Ld6DUYuAAAAAFoOkhFBu20fI_4BJErc-idqAp4u", // vertice-alquiler
  sandbox: "6LfKGEYuAAAAALB0TL4LB3Nj2YjONRF_UAGgWQOU", // vertice-alquiler-sb
};
export const recaptchaEnterpriseKey = RECAPTCHA_ENTERPRISE[ENTORNO];

// Tienda que muestra el catálogo público cuando el enlace no trae ?e=… (así …/alquiler/portal.html abre directo).
// El código no es secreto: es el mismo que va en el enlace que se comparte con las clientas.
export const TIENDA_POR_DEFECTO = { produccion: "37fe5d549fe5438e9d23", sandbox: "37fe5d549fe5438e9d23" }[ENTORNO];

/** URL base del sitio de cada ambiente (para leer version.json y enlazar). */
export function urlEntorno(entorno) {
  return entorno === "sandbox" ? `${SITIO}/sandbox/` : `${SITIO}/`;
}

/** true sólo en la PC del desarrollador. */
export function permiteModoLocal(host = typeof location !== "undefined" ? location.hostname : "") {
  const h = String(host).toLowerCase();
  return h === "localhost" || h === "127.0.0.1" || h === "[::1]" || h.endsWith(".localhost") || h.endsWith(".test");
}

// Claves que versiones anteriores usaban para cambiar la conexión desde la pantalla: se borran siempre.
const CLAVES_VIEJAS = ["va:firebaseConfig"];
export function limpiarOverrides() {
  try {
    for (const k of CLAVES_VIEJAS) localStorage.removeItem(k);
    if (!permiteModoLocal()) localStorage.removeItem("va:modo");
  } catch {
    /* sin almacenamiento */
  }
}

/** Enlace a la página del flujo "Promover sandbox a producción" en GitHub (lo ejecuta el admin con su sesión). */
export const URL_PROMOVER = `https://github.com/${REPO}/actions/workflows/promover.yml`;
export const URL_REPO = `https://github.com/${REPO}`;
