// Pruebas de las reglas de Facturación, Ventas, Tablero y Reportes (sin navegador ni Firebase).
// Uso: node herramientas/pruebas-facturacion.mjs
import assert from "node:assert/strict";
import * as F from "../js/modulos/facturacion/servicio.js";
import * as V from "../js/modulos/ventas/servicio.js";
import { resumenDelDia } from "../js/modulos/inicio/servicio.js";
import * as R from "../js/modulos/reportes/servicio.js";
import { decodificarCDC } from "../js/nucleo/sifen.js";

let ok = 0;
const t = async (nombre, fn) => {
  try {
    await fn();
    ok++;
  } catch (e) {
    console.error(`✗ ${nombre}\n  ${e.message}`);
    process.exitCode = 1;
  }
};

// ctx mínimo: numeración en memoria.
function ctxPrueba(params = {}) {
  const contadores = {};
  return {
    empresa: { id: "E1", ruc: "80012345", dv: 6, razonSocial: "Prueba SA", nombre: "Prueba" },
    sucursal: { id: "S1" },
    params: { politicas: { facturarSena: "alCobrar" }, numeracion: { factura: { establecimiento: "001", punto: "002", digitos: 7, proximo: 1, timbrado: "12345678" }, notaCredito: { establecimiento: "001", punto: "002", digitos: 7, proximo: 1, timbrado: "12345678" } }, sifen: { modo: "ninguno" }, ...params },
    db: { siguienteNumero: async (e, clave, min) => (contadores[clave] = Math.max((contadores[clave] || 0) + 1, min)), obtener: async () => null },
  };
}

await t("IVA 10 %: total/11 redondeado", () => {
  const r = F.calcularIva([{ cantidad: 1, precio: 350000, iva: 10 }]);
  assert.equal(r.iva10, 31818);
  assert.equal(r.gravada10, 318182);
  assert.equal(r.total, 350000);
  const r2 = F.calcularIva([{ cantidad: 2, precio: 55555, iva: 10 }, { cantidad: 1, precio: 1, iva: 10 }]);
  assert.equal(r2.total10, 111111);
  assert.equal(r2.iva10, Math.round(111111 / 11));
});

await t("IVA mixto 10/5/exenta", () => {
  const r = F.calcularIva([{ cantidad: 1, precio: 110000, iva: 10 }, { cantidad: 1, precio: 105000, iva: 5 }, { cantidad: 1, precio: 20000, iva: 0 }]);
  assert.deepEqual([r.iva10, r.iva5, r.exenta, r.total, r.totalIva], [10000, 5000, 20000, 235000, 15000]);
});

await t("garantía nunca se factura", async () => {
  assert.equal(F.cobroFacturable({ concepto: "garantia", monto: 500000 }), false);
  await assert.rejects(F.opFacturaDesdeCobro(ctxPrueba(), { id: "c1", concepto: "garantia", monto: 500000 }), /garantía no se factura/);
});

await t("seña alCobrar: se factura sola", async () => {
  const ctx = ctxPrueba();
  assert.equal(F.cobroFacturable({ concepto: "sena", monto: 100000 }, ctx.params.politicas), true);
  const { ops, factura } = await F.opFacturaDesdeCobro(ctx, { id: "c1", concepto: "sena", monto: 100000 }, { id: "r1", numero: "R-000001", lineas: [{ tipo: "unidad", codigo: "V-1" }] }, { id: "k1", nombre: "Ana", documento: "1234567", tipoDocumento: "ci" });
  assert.equal(factura.numero, "001-002-0000001");
  assert.equal(factura.timbrado, "12345678");
  assert.equal(factura.total, 100000);
  assert.equal(factura.tipoDoc, "ci");
  assert.ok(ops.some((o) => o.ruta.endsWith("/cobros") && o.id === "c1" && o.doc.facturaId === factura.id));
  assert.ok(ops.some((o) => o.ruta.endsWith("/reservas") && o.doc.facturas.includes(factura.id)));
});

