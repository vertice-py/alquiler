// Escrituras de caja (todas auditadas y en un solo lote): apertura y cierre, cobros, garantías y egresos.

import { ESTADOS_RESERVA } from "../reservas/servicio.js";
import { aplicarCobroAReserva, validarCobro, debeFacturar, aplicarGarantia, devolverGarantia, disponibleGarantia, cierreCaja } from "./servicio.js";
import { siguienteNumero } from "../../nucleo/numeracion.js";
import { hoyISO, uid, fmtGs } from "../../nucleo/utils.js";
import { dispararEvento } from "../plataforma/eventos.js";

const R = (ctx, col) => ctx.rutaEmpresa(col);
// Estado visible en "Mi reserva" del catálogo web (sin datos personales).
const opSeguimiento = (ctx, reserva, estado) => (reserva?.seguimientoId ? [{ ruta: ctx.rutaPublica("seguimiento"), id: reserva.seguimientoId, doc: { estado, estadoNombre: ESTADOS_RESERVA[estado]?.nombre || "", actualizado: hoyISO() } }] : []);
export const idCaja = (ctx, fecha = hoyISO()) => `${ctx.sucursal?.id || "principal"}_${fecha}`;

export async function cajaDeHoy(ctx, fecha = hoyISO()) {
  const c = await ctx.db.obtener(R(ctx, "cajas"), idCaja(ctx, fecha)).catch(() => null);
  return c ? { ...c, id: idCaja(ctx, fecha) } : null;
}

export async function movimientosDeCaja(ctx, cajaId) {
  return ctx.db.listar(R(ctx, "movimientosCaja"), { donde: [["cajaId", "==", cajaId]], fresco: true }).catch(() => []);
}

export async function abrirCaja(ctx, { saldoInicial, observaciones }) {
  const id = idCaja(ctx);
  const previa = await cajaDeHoy(ctx);
  if (previa?.estado === "abierta") throw new Error("La caja de hoy ya está abierta.");
  if (previa?.estado === "cerrada") throw new Error("La caja de hoy ya se cerró. Si hay que corregir, pedí a la encargada que la reabra.");
  await ctx.db.escribir([{ ruta: R(ctx, "cajas"), id, doc: { sucursalId: ctx.sucursal?.id || "principal", sucursalNombre: ctx.sucursal?.nombre || "", fecha: hoyISO(), saldoInicial: Number(saldoInicial) || 0, estado: "abierta", abiertaPor: ctx.usuario.email, abiertaEn: new Date().toISOString(), observaciones: observaciones || "" } }],
    { modulo: "caja", accion: "apertura de caja", resumen: `${id} · inicial ${fmtGs(saldoInicial || 0)}` });
}

export async function cerrarCaja(ctx, caja, contado, observaciones = "") {
  const movs = await movimientosDeCaja(ctx, caja.id);
  const c = cierreCaja(caja, movs, contado);
  await ctx.db.escribir([{ ruta: R(ctx, "cajas"), id: caja.id, doc: { estado: "cerrada", cerradaPor: ctx.usuario.email, cerradaEn: new Date().toISOString(), contado, detalle: c.detalle, ingresos: c.ingresos, egresos: c.egresos, efectivoEsperado: c.efectivoEsperado, diferencia: c.diferencia, observacionesCierre: observaciones } }],
    { modulo: "caja", accion: "cierre de caja", resumen: `${caja.id} · diferencia ${fmtGs(c.diferencia)}` });
  return c;
}

export async function reabrirCaja(ctx, caja, motivo) {
  await ctx.db.escribir([{ ruta: R(ctx, "cajas"), id: caja.id, doc: { estado: "abierta", reabiertaPor: ctx.usuario.email, reabiertaEn: new Date().toISOString(), motivoReapertura: motivo } }],
    { modulo: "caja", accion: "reapertura de caja", resumen: `${caja.id} · ${motivo}` });
}

/**
 * Factura del cobro con Facturación (opFacturaDesdeCobro). No bloquea el cobro: si no se puede facturar
 * (falta timbrado, vencido…), el cobro queda con facturaPendiente: true y se factura después desde Facturación.
 * Con la política de seña "alRetiro", la factura del saldo incluye las señas que quedaron sin facturar.
 * Devuelve { ops, facturaId, facturaNumero, pendiente, aviso }.
 */
