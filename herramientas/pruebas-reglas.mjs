// Pruebas de las reglas de Firestore en el emulador (auditoría pública sin sellos, efectos laterales, roles caja/taller/vendedora y auditoría obligatoria, permisos por rol,
// efectos laterales limitados, catálogo público, pedidos web, accesos, contadores).
// Requisitos: Java 11+, npm i @firebase/rules-unit-testing firebase firebase-tools (en una carpeta aparte).
// Uso (desde esa carpeta, con firebase.json apuntando el emulador de Firestore al puerto 8095):
//   firebase emulators:exec --only firestore --project demo-va "node pruebas-reglas.mjs <ruta>/firestore.rules <ruta>/js/modulos.js"
import { initializeTestEnvironment, assertSucceeds, assertFails } from "@firebase/rules-unit-testing";
import { doc, getDoc, getDocs, collection, setDoc, deleteDoc, writeBatch, serverTimestamp, query, where } from "firebase/firestore";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const modulos = await import(pathToFileURL(process.argv[3]).href);
const { admin: _a, ...ROLES } = modulos.ROLES_DEFECTO;
const env = await initializeTestEnvironment({ projectId: "demo-va", firestore: { rules: readFileSync(process.argv[2], "utf8"), host: "127.0.0.1", port: 8095 } });
await env.clearFirestore();
await env.withSecurityRulesDisabled(async (c) => {
  const d = c.firestore();
  const s = (p, v) => setDoc(doc(d, p), v);
  await s("empresas/E1", { nombre: "Uno" });
  await s("empresas/E2", { nombre: "Dos" });
  await s("empresas/E1/config/roles", { roles: ROLES });
  await s("empresas/E1/config/general", { valor: { portalActivo: true } });
  await s("empresas/E2/config/general", { valor: { portalActivo: false } });
  for (const [m, rol, activo] of [["a@x.com", "admin", true], ["vend@x.com", "vendedora", true], ["taller@x.com", "taller", true], ["inact@x.com", "encargado", false], ["lect@x.com", "lectura", true], ["caja@x.com", "caja", true]])
    await s(`empresas/E1/usuarios/${m}`, { email: m, rol, activo });
  await s("empresas/E1/clientes/c1", { nombre: "Ana", _creadoPor: "vend@x.com", _creadoEn: "x" });
  await s("empresas/E1/auditoria/viejo", { usuario: "vend@x.com", rutas: ["clientes/c1"] });
  await s("empresas/E1/contadores/reserva", { proximo: 5 });
  await s("empresas/E1/secretos/sifen", { sifenToken: "t" });
  await s("publico/E1/catalogo/m1", { nombre: "Vestido" });
  await s("publico/E1/seguimiento/ABC1234567", { estado: "confirmada" });
  await s("publico/E1/solicitudes/s0", { tipo: "cita", nombre: "X", telefono: "0981000000", estado: "nueva" });
  await s("accesos/vend@x.com", { empresas: { E1: { rol: "vendedora" } } });
  await s("accesos/otro@x.com", { empresas: { E2: { rol: "vendedora" } } });
  await s("empresas/E1/unidades/u1", { estado: "disponible", _creadoPor: "a@x.com" });
  await s("empresas/E1/reservas/r0", { numero: "R-000001", saldo: 100, _creadoPor: "vend@x.com" });
  await s("empresas/E1/facturas/f0", { numero: "001-001-0000001", total: 100, _creadoPor: "caja@x.com" });
  await s("empresas/E1/productos/p0", { nombre: "Cartera", stock: { s1: 3 }, precioVenta: 1, _creadoPor: "a@x.com" });
});

const como = (email, verificado = true) => env.authenticatedContext(email.replace(/\W/g, "_"), { email, email_verified: verificado }).firestore();
const anon = env.unauthenticatedContext().firestore();
let n = 0;
const resultados = [];
async function caso(nombre, debe, p) {
  n++;
  try {
    await (debe ? assertSucceeds(p) : assertFails(p));
    resultados.push(`ok   ${nombre}`);
  } catch (e) {
    resultados.push(`FALLA ${nombre}: ${e.message?.split("\n")[0]}`);
  }
}

