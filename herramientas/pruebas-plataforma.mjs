// Pruebas de la Plataforma (lógica pura): ambientes, copias y respaldos, anonimización, integraciones,
// imágenes, mapas y cierre de sesión.   Uso: node herramientas/pruebas-plataforma.mjs
import assert from "node:assert/strict";
import * as P from "../js/modulos/plataforma/servicio.js";
import { bytesDeDataUrl, medidasDestino, planCompresion, llevaMarca, posicionMarca } from "../js/nucleo/imagen.js";
import { coordenadas, consultaLugar, enlaceMaps, enlaceRuta, mapasActivos } from "../js/nucleo/mapas.js";
import { evaluarSesion, configSesion } from "../js/nucleo/sesion.js";
import { detectarEntorno, permiteModoLocal, configuracionValida, FIREBASE_SANDBOX, FIREBASE_PRODUCCION } from "../js/nucleo/entorno.js";

let ok = 0;
let fallas = 0;
async function prueba(nombre, fn) {
  try { await fn(); ok++; } catch (e) { fallas++; console.error(`✗ ${nombre}\n  ${e.message}`); }
}

// ---------- Entorno ----------
await prueba("detecta sandbox por la ruta", () => {
  assert.equal(detectarEntorno("/alquiler/sandbox/"), "sandbox");
  assert.equal(detectarEntorno("/alquiler/sandbox/index.html"), "sandbox");
  assert.equal(detectarEntorno("/alquiler/"), "produccion");
  assert.equal(detectarEntorno("/alquiler/sandboxes/"), "produccion");
});
await prueba("modo local sólo en la PC del desarrollador", () => {
  for (const h of ["localhost", "127.0.0.1", "app.localhost", "vertice.test"]) assert.equal(permiteModoLocal(h), true, h);
  for (const h of ["vertice-py.github.io", "evil-localhost.com", "localhost.evil.com", ""]) assert.equal(permiteModoLocal(h), false, h);
});
await prueba("configuraciones de Firebase completas y distintas", () => {
  assert.ok(configuracionValida(FIREBASE_PRODUCCION));
  assert.ok(configuracionValida(FIREBASE_SANDBOX));
  assert.notEqual(FIREBASE_PRODUCCION.projectId, FIREBASE_SANDBOX.projectId);
  assert.equal(configuracionValida({ apiKey: "TU_X", projectId: "p", appId: "a" }), false);
});

// ---------- Plan de copia y cuota ----------
await prueba("plan de copia: nunca auditoría, secretos ni log; cédulas fuera al anonimizar", () => {
  const plan = P.planCopia({ anonimizar: true });
  const cols = plan.map((p) => p.coleccion);
  for (const c of ["auditoria", "secretos", "integracionesLog"]) assert.ok(!cols.includes(c), c);
  assert.ok(plan.find((p) => p.coleccion === "imagenesPrivadas").omitir);
  assert.ok(!P.planCopia({ anonimizar: false }).find((p) => p.coleccion === "imagenesPrivadas").omitir);
  assert.ok(P.planCopia({ incluirImagenes: false }).find((p) => p.coleccion === "imagenes").omitir);
  assert.ok(cols.includes("reservas") && cols.includes("usuarios") && cols.includes("config"));
});
await prueba("estimación de cuota y días", () => {
  const e = P.estimarCuota({ a: 800, b: 1 });
  assert.equal(e.documentos, 801);
  assert.equal(e.lotes, 3);
  assert.equal(e.escrituras, 804);
  assert.equal(e.excede.escrituras, false);
  const g = P.estimarCuota({ a: 30000 });
  assert.equal(g.excede.escrituras, true);
  assert.equal(g.diasMinimos, 2);
});
await prueba("lotes de 400", () => {
  assert.deepEqual(P.dividirEnLotes([1, 2, 3, 4, 5], 2), [[1, 2], [3, 4], [5]]);
  assert.equal(P.dividirEnLotes(Array.from({ length: 801 })).length, 3);
});
await prueba("limpiar sellos", () => {
  assert.deepEqual(P.limpiarSellos({ id: "x", _aud: "a", _por: "p", nombre: "N", _creadoEn: "t" }), { nombre: "N" });
});

