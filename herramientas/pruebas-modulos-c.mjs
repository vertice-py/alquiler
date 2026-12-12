// Pruebas de las reglas puras de entregas, taller y caja: node herramientas/pruebas-modulos-c.mjs
import assert from "node:assert/strict";
import * as E from "../js/modulos/entregas/servicio.js";
import * as T from "../js/modulos/taller/servicio.js";
import * as C from "../js/modulos/caja/servicio.js";
import { PENALIDADES_DEFECTO, TRANSICIONES_DEFECTO } from "../js/config.js";

let n = 0;
const ok = (nombre, fn) => { fn(); n++; console.log("ok -", nombre); };

// ---- Atrasos y multas
ok("sin atraso el mismo día", () => assert.equal(E.diasAtraso("2027-03-05", "2027-03-05T21:00"), 0));
ok("tolerancia de horas al día siguiente", () => assert.equal(E.diasAtraso("2027-03-05", "2027-03-06T01:30", 2), 0));
ok("1 día pasada la tolerancia", () => assert.equal(E.diasAtraso("2027-03-05", "2027-03-06T03:00", 2), 1));
ok("3 días", () => assert.equal(E.diasAtraso("2027-03-05", "2027-03-08T10:00", 2), 3));
ok("multa fijo por día", () => assert.equal(E.multaAtraso(3, PENALIDADES_DEFECTO, 400000), 150000));
ok("multa % mayor que fijo", () => assert.equal(E.multaAtraso(2, { atrasoPorDia: 50000, atrasoPctPorDia: 20 }, 600000), 240000));
ok("sin días sin multa", () => assert.equal(E.multaAtraso(0, PENALIDADES_DEFECTO, 1), 0));

// ---- Daños
const tabla = Object.fromEntries(PENALIDADES_DEFECTO.danos.map((d) => [d.id, d]));
ok("daño fijo", () => assert.equal(E.montoDano(tabla.cierre, 2000000), 80000));
ok("daño % reposición", () => assert.equal(E.montoDano(tabla.mancha_permanente, 2000000), 800000));
ok("mancha leve no se cobra", () => assert.equal(E.montoDano(tabla.mancha_leve, 2000000), 0));
ok("totales devolución", () => {
  const t = E.totalesDevolucion([
    { estado: "ok" },
    { estado: "dañado", danos: [{ monto: 80000 }, { monto: 150000 }] },
    { estado: "faltante", danos: [], valorReposicion: 120000 },
  ], { dias: 2, penalidades: PENALIDADES_DEFECTO, montoAlquiler: 500000 });
  assert.deepEqual(t, { totalDanos: 350000, multa: 100000, total: 450000, faltantes: 1, danados: 1 });
});

// ---- PIN, checklist, salida
ok("PIN de 6 dígitos", () => { const p = E.generarPin(6); assert.match(p, /^\d{6}$/); assert.ok(E.pinValido(p, ` ${p.slice(0, 3)}-${p.slice(3)} `)); assert.ok(!E.pinValido(p, "000")); });
const reserva = { estado: "lista", saldo: 0, totales: { garantia: 500000 }, fechas: { retiro: "2027-03-04", devolucion: "2027-03-06" },
  lineas: [{ tipo: "unidad", unidadId: "u1", codigo: "V-000001", descripcion: "Vestido rojo", ajustes: [{ descripcion: "ruedo 3 cm", reversible: true }] }, { tipo: "producto", productoId: "p1", codigo: "AC-1", cantidad: 2 }] };
ok("impedimentos: sin garantía", () => assert.deepEqual(E.impedimentosSalida(reserva, [{ codigo: "V-000001", estado: "lista_retiro" }], { politicas: { saldoAntesDeRetiro: true } }), ["Falta cobrar la garantía (Caja → Garantías)."]));
ok("impedimentos: todo bien", () => assert.deepEqual(E.impedimentosSalida(reserva, [{ estado: "lista_retiro" }], { garantia: { estado: "retenida" }, hoy: "2027-03-04" }), []));
ok("impedimentos: saldo y estado de prenda", () => assert.equal(E.impedimentosSalida({ ...reserva, saldo: 1000 }, [{ codigo: "X", estado: "en_lavanderia" }], { garantia: { estado: "retenida" } }).length, 2));
ok("checklist y escaneo", () => { const it = E.itemsDeReserva(reserva); assert.equal(it.length, 2); assert.equal(E.marcarEscaneo(it, "v-000001"), 0); assert.equal(E.marcarEscaneo(it, "V-000001"), -1); });
ok("órdenes después de devolución", () => {
  const o = E.ordenesDespuesDeDevolucion(reserva, [{ tipo: "unidad", unidadId: "u1", codigo: "V-000001", estado: "dañado", danos: [{ descripcion: "cierre" }] }]);
  assert.deepEqual(o.map((x) => x.tipo), ["descostura", "reparacion", "lavanderia"]);
});
ok("cascada: reservas afectadas", () => {
  const b = [{ unidadId: "u1", reservaId: "r1", desde: "2027-03-01", hasta: "2027-03-09" }, { unidadId: "u1", reservaId: "r2", desde: "2027-03-12", hasta: "2027-03-16" }, { unidadId: "u1", reservaId: "r3", desde: "2027-01-01", hasta: "2027-01-05" }];
  assert.deepEqual(E.reservasAfectadas(b, { unidadId: "u1", reservaActual: "r1", hoy: "2027-03-08" }).map((x) => x.reservaId), ["r2"]);
});
ok("reemplazos", () => {
  const u = { id: "u1", modeloId: "m1", tipo: "fiesta", talle: "M", color: "rojo" };
  const lista = [u, { id: "u2", modeloId: "m1", talle: "S", tipo: "fiesta", estado: "disponible" }, { id: "u3", modeloId: "m2", tipo: "fiesta", talle: "M", color: "rojo", estado: "disponible" }, { id: "u4", modeloId: "m1", talle: "M", tipo: "fiesta", estado: "disponible" }, { id: "u5", modeloId: "m1", talle: "M", estado: "baja" }];
  const bl = [{ unidadId: "u4", desde: "2027-03-10", hasta: "2027-03-14" }];
  assert.deepEqual(E.sugerirReemplazosLocal(u, { desde: "2027-03-12", hasta: "2027-03-16" }, lista, bl).map((x) => x.id), ["u2", "u3"]);
});

