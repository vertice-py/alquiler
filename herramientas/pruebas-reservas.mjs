import assert from "node:assert/strict";
// Pruebas de reservas/servicio.js (buffers, superposición, exclusividad, totales, reemplazos). Uso: node herramientas/pruebas-reservas.mjs
const s = await import(new URL("../js/modulos/reservas/servicio.js", import.meta.url));
let n = 0;
const t = (nombre, fn) => { fn(); n++; console.log("ok", nombre); };

const params = { buffers: { fiesta: { antes: 2, despues: 3 }, novia: { antes: 30, despues: 5 } } };
t("bloqueo fiesta", () => assert.deepEqual(s.calcularBloqueo(params, "fiesta", "2027-03-20", "2027-03-19", "2027-03-21"), { desde: "2027-03-18", hasta: "2027-03-24", antes: 2, despues: 3 }));
t("bloqueo retiro temprano", () => assert.equal(s.calcularBloqueo(params, "fiesta", "2027-03-20", "2027-03-10", "").desde, "2027-03-10"));
t("bloqueo novia", () => { const b = s.calcularBloqueo(params, "novia", "2027-03-20", "", ""); assert.equal(b.desde, "2027-02-18"); assert.equal(b.hasta, "2027-03-25"); });
t("bloqueo tipo desconocido usa fiesta", () => assert.equal(s.calcularBloqueo(params, "xx", "2027-03-20").hasta, "2027-03-23"));
t("cruce de año", () => assert.equal(s.calcularBloqueo(params, "fiesta", "2026-12-31", "", "2027-01-01").hasta, "2027-01-04"));

const bl = [
  { unidadId: "u1", reservaId: "r1", desde: "2027-03-18", hasta: "2027-03-24", activo: true, modeloId: "m1", color: "Rojo", eventoClave: s.normalizarEvento("Boda de Ana y Juan", "2027-03-20") },
  { unidadId: "u2", reservaId: "r2", desde: "2027-03-01", hasta: "2027-03-05", activo: false, modeloId: "m1" },
];
t("superposición borde", () => assert.equal(s.disponible(bl, "u1", "2027-03-24", "2027-03-30").libre, false));
t("libre después", () => assert.equal(s.disponible(bl, "u1", "2027-03-25", "2027-03-30").libre, true));
t("libre antes", () => assert.equal(s.disponible(bl, "u1", "2027-03-10", "2027-03-17").libre, true));
t("excluir propia reserva", () => assert.equal(s.disponible(bl, "u1", "2027-03-20", "2027-03-21", "r1").libre, true));
t("bloqueo inactivo no cuenta", () => assert.equal(s.disponible(bl, "u2", "2027-03-01", "2027-03-05").libre, true));
t("contiene", () => assert.equal(s.disponible(bl, "u1", "2027-03-01", "2027-04-30").choques.length, 1));

t("evento normalizado", () => assert.equal(s.normalizarEvento("Boda de Ana y Juan", "2027-03-20"), s.normalizarEvento("  BODA  juan y ána ", "2027-03-20")));
t("mismo evento con nombre más corto", () => assert.ok(s.mismoEvento(s.normalizarEvento("Boda Ana Juan", "2027-03-20"), s.normalizarEvento("Boda Ana", "2027-03-20"))));
t("otra fecha no es mismo evento", () => assert.ok(!s.mismoEvento(s.normalizarEvento("Boda Ana", "2027-03-21"), s.normalizarEvento("Boda Ana", "2027-03-20"))));
const clave = s.normalizarEvento("boda ana juan", "2027-03-20");
t("exclusividad modelo", () => assert.equal(s.conflictoExclusividad(bl, clave, "m1", "azul").length, 1));
t("exclusividad modelo_color distinto color", () => assert.equal(s.conflictoExclusividad(bl, clave, "m1", "azul", { modo: "modelo_color" }).length, 0));
t("exclusividad modelo_color mismo color", () => assert.equal(s.conflictoExclusividad(bl, clave, "m1", "rojo", { modo: "modelo_color" }).length, 1));
t("exclusividad desactivada", () => assert.equal(s.conflictoExclusividad(bl, clave, "m1", "rojo", { modo: "desactivada" }).length, 0));
t("exclusividad excluye propia", () => assert.equal(s.conflictoExclusividad(bl, clave, "m1", "", { excluirReservaId: "r1" }).length, 0));
t("exclusividad otro modelo", () => assert.equal(s.conflictoExclusividad(bl, clave, "m2", "").length, 0));

