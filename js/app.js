// Shell de la aplicación: conexión (Firebase o local), sesión, empresa y sucursal activas, menú,
// enrutador y el objeto ctx que reciben todos los módulos.

import { APP, PARAMETROS_DEFECTO, APARIENCIA_DEFECTO } from "./config.js";
import { RUTAS, MENU, ROLES_DEFECTO, MODULOS } from "./modulos.js";
import { obtenerConfigFirebase, iniciarFirebase } from "./nucleo/firebase-config.js";
import { ENTORNO, esSandbox, NOMBRE_ENTORNO, permiteModoLocal, limpiarOverrides } from "./nucleo/entorno.js";
import { crearAuth, traducirError } from "./nucleo/auth.js";
import { db } from "./nucleo/db.js";
import { crearPermisos, permisosDeRol, moduloVisible } from "./nucleo/permisos.js";
import { instalarAyuda } from "./nucleo/ayuda.js";
import { instalarCierreSesion, olvidarSesion, cerrarEnTodasLasPestanas, MOTIVOS_CIERRE } from "./nucleo/sesion.js";
import { icon, toast, estadoVacio, cargando, confirmar } from "./nucleo/ui.js";
import { esc, uid, separarRuc } from "./nucleo/utils.js";

const CLAVE_MODO = "va:modo";
const CLAVE_EMPRESA = "va:empresa";
const CLAVE_SUCURSAL = "va:sucursal";
const CLAVE_APARIENCIA = "va:apariencia";
// Secciones de parámetros: cada una es un documento empresas/{e}/config/{seccion} = { valor: {...} }.
export const SECCIONES_PARAMETROS = Object.keys(PARAMETROS_DEFECTO);

const estado = {
  modo: null,
  fb: null,
  auth: null,
  usuario: null,
  superadmin: false,
  ficha: null,
  esAdmin: false,
  rol: "lectura",
  roles: structuredClone(ROLES_DEFECTO),
  permisos: {},
  empresas: [],
  empresa: null,
  sucursales: [],
  sucursal: null,
  parametros: structuredClone(PARAMETROS_DEFECTO),
  obligatorios: {},
  apariencia: { ...APARIENCIA_DEFECTO },
};

const raiz = document.getElementById("app");
const permisos = crearPermisos(estado);

export function fusionar(base, extra) {
  if (!extra || typeof extra !== "object" || Array.isArray(extra)) return extra === undefined ? base : extra;
  const out = Array.isArray(base) ? [...base] : { ...base };
  for (const [k, v] of Object.entries(extra)) {
    out[k] = v && typeof v === "object" && !Array.isArray(v) && base?.[k] && typeof base[k] === "object" && !Array.isArray(base[k]) ? fusionar(base[k], v) : v;
  }
  return out;
}

function aplicarApariencia(a) {
  const html = document.documentElement;
  const oscuro = a.tema === "oscuro" || (a.tema === "auto" && matchMedia("(prefers-color-scheme: dark)").matches);
  html.dataset.tema = oscuro ? "oscuro" : "claro";
  html.dataset.densidad = a.densidad || "normal";
}

function leerAparienciaLocal() {
  try {
    return { ...APARIENCIA_DEFECTO, ...JSON.parse(localStorage.getItem(CLAVE_APARIENCIA) || "{}") };
  } catch {
    return { ...APARIENCIA_DEFECTO };
  }
}

const rutaE = (col) => {
  if (!estado.empresa) throw new Error("Seleccioná una empresa.");
  return `empresas/${estado.empresa.id}/${col}`;
};