await t("seña alRetiro: no se factura sola; va con el saldo", async () => {
  const ctx = ctxPrueba({ politicas: { facturarSena: "alRetiro" } });
  assert.equal(F.cobroFacturable({ concepto: "sena", monto: 100000 }, ctx.params.politicas), false);
  await assert.rejects(F.opFacturaDesdeCobro(ctx, { id: "s1", concepto: "sena", monto: 100000 }), /junto con el saldo/);
  const { factura, ops } = await F.opFacturaDesdeCobro(ctx, { id: "c2", concepto: "saldo", monto: 250000 }, { id: "r1", numero: "R-1" }, null, { senasPendientes: [{ id: "s1", concepto: "sena", monto: 100000 }] });
  assert.equal(factura.total, 350000);
  assert.equal(factura.lineas.length, 2);
  assert.deepEqual(factura.cobroIds.sort(), ["c2", "s1"]);
  assert.equal(ops.filter((o) => o.ruta.endsWith("/cobros")).length, 2);
});

await t("receptor con RUC de facturación", () => {
  const r = F.receptorDeCliente({ nombre: "Ana", rucFactura: "80012345-6", razonSocialFactura: "Ana SRL" });
  assert.deepEqual(r, { tipoDoc: "ruc", ruc: "80012345", dv: 6, razonSocial: "Ana SRL" });
});

await t("NC: límites", async () => {
  const ctx = ctxPrueba();
  const fac = { id: "f1", numero: "001-002-0000001", total: 300000, acreditado: 0, lineas: [{ descripcion: "x", cantidad: 1, precio: 300000, iva: 10 }], totales: F.calcularIva([{ cantidad: 1, precio: 300000, iva: 10 }]), sifen: { estado: "no_aplica" } };
  assert.match(F.validarNC(fac, 0), /mayor a cero/);
  assert.match(F.validarNC(fac, 300001), /supera/);
  assert.match(F.validarNC({ ...fac, anulado: true }, 1000), /anulada/);
  assert.match(F.validarNC({ ...fac, sifen: { estado: "pendiente" } }, 1000), /no está aprobada/);
  const { nota, ops } = await F.opNotaCredito(ctx, fac, "Cancelación", 100000);
  assert.equal(nota.total, 100000);
  assert.equal(nota.totales.iva10, 9091);
  const upd = ops.find((o) => o.ruta.endsWith("/facturas"));
  assert.equal(upd.doc.acreditado, 100000);
  const fac2 = { ...fac, acreditado: 250000 };
  assert.equal(F.disponibleParaNC(fac2), 50000);
  await assert.rejects(F.opNotaCredito(ctx, fac2, "x", 60000), /supera/);
  const total = await F.opNotaCredito(ctx, fac, "Devolución total", 300000);
  assert.equal(total.nota.lineas.length, 1);
  assert.equal(total.nota.lineas[0].precio, 300000);
});

await t("anulación: reglas por estado SIFEN", () => {
  const ahora = new Date("2027-03-10T12:00:00Z");
  assert.equal(F.puedeAnular({ sifen: { estado: "no_aplica" } }, ahora).ok, true);
  assert.equal(F.puedeAnular({ sifen: { estado: "no_aplica" }, acreditado: 1 }, ahora).ok, false);
  assert.equal(F.puedeAnular({ sifen: { estado: "enviando" } }, ahora).ok, false);
  const reciente = F.puedeAnular({ sifen: { estado: "aprobado", aprobadoEn: "2027-03-09T13:00:00Z" } }, ahora);
  assert.equal(reciente.ok, true);
  assert.equal(reciente.cancelarSifen, true);
  assert.equal(F.puedeAnular({ sifen: { estado: "aprobado", aprobadoEn: "2027-03-01T12:00:00Z" } }, ahora).ok, false);
  const ops = F.opsAnularFactura({ empresa: { id: "E" } }, { cobroIds: ["a", "b"], origen: { tipo: "venta", id: "v1" } });
  assert.equal(ops.length, 3);
});