// ---- Taller
ok("ruta de transición directa", () => assert.deepEqual(T.rutaTransicion(TRANSICIONES_DEFECTO, "en_inspeccion", "en_lavanderia"), ["en_lavanderia"]));
ok("ruta de transición vía disponible", () => assert.deepEqual(T.rutaTransicion(TRANSICIONES_DEFECTO, "en_lavanderia", "lista_retiro"), ["disponible", "lista_retiro"]));
ok("sin ruta", () => assert.equal(T.rutaTransicion(TRANSICIONES_DEFECTO, "vendida", "disponible"), null));
ok("fecha límite por próxima reserva", () => assert.deepEqual(T.fechaLimite([{ reservaId: "r2", desde: "2027-03-12" }, { reservaId: "r9", desde: "2027-04-01" }], { hoy: "2027-03-08", margenDias: 1 }), { fecha: "2027-03-11", reservaId: "r2", motivo: "próxima reserva" }));
ok("fecha límite sin reserva", () => assert.equal(T.fechaLimite([], { hoy: "2027-03-08" }).fecha, "2027-03-15"));
ok("urgencia", () => { assert.equal(T.urgencia({ fechaLimite: "2027-03-07" }, "2027-03-08").clave, "vencida"); assert.equal(T.urgencia({ fechaLimite: "2027-03-09" }, "2027-03-08").clave, "manana"); });
ok("no llega", () => { assert.ok(T.noLlega({ tipo: "reparacion", estado: "pendiente", fechaLimite: "2027-03-09" }, "2027-03-08")); assert.ok(!T.noLlega({ tipo: "lavanderia", estado: "pendiente", fechaLimite: "2027-03-09" }, "2027-03-08")); });
ok("estado al terminar", () => { assert.equal(T.estadoAlTerminar("2027-03-09", "2027-03-08"), "lista_retiro"); assert.equal(T.estadoAlTerminar("2027-03-20", "2027-03-08"), "disponible"); assert.equal(T.estadoAlTerminar("", "2027-03-08"), "disponible"); });

// ---- Caja y garantías
ok("facturar seña según política", () => { assert.ok(C.debeFacturar("sena", { facturarSena: "alCobrar" })); assert.ok(!C.debeFacturar("sena", { facturarSena: "alRetiro" })); assert.ok(!C.debeFacturar("garantia")); assert.ok(C.debeFacturar("dano")); });
ok("cobro baja el saldo", () => assert.deepEqual(C.aplicarCobroAReserva({ pagado: 300000, saldo: 700000 }, 200000), { pagado: 500000, saldo: 500000 }));
ok("validar cobro", () => { assert.match(C.validarCobro({ monto: 800000, concepto: "saldo", medio: "efectivo" }, { saldo: 700000 }), /supera/); assert.match(C.validarCobro({ monto: 1, concepto: "saldo", medio: "efectivo" }, { saldo: 7 }, { cajaAbierta: false }), /caja abierta/); assert.equal(C.validarCobro({ monto: 700000, concepto: "saldo", medio: "efectivo" }, { saldo: 700000 }), ""); });
ok("aplicar garantía parcial y devolver resto", () => {
  let g = { monto: 500000, estado: "retenida", aplicaciones: [] };
  g = C.aplicarGarantia(g, 150000, "cierre");
  assert.equal(C.disponibleGarantia(g), 350000); assert.equal(g.estado, "retenida");
  assert.throws(() => C.aplicarGarantia(g, 400000), /quedan/);
  g = C.devolverGarantia(g);
  assert.equal(g.devueltoMonto, 350000); assert.equal(g.estado, "parcial"); assert.equal(C.disponibleGarantia(g), 0);
});
ok("garantía devuelta completa", () => assert.equal(C.devolverGarantia({ monto: 300000, aplicaciones: [] }).estado, "devuelta"));
ok("garantía aplicada completa", () => assert.equal(C.aplicarGarantia({ monto: 300000, aplicaciones: [] }, 300000).estado, "aplicada"));
ok("cierre de caja", () => {
  const caja = { saldoInicial: 100000 };
  const movs = [{ tipo: "ingreso", medio: "efectivo", monto: 500000 }, { tipo: "egreso", medio: "efectivo", monto: 50000 }, { tipo: "ingreso", medio: "tarjeta_debito", monto: 300000 }, { tipo: "ingreso", medio: "efectivo", monto: 999, anulado: true }];
  const c = C.cierreCaja(caja, movs, { efectivo: 540000, tarjeta_debito: 300000 });
  assert.equal(c.efectivoEsperado, 550000); assert.equal(c.diferencia, -10000);
  assert.deepEqual(c.detalle.find((d) => d.medio === "efectivo"), { medio: "efectivo", esperado: 550000, contado: 540000, diferencia: -10000 });
});
ok("garantía sugerida", () => { assert.equal(C.garantiaSugerida(2000000, { garantiaPct: 50, garantiaMinima: 300000 }), 1000000); assert.equal(C.garantiaSugerida(100000, { garantiaPct: 50, garantiaMinima: 300000 }), 300000); });

console.log(`\n${n} pruebas OK`);
