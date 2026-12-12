// Conexión con Firebase. La configuración (no secreta: la seguridad está en las reglas) sale de entorno.js
// según el ambiente (Producción o Sandbox). No se puede cambiar desde la pantalla ni pegar otra.
import { firebaseConfig, configuracionValida } from "./entorno.js";

export { firebaseConfig, configuracionValida };
export const FIREBASE_SDK = "https://www.gstatic.com/firebasejs/10.14.1";

/** Configuración del ambiente actual, o null si todavía no está completa (p. ej. sandbox sin proyecto). */
export function obtenerConfigFirebase() {
  return configuracionValida(firebaseConfig) ? firebaseConfig : null;
}

/**
 * Inicia una app de Firebase. nombre permite una segunda instancia (p. ej. "prd" para leer producción
 * desde el sandbox) con su propia sesión.
 */
export async function iniciarFirebase(cfg, nombre = "") {
  const [appMod, authMod, fsMod] = await Promise.all([
    import(`${FIREBASE_SDK}/firebase-app.js`),
    import(`${FIREBASE_SDK}/firebase-auth.js`),
    import(`${FIREBASE_SDK}/firebase-firestore.js`),
  ]);
  const existente = nombre ? appMod.getApps().find((a) => a.name === nombre) : null;
  const app = existente || (nombre ? appMod.initializeApp(cfg, nombre) : appMod.initializeApp(cfg));
  const auth = authMod.getAuth(app);
  let firestore;
  if (nombre) firestore = fsMod.getFirestore(app);
  else {
    try {
      firestore = fsMod.initializeFirestore(app, {
        localCache: fsMod.persistentLocalCache({ tabManager: fsMod.persistentMultipleTabManager() }),
      });
    } catch {
      firestore = fsMod.getFirestore(app);
    }
  }
  return { app, auth, firestore, authMod, fsMod };
}