// ---------- Anonimización ----------
await prueba("anonimiza clientas de forma estable y sin datos reales", () => {
  const c = { id: "c1", nombre: "Gabriela", apellido: "Benítez", documento: "4567890", telefono: "0991123456", email: "gabi@correo.com", direccion: "Mcal López 1234", direccionLat: -25.3, direccionLng: -57.6, ciFrenteId: "img1", notas: "alérgica" };
  const a = P.anonimizarDoc("clientes", c);
  const b = P.anonimizarDoc("clientes", c);
  assert.deepEqual(a, b);
  assert.notEqual(a.nombre, "Gabriela");
  assert.notEqual(a.documento, "4567890");
  assert.notEqual(a.telefono, "0991123456");
  assert.equal(a.email, null);
  assert.equal(a.ciFrenteId, "");
  assert.equal(a.direccionLat, null);
  assert.equal(a.notas, "");
  assert.equal(c.nombre, "Gabriela", "no modifica el original");
});
await prueba("anonimiza reservas, entregas y solicitudes; usuarios intactos", () => {
  const r = P.anonimizarDoc("reservas", { clienteId: "c1", clienteNombre: "Gabriela Benítez", clienteCi: "4567890", telefono: "0991", entrega: { modo: "delivery", direccion: "Casa", lat: -25, lng: -57, pin: "123456" }, total: 100 });
  assert.notEqual(r.clienteNombre, "Gabriela Benítez");
  assert.equal(r.entrega.lat, null);
  assert.equal(r.entrega.pin, "000000");
  assert.equal(r.total, 100);
  const cli = P.anonimizarDoc("clientes", { id: "c1", nombre: "X" });
  assert.equal(r.clienteNombre.split(" ")[0], cli.nombre, "misma persona ficticia en todas las colecciones");
  const e = P.anonimizarDoc("entregas", { clienteId: "c1", retiraNombre: "Tía", retiraCi: "123", chofer: { nombre: "Juan", chapa: "ABC 123" }, firmaId: "f1" });
  assert.equal(e.chofer.nombre, "Chofer de prueba");
  assert.equal(e.firmaId, null);
  const s = P.anonimizarDoc("solicitudes", { nombre: "Ana Real", telefono: "0981", mensaje: "hola" });
  assert.notEqual(s.nombre, "Ana Real");
  assert.equal(s.mensaje, "(mensaje anonimizado)");
  const u = { email: "x@y.com", rol: "admin", nombre: "Persona" };
  assert.deepEqual(P.anonimizarDoc("usuarios", u), u);
});

// ---------- Configuración sandbox → producción ----------
await prueba("sólo configuración promovible, sin SIFEN ni contadores", () => {
  assert.ok(!P.CONFIG_PROMOVIBLE.includes("sifen"));
  assert.ok(P.CONFIG_PROMOVIBLE.includes("roles") && P.CONFIG_PROMOVIBLE.includes("tarifas"));
  const n = P.configParaProduccion("numeracion", { _aud: "a", valor: { reserva: { prefijo: "R-", digitos: 6, proximo: 99 } } });
  assert.deepEqual(n, { valor: { reserva: { prefijo: "R-", digitos: 6 } } });
});
await prueba("diferencias de configuración", () => {
  const d = P.diferenciasConfig({ valor: { senaPct: 40, b: [1] }, _aud: "x" }, { valor: { senaPct: 30, b: [1] }, _aud: "y" });
  assert.deepEqual(d, [{ campo: "valor.senaPct", produccion: 30, sandbox: 40 }]);
  assert.equal(P.diferenciasConfig({ valor: { a: 1 } }, { valor: { a: 1 } }).length, 0);
  assert.equal(P.diferenciasConfig({ valor: { a: 1 } }, null).length, 1);
});