// Lote auditado igual que js/nucleo/auditoria.js (lo público lleva sólo _aud, sin correos)
function lote(db, e, ops, usuario, { rutasAud, porFalso, sinAud, audId, selloPublico } = {}) {
  const b = writeBatch(db);
  const id = audId || `aud${Math.random().toString(36).slice(2, 10)}`;
  const rutas = [];
  for (const o of ops) {
    const publico = o.ruta.startsWith("publico/") && !selloPublico;
    const datos = publico ? { ...o.datos, _aud: id } : { ...o.datos, _aud: id, _por: porFalso || usuario, _en: serverTimestamp() };
    if (o.nuevo && !publico) Object.assign(datos, { _creadoPor: usuario, _creadoEn: "2026-12-12" });
    b.set(doc(db, o.ruta), datos, { merge: !o.nuevo });
    rutas.push(o.clave);
  }
  if (!sinAud) b.set(doc(db, `empresas/${e}/auditoria/${id}`), { usuario, fecha: serverTimestamp(), rutas: rutasAud || rutas, cambios: [] });
  return b.commit();
}

const V = como("vend@x.com"), A = como("a@x.com"), T = como("taller@x.com"), I = como("inact@x.com"), X = como("extrano@x.com"), S = como("tu_correo@gmail.com"), L = como("lect@x.com"), K = como("caja@x.com");