await t("CDC: 44 dígitos y DV válido", () => {
  const cdc = F.calcularCDC({ tipoDE: 1, ruc: "80012345", dv: 6, establecimiento: "001", punto: "002", numero: "0000123", tipoContribuyente: 2, fecha: "2027-03-10", codigoSeguridad: "123456789" });
  assert.equal(cdc.length, 44);
  const d = decodificarCDC(cdc);
  assert.equal(d.valido, true);
  assert.equal(d.numeroComprobante, "001-002-0000123");
  assert.equal(d.fecha, "2027-03-10");
});

await t("estado de respuesta SIFEN", () => {
  assert.equal(F.estadoDeRespuesta({ estado: "Aprobado" }), "aprobado");
  assert.equal(F.estadoDeRespuesta({ estado: "Rechazado", mensaje: "RUC inválido" }), "rechazado");
  assert.equal(F.estadoDeRespuesta({}), "enviando");
  assert.equal(F.estadoDeConsulta({ xml: "<DE/>" }), "aprobado");
  assert.equal(F.estadoDeConsulta({ codigo: "0420" }), "pendiente");
});

await t("libro IVA: NC en negativo, sin anuladas", () => {
  const filas = F.filasLibroIva([{ fecha: "2027-03-01", numero: "1", total: 110000, totales: { gravada10: 100000, iva10: 10000 } }, { fecha: "2027-03-02", numero: "2", total: 5, anulado: true }], [{ fecha: "2027-03-03", numero: "N1", total: 11000, totales: { gravada10: 10000, iva10: 1000 } }]);
  assert.equal(filas.length, 2);
  assert.equal(filas[1].iva10, -1000);
});

await t("ventas: vendible, stock, operaciones", () => {
  const ctx = { empresa: { id: "E" }, params: {} };
  const u = { id: "u1", codigo: "V-1", estado: "disponible", ingresosAcum: 1000 };
  assert.equal(V.motivoNoVendible(u, [], "2027-01-01"), "");
  assert.match(V.motivoNoVendible({ ...u, estado: "alquilada" }), /sólo se venden/);
  assert.match(V.motivoNoVendible(u, [{ unidadId: "u1", desde: "2027-02-01", hasta: "2027-02-05" }], "2027-01-01"), /reserva/);
  const productos = { p1: { id: "p1", nombre: "Cartera", stock: { S1: 2 } } };
  assert.match(V.validarVenta([{ tipo: "producto", id: "p1", cantidad: 3, precio: 1 }], { productos, sucursalId: "S1" }), /stock/);
  const lineas = [{ tipo: "unidad", id: "u1", codigo: "V-1", cantidad: 1, precio: 900000 }, { tipo: "producto", id: "p1", cantidad: 2, precio: 50000 }];
  assert.equal(V.validarVenta(lineas, { productos, sucursalId: "S1" }), "");
  assert.equal(V.totalVenta(lineas), 1000000);
  const venta = { numero: "V-000001", fecha: "2027-01-01", sucursalId: "S1", lineas, total: 1000000 };
  const ops = V.opsVenta(ctx, { id: "vt1", venta, unidades: [u], productos, cliente: { id: "k1", historial: {} } });
  const un = ops.find((o) => o.ruta.endsWith("/unidades"));
  assert.equal(un.doc.estado, "vendida");
  assert.equal(un.doc.ingresosAcum, 901000);
  assert.equal(ops.find((o) => o.ruta.endsWith("/productos")).doc.stock.S1, 0);
  assert.equal(ops.find((o) => o.ruta.endsWith("/clientes")).doc.historial.compras, 1);
  const anular = V.opsAnularVenta(ctx, { ...venta, id: "vt1" }, { unidades: [{ ...u, estado: "vendida", estadoAntesDeVenta: "outlet", ingresosAcum: 901000 }], productos: { p1: { ...productos.p1, stock: { S1: 0 } } }, motivo: "error" });
  assert.equal(anular.find((o) => o.ruta.endsWith("/unidades")).doc.estado, "outlet");
  assert.equal(anular.find((o) => o.ruta.endsWith("/productos")).doc.stock.S1, 2);
  assert.match(V.motivoNoAnulable({ id: "x", facturaId: "f" }), /factura/);
});