// ---------- Respaldos ----------
await prueba("respaldo con hash verificable y detección de cambios", async () => {
  const r = await P.armarRespaldo({ entorno: "produccion", empresaId: "e1", empresa: { nombre: "Tienda", _aud: "z" }, colecciones: { clientes: { c1: { nombre: "A" } }, reservas: {} }, publico: { catalogo: { m1: { nombre: "M" } } } });
  assert.equal(r.formato, P.FORMATO_RESPALDO);
  assert.equal(r.conteos.clientes, 1);
  assert.equal(r.conteos["publico/catalogo"], 1);
  assert.equal(r.contenido.empresa._aud, undefined);
  assert.equal((await P.validarRespaldo(r)).ok, true);
  const alterado = structuredClone(r);
  alterado.contenido.colecciones.clientes.c1.nombre = "B";
  assert.equal((await P.validarRespaldo(alterado)).ok, false);
  assert.equal((await P.validarRespaldo({ formato: "otro" })).ok, false);
  assert.equal((await P.validarRespaldo({ ...r, sistema: "erp" })).ok, false);
});
await prueba("sha256 conocido", async () => {
  assert.equal(await P.sha256("abc"), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
});

// ---------- Integraciones ----------
await prueba("plantillas con variables (texto y JSON)", () => {
  assert.equal(P.aplicarPlantilla("R {numero} de {cliente.nombre}", { numero: "R-1", cliente: { nombre: "Ana" } }), "R R-1 de Ana");
  assert.equal(P.aplicarPlantilla(`{"t":"{x}"}`, { x: 'di"jo' }, { json: true }), `{"t":"di\\"jo"}`);
  assert.equal(P.aplicarPlantilla("{falta}", {}), "");
});
await prueba("cuerpo del webhook", () => {
  const b = P.cuerpoWebhook({}, "reserva.confirmada", { numero: "R-1" }, { id: "e", nombre: "T" });
  assert.equal(b.evento, "reserva.confirmada");
  assert.equal(b.datos.numero, "R-1");
  const c = P.cuerpoWebhook({ plantilla: `{"texto":"Reserva {numero} en {empresa}"}` }, "reserva.confirmada", { numero: "R-1" }, { id: "e", nombre: "T" });
  assert.deepEqual(c, { texto: "Reserva R-1 en T" });
  assert.throws(() => P.cuerpoWebhook({ plantilla: "{no json" }, "x", {}, {}));
});
await prueba("lista blanca de hosts (sólo https)", () => {
  assert.ok(P.hostPermitido("https://hooks.zapier.com/x", ["hooks.zapier.com"]));
  assert.ok(P.hostPermitido("https://api.banco.com.py/x", ["*.banco.com.py"]));
  assert.ok(!P.hostPermitido("https://banco.com.py.evil.com/x", ["*.banco.com.py"]));
  assert.ok(!P.hostPermitido("http://hooks.zapier.com/x", ["hooks.zapier.com"]));
  assert.ok(!P.hostPermitido("https://otro.com/", ["hooks.zapier.com"]));
  assert.ok(!P.hostPermitido("no es url", ["x"]));
});
await prueba("validación de conectores: https, evento y sin claves en modo directo", () => {
  assert.equal(P.validarIntegracion({ nombre: "A", tipo: "webhook", url: "https://x.com", evento: "reserva.confirmada", modo: "puente" }).length, 0);
  assert.ok(P.validarIntegracion({ nombre: "A", tipo: "webhook", url: "http://x.com", evento: "e" }).length);
  assert.ok(P.validarIntegracion({ nombre: "A", tipo: "webhook", url: "https://x.com" }).length);
  assert.ok(P.validarIntegracion({ nombre: "A", tipo: "webhook", url: "https://x.com", evento: "e", modo: "directo", cabeceras: { Authorization: "Bearer x" } }).length);
  assert.deepEqual(P.leerCabeceras("X-Uno: 1\nmal linea\nX-Dos:  dos "), { "X-Uno": "1", "X-Dos": "dos" });
});
await prueba("paquete de ventas para Vértice ERP / Contable", () => {
  const p = P.paqueteVentasVertice({
    empresa: { nombre: "T", ruc: "80012345", dv: 1 }, desde: "2026-11-01", hasta: "2026-11-30",
    facturas: [
      { numero: "001-001-0000001", fecha: "2026-11-05", razonSocial: "Ana", ruc: "123", totales: { gravada10: 100000, iva10: 10000, total: 110000 } },
      { numero: "001-001-0000002", fecha: "2026-12-01", totales: { total: 5 } },
      { numero: "001-001-0000003", fecha: "2026-11-10", anulado: true, totales: { total: 999 } },
    ],
    notasCredito: [{ numero: "001-001-0000001", fecha: "2026-11-20", totales: { iva10: 1000, total: 11000 } }],
  });
  assert.equal(p.filas.length, 3);
  assert.equal(p.totales.documentos, 2);
  assert.equal(p.totales.total, 99000);
  assert.equal(p.totales.iva10, 9000);
  assert.equal(p.formato, "vertice-paquete");
});

// ---------- Imágenes ----------
await prueba("bytes de un data URL", () => {
  assert.equal(bytesDeDataUrl("data:image/png;base64,QUJD"), 3);
  assert.equal(bytesDeDataUrl("data:image/png;base64,QUI="), 2);
  assert.equal(bytesDeDataUrl(""), 0);
});
await prueba("medidas: lado mayor limitado, nunca agranda", () => {
  assert.deepEqual(medidasDestino(4000, 3000, 1600), { ancho: 1600, alto: 1200, escala: 0.4 });
  assert.equal(medidasDestino(800, 600, 1600).ancho, 800);
  assert.equal(medidasDestino(1000, 5000, 1600).alto, 1600);
});
await prueba("plan de compresión: primero calidad, después tamaño", () => {
  const p = planCompresion(0.72);
  assert.deepEqual(p[0], [1, 0.72]);
  assert.ok(p.slice(0, 5).every(([e]) => e === 1));
  assert.ok(p.at(-1)[0] < 0.3);
  assert.equal(planCompresion(2)[0][1], 0.95);
});
await prueba("marca de agua: nunca en privadas, sólo si está activa y completa", () => {
  const m = { activa: true, tipo: "texto", texto: "@tienda" };
  assert.equal(llevaMarca(m, { pedida: true }), true);
  assert.equal(llevaMarca(m, { pedida: true, privada: true }), false);
  assert.equal(llevaMarca(m, { pedida: false }), false);
  assert.equal(llevaMarca({ ...m, activa: false }, { pedida: true }), false);
  assert.equal(llevaMarca({ ...m, texto: " " }, { pedida: true }), false);
  assert.equal(llevaMarca({ activa: true, tipo: "logo", logoId: "" }, { pedida: true }), false);
});
await prueba("posición de la marca", () => {
  assert.deepEqual(posicionMarca("abajo-derecha", 1000, 800, 100, 50, 10), { x: 890, y: 740 });
  assert.deepEqual(posicionMarca("centro", 1000, 800, 100, 50, 10), { x: 450, y: 375 });
  assert.deepEqual(posicionMarca("arriba-izquierda", 1000, 800, 100, 50, 10), { x: 10, y: 10 });
});
await prueba("reprocesar: original, marca, recomprimir u omitir", () => {
  const cfg = { maxLado: 1600, marcaAgua: { activa: true, tipo: "texto", texto: "x" } };
  assert.equal(P.decidirReproceso({ tieneOriginal: true }, cfg), "desdeOriginal");
  assert.equal(P.decidirReproceso({ modulo: "catalogo", conMarca: false, mini: "m", ancho: 1000, alto: 800, bytes: 1000 }, cfg), "aplicarMarca");
  assert.equal(P.decidirReproceso({ modulo: "entregas", conMarca: false, mini: "m", ancho: 1000, alto: 800, bytes: 1000 }, cfg), "omitir");
  assert.equal(P.decidirReproceso({ modulo: "entregas", mini: "", ancho: 1000, alto: 800 }, cfg), "recomprimir");
  assert.equal(P.decidirReproceso({ modulo: "catalogo", conMarca: true, mini: "m", ancho: 3000, alto: 800 }, cfg), "recomprimir");
  assert.equal(P.decidirReproceso({ modulo: "catalogo", conMarca: true, mini: "m", ancho: 1000, alto: 800 }, { ...cfg, marcaAgua: { activa: false } }), "omitir");
  assert.deepEqual(P.resumenGaleria([{ bytes: 10, bytesMini: 1, conMarca: true }, { bytes: 5, anulado: true }]), { cantidad: 1, bytes: 11, conMarca: 1, conOriginal: 0 });
});

// ---------- Mapas ----------
await prueba("coordenadas válidas", () => {
  assert.deepEqual(coordenadas("-25.2865", -57.647), { lat: -25.2865, lng: -57.647 });
  assert.equal(coordenadas(null, 1), null);
  assert.equal(coordenadas(0, 0), null);
  assert.equal(coordenadas(95, 1), null);
});
await prueba("enlaces de Google Maps sin clave", () => {
  assert.equal(consultaLugar({ direccion: "Mcal López 1234" }), "Mcal López 1234, Paraguay");
  assert.equal(consultaLugar({ direccion: "x", lat: -25.1, lng: -57.2 }), "-25.1,-57.2");
  assert.ok(enlaceMaps({ direccion: "España 100, Asunción" }).startsWith("https://www.google.com/maps/search/?api=1&query="));
  assert.equal(enlaceMaps({}), "");
  const r = new URL(enlaceRuta([{ direccion: "A" }, { lat: -25, lng: -57 }, { direccion: "C" }], { direccion: "Tienda" }));
  assert.equal(r.searchParams.get("destination"), "C, Paraguay");
  assert.equal(r.searchParams.get("origin"), "Tienda, Paraguay");
  assert.equal(r.searchParams.get("waypoints"), "A, Paraguay|-25,-57");
  assert.equal(enlaceRuta([]), "");
});
await prueba("Maps activo sólo con clave plausible", () => {
  assert.equal(mapasActivos({ params: { mapas: { activo: true, clave: "AIzaSyABCDEFGHIJKLMNOPQRSTUVWXYZ012345" } } }), true);
  assert.equal(mapasActivos({ params: { mapas: { activo: true, clave: "x" } } }), false);
  assert.equal(mapasActivos({ params: { mapas: { activo: false, clave: "AIzaSyABCDEFGHIJKLMNOPQRSTUVWXYZ012345" } } }), false);
});

// ---------- Sesión ----------
await prueba("cierre por inactividad con aviso previo", () => {
  const cfg = { inactividadMin: 30, avisoSeg: 60, maxHoras: 12 };
  const t0 = 1_000_000_000_000;
  assert.equal(evaluarSesion({ ahora: t0 + 10 * 60_000, ultimaActividad: t0, inicio: t0, cfg }).accion, "nada");
  const a = evaluarSesion({ ahora: t0 + 29 * 60_000 + 30_000, ultimaActividad: t0, inicio: t0, cfg });
  assert.equal(a.accion, "avisar");
  assert.equal(a.restanteSeg, 30);
  assert.equal(evaluarSesion({ ahora: t0 + 30 * 60_000, ultimaActividad: t0, inicio: t0, cfg }).accion, "cerrar");
});
await prueba("cierre por duración máxima aunque haya actividad", () => {
  const cfg = { inactividadMin: 30, avisoSeg: 60, maxHoras: 12 };
  const t0 = 1_000_000_000_000;
  const ahora = t0 + 12 * 3600_000;
  const r = evaluarSesion({ ahora, ultimaActividad: ahora - 1000, inicio: t0, cfg });
  assert.deepEqual([r.accion, r.motivo], ["cerrar", "duracion"]);
  const b = evaluarSesion({ ahora: ahora - 30_000, ultimaActividad: ahora - 31_000, inicio: t0, cfg });
  assert.deepEqual([b.accion, b.motivo], ["avisar", "duracion"]);
});
await prueba("configuración de sesión con límites", () => {
  assert.deepEqual(configSesion({}), { inactividadMin: 30, avisoSeg: 60, maxHoras: 12 });
  assert.deepEqual(configSesion({ sesion: { inactividadMin: 0, avisoSeg: 1, maxHoras: 999 } }), { inactividadMin: 30, avisoSeg: 10, maxHoras: 72 });
});

console.log(`Plataforma: ${ok} pruebas OK${fallas ? `, ${fallas} con error` : ""}.`);
process.exit(fallas ? 1 : 0);