// ---------- ctx: lo que reciben los módulos ----------
const ctx = {
  db,
  get modo() { return estado.modo; },
  get empresa() { return estado.empresa; },
  get empresas() { return estado.empresas; },
  get sucursal() { return estado.sucursal; },
  get sucursales() { return estado.sucursales; },
  get usuario() { return estado.usuario; },
  get rol() { return estado.rol; },
  get roles() { return estado.roles; },
  get esAdmin() { return estado.esAdmin; },
  get superadmin() { return estado.superadmin; },
  get params() { return estado.parametros; },
  get config() { return estado.parametros; },
  get obligatorios() { return estado.obligatorios; },
  puede: (p) => permisos.puede(p),
  rutaEmpresa: rutaE,
  rutaPublica: (col) => `publico/${estado.empresa.id}/${col}`,
  navegar(ruta) {
    location.hash = `#/${ruta}`;
  },
  // Escritura auditada de varios documentos en un lote (alias de db.escribir).
  auditar: (ops, meta) => db.escribir(ops, meta),
  // Reemplaza una sección de parámetros (general, buffers, tarifas, penalidades, politicas, textos, plantillas, numeracion, transiciones, sifen).
  async guardarParametros(seccion, valor) {
    if (!SECCIONES_PARAMETROS.includes(seccion)) throw new Error(`Sección desconocida: ${seccion}`);
    await db.guardar(rutaE("config"), { valor }, seccion, { modulo: "configuracion", accion: `configuración: ${seccion}`, reemplazar: true });
    estado.parametros = { ...estado.parametros, [seccion]: fusionar(structuredClone(PARAMETROS_DEFECTO[seccion]), valor) };
  },
  async guardarObligatorios(formularios) {
    await db.guardar(rutaE("config"), { formularios }, "camposObligatorios", { modulo: "configuracion", accion: "campos obligatorios", reemplazar: true });
    estado.obligatorios = formularios;
  },
  async guardarRoles(roles) {
    const { admin, ...resto } = roles;
    await db.guardar(rutaE("config"), { roles: resto }, "roles", { modulo: "configuracion", accion: "roles y permisos", reemplazar: true });
    estado.roles = { ...structuredClone(ROLES_DEFECTO), ...resto, admin: ROLES_DEFECTO.admin };
    estado.permisos = permisosDeRol(estado.roles, estado.rol, estado.esAdmin);
  },
  async guardarEmpresa(parcial) {
    await db.guardar("empresas", parcial, estado.empresa.id, { modulo: "configuracion", accion: "datos de la empresa", resumen: parcial.nombre || estado.empresa.nombre });
    estado.empresa = { ...estado.empresa, ...parcial };
    estado.empresas = estado.empresas.map((e) => (e.id === estado.empresa.id ? estado.empresa : e));
    pintarSelectores();
  },
  async recargarConfig() {
    await cargarEmpresa();
    pintarSelectores();
    pintarMenu();
  },
  repintarMenu: () => pintarMenu(),
  refrescar: () => enrutar(),
  setApariencia(a) {
    estado.apariencia = { ...estado.apariencia, ...a };
    localStorage.setItem(CLAVE_APARIENCIA, JSON.stringify(estado.apariencia));
    aplicarApariencia(estado.apariencia);
  },
  get entorno() { return ENTORNO; },
  get esSandbox() { return esSandbox; },
  get fb() { return estado.fb; },
  cambiarModo(modo) {
    if (!permiteModoLocal()) return;
    localStorage.setItem(CLAVE_MODO, modo);
    location.reload();
  },
  crearEmpresa: (datos) => crearEmpresa(datos),
  async salir() {
    await estado.auth?.salir();
  },
};

// ---------- Pantallas de acceso ----------
function franjaSandbox() {
  return esSandbox ? `<div class="franja-sandbox" role="status">${icon("alert")}<span>SANDBOX — datos de prueba. Lo que hagas acá no afecta a producción.</span></div>` : "";
}

function pantallaCentrada(html) {
  raiz.innerHTML = franjaSandbox() + `<div class="pantalla-acceso"><div class="acceso-arte" aria-hidden="true"><div class="acceso-arte-texto"><span class="acceso-sello">Vértice</span><p>Alquiler y venta de vestidos de fiesta, novias, quinceañeras y trajes.</p></div></div><div class="acceso-lado"><div class="panel-acceso">${html}</div></div></div>`;
}

function marcaHtml() {
  return `<div class="marca-acceso"><img src="favicon.svg" alt="" width="44" height="44"><div><h1 class="acceso-titulo">Vértice <em>Alquiler</em></h1><span class="acceso-sub">Gestión de alquileres para tiendas de moda de fiesta</span></div></div>`;
}