async function opsFactura(ctx, cobro, reserva) {
  try {
    const { opFacturaDesdeCobro } = await import("../facturacion/servicio.js");
    const cliente = reserva?.clienteId ? await ctx.db.obtener(R(ctx, "clientes"), reserva.clienteId).catch(() => null) : null;
    let senasPendientes = [];
    if (reserva?.id && (ctx.params.politicas?.facturarSena || "alCobrar") === "alRetiro") {
      senasPendientes = (await ctx.db.listar(R(ctx, "cobros"), { donde: [["reservaId", "==", reserva.id]], fresco: true }))
        .filter((c) => c.concepto === "sena" && !c.facturaId && !c.anulado && c.estado !== "anulado");
    }
    const { ops, factura } = await opFacturaDesdeCobro(ctx, cobro, reserva, cliente, { senasPendientes });
    // El cobro nuevo ya lleva facturaId en su alta: no se escribe dos veces en el mismo lote.
    return { ops: ops.filter((o) => !(String(o.ruta).endsWith("/cobros") && o.id === cobro.id)), facturaId: factura.id, facturaNumero: factura.numero, pendiente: false, aviso: "" };
  } catch (e) {
    return { ops: [], pendiente: true, aviso: `No se pudo facturar: ${String(e.message || e).replace(/\.+$/, "")}. Quedó pendiente de factura.` };
  }
}

/**
 * Cobro de una reserva. medio "garantia" = aplicación de garantía (no mueve caja).
 * Devuelve { cobro, aviso }.
 */
export async function registrarCobro(ctx, datos, reserva, { garantia = null } = {}) {
  const caja = await cajaDeHoy(ctx);
  const cajaAbierta = caja?.estado === "abierta";
  const err = validarCobro(datos, reserva, { cajaAbierta });
  if (err) throw new Error(err);
  const monto = Math.round(Number(datos.monto));
  const { numero } = await siguienteNumero(ctx, "recibo");
  const id = uid();
  const cobro = {
    numero, reservaId: reserva?.id || "", reservaNumero: reserva?.numero || "", ventaId: datos.ventaId || "", clienteId: reserva?.clienteId || datos.clienteId || "", clienteNombre: reserva?.clienteNombre || datos.clienteNombre || "",
    concepto: datos.concepto, monto, medio: datos.medio, referencia: datos.referencia || "", observaciones: datos.observaciones || "",
    cajaId: datos.medio === "garantia" ? "" : caja.id, sucursalId: ctx.sucursal?.id || "", fecha: new Date().toISOString(), estado: "emitido",
    garantiaId: garantia?.id || "", facturaId: "", facturaPendiente: false,
  };
  const ops = [];
  let aviso = "";
  if (datos.ventaId) {
    // Lo cobrado de una venta no se factura por separado: la venta se factura entera desde Ventas / Facturación.
    cobro.facturaPendiente = false;
  } else if (debeFacturar(datos.concepto, ctx.params.politicas)) {
    const f = await opsFactura(ctx, { ...cobro, id }, reserva);
    cobro.facturaId = f.facturaId || "";
    cobro.facturaNumero = f.facturaNumero || "";
    cobro.facturaPendiente = f.pendiente;
    aviso = f.aviso;
    ops.push(...f.ops);
  } else if (datos.concepto === "sena") {
    cobro.facturaPendiente = false;
    cobro.facturarAlRetiro = true;
  }
  ops.unshift({ ruta: R(ctx, "cobros"), id, doc: cobro });
  if (reserva) {
    const { pagado, saldo } = aplicarCobroAReserva(reserva, monto);
    const cambios = { pagado, saldo };
    if (datos.concepto === "sena") cambios.senaPagada = (Number(reserva.senaPagada) || 0) + monto;
    // Ya devuelta, sin deuda y sin garantía pendiente: queda cerrada (con garantía, se cierra al devolverla).
    if (reserva.estado === "devuelta" && saldo === 0 && !reserva.garantiaId) cambios.estado = "cerrada";
    ops.push({ ruta: R(ctx, "reservas"), id: reserva.id, doc: cambios });
    if (cambios.estado) ops.push(...opSeguimiento(ctx, reserva, cambios.estado));
  }
  if (datos.medio !== "garantia") ops.push({ ruta: R(ctx, "movimientosCaja"), id: null, doc: { cajaId: caja.id, tipo: "ingreso", concepto: `${numero} · ${datos.concepto}`, monto, medio: datos.medio, ref: { tipo: "cobro", id, numero } } });
  return { ops, cobro: { ...cobro, id }, aviso };
}

