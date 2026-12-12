const CLAVE_USUARIO_LOCAL = "va:usuarioLocal";
const CLAVE_CORREO_ENLACE = "va:correoEnlace";

function mapearUsuario(u) {
  if (!u) return null;
  return {
    uid: u.uid,
    email: String(u.email || "").toLowerCase(),
    nombre: u.displayName || u.email || "Usuario",
    foto: u.photoURL || "",
    verificado: Boolean(u.emailVerified),
  };
}

function crearAuthFirebase(fb) {
  const { auth, authMod: a } = fb;
  return {
    tipo: "firebase",
    alCambiar(cb) {
      return a.onAuthStateChanged(auth, (u) => cb(mapearUsuario(u)));
    },
    async ingresar() {
      const proveedor = new a.GoogleAuthProvider();
      proveedor.setCustomParameters({ prompt: "select_account" });
      try {
        await a.signInWithPopup(auth, proveedor);
      } catch (e) {
        if (e?.code === "auth/popup-blocked" || e?.code === "auth/operation-not-supported-in-this-environment") {
          await a.signInWithRedirect(auth, proveedor);
          return;
        }
        throw new Error(traducirError(e));
      }
    },
    /**
     * Ingreso sin contraseña para correos que no son de Google (iCloud, Outlook, Yahoo…): Firebase envía un
     * enlace de un solo uso al correo; al abrirlo en este mismo sitio la sesión queda iniciada y el correo
     * verificado. Requiere en Firebase → Authentication → Sign-in method: "Correo electrónico/contraseña" con
     * "Vínculo de correo electrónico (acceso sin contraseña)" habilitado.
     */
    async enviarEnlace(email) {
      const correo = String(email || "").trim().toLowerCase();
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(correo)) throw new Error("Escribí un correo válido.");
      const url = location.origin + location.pathname;
      try {
        await a.sendSignInLinkToEmail(auth, correo, { url, handleCodeInApp: true });
      } catch (e) {
        throw new Error(traducirError(e));
      }
      localStorage.setItem(CLAVE_CORREO_ENLACE, correo);
      return correo;
    },
    /** Si la página se abrió desde el enlace del correo, completa el ingreso. Devuelve true si lo hizo. */
    async completarEnlace(pedirCorreo) {
      if (!a.isSignInWithEmailLink(auth, location.href)) return false;
      let correo = localStorage.getItem(CLAVE_CORREO_ENLACE) || "";
      // Abierto en otro navegador o dispositivo: hay que confirmar el correo (evita que un enlace reenviado sirva a otro).
      if (!correo) correo = String((await pedirCorreo()) || "").trim().toLowerCase();
      if (!correo) return false;
      try {
        await a.signInWithEmailLink(auth, correo, location.href);
      } catch (e) {
        throw new Error(traducirError(e));
      } finally {
        localStorage.removeItem(CLAVE_CORREO_ENLACE);
        history.replaceState(null, "", location.pathname + location.hash);
      }
      return true;
    },
    async salir() {
      await a.signOut(auth);
    },
  };
}

function crearAuthLocal() {
  let oyente = null;
  const leer = () => {
    try {
      return JSON.parse(localStorage.getItem(CLAVE_USUARIO_LOCAL) || "null");
    } catch {
      return null;
    }
  };
  return {
    tipo: "local",
    alCambiar(cb) {
      oyente = cb;
      setTimeout(() => cb(leer()), 0);
      return () => (oyente = null);
    },
    async ingresar() {
      const u = { uid: "local", email: "admin@modo-local", nombre: "Administración (local)", foto: "", verificado: true };
      localStorage.setItem(CLAVE_USUARIO_LOCAL, JSON.stringify(u));
      oyente?.(u);
    },
    async salir() {
      localStorage.removeItem(CLAVE_USUARIO_LOCAL);
      oyente?.(null);
    },
  };
}

export function traducirError(e) {
  const codigo = e?.code || "";
  const mensajes = {
    "auth/popup-closed-by-user": "Cerraste la ventana de Google antes de terminar.",
    "auth/cancelled-popup-request": "Se canceló el inicio de sesión.",
    "auth/unauthorized-domain": "Este dominio no está autorizado en Firebase → Authentication → Settings → Authorized domains.",
    "auth/operation-not-allowed": "Ese método de ingreso no está habilitado en Firebase → Authentication → Sign-in method.",
    "auth/invalid-action-code": "El enlace ya se usó o venció. Pedí uno nuevo.",
    "auth/expired-action-code": "El enlace venció. Pedí uno nuevo.",
    "auth/invalid-email": "El correo no coincide con el del enlace o no es válido.",
    "auth/quota-exceeded": "Se alcanzó el límite diario de correos de ingreso. Probá mañana o ingresá con Google.",
    "auth/network-request-failed": "Sin conexión a internet.",
    "auth/invalid-api-key": "La apiKey de firebase-config.js no es válida.",
    "permission-denied": "Tu usuario no tiene permiso para esta operación.",
    unavailable: "Firestore no está disponible. Revisá tu conexión.",
  };
  return mensajes[codigo] || e?.message || "Error desconocido";
}

export function crearAuth(modo, fb) {
  return modo === "firebase" ? crearAuthFirebase(fb) : crearAuthLocal();
}