// Sin conexión utilizable. En la PC del desarrollador ofrece el modo local; en internet sólo informa.
function pantallaSetup(error = "") {
  const local = permiteModoLocal();
  const conFirebase = Boolean(obtenerConfigFirebase());
  pantallaCentrada(`
    ${marcaHtml()}
    ${error ? `<div class="alerta alerta-error">${icon("alert")}<span>${esc(error)}</span></div>` : ""}
    ${!conFirebase ? `<div class="alerta alerta-aviso">${icon("info")}<span>El ambiente <strong>${esc(NOMBRE_ENTORNO)}</strong> todavía no tiene su proyecto de Firebase configurado. Avisá a la administración del sistema.</span></div>` : ""}
    ${local ? `
    ${conFirebase ? `<div class="setup-op">
      <h3>${icon("database")} Conectar con Firebase (${esc(NOMBRE_ENTORNO)})</h3>
      <p>Usa el proyecto definido en <code>js/nucleo/entorno.js</code>.</p>
      <button class="btn btn-primario btn-bloque" id="btn-fb">${icon("check")}<span>Conectar</span></button>
    </div>` : ""}
    <div class="setup-op">
      <h3>${icon("eye")} Probar en modo local</h3>
      <p>Sólo en esta PC de desarrollo: los datos quedan en este navegador.</p>
      <button class="btn btn-secundario btn-bloque" id="btn-local">${icon("eye")}<span>Usar modo local</span></button>
    </div>` : ""}`);
  raiz.querySelector("#btn-fb")?.addEventListener("click", () => {
    localStorage.setItem(CLAVE_MODO, "firebase");
    location.reload();
  });
  raiz.querySelector("#btn-local")?.addEventListener("click", () => {
    localStorage.setItem(CLAVE_MODO, "local");
    location.reload();
  });
}

const LOGO_GOOGLE = `<svg class="ico" viewBox="0 0 48 48" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.1H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.6-.4-3.9z"/><path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.1H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.6-.4-3.9z"/></svg>`;

function pantallaLogin() {
  const local = estado.modo === "local";
  let motivo = "";
  try { motivo = MOTIVOS_CIERRE[sessionStorage.getItem("va:motivoCierre")] || ""; sessionStorage.removeItem("va:motivoCierre"); } catch { /* */ }
  pantallaCentrada(`
    ${marcaHtml()}
    ${motivo ? `<div class="alerta alerta-info">${icon("clock")}<span>${esc(motivo)}</span></div>` : ""}
    <p class="acceso-texto">Ingresá con la cuenta que te habilitó la administración de la tienda.</p>
    <button class="btn btn-google btn-bloque" id="btn-login">${local ? icon("eye") : LOGO_GOOGLE}<span>${local ? "Entrar en modo local" : "Ingresar con Google"}</span></button>
    ${local ? "" : `<details class="acceso-correo"><summary>¿Tu correo no es de Google (iCloud, Outlook, Yahoo…)?</summary>
      <form id="form-enlace" class="acceso-enlace"><input type="email" name="email" required autocomplete="email" placeholder="tu correo" aria-label="Correo"><button class="btn btn-secundario">${icon("mail")}<span>Enviarme un enlace</span></button></form>
      <p class="acceso-pie">Te llega un enlace para entrar sin contraseña. Abrilo en este mismo navegador.</p></details>`}
    <p class="acceso-pie">${local ? "Modo local · los datos se guardan sólo en este navegador" : "Acceso restringido · cada acción queda registrada en la auditoría"}</p>
    ${permiteModoLocal() ? `<button class="btn btn-fantasma btn-chico" id="btn-cambiar">${icon("settings")}<span>Cambiar modo (sólo en esta PC de desarrollo)</span></button>` : ""}`);
  raiz.querySelector("#btn-login").addEventListener("click", async (e) => {
    const b = e.currentTarget;
    b.disabled = true;
    try {
      await estado.auth.ingresar();
    } catch (err) {
      toast(err.message || err, "error", 7000);
      b.disabled = false;
    }
  });
  raiz.querySelector("#form-enlace")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const b = e.currentTarget.querySelector("button");
    b.disabled = true;
    try {
      const correo = await estado.auth.enviarEnlace(e.currentTarget.email.value);
      e.currentTarget.innerHTML = `<div class="alerta alerta-info">${icon("check")}<span>Listo: revisá <strong>${esc(correo)}</strong> (también la carpeta de correo no deseado) y abrí el enlace en este navegador.</span></div>`;
    } catch (err) {
      toast(err.message || err, "error", 7000);
      b.disabled = false;
    }
  });
  raiz.querySelector("#btn-cambiar")?.addEventListener("click", () => {
    localStorage.removeItem(CLAVE_MODO);
    pantallaSetup();
  });
}

function pantallaNoAutorizado(detalle = "") {
  pantallaCentrada(`
    ${marcaHtml()}
    <div class="alerta alerta-aviso">${icon("shield")}<span>La cuenta <strong>${esc(estado.usuario?.email)}</strong> no tiene acceso a ninguna tienda.</span></div>
    <p class="acceso-texto">Pedile a la administración que te agregue en Sistema → Usuarios.</p>
    ${detalle ? `<p class="acceso-pie">${esc(detalle)}</p>` : ""}
    <button class="btn btn-secundario btn-bloque" id="btn-salir">${icon("logout")}<span>Usar otra cuenta</span></button>`);
  raiz.querySelector("#btn-salir").addEventListener("click", () => estado.auth.salir());
}