export async function cobrar(ctx, datos, reserva) {
  const { ops, cobro, aviso } = await registrarCobro(ctx, datos, reserva);
  await ctx.db.escribir(ops, { modulo: "caja", accion: "cobro", resumen: `${cobro.numero} · ${reserva?.numero || ""} · ${datos.concepto} ${fmtGs(cobro.monto)}` });
  dispararEvento(ctx, "cobro.registrado", { numero: cobro.numero, reserva: reserva?.numero || "", concepto: datos.concepto, monto: cobro.monto, medio: cobro.medio || datos.medio || "", clienteNombre: reserva?.clienteNombre || "" });
  const fac = ops.find((o) => /\/facturas$/.test(o.ruta) && o.doc?.numero);
  if (fac) dispararEvento(ctx, "factura.emitida", { numero: fac.doc.numero, fecha: fac.doc.fecha || "", razonSocial: fac.doc.razonSocial || "", total: fac.doc.totales?.total ?? fac.doc.total ?? null, iva10: fac.doc.totales?.iva10 ?? null, origen: "caja" });
  return { cobro, aviso };
}

/** Anula un cobro: devuelve el saldo a la reserva y anula su movimiento de caja (la factura se anula con NC en Facturación). */
export async function anularCobro(ctx, cobro, motivo) {
  const ops = [{ ruta: R(ctx, "cobros"), id: cobro.id, doc: { anulado: true, estado: "anulado", motivoAnulacion: motivo, anuladoPor: ctx.usuario.email, anuladoEn: new Date().toISOString() } }];
  if (cobro.reservaId) {
    const r = await ctx.db.obtener(R(ctx, "reservas"), cobro.reservaId);
    if (r) ops.push({ ruta: R(ctx, "reservas"), id: cobro.reservaId, doc: { pagado: Math.max(0, (Number(r.pagado) || 0) - cobro.monto), saldo: (Number(r.saldo) || 0) + cobro.monto, ...(r.estado === "cerrada" ? { estado: "devuelta" } : {}), ...(cobro.concepto === "sena" ? { senaPagada: Math.max(0, (Number(r.senaPagada) || 0) - cobro.monto) } : {}) } });
  }
  if (cobro.cajaId) {
    const movs = await movimientosDeCaja(ctx, cobro.cajaId);
    const m = movs.find((x) => x.ref?.id === cobro.id && !x.anulado);
    if (m) ops.push({ ruta: R(ctx, "movimientosCaja"), id: m.id, doc: { anulado: true, motivoAnulacion: motivo, anuladoPor: ctx.usuario.email, anuladoEn: new Date().toISOString() } });
  }
  if (cobro.garantiaId) {
    const g = await ctx.db.obtener(R(ctx, "garantias"), cobro.garantiaId);
    if (g) {
      const aplicaciones = (g.aplicaciones || []).filter((a) => a.cobroId !== cobro.id);
      ops.push({ ruta: R(ctx, "garantias"), id: cobro.garantiaId, doc: { aplicaciones, estado: "retenida" } });
    }
  }
  await ctx.db.escribir(ops, { modulo: "caja", accion: "anulación de cobro", resumen: `${cobro.numero} · ${motivo}` });
}

export async function recibirGarantia(ctx, datos, reserva) {
  const caja = await cajaDeHoy(ctx);
  if (caja?.estado !== "abierta") throw new Error("No hay caja abierta hoy en esta sucursal. Abrí la caja primero.");
  const existentes = (await ctx.db.listar(R(ctx, "garantias"), { donde: [["reservaId", "==", reserva.id]], fresco: true })).filter((g) => !g.anulado && g.estado === "retenida");
  if (existentes.length) throw new Error(`La reserva ya tiene la garantía ${existentes[0].numero} vigente.`);
  const monto = Math.round(Number(datos.monto) || 0);
  if (monto <= 0) throw new Error("El monto tiene que ser mayor que cero.");
  const { numero } = await siguienteNumero(ctx, "garantia");
  const id = uid();
  const g = { numero, reservaId: reserva.id, reservaNumero: reserva.numero || "", clienteId: reserva.clienteId || "", clienteNombre: reserva.clienteNombre || "", clienteCi: reserva.clienteCi || "", monto, medio: datos.medio, referencia: datos.referencia || "", observaciones: datos.observaciones || "", estado: "retenida", aplicaciones: [], devueltoMonto: 0, cargosPendientes: 0, cajaId: caja.id, fecha: new Date().toISOString(), sucursalId: ctx.sucursal?.id || "" };
  await ctx.db.escribir([
    { ruta: R(ctx, "garantias"), id, doc: g },
    { ruta: R(ctx, "movimientosCaja"), id: null, doc: { cajaId: caja.id, tipo: "ingreso", concepto: `Garantía ${numero} (pasivo, no es venta)`, monto, medio: datos.medio, pasivo: true, ref: { tipo: "garantia", id, numero } } },
    { ruta: R(ctx, "reservas"), id: reserva.id, doc: { garantiaId: id, garantiaNumero: numero } },
  ], { modulo: "caja", accion: "garantía recibida", resumen: `${numero} · ${reserva.numero || ""} · ${fmtGs(monto)}` });
  return { ...g, id };
}