await caso("vendedora crea clienta con auditoría", true, lote(V, "E1", [{ ruta: "empresas/E1/clientes/c2", clave: "clientes/c2", nuevo: true, datos: { nombre: "Bea" } }], "vend@x.com"));
await caso("sin registro de auditoría → rechazado", false, lote(V, "E1", [{ ruta: "empresas/E1/clientes/c3", clave: "clientes/c3", nuevo: true, datos: { nombre: "Ceci" } }], "vend@x.com", { sinAud: true }));
await caso("auditoría que no menciona el documento → rechazado", false, lote(V, "E1", [{ ruta: "empresas/E1/clientes/c3", clave: "clientes/c3", nuevo: true, datos: { nombre: "Ceci" } }], "vend@x.com", { rutasAud: ["clientes/otra"] }));
await caso("_por de otra persona → rechazado", false, lote(V, "E1", [{ ruta: "empresas/E1/clientes/c3", clave: "clientes/c3", nuevo: true, datos: { nombre: "Ceci" } }], "vend@x.com", { porFalso: "a@x.com" }));
await caso("reusar un registro de auditoría viejo → rechazado", false, (async () => { const b = writeBatch(V); b.set(doc(V, "empresas/E1/clientes/c1"), { nombre: "Hack", _aud: "viejo", _por: "vend@x.com", _en: serverTimestamp() }, { merge: true }); return b.commit(); })());
await caso("vendedora modifica clienta", true, lote(V, "E1", [{ ruta: "empresas/E1/clientes/c1", clave: "clientes/c1", datos: { telefono: "0981" } }], "vend@x.com"));
await caso("cambiar _creadoPor → rechazado", false, lote(V, "E1", [{ ruta: "empresas/E1/clientes/c1", clave: "clientes/c1", datos: { _creadoPor: "otro@x.com" } }], "vend@x.com"));
await caso("vendedora anula clienta (tiene editar)", true, lote(V, "E1", [{ ruta: "empresas/E1/clientes/c2", clave: "clientes/c2", datos: { anulado: true, motivoAnulacion: "dup" } }], "vend@x.com"));
await caso("taller no puede modificar clientas", false, lote(T, "E1", [{ ruta: "empresas/E1/clientes/c1", clave: "clientes/c1", datos: { telefono: "1" } }], "taller@x.com"));
await caso("nadie borra clientas (ni admin)", false, deleteDoc(doc(A, "empresas/E1/clientes/c1")));
await caso("auditoría no se modifica", false, setDoc(doc(A, "empresas/E1/auditoria/viejo"), { usuario: "a@x.com" }));
await caso("auditoría no se borra", false, deleteDoc(doc(A, "empresas/E1/auditoria/viejo")));
await caso("vendedora no lee auditoría", false, getDocs(collection(V, "empresas/E1/auditoria")));
await caso("admin lee auditoría", true, getDocs(collection(A, "empresas/E1/auditoria")));
await caso("taller lee clientas (tiene ver)", true, getDoc(doc(T, "empresas/E1/clientes/c1")));
await caso("extraño no lee clientas", false, getDoc(doc(X, "empresas/E1/clientes/c1")));
await caso("usuario desactivado no lee", false, getDoc(doc(I, "empresas/E1/clientes/c1")));
await caso("correo no verificado no entra", false, getDoc(doc(como("vend@x.com", false), "empresas/E1/clientes/c1")));
await caso("vendedora no entra a otra empresa", false, getDoc(doc(V, "empresas/E2")));
await caso("vendedora no cambia configuración", false, lote(V, "E1", [{ ruta: "empresas/E1/config/general", clave: "config/general", datos: { valor: { portalActivo: false } } }], "vend@x.com"));
await caso("admin cambia configuración", true, lote(A, "E1", [{ ruta: "empresas/E1/config/general", clave: "config/general", datos: { valor: { portalActivo: true, ciudad: "Asu" } } }], "a@x.com"));
await caso("vendedora no cambia roles", false, lote(V, "E1", [{ ruta: "empresas/E1/config/roles", clave: "config/roles", datos: { roles: {} } }], "vend@x.com"));
await caso("vendedora no crea usuarios", false, lote(V, "E1", [{ ruta: "empresas/E1/usuarios/z@x.com", clave: "usuarios/z@x.com", nuevo: true, datos: { email: "z@x.com", rol: "admin" } }], "vend@x.com"));
await caso("admin crea usuario", true, lote(A, "E1", [{ ruta: "empresas/E1/usuarios/z@x.com", clave: "usuarios/z@x.com", nuevo: true, datos: { email: "z@x.com", rol: "vendedora", activo: true } }], "a@x.com"));
await caso("admin escribe accesos de su empresa", true, setDoc(doc(A, "accesos/z@x.com"), { empresas: { E1: { rol: "vendedora" } }, _empresa: "E1" }, { merge: true }));
await caso("admin no toca accesos de otra empresa", false, setDoc(doc(A, "accesos/otro@x.com"), { empresas: { E2: { rol: "admin" } }, _empresa: "E2" }, { merge: true }));
await caso("admin no toca otra empresa diciendo que es la suya", false, setDoc(doc(A, "accesos/otro@x.com"), { empresas: { E1: { rol: "x" }, E2: { rol: "admin" } }, _empresa: "E1" }));
await caso("cada uno lee su acceso", true, getDoc(doc(V, "accesos/vend@x.com")));
await caso("no lee el acceso de otro", false, getDoc(doc(V, "accesos/otro@x.com")));
await caso("contador sube", true, setDoc(doc(V, "empresas/E1/contadores/reserva"), { proximo: 6 }));
await caso("contador no baja", false, setDoc(doc(V, "empresas/E1/contadores/reserva"), { proximo: 2 }));
await caso("general lista empresas", true, getDocs(collection(S, "empresas")));
await caso("vendedora no lista empresas", false, getDocs(collection(V, "empresas")));
await caso("general lee sistema/config", true, getDoc(doc(S, "sistema/config")));
await caso("vendedora no lee sistema/config", false, getDoc(doc(V, "sistema/config")));
await caso("general crea empresa con auditoría", true, lote(S, "E9", [{ ruta: "empresas/E9", clave: "empresa", nuevo: true, datos: { nombre: "Nueva" } }, { ruta: "empresas/E9/usuarios/tu_correo@gmail.com", clave: "usuarios/tu_correo@gmail.com", nuevo: true, datos: { email: "tu_correo@gmail.com", rol: "admin" } }, { ruta: "empresas/E9/config/roles", clave: "config/roles", nuevo: true, datos: { roles: ROLES } }], "tu_correo@gmail.com"));
await caso("admin de E1 no crea empresas", false, lote(A, "E8", [{ ruta: "empresas/E8", clave: "empresa", nuevo: true, datos: { nombre: "X" } }], "a@x.com"));
const sol = { tipo: "cita", nombre: "Lucía", telefono: "0981222333", fechaEvento: "2027-03-01", mensaje: "Quiero probar", estado: "nueva", creada: serverTimestamp() };
await caso("visitante pide cita en el catálogo", true, setDoc(doc(anon, "publico/E1/solicitudes/s1"), sol));
await caso("pedido con campo extra → rechazado", false, setDoc(doc(anon, "publico/E1/solicitudes/s2"), { ...sol, precio: 1 }));
await caso("pedido ya 'confirmado' → rechazado", false, setDoc(doc(anon, "publico/E1/solicitudes/s3"), { ...sol, estado: "confirmada" }));
await caso("pedido con mensaje gigante → rechazado", false, setDoc(doc(anon, "publico/E1/solicitudes/s4"), { ...sol, mensaje: "x".repeat(700) }));
await caso("pedido a tienda con catálogo apagado → rechazado", false, setDoc(doc(anon, "publico/E2/solicitudes/s5"), sol));
await caso("visitante no lee pedidos", false, getDocs(collection(anon, "publico/E1/solicitudes")));
await caso("visitante no modifica pedidos", false, setDoc(doc(anon, "publico/E1/solicitudes/s0"), { estado: "nueva" }, { merge: true }));
await caso("vendedora lee pedidos", true, getDocs(collection(V, "publico/E1/solicitudes")));
await caso("visitante ve el catálogo", true, getDocs(collection(anon, "publico/E1/catalogo")));
await caso("visitante no escribe el catálogo", false, setDoc(doc(anon, "publico/E1/catalogo/m1"), { nombre: "x" }));
await caso("visitante consulta su reserva por código", true, getDoc(doc(anon, "publico/E1/seguimiento/ABC1234567")));
await caso("visitante no lista seguimientos", false, getDocs(collection(anon, "publico/E1/seguimiento")));
await caso("vendedora no lee secretos", false, getDoc(doc(V, "empresas/E1/secretos/sifen")));
await caso("admin lee secretos", true, getDoc(doc(A, "empresas/E1/secretos/sifen")));
await caso("vendedora (reservas) cambia estado de unidad", true, lote(V, "E1", [{ ruta: "empresas/E1/unidades/u1", clave: "unidades/u1", datos: { estado: "reservada" } }], "vend@x.com"));
await caso("taller no crea reservas", false, lote(T, "E1", [{ ruta: "empresas/E1/reservas/r1", clave: "reservas/r1", nuevo: true, datos: { total: 1 } }], "taller@x.com"));
await caso("sólo lectura no escribe nada", false, lote(L, "E1", [{ ruta: "empresas/E1/clientes/c9", clave: "clientes/c9", nuevo: true, datos: { nombre: "x" } }], "lect@x.com"));
await caso("sólo lectura ve reservas", true, getDocs(collection(L, "empresas/E1/reservas")));