// ---------- Sesión ----------
async function cargarSesion() {
  pantallaCentrada(`${marcaHtml()}${cargando("Preparando la tienda…")}`);
  db.setUsuario(estado.usuario);
  db.setPermisos(permisos.permisoParaRuta);
  const email = String(estado.usuario.email || "").toLowerCase();
  if (estado.modo === "local") estado.superadmin = true;
  else {
    // Sólo el administrador general (lista fija en las reglas) puede leer sistema/config.
    try {
      await db.leerDoc("sistema/config");
      estado.superadmin = true;
    } catch {
      estado.superadmin = false;
    }
  }
  try {
    await recargarEmpresas(email);
  } catch (e) {
    console.error(e);
    return pantallaNoAutorizado(traducirError(e));
  }
  if (!estado.empresas.length && !estado.superadmin) return pantallaNoAutorizado();
  if (!estado.empresas.length) return pantallaPrimeraEmpresa();
  try {
    await cargarEmpresa();
  } catch (e) {
    console.error(e);
    if (e?.code === "permission-denied") return pantallaNoAutorizado("No estás habilitada/o en esta empresa o tu acceso está desactivado.");
    toast(e, "error", 8000);
  }
  if (!estado.ficha && !estado.superadmin) return pantallaNoAutorizado("Tu acceso a esta empresa está desactivado.");
  // Cierre automático por inactividad o duración máxima (Plataforma → Sesión); sincronizado entre pestañas.
  instalarCierreSesion({
    obtenerConfig: () => estado.parametros.sesion,
    alCerrar: async () => {
      db.limpiarCache();
      try { sessionStorage.removeItem(CLAVE_EMPRESA); sessionStorage.removeItem(CLAVE_SUCURSAL); } catch { /* */ }
      await estado.auth.salir();
    },
  });
  pintarShell();
  window.onhashchange = enrutar;
  if (!location.hash) history.replaceState(null, "", "#/inicio");
  enrutar();
  setInterval(actualizarAvisos, 120_000);
}

async function recargarEmpresas(email) {
  let lista = [];
  if (estado.superadmin) lista = await db.listar("empresas", { fresco: true });
  else {
    const acceso = await db.leerDoc(`accesos/${email}`).catch(() => null);
    const ids = Object.keys(acceso?.empresas || {});
    lista = (await Promise.all(ids.map((id) => db.obtener("empresas", id).catch(() => null)))).filter(Boolean);
  }
  estado.empresas = lista.filter((e) => e.activo !== false || estado.superadmin).sort((a, b) => String(a.nombre).localeCompare(String(b.nombre), "es"));
  const id = estado.empresa?.id || (sessionStorage.getItem(CLAVE_EMPRESA) || localStorage.getItem(CLAVE_EMPRESA));
  estado.empresa = estado.empresas.find((e) => e.id === id) || estado.empresas[0] || null;
}

async function cargarEmpresa() {
  const e = estado.empresa;
  if (!e) return;
  // Por pestaña (sessionStorage): dos pestañas pueden trabajar en empresas distintas sin pisarse.
  sessionStorage.setItem(CLAVE_EMPRESA, e.id);
  localStorage.setItem(CLAVE_EMPRESA, e.id);
  db.limpiarCache();
  const email = String(estado.usuario.email || "").toLowerCase();
  estado.ficha = await db.obtener(`empresas/${e.id}/usuarios`, email).catch((err) => { if (estado.superadmin) return null; throw err; });
  if (estado.ficha && estado.ficha.activo === false && !estado.superadmin) { estado.ficha = null; return; }
  estado.rol = estado.superadmin ? "admin" : estado.ficha?.rol || "lectura";
  estado.esAdmin = estado.rol === "admin";
  const config = await db.listar(`empresas/${e.id}/config`, { fresco: true });
  const doc = (id) => config.find((c) => c.id === id);
  const roles = doc("roles")?.roles;
  estado.roles = { ...structuredClone(ROLES_DEFECTO), ...(roles || {}), admin: ROLES_DEFECTO.admin };
  if (!roles && estado.esAdmin) {
    // Las reglas leen los permisos de config/roles: se dejan guardados la primera vez.
    const { admin, ...resto } = ROLES_DEFECTO;
    estado.permisos = permisosDeRol(estado.roles, estado.rol, true);
    await db.guardar(`empresas/${e.id}/config`, { roles: resto }, "roles", { modulo: "configuracion", accion: "roles por defecto" }).catch(() => {});
  }
  estado.permisos = permisosDeRol(estado.roles, estado.rol, estado.esAdmin);
  estado.obligatorios = doc("camposObligatorios")?.formularios || {};
  const p = structuredClone(PARAMETROS_DEFECTO);
  for (const s of SECCIONES_PARAMETROS) if (doc(s)?.valor !== undefined) p[s] = fusionar(p[s], doc(s).valor);
  estado.parametros = p;
  estado.sucursales = (await db.listar(`empresas/${e.id}/sucursales`, { fresco: true })).filter((s) => !s.anulado).sort((a, b) => String(a.nombre).localeCompare(String(b.nombre), "es"));
  const permitidas = estado.ficha?.sucursales?.length && !estado.esAdmin ? estado.sucursales.filter((s) => estado.ficha.sucursales.includes(s.id)) : estado.sucursales;
  const sid = sessionStorage.getItem(CLAVE_SUCURSAL) || localStorage.getItem(CLAVE_SUCURSAL);
  estado.sucursal = permitidas.find((s) => s.id === sid) || permitidas[0] || null;
  estado.sucursalesPermitidas = permitidas;
}