/** Aplica parte de la garantía a los cargos: cobro con medio "garantia" (se factura) y baja de saldo. */
export async function aplicarGarantiaACargos(ctx, garantia, { monto, motivo }) {
  const reserva = await ctx.db.obtener(R(ctx, "reservas"), garantia.reservaId);
  if (!reserva) throw new Error("No se encontró la reserva de la garantía.");
  const r = { ...reserva, id: garantia.reservaId };
  const nueva = aplicarGarantia(garantia, monto, motivo, garantia.entregaDevolucion || "", hoyISO());
  const concepto = Number(r.cargos?.danos) > 0 ? "dano" : Number(r.cargos?.multaAtraso) > 0 ? "multa" : "saldo";
  const { ops, cobro, aviso } = await registrarCobro(ctx, { monto, concepto, medio: "garantia", referencia: garantia.numero, observaciones: motivo }, r, { garantia });
  nueva.aplicaciones[nueva.aplicaciones.length - 1].cobroId = cobro.id;
  ops.push({ ruta: R(ctx, "garantias"), id: garantia.id, doc: { aplicaciones: nueva.aplicaciones, estado: nueva.estado, cargosPendientes: Math.max(0, (Number(garantia.cargosPendientes) || 0) - Number(monto)) } });
  await ctx.db.escribir(ops, { modulo: "caja", accion: "aplicación de garantía", resumen: `${garantia.numero} · ${fmtGs(monto)} · ${motivo}` });
  return { cobro, aviso };
}

export async function devolverGarantiaACliente(ctx, garantia, { monto, medio, referencia }) {
  const m = Math.round(Number(monto) || 0);
  const nueva = devolverGarantia(garantia, m);
  const ops = [{ ruta: R(ctx, "garantias"), id: garantia.id, doc: { devueltoMonto: nueva.devueltoMonto, estado: nueva.estado, devoluciones: [...(garantia.devoluciones || []), { monto: m, medio, referencia: referencia || "", fecha: new Date().toISOString(), por: ctx.usuario.email }] } }];
  if (m > 0) {
    const caja = await cajaDeHoy(ctx);
    if (caja?.estado !== "abierta") throw new Error("No hay caja abierta hoy en esta sucursal. Abrí la caja primero.");
    ops.push({ ruta: R(ctx, "movimientosCaja"), id: null, doc: { cajaId: caja.id, tipo: "egreso", concepto: `Devolución garantía ${garantia.numero}`, monto: m, medio, pasivo: true, ref: { tipo: "garantia", id: garantia.id, numero: garantia.numero } } });
  }
  // Si la reserva ya volvió y no debe nada, queda cerrada.
  const reserva = await ctx.db.obtener(R(ctx, "reservas"), garantia.reservaId).catch(() => null);
  if (reserva && reserva.estado === "devuelta" && !(Number(reserva.saldo) > 0) && disponibleGarantia(nueva) === 0) {
    ops.push({ ruta: R(ctx, "reservas"), id: garantia.reservaId, doc: { estado: "cerrada", cerradaEn: new Date().toISOString() } });
    ops.push(...opSeguimiento(ctx, reserva, "cerrada"));
  }
  await ctx.db.escribir(ops, { modulo: "caja", accion: "devolución de garantía", resumen: `${garantia.numero} · ${fmtGs(m)}` });
  return nueva;
}

export async function registrarEgreso(ctx, datos) {
  const caja = await cajaDeHoy(ctx);
  if (caja?.estado !== "abierta") throw new Error("No hay caja abierta hoy en esta sucursal.");
  const monto = Math.round(Number(datos.monto) || 0);
  if (monto <= 0) throw new Error("El monto tiene que ser mayor que cero.");
  await ctx.db.escribir([{ ruta: R(ctx, "movimientosCaja"), id: null, doc: { cajaId: caja.id, tipo: "egreso", concepto: datos.concepto, monto, medio: datos.medio, comprobante: datos.comprobante || "", ref: { tipo: "egreso" } } }],
    { modulo: "caja", accion: "egreso de caja", resumen: `${datos.concepto} · ${fmtGs(monto)}` });
}
