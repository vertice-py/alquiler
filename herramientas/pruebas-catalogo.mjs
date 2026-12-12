import assert from "assert/strict";
// Pruebas de catalogo/servicio.js y productos/servicio.js. Uso: node herramientas/pruebas-catalogo.mjs
const c = await import(new URL("../js/modulos/catalogo/servicio.js", import.meta.url));
const p = await import(new URL("../js/modulos/productos/servicio.js", import.meta.url));
const ctx = { empresa: { id: "E1" }, params: {} };
// transiciones
assert.equal(c.transicionPermitida({}, "disponible", "reservada"), true);
assert.equal(c.transicionPermitida({}, "alquilada", "disponible"), false);
assert.equal(c.transicionPermitida({ transiciones: { alquilada: ["disponible"] } }, "alquilada", "disponible"), true);
assert.equal(c.transicionPermitida({}, "disponible", "inexistente"), false);
assert.equal(c.transicionPermitida({}, "vendida", "disponible"), false);
// op cambio estado
const ops = c.opCambiarEstadoUnidad(ctx, { id: "u1", codigo: "V-000001", estado: "lista_retiro" }, "alquilada", "Retiro R-1", { tipo: "entrega", id: "e1" }, { usos: 2 });
assert.equal(ops.length, 2);
assert.equal(ops[0].ruta, "empresas/E1/unidades"); assert.equal(ops[0].doc.estado, "alquilada"); assert.equal(ops[0].doc.usos, 2);
assert.equal(ops[1].ruta, "empresas/E1/historialUnidad"); assert.equal(ops[1].id, null); assert.equal(ops[1].doc.de, "lista_retiro");
assert.throws(() => c.opCambiarEstadoUnidad(ctx, { id: "u1", estado: "alquilada" }, "disponible"), /no puede pasar/);
// buscar
const L = [
  { id: 1, codigo: "V-1", talle: "M", color: "Rojo vino", tipo: "fiesta", estado: "disponible", modeloNombre: "Sirena" },
  { id: 2, codigo: "V-2", talle: "s", color: "Azul", tipo: "fiesta", estado: "alquilada" },
  { id: 3, codigo: "T-3", talle: "48", color: "Negro", tipo: "traje", estado: "vendida", rolComponente: "saco" },
  { id: 4, codigo: "V-4", talle: "M", color: "rojo", tipo: "fiesta", estado: "disponible", anulado: true },
];
assert.deepEqual(c.buscarUnidades(L, { talle: "m" }).map((u) => u.id), [1]);
assert.deepEqual(c.buscarUnidades(L, { color: "ROJO" }).map((u) => u.id), [1]);
assert.deepEqual(c.buscarUnidades(L, { soloCirculacion: true }).map((u) => u.id), [1, 2]);
assert.deepEqual(c.buscarUnidades(L, { estado: ["alquilada", "vendida"] }).map((u) => u.id), [2, 3]);
assert.deepEqual(c.buscarUnidades(L, { texto: "sirena" }).map((u) => u.id), [1]);
assert.deepEqual(c.buscarUnidades(L, { incluirAnuladas: true, color: "rojo" }).map((u) => u.id), [1, 4]);
// roi
let r = c.roiUnidad({ costo: 1000000, ingresosAcum: 1500000, costosAcum: 200000, usos: 3, limiteUsos: 8 });
assert.equal(r.ganancia, 300000); assert.equal(r.roiPct, 30); assert.equal(r.recuperado, true); assert.equal(r.sugerirOutlet, false); assert.equal(r.usosRestantes, 5);
r = c.roiUnidad({ costo: 500000, usos: 8, estado: "disponible" }, { limiteAlerta: 8 }); assert.equal(r.sugerirOutlet, true);
r = c.roiUnidad({ costo: 500000, usos: 8, estado: "outlet" }, { limiteAlerta: 8 }); assert.equal(r.sugerirOutlet, false);
r = c.roiUnidad({ costo: 0, usos: 1 }); assert.equal(r.roiPct, null);
// temporadas y precio
assert.equal(c.enTemporada("2026-12-01", { desde: "11-15", hasta: "12-31" }), true);
assert.equal(c.enTemporada("2026-01-05", { desde: "12-20", hasta: "01-10" }), true);
assert.equal(c.enTemporada("2026-03-05", { desde: "12-20", hasta: "01-10" }), false);
const tarifas = { temporadas: [{ id: "a", nombre: "Fin de año", desde: "11-15", hasta: "12-31", recargoPct: 20 }, { id: "g", nombre: "Grad", desde: "11-01", hasta: "12-20", recargoPct: 15 }] };
assert.equal(c.precioParaFecha({ precios: { base: 400000 } }, "2026-12-01", tarifas).precio, 480000);
assert.equal(c.precioParaFecha({ precios: { base: 400000 } }, "2026-11-05", tarifas).precio, 460000);
assert.equal(c.precioParaFecha({ precios: { base: 400000 } }, "2026-06-01", tarifas).precio, 400000);
assert.equal(c.precioParaFecha({ precios: { base: 400000 }, preciosTemporada: { a: 550000 } }, "2026-12-01", tarifas).precio, 550000);
assert.equal(c.garantiaSugerida({ valorReposicion: 2000000 }, { garantiaPct: 50, garantiaMinima: 300000 }), 1000000);
assert.equal(c.garantiaSugerida({ valorReposicion: 100000 }, { garantiaPct: 50, garantiaMinima: 300000 }), 300000);
assert.equal(c.codigoUnidad("traje", 12), "T-000012"); assert.equal(c.codigoUnidad("fiesta", 1), "V-000001");
assert.deepEqual(c.componentesDesdeValores({ comp_saco: "incluido", comp_pantalon: "incluido", comp_corbata: "opcional", comp_chaleco: "no" }), [{ rol: "saco", obligatorio: true }, { rol: "pantalon", obligatorio: true }, { rol: "corbata", obligatorio: false }]);
assert.equal(c.valoresDesdeComponentes([{ rol: "saco", obligatorio: true }]).comp_chaleco, "no");
const pub = c.datosPublicosModelo({ id: "m1", nombre: "Sirena", publicar: true, colores: ["rojo"], precios: { base: 400000, venta: 2000000 }, fotos: ["f1"], costo: 9 }, [{ modeloId: "m1", talle: "M", color: "Rojo vino", estado: "disponible", clienteNombre: "X" }, { modeloId: "m1", talle: "S", estado: "vendida" }]);
assert.deepEqual(pub.talles, ["M"]); assert.equal(pub.precioDesde, 400000); assert.equal(pub.precioVenta, 0); assert.equal(pub.activo, true);
assert.ok(!("bloqueos" in pub) && !JSON.stringify(pub).includes("clienteNombre") && !("costo" in pub));
assert.deepEqual(c.listaDesdeTexto("rojo, azul; rojo\n verde"), ["azul", "rojo", "verde"]);
// productos
assert.equal(p.cantidadConSigno("perdida", 3), -3); assert.equal(p.cantidadConSigno("compra", -3), 3); assert.equal(p.cantidadConSigno("ajuste", -2), -2);
assert.deepEqual(p.aplicarMovimiento({ s1: 2 }, "s1", -2), { s1: 0 });
assert.throws(() => p.aplicarMovimiento({ s1: 1 }, "s1", -2), /stock suficiente/);
const prod = { id: "p1", nombre: "Aros", stock: { s1: 5 } };
const o1 = p.opMovimientoStock(ctx, prod, "s1", -2, "salidaAlquiler", { tipo: "reserva", id: "r1" });
const o2 = p.opMovimientoStock(ctx, prod, "s2", 2, "traslado");
assert.deepEqual(o1[0].doc.stock, { s1: 3 }); assert.deepEqual(o2[0].doc.stock, { s1: 3, s2: 2 }); assert.equal(o2[1].doc.stockResultante, 2);
assert.throws(() => p.opMovimientoStock(ctx, prod, "s1", 0, "ajuste"), /cero/);
const prods = [{ id: "a", nombre: "Velo", alquilable: true, precioAlquiler: 100000, stock: { s1: 4 } }, { id: "b", nombre: "Tocado", alquilable: true, precioAlquiler: 50000, stock: { s1: 1 } }, { id: "c", nombre: "Funda", alquilable: false }];
const kit = { items: [{ productoId: "a", cantidad: 2 }, { productoId: "b", cantidad: 1 }] };
assert.equal(p.disponibleKit(kit, prods, "s1"), 1); assert.equal(p.disponibleKit(kit, prods, "s2"), 0);
assert.equal(p.precioSueltoKit(kit, prods), 250000);
assert.throws(() => p.validarItemsKit([{ productoId: "c", cantidad: 1 }], prods), /alquilable/);
assert.throws(() => p.validarItemsKit([{ productoId: "a" }, { productoId: "a" }], prods), /repetido/);
assert.deepEqual(p.validarItemsKit([{ productoId: "a", cantidad: "2" }, { productoId: "" }], prods), [{ productoId: "a", cantidad: 2 }]);
assert.equal(p.bajoMinimo([{ id: "x", stockMinimo: 3, stock: { s1: 1 } }], [{ id: "s1" }, { id: "s2" }]).length, 2);
console.log("servicio tests OK");
assert.deepEqual(c.unicos(["rojo vino", "Rojo vino", "Azul", "azúl"]), ["Azul", "rojo vino"]);
console.log("unicos OK");