/**
 * Alta de una empresa nueva (sólo el administrador general). En un solo lote auditado:
 * la empresa, la ficha de administrador de quien la crea, los roles por defecto y la sucursal "Casa central".
 */
async function crearEmpresa(entrada, idFijo = "") {
  const r = separarRuc(entrada.ruc || "");
  const datos = { ...entrada, ruc: r.ruc || "", dv: r.ruc ? r.dv : "" };
  const id = idFijo || uid();
  const email = String(estado.usuario.email || "").toLowerCase();
  const { admin, ...roles } = ROLES_DEFECTO;
  const sucId = uid();
  await db.escribir(
    [
      { ruta: "empresas", id, doc: { ...datos, activo: true }, nuevo: true },
      { ruta: `empresas/${id}/usuarios`, id: email, doc: { email, nombre: estado.usuario.nombre || "", rol: "admin", activo: true, sucursales: [] }, nuevo: true },
      { ruta: `empresas/${id}/config`, id: "roles", doc: { roles }, nuevo: true },
      { ruta: `empresas/${id}/sucursales`, id: sucId, doc: { nombre: "Casa central", direccion: datos.direccion || "", telefono: datos.telefono || "", establecimiento: "001", activo: true }, nuevo: true },
    ],
    { modulo: "configuracion", accion: "alta de empresa", resumen: datos.nombre }
  );
  await db.escribirAcceso(email, { empresas: { [id]: { nombre: datos.nombre, rol: "admin" } }, _empresa: id }).catch(() => {});
  estado.empresa = { id };
  await recargarEmpresas(email);
  estado.empresa = estado.empresas.find((e) => e.id === id) || estado.empresa;
  await cargarEmpresa();
  return id;
}