await caso("efecto lateral: entregas actualiza historial/score de clienta", true, lote(T, "E1", [{ ruta: "empresas/E1/clientes/c1", clave: "clientes/c1", datos: { historial: { danos: 1 }, score: 60 } }], "taller@x.com"));
await caso("efecto lateral: entregas no crea unidades", false, lote(T, "E1", [{ ruta: "empresas/E1/unidades/u9", clave: "unidades/u9", nuevo: true, datos: { estado: "disponible" } }], "taller@x.com"));
await caso("efecto lateral: taller crea historial de unidad", true, lote(T, "E1", [{ ruta: "empresas/E1/historialUnidad/h1", clave: "historialUnidad/h1", nuevo: true, datos: { unidadId: "u1" } }], "taller@x.com"));
await caso("vendedora (pedidos web) crea cita", true, lote(V, "E1", [{ ruta: "empresas/E1/citas/ci1", clave: "citas/ci1", nuevo: true, datos: { tipo: "prueba" } }], "vend@x.com"));

// ---- Lo público: sin correos del personal, auditado igual ----
await caso("admin publica modelo en catálogo (sólo _aud)", true, lote(A, "E1", [{ ruta: "publico/E1/catalogo/m2", clave: "publico/catalogo/m2", nuevo: true, datos: { nombre: "Aurora", activo: true } }], "a@x.com"));
await caso("catálogo público con _por (correo) → rechazado", false, lote(A, "E1", [{ ruta: "publico/E1/catalogo/m3", clave: "publico/catalogo/m3", nuevo: true, datos: { nombre: "X" } }], "a@x.com", { selloPublico: true }));
await caso("catálogo público sin auditoría → rechazado", false, lote(A, "E1", [{ ruta: "publico/E1/catalogo/m4", clave: "publico/catalogo/m4", nuevo: true, datos: { nombre: "X" } }], "a@x.com", { sinAud: true }));
await caso("vendedora (reservas) actualiza bloqueos públicos", true, lote(V, "E1", [{ ruta: "publico/E1/catalogo/m1", clave: "publico/catalogo/m1", datos: { bloqueos: [{ desde: "2027-01-01", hasta: "2027-01-03", talle: "M" }] } }], "vend@x.com"));
await caso("vendedora no crea modelos públicos", false, lote(V, "E1", [{ ruta: "publico/E1/catalogo/m5", clave: "publico/catalogo/m5", nuevo: true, datos: { nombre: "X" } }], "vend@x.com"));
await caso("vendedora no publica datos de la tienda (_tienda)", false, lote(V, "E1", [{ ruta: "publico/E1/catalogo/_tienda", clave: "publico/catalogo/_tienda", nuevo: true, datos: { nombre: "Hack" } }], "vend@x.com"));
await caso("admin publica datos de la tienda (_tienda)", true, lote(A, "E1", [{ ruta: "publico/E1/catalogo/_tienda", clave: "publico/catalogo/_tienda", nuevo: true, datos: { nombre: "Gala", activo: true } }], "a@x.com"));
await caso("vendedora crea seguimiento público (reserva)", true, lote(V, "E1", [{ ruta: "publico/E1/seguimiento/XYZ0001234", clave: "publico/seguimiento/XYZ0001234", nuevo: true, datos: { estado: "confirmada" } }], "vend@x.com"));
await caso("caja actualiza seguimiento (reserva cerrada)", true, lote(K, "E1", [{ ruta: "publico/E1/seguimiento/ABC1234567", clave: "publico/seguimiento/ABC1234567", datos: { estado: "cerrada" } }], "caja@x.com"));
await caso("taller no toca el seguimiento", false, lote(T, "E1", [{ ruta: "publico/E1/catalogo/m1", clave: "publico/catalogo/m1", datos: { nombre: "Hack" } }], "taller@x.com"));
await caso("reserva marca pedido web atendido (campos permitidos)", true, lote(V, "E1", [{ ruta: "publico/E1/solicitudes/s0", clave: "publico/solicitudes/s0", datos: { estado: "atendida", resultado: "reserva", reservaId: "r9", reservaNumero: "R-9", atendidaPor: "vend@x.com", atendidaEn: "2026-12-12" } }], "vend@x.com"));
await caso("pedido web: cambiar nombre/teléfono → rechazado", false, lote(V, "E1", [{ ruta: "publico/E1/solicitudes/s0", clave: "publico/solicitudes/s0", datos: { telefono: "0999" } }], "vend@x.com"));
// ---- Roles que intentan pasarse de sus permisos ----
await caso("caja cobra: crea factura y actualiza reserva", true, lote(K, "E1", [{ ruta: "empresas/E1/facturas/f1", clave: "facturas/f1", nuevo: true, datos: { total: 50 } }, { ruta: "empresas/E1/reservas/r0", clave: "reservas/r0", datos: { saldo: 50, facturas: ["f1"] } }], "caja@x.com"));
await caso("caja no crea reservas", false, lote(K, "E1", [{ ruta: "empresas/E1/reservas/r8", clave: "reservas/r8", nuevo: true, datos: { total: 1 } }], "caja@x.com"));
await caso("caja no cambia precios de productos", false, lote(K, "E1", [{ ruta: "empresas/E1/productos/p0", clave: "productos/p0", datos: { precioVenta: 2 } }], "caja@x.com"));
await caso("caja no cambia roles", false, lote(K, "E1", [{ ruta: "empresas/E1/config/roles", clave: "config/roles", datos: { roles: {} } }], "caja@x.com"));
await caso("taller no emite facturas", false, lote(T, "E1", [{ ruta: "empresas/E1/facturas/f2", clave: "facturas/f2", nuevo: true, datos: { total: 1 } }], "taller@x.com"));
await caso("taller no modifica facturas", false, lote(T, "E1", [{ ruta: "empresas/E1/facturas/f0", clave: "facturas/f0", datos: { total: 1 } }], "taller@x.com"));
await caso("vendedora no anula facturas", false, lote(V, "E1", [{ ruta: "empresas/E1/facturas/f0", clave: "facturas/f0", datos: { anulado: true } }], "vend@x.com"));
await caso("vendedora (caja.crear) crea cobro con factura", true, lote(V, "E1", [{ ruta: "empresas/E1/cobros/c9", clave: "cobros/c9", nuevo: true, datos: { monto: 10, facturaId: "f3" } }, { ruta: "empresas/E1/facturas/f3", clave: "facturas/f3", nuevo: true, datos: { total: 10 } }], "vend@x.com"));
await caso("entregas devuelve stock (sólo campo stock)", true, lote(V, "E1", [{ ruta: "empresas/E1/productos/p0", clave: "productos/p0", datos: { stock: { s1: 4 } } }], "vend@x.com"));
await caso("vendedora no cambia precio por efecto lateral", false, lote(V, "E1", [{ ruta: "empresas/E1/productos/p0", clave: "productos/p0", datos: { precioVenta: 9 } }], "vend@x.com"));
// ---- Plataforma: integraciones, registro de ejecuciones, imágenes, configuración y copias entre ambientes ----
await caso("vendedora no crea conectores", false, lote(V, "E1", [{ ruta: "empresas/E1/integraciones/w1", clave: "integraciones/w1", nuevo: true, datos: { nombre: "Hook", url: "https://x.com" } }], "vend@x.com"));
await caso("admin crea conector", true, lote(A, "E1", [{ ruta: "empresas/E1/integraciones/w1", clave: "integraciones/w1", nuevo: true, datos: { nombre: "Hook", url: "https://x.com", evento: "reserva.confirmada" } }], "a@x.com"));
await caso("vendedora lee conectores (para disparar eventos)", true, getDoc(doc(V, "empresas/E1/integraciones/w1")));
await caso("extraño no lee conectores", false, getDoc(doc(X, "empresas/E1/integraciones/w1")));
await caso("vendedora registra ejecución auditada", true, lote(V, "E1", [{ ruta: "empresas/E1/integracionesLog/l1", clave: "integracionesLog/l1", nuevo: true, datos: { evento: "reserva.confirmada", exito: true } }], "vend@x.com"));
await caso("registro sin auditoría → rechazado", false, setDoc(doc(V, "empresas/E1/integracionesLog/l2"), { evento: "x", _creadoPor: "vend@x.com" }));
await caso("registro con evento demasiado largo → rechazado", false, lote(V, "E1", [{ ruta: "empresas/E1/integracionesLog/l3", clave: "integracionesLog/l3", nuevo: true, datos: { evento: "x".repeat(80) } }], "vend@x.com"));
await caso("registro no se modifica", false, lote(A, "E1", [{ ruta: "empresas/E1/integracionesLog/l1", clave: "integracionesLog/l1", datos: { exito: false } }], "a@x.com"));
await caso("registro no se borra", false, deleteDoc(doc(A, "empresas/E1/integracionesLog/l1")));
await caso("vendedora no lee el registro", false, getDocs(collection(V, "empresas/E1/integracionesLog")));
await caso("admin lee el registro", true, getDocs(collection(A, "empresas/E1/integracionesLog")));
await caso("extraño no escribe en el registro", false, lote(X, "E1", [{ ruta: "empresas/E1/integracionesLog/l4", clave: "integracionesLog/l4", nuevo: true, datos: { evento: "x" } }], "extrano@x.com"));
await caso("admin guarda foto con su miniatura en el índice", true, lote(A, "E1", [{ ruta: "empresas/E1/imagenes/i1", clave: "imagenes/i1", nuevo: true, datos: { dataUrl: "data:image/webp;base64,AA", mini: "data:image/webp;base64,A" } }, { ruta: "empresas/E1/imagenesIndice/i1", clave: "imagenesIndice/i1", nuevo: true, datos: { mini: "data:image/webp;base64,A", bytes: 1 } }], "a@x.com"));
await caso("lectura no escribe el índice de imágenes", false, lote(L, "E1", [{ ruta: "empresas/E1/imagenesIndice/i2", clave: "imagenesIndice/i2", nuevo: true, datos: { mini: "x" } }], "lect@x.com"));
await caso("taller no escribe originales de fotos", false, lote(T, "E1", [{ ruta: "empresas/E1/imagenesOriginales/i1", clave: "imagenesOriginales/i1", nuevo: true, datos: { dataUrl: "x" } }], "taller@x.com"));
await caso("admin configura imágenes, sesión y Maps", true, lote(A, "E1", [
  { ruta: "empresas/E1/config/imagenes", clave: "config/imagenes", nuevo: true, datos: { valor: { maxLado: 1600, marcaAgua: { activa: true, texto: "@t" } } } },
  { ruta: "empresas/E1/config/sesion", clave: "config/sesion", nuevo: true, datos: { valor: { inactividadMin: 15 } } },
  { ruta: "empresas/E1/config/mapas", clave: "config/mapas", nuevo: true, datos: { valor: { activo: true, clave: "AIzaPrueba" } } },
], "a@x.com"));
await caso("vendedora no cambia la sesión ni Maps", false, lote(V, "E1", [{ ruta: "empresas/E1/config/sesion", clave: "config/sesion", datos: { valor: { inactividadMin: 480 } } }], "vend@x.com"));
await caso("extraño no lee la configuración (clave de Maps)", false, getDoc(doc(X, "empresas/E1/config/mapas")));
await caso("admin general crea empresa al copiar a sandbox", true, lote(S, "E3", [{ ruta: "empresas/E3", clave: "empresa", nuevo: true, datos: { nombre: "Copia" } }], "tu_correo@gmail.com"));
await caso("admin general fija contador en la copia", true, setDoc(doc(S, "empresas/E3/contadores/reserva"), { proximo: 120 }));
await caso("contador no baja al restaurar", false, setDoc(doc(A, "empresas/E1/contadores/reserva"), { proximo: 3 }));
await caso("admin de una empresa no crea otra empresa", false, lote(A, "E4", [{ ruta: "empresas/E4", clave: "empresa", nuevo: true, datos: { nombre: "X" } }], "a@x.com"));
await caso("catálogo público con miniaturas sin sellos de personal", true, lote(A, "E1", [{ ruta: "publico/E1/catalogo/m1", clave: "publico/catalogo/m1", datos: { minis: ["data:image/webp;base64,A"], fotos: ["i1"] } }], "a@x.com"));

await env.cleanup();
console.log(resultados.join("\n"));
const fallas = resultados.filter((r) => r.startsWith("FALLA")).length;
console.log(`\n${n - fallas}/${n} casos correctos`);
process.exit(fallas ? 1 : 0);