await t("tablero del día", () => {
  const hoy = "2027-03-10";
  const r = resumenDelDia({
    reservas: [
      { id: "a", estado: "confirmada", fechas: { retiro: hoy }, saldo: 100 },
      { id: "b", estado: "retirada", fechas: { devolucion: "2027-03-07" } },
      { id: "c", estado: "retirada", fechas: { devolucion: hoy } },
      { id: "d", estado: "cancelada", fechas: { retiro: hoy } },
    ],
    ordenesTaller: [{ estado: "pendiente", fechaLimite: "2027-03-11" }, { estado: "terminada", fechaLimite: "2027-03-01" }],
    garantias: [{ estado: "retenida", monto: 500000 }, { estado: "devuelta", monto: 1 }],
    unidades: [{ estado: "alquilada" }, { estado: "disponible" }, { estado: "vendida" }],
  }, hoy);
  assert.equal(r.retiros.length, 1);
  assert.equal(r.atrasadas[0].diasAtraso, 3);
  assert.equal(r.devoluciones.length, 1);
  assert.equal(r.tallerEnRiesgo.length, 1);
  assert.equal(r.kpis.garantiasMonto, 500000);
  assert.equal(r.kpis.ocupacionAhora, 50);
  assert.equal(r.retirosConSaldo.length, 1);
});

await t("reportes: ocupación y fin de semana", () => {
  const f = { desde: "2027-03-01", hasta: "2027-03-07" }; // 6 y 7 son sáb/dom
  const r = R.ocupacion({ unidades: [{ id: "u1", codigo: "A" }, { id: "u2", codigo: "B" }], bloqueos: [{ unidadId: "u1", desde: "2027-03-05", hasta: "2027-03-08" }] }, f);
  assert.equal(r.filas[0].diasOcupados, 3);
  assert.equal(r.kpis[1].valor, "50 %");
});

await t("reportes: garantías, cobrar, ingresos, ranking", () => {
  const f = { desde: "2027-01-01", hasta: "2027-12-31" };
  const g = R.garantias({ garantias: [{ fecha: "2027-02-01", estado: "devuelta", monto: 1 }, { fecha: "2027-02-01", estado: "parcial", monto: 10, aplicaciones: [{ monto: 4, motivo: "mancha" }] }] }, f);
  assert.equal(g.kpis[0].valor, "50 %");
  const c = R.cuentasPorCobrar({ reservas: [{ numero: "R1", estado: "confirmada", saldo: 100, fechas: { retiro: "2027-01-01" } }], ventas: [{ id: "v", numero: "V1", total: 50, fecha: "2027-06-01" }], cobros: [{ ventaId: "v", monto: 20 }] }, f, "2027-03-15");
  assert.equal(c.kpis[0].valor, 130);
  assert.equal(c.filas.find((x) => x.numero === "R1").antiguedad, "61-90 días");
  const i = R.ingresos({ cobros: [{ fecha: "2027-12-20", concepto: "saldo", monto: 100 }, { fecha: "2027-05-01", concepto: "garantia", monto: 999 }] }, f, [{ nombre: "Fiestas", desde: "12-01", hasta: "01-15" }]);
  assert.equal(i.kpis[0].valor, 100);
  assert.ok(i.filas.some((x) => x.agrupacion === "Temporada" && x.clave === "Fiestas"));
  const k = R.rankingModelos({ reservas: [{ estado: "cerrada", evento: { fecha: "2027-04-01" }, lineas: [{ tipo: "unidad", modeloNombre: "Sirena", precio: 300 }, { tipo: "unidad", modeloNombre: "Sirena", precio: 100 }] }] }, f);
  assert.equal(k.filas[0].alquileres, 2);
  assert.equal(k.filas[0].ticketMedio, 200);
  assert.equal(R.temporadaDe("2027-01-10", [{ nombre: "Fiestas", desde: "12-01", hasta: "01-15" }]), "Fiestas");
});

console.log(`${ok} pruebas OK${process.exitCode ? " (con fallas)" : ""}`);