async function pantallaPrimeraEmpresa() {
  const { FORM_EMPRESA } = await import("./modulos/configuracion/general.js");
  const { renderFormulario } = await import("./nucleo/formulario.js");
  pantallaCentrada(`${marcaHtml()}<h2 class="acceso-h2">Creá tu tienda</h2><p class="acceso-texto">Cargá los datos de la empresa. Después podrás completar sucursales, usuarios, tarifas y políticas en Configuración.</p><div data-form></div><button class="btn btn-primario btn-bloque" id="btn-crear">${icon("check")}<span>Crear empresa</span></button>
    ${esSandbox && estado.superadmin ? `<div class="acceso-traer"><p class="acceso-pie">¿Querés experimentar con una tienda que ya existe? Traé su ficha desde producción (con el mismo código) y después copiá sus datos en Plataforma → Ambiente.</p><button class="btn btn-secundario btn-bloque" id="btn-traer">${icon("download")}<span>Traer una empresa de producción</span></button><div data-traer></div></div>` : ""}`);
  const api = renderFormulario(raiz.querySelector("[data-form]"), FORM_EMPRESA, ctx, {});
  // Sandbox vacío: crea la ficha de una empresa de producción con el MISMO id, para que la copia de datos
  // (Plataforma → Ambiente) la complete en lugar de duplicarla.
  raiz.querySelector("#btn-traer")?.addEventListener("click", async (e) => {
    const b = e.currentTarget;
    b.disabled = true;
    try {
      const { conectarProduccion } = await import("./modulos/plataforma/ambiente.js");
      const { remoto } = await conectarProduccion();
      const empresas = (await remoto.listar("empresas")).filter((x) => !x.anulado);
      if (!empresas.length) throw new Error("No hay empresas en producción.");
      const zona = raiz.querySelector("[data-traer]");
      zona.innerHTML = `<label class="campo"><span>Empresa de producción</span><select data-emp>${empresas.map((x) => `<option value="${esc(x.id)}">${esc(x.nombre)}</option>`).join("")}</select></label><button class="btn btn-primario btn-bloque" data-ok>${icon("check")}<span>Crear en el sandbox</span></button>`;
      zona.querySelector("[data-ok]").addEventListener("click", async (ev) => {
        ev.currentTarget.disabled = true;
        try {
          const x = empresas.find((y) => y.id === zona.querySelector("[data-emp]").value);
          const campos = ["nombre", "razonSocial", "telefono", "email", "direccion"];
          const datos = Object.fromEntries(campos.map((k) => [k, x[k] || ""]));
          datos.ruc = x.ruc ? `${x.ruc}${x.dv !== undefined && x.dv !== "" && x.dv !== null ? `-${x.dv}` : ""}` : "";
          await crearEmpresa(datos, x.id);
          toast("Empresa creada en el sandbox. Ahora copiá sus datos en Plataforma → Ambiente.", "ok", 8000);
          pintarShell();
          window.onhashchange = enrutar;
          history.replaceState(null, "", "#/plataforma");
          enrutar();
        } catch (err) {
          toast(err, "error", 7000);
          ev.currentTarget.disabled = false;
        }
      });
    } catch (err) {
      toast(err.message || err, "error", 8000);
      b.disabled = false;
    }
  });
  raiz.querySelector("#btn-crear").addEventListener("click", async (e) => {
    const b = e.currentTarget;
    b.disabled = true;
    try {
      await crearEmpresa(api.leer());
      toast("Empresa creada.");
      pintarShell();
      window.onhashchange = enrutar;
      history.replaceState(null, "", "#/inicio");
      enrutar();
    } catch (err) {
      toast(err, "error", 7000);
      b.disabled = false;
    }
  });
}

// ---------- Shell ----------
function rutaPermitida(nombre) {
  const r = RUTAS[nombre];
  if (!r) return false;
  return moduloVisible(r.modulo, permisos.puede, estado.esAdmin);
}