const p2 = { tarifas: { diasIncluidos: 3, recargoDiaExtraPct: 10, garantiaMinima: 300000 }, politicas: { senaPct: 30 } };
t("totales", () => {
  const r = s.calcularTotales(p2, [{ precio: 500000, garantia: 400000 }, { precio: 50000, cantidad: 2 }], { retiro: "2027-03-18", devolucion: "2027-03-23", extras: 20000, descuento: 10000 });
  assert.equal(r.alquiler, 600000); assert.equal(r.diasExtra, 2); assert.equal(r.recargoDias, 120000);
  assert.equal(r.total, 730000); assert.equal(r.sena, 219000); assert.equal(r.garantia, 400000); assert.equal(r.iva10, 66364);
});
t("garantía mínima y manual", () => {
  assert.equal(s.calcularTotales(p2, [{ precio: 1, garantia: 100 }]).garantia, 300000);
  assert.equal(s.calcularTotales(p2, [{ precio: 1, garantia: 100 }], { garantia: 5 }).garantia, 5);
});
t("recargo temporada", () => assert.equal(s.calcularTotales(p2, [{ precioBase: 100000 }], { recargoPct: 20 }).alquiler, 120000));

const unidades = [
  { id: "u1", modeloId: "m1", tipo: "fiesta", talle: "M", color: "rojo", estado: "reservada" },
  { id: "u3", modeloId: "m1", tipo: "fiesta", talle: "M", color: "rojo vino", estado: "disponible" },
  { id: "u4", modeloId: "m2", tipo: "fiesta", talle: "M", color: "azul", estado: "disponible" },
  { id: "u5", modeloId: "m3", tipo: "novia", talle: "M", color: "rojo", estado: "disponible" },
  { id: "u6", modeloId: "m1", tipo: "fiesta", talle: "M", color: "rojo", estado: "en_reparacion" },
  { id: "u7", modeloId: "m4", tipo: "fiesta", talle: "S", color: "rojo", estado: "disponible" },
];
t("reemplazos", () => {
  const r = s.sugerirReemplazos(unidades, [...bl, { unidadId: "u7", desde: "2027-03-19", hasta: "2027-03-22" }], unidades[0], "2027-03-18", "2027-03-24");
  assert.deepEqual(r.map((x) => x.unidad.id), ["u3", "u4"]);
});
t("plan pruebas", () => {
  const p = s.planPruebas("2027-06-30", "2027-05-15");
  assert.equal(p.length, 4); assert.equal(p[0].fecha, "2027-05-16"); assert.equal(p[1].fecha, "2027-05-17"); assert.equal(p[2].fecha, "2027-05-31"); assert.equal(p[3].fecha, "2027-06-23");
});
t("cambio de fecha", () => {
  const r = { estado: "confirmada", fechas: { evento: "2027-03-20" }, cambiosFecha: 0 };
  assert.equal(s.puedeCambiarFecha(r, { cambioFecha: { permitido: true, diasMinimos: 7, vecesMax: 1 } }, "2027-03-01"), "");
  assert.match(s.puedeCambiarFecha(r, { cambioFecha: { permitido: true, diasMinimos: 7, vecesMax: 1 } }, "2027-03-18"), /Faltan 2/);
  assert.match(s.puedeCambiarFecha({ ...r, cambiosFecha: 1 }, { cambioFecha: { permitido: true, diasMinimos: 7, vecesMax: 1 } }, "2027-03-01"), /máximo/);
});
t("cancelación", () => {
  const r = { pagado: 200000, fechas: { evento: "2027-03-20" } };
  assert.equal(s.calcularCancelacion(r, { cancelacion: { diasParaDevolverSena: 15, devolucionPct: 50 } }, "2027-03-01").devolver, 100000);
  assert.equal(s.calcularCancelacion(r, { cancelacion: { diasParaDevolverSena: 15, devolucionPct: 50 } }, "2027-03-10").devolver, 0);
});
t("seguimiento", () => { assert.equal(s.idSeguimiento("abcdefghjk", "1.234.567"), "ABCDEFGHJK4567"); assert.equal(s.codigoSeguimiento().length, 10); });
t("bloqueos públicos", () => {
  const r = s.bloqueosPublicos(bl, unidades, "m1", "2027-01-01");
  assert.equal(r.bloqueos.length, 1); assert.equal(r.bloqueos[0].talle, "M"); assert.deepEqual(r.unidadesPorTalle, { M: 2 });
  assert.ok(!JSON.stringify(r).includes("r1"));
});
console.log(`${n} pruebas OK`);