function pintarMenu() {
  const nav = document.querySelector(".nav");
  if (!nav) return;
  const actual = location.hash.replace(/^#\//, "").split("?")[0] || "inicio";
  nav.innerHTML = MENU.map((g) => {
    const rutas = g.rutas.filter(rutaPermitida);
    if (!rutas.length) return "";
    return `<div class="nav-grupo"><span class="nav-titulo">${esc(g.grupo)}</span>${rutas
      .map((r) => `<a href="#/${r}" class="nav-item ${r === actual ? "activo" : ""}" data-ruta="${r}">${icon(RUTAS[r].icono)}<span>${esc(RUTAS[r].titulo)}</span>${r === "solicitudes" ? '<span class="nav-contador" data-solicitudes></span>' : ""}</a>`)
      .join("")}</div>`;
  }).join("");
  nav.querySelectorAll(".nav-item").forEach((a) =>
    a.addEventListener("click", () => {
      document.getElementById("sidebar")?.classList.remove("abierto");
      document.getElementById("sidebar-fondo")?.classList.remove("visible");
    })
  );
  actualizarAvisos();
}

async function actualizarAvisos() {
  const marca = document.querySelector("[data-solicitudes]");
  if (!marca || !estado.empresa || !permisos.puede("solicitudes.ver")) return;
  try {
    const n = (await db.listar(`publico/${estado.empresa.id}/solicitudes`, { donde: [["estado", "==", "nueva"]], fresco: true })).length;
    marca.textContent = n ? String(n) : "";
    marca.title = n ? `${n} pedido(s) web sin atender` : "";
  } catch {
    marca.textContent = "";
  }
}

function pintarSelectores() {
  const se = document.getElementById("sel-empresa");
  if (se) {
    se.innerHTML = estado.empresas.map((e) => `<option value="${esc(e.id)}" ${e.id === estado.empresa?.id ? "selected" : ""}>${esc(e.nombre)}${e.activo === false ? " (inactiva)" : ""}</option>`).join("") + (estado.superadmin ? '<option value="__nueva">＋ Nueva empresa…</option>' : "");
    se.closest(".selector")?.toggleAttribute("hidden", estado.empresas.length < 2 && !estado.superadmin);
  }
  const ss = document.getElementById("sel-sucursal");
  if (ss) {
    const lista = estado.sucursalesPermitidas || [];
    ss.innerHTML = lista.length ? lista.map((s) => `<option value="${esc(s.id)}" ${s.id === estado.sucursal?.id ? "selected" : ""}>${esc(s.nombre)}</option>`).join("") : '<option value="">Sin sucursales</option>';
  }
}

function pintarShell() {
  const u = estado.usuario;
  const iniciales = (u.nombre || u.email).split(/\s+/).map((p) => p[0]).slice(0, 2).join("").toUpperCase();
  raiz.innerHTML = franjaSandbox() + `
    <div class="app${esSandbox ? " con-franja" : ""}">
      <aside class="sidebar" id="sidebar">
        <div class="marca">
          <img class="marca-logo" src="favicon.svg" alt="" width="34" height="34">
          <div class="marca-textos"><span class="marca-nombre">Vértice <em>Alquiler</em></span><span class="marca-sub">${esc(estado.empresa?.nombre || "")}</span></div>
        </div>
        <nav class="nav" aria-label="Menú principal"></nav>
        <div class="sidebar-pie">
          <span class="insignia ${estado.modo === "local" ? "insignia-aviso" : "insignia-ok"}">${estado.modo === "local" ? "Modo local" : "En línea"}</span>
          <span class="version">${esSandbox ? "Sandbox · " : ""}v${APP.version}</span>
        </div>
      </aside>
      <div class="sidebar-fondo" id="sidebar-fondo"></div>
      <div class="principal">
        <header class="topbar">
          <button class="btn-icon solo-movil" id="btn-menu" title="Menú">${icon("menu")}</button>
          <label class="selector" title="Empresa">${icon("building")}<select id="sel-empresa" aria-label="Empresa"></select></label>
          <label class="selector" title="Sucursal">${icon("store")}<select id="sel-sucursal" aria-label="Sucursal"></select></label>
          <div class="topbar-espacio"></div>
          ${estado.parametros.ia?.activa ? `<button class="btn-icon btn-ia" id="btn-ia" title="Asistente (Gemini)" aria-label="Asistente Gemini">✦</button>` : ""}
          <button class="btn-icon" id="btn-ayuda" title="Cómo usar la ayuda">${icon("help")}</button>
          <button class="btn-icon" id="btn-tema" title="Tema claro / oscuro">${icon(document.documentElement.dataset.tema === "oscuro" ? "sun" : "moon")}</button>
          <div class="usuario" id="usuario">
            <button class="usuario-btn" id="btn-usuario">
              ${u.foto ? `<img src="${esc(u.foto)}" alt="" referrerpolicy="no-referrer">` : `<span class="avatar">${esc(iniciales)}</span>`}
              <span class="usuario-nombre">${esc(u.nombre)}</span>
            </button>
            <div class="usuario-menu" id="menu-usuario">
              <div class="usuario-datos"><strong>${esc(u.nombre)}</strong><span>${esc(u.email)}</span><span class="insignia insignia-acento">${esc(estado.roles[estado.rol]?.nombre || estado.rol)}${estado.superadmin ? " · general" : ""}</span></div>
              ${permisos.puede("configuracion.ver") ? `<a href="#/configuracion" class="menu-item">${icon("settings")}<span>Configuración</span></a>` : ""}
              <button class="menu-item" id="btn-salir">${icon("logout")}<span>Cerrar sesión</span></button>
            </div>
          </div>
        </header>
        <main id="vista" class="vista" tabindex="-1"></main>
      </div>
    </div>`;
  pintarSelectores();
  pintarMenu();
  const sidebar = raiz.querySelector("#sidebar");
  const fondo = raiz.querySelector("#sidebar-fondo");
  raiz.querySelector("#btn-menu").addEventListener("click", () => { sidebar.classList.add("abierto"); fondo.classList.add("visible"); });
  fondo.addEventListener("click", () => { sidebar.classList.remove("abierto"); fondo.classList.remove("visible"); });
  raiz.querySelector("#sel-empresa").addEventListener("change", async (e) => {
    if (e.target.value === "__nueva") {
      pintarSelectores();
      const { FORM_EMPRESA } = await import("./modulos/configuracion/general.js");
      const { abrirFormulario } = await import("./nucleo/formulario.js");
      abrirFormulario(ctx, FORM_EMPRESA, { titulo: "Nueva empresa", alGuardar: async (d) => { await crearEmpresa(d); pintarShell(); enrutar(); toast("Empresa creada."); } });
      return;
    }
    estado.empresa = estado.empresas.find((x) => x.id === e.target.value) || null;
    await cargarEmpresa();
    pintarShell();
    enrutar();
  });
  raiz.querySelector("#sel-sucursal").addEventListener("change", (e) => {
    estado.sucursal = estado.sucursales.find((s) => s.id === e.target.value) || null;
    if (estado.sucursal) { sessionStorage.setItem(CLAVE_SUCURSAL, estado.sucursal.id); localStorage.setItem(CLAVE_SUCURSAL, estado.sucursal.id); }
    enrutar();
  });
  raiz.querySelector("#btn-ia")?.addEventListener("click", async () => {
    const { abrirAsistente } = await import("./modulos/plataforma/ia.js");
    abrirAsistente(ctx);
  });
  raiz.querySelector("#btn-ayuda").addEventListener("click", () => toast("Doble clic (o F1) sobre cualquier campo de un formulario muestra qué cargar en él.", "info", 7000));
  raiz.querySelector("#btn-tema").addEventListener("click", (e) => {
    const oscuro = document.documentElement.dataset.tema === "oscuro";
    ctx.setApariencia({ tema: oscuro ? "claro" : "oscuro" });
    e.currentTarget.innerHTML = icon(oscuro ? "moon" : "sun");
  });
  const menu = raiz.querySelector("#menu-usuario");
  raiz.querySelector("#btn-usuario").addEventListener("click", (e) => { e.stopPropagation(); menu.classList.toggle("visible"); });
  document.addEventListener("click", () => menu.classList.remove("visible"));
  raiz.querySelector("#btn-salir").addEventListener("click", async () => {
    if (!(await confirmar("¿Cerrar la sesión?", { textoOk: "Cerrar sesión" }))) return;
    if (!cerrarEnTodasLasPestanas()) { olvidarSesion(); db.limpiarCache(); estado.auth.salir(); }
  });
}

let tokenRuta = 0;
async function enrutar() {
  const [nombre, query = ""] = (location.hash.replace(/^#\//, "") || "inicio").split("?");
  const permitido = rutaPermitida(nombre);
  const ruta = permitido ? RUTAS[nombre] : RUTAS.inicio;
  const vista = document.getElementById("vista");
  if (!vista) return;
  document.querySelectorAll(".nav-item").forEach((a) => a.classList.toggle("activo", a.dataset.ruta === (permitido ? nombre : "inicio")));
  const mi = ++tokenRuta;
  if (!estado.empresa) {
    vista.innerHTML = estadoVacio("Sin empresa", "No hay una empresa seleccionada.");
    return;
  }
  vista.innerHTML = cargando();
  try {
    const mod = (await ruta.vista()).default;
    if (mi !== tokenRuta) return;
    vista.innerHTML = "";
    vista.className = `vista vista-${ruta.modulo}`;
    document.title = `${esSandbox ? "[SB] " : ""}${ruta.titulo} · ${estado.empresa.nombre} · ${APP.nombre}`;
    await mod.montar(vista, Object.assign(Object.create(ctx), { parametrosRuta: Object.fromEntries(new URLSearchParams(query)) }));
  } catch (e) {
    console.error(e);
    if (mi === tokenRuta) vista.innerHTML = estadoVacio("Ocurrió un error", traducirError(e));
  }
  actualizarAvisos();
}

async function arrancar() {
  estado.apariencia = leerAparienciaLocal();
  aplicarApariencia(estado.apariencia);
  instalarAyuda();
  limpiarOverrides();
  if (esSandbox) document.title = `[SB] ${document.title}`;
  const cfg = obtenerConfigFirebase();
  let modo = permiteModoLocal() ? localStorage.getItem(CLAVE_MODO) : "firebase";
  if (modo !== "local" && modo !== "firebase") modo = permiteModoLocal() ? null : "firebase";
  if (!modo && cfg) modo = "firebase";
  if (!modo) return pantallaSetup();
  if (modo === "firebase" && !cfg) return pantallaSetup("Falta la configuración de Firebase.");
  estado.modo = modo;
  if (modo === "firebase") {
    try {
      estado.fb = await iniciarFirebase(cfg);
    } catch (e) {
      return pantallaSetup(`No se pudo iniciar Firebase: ${traducirError(e)}`);
    }
  }
  db.iniciar({ modo, fb: estado.fb });
  estado.auth = crearAuth(modo, estado.fb);
  if (estado.auth.completarEnlace) {
    estado.auth.completarEnlace(async () => prompt("Para terminar de ingresar, escribí el correo al que te llegó el enlace:"))
      .catch((err) => toast(err.message || err, "error", 8000));
  }
  estado.auth.alCambiar(async (u) => {
    estado.usuario = u;
    if (!u) return pantallaLogin();
    await cargarSesion();
  });
}

export { ctx, MODULOS };
arrancar();
