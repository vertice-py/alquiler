// Escrituras de reservas (todas en un lote auditado): confirmar/guardar, cancelar, cambiar fecha,
// ajustes y pruebas. Mantiene bloqueos, estado de las unidades, catálogo público y seguimiento.

import { uid, hoyISO } from "../../nucleo/utils.js";
import { siguienteNumero } from "../../nucleo/numeracion.js";
import { opCambiarEstadoUnidad } from "../catalogo/servicio.js";
import { opActualizarHistorial, impedimentosParaReservar, nombreCompleto } from "../clientes/servicio.js";
import { dispararEvento } from "../plataforma/eventos.js";
import {
  calcularBloqueo, disponible, conflictoExclusividad, normalizarEvento, calcularTotales, planPruebas,
  codigoSeguimiento, idSeguimiento, datosSeguimiento, bloqueosPublicos, puedeCambiarFecha, calcularCancelacion,
} from "./servicio.js";

const META = (accion, resumen) => ({ modulo: "reservas", accion, resumen });

/** Todo lo que hace falta para armar o revisar reservas. */
export async function cargarDatos(ctx, { fresco = true } = {}) {
  const leer = (col) => ctx.db.listar(ctx.rutaEmpresa(col), { fresco }).catch(() => []);
  const [reservas, bloqueos, unidades, modelos, productos, kits, clientes] = await Promise.all(
    ["reservas", "bloqueos", "unidades", "modelos", "productos", "kits", "clientes"].map(leer)
  );
  return { reservas, bloqueos, unidades, modelos, productos, kits, clientes };
}

/** Rango bloqueado de una línea de unidad según el tipo de prenda. */
export function rangoLinea(ctx, linea, unidad, fechas) {
  return calcularBloqueo(ctx.params, unidad?.tipo || linea.tipoPrenda || "fiesta", fechas.evento, fechas.retiro, fechas.devolucion);
}

/** Problemas de disponibilidad y exclusividad de las líneas de unidad (no lanza). */
export function revisarLineas(ctx, reserva, datos) {
  const problemas = [];
  const exclusividad = [];
  const modo = ctx.params.politicas?.exclusividadPorEvento || "modelo";
  const clave = normalizarEvento(reserva.evento?.nombre || "", reserva.fechas?.evento);
  for (const l of reserva.lineas || []) {
    if (l.tipo !== "unidad") continue;
    const u = datos.unidades.find((x) => x.id === l.unidadId);
    if (!u) { problemas.push(`${l.codigo}: la unidad ya no existe.`); continue; }
    if (["vendida", "baja", "perdida", "outlet"].includes(u.estado) || u.anulado) problemas.push(`${l.codigo}: está ${u.estado || "anulada"}.`);
    if (!reserva.fechas?.evento) continue;
    const r = rangoLinea(ctx, l, u, reserva.fechas);
    const d = disponible(datos.bloqueos, u.id, r.desde, r.hasta, reserva.id);
    if (!d.libre) {
      const nums = d.choques.map((c) => datos.reservas.find((x) => x.id === c.reservaId)?.numero || "otra reserva");
      problemas.push(`${l.codigo}: ocupada del ${d.choques[0].desde} al ${d.choques[0].hasta} (${nums.join(", ")}).`);
    }
    if (reserva.evento?.nombre) {
      const c = conflictoExclusividad(datos.bloqueos, clave, u.modeloId, u.color, { modo, excluirReservaId: reserva.id });
      if (c.length) exclusividad.push(`${l.descripcion || l.codigo}: ya hay ${c.length} reserva(s) del mismo modelo${modo === "modelo_color" ? " y color" : ""} para este evento.`);
    }
  }
  return { problemas, exclusividad };
}

/** Totales de la reserva desde sus líneas y la cabecera. */
export function totalesDe(ctx, reserva) {
  return calcularTotales(ctx.params, reserva.lineas || [], {
    retiro: reserva.fechas?.retiro,
    devolucion: reserva.fechas?.devolucion,
    extras: reserva.totales?.extras,
    descuento: reserva.totales?.descuento,
    garantia: reserva.garantiaManual,
  });
}

/** Operaciones para actualizar el catálogo público de los modelos indicados (sólo si el modelo ya está publicado). */
async function opsCatalogoPublico(ctx, modeloIds, bloqueos, unidades) {
  const ops = [];
  for (const mid of [...new Set(modeloIds.filter(Boolean))]) {
    const pub = await ctx.db.obtener(ctx.rutaPublica("catalogo"), mid).catch(() => null);
    if (!pub) continue; // el módulo Prendas publica el modelo; reservas sólo actualiza sus bloqueos
    ops.push({ ruta: ctx.rutaPublica("catalogo"), id: mid, doc: bloqueosPublicos(bloqueos, unidades, mid, hoyISO()) });
  }
  return ops;
}

function opSeguimiento(ctx, reserva, clienta) {
  if (!reserva.codigoSeguimiento || !clienta?.documento) return null;
  return { ruta: ctx.rutaPublica("seguimiento"), id: idSeguimiento(reserva.codigoSeguimiento, clienta.documento), doc: datosSeguimiento(reserva) };
}

/**
 * Guarda una reserva. confirmar = true la pasa a "confirmada" (bloquea prendas, agenda pruebas, suma al historial).
 * autorizacion: { exclusividad: bool, impedimentos: bool } cuando quien tiene "reservas.aprobar" aceptó las alertas.
 * Lanza Error con el motivo si no se puede. Devuelve el id.
 */
export async function guardarReserva(ctx, reservaIn, { confirmar = false, autorizacion = {} } = {}) {
  const datos = await cargarDatos(ctx);
  const previa = reservaIn.id ? datos.reservas.find((r) => r.id === reservaIn.id) : null;
  const reserva = { ...reservaIn, id: reservaIn.id || uid() };
  const clienta = datos.clientes.find((c) => c.id === reserva.clienteId);
  if (!clienta) throw new Error("Elegí la clienta.");
  if (!(reserva.lineas || []).length) throw new Error("Agregá al menos una prenda o producto.");
  if (!reserva.fechas?.evento) throw new Error("Falta la fecha del evento.");

  const yaConfirmada = previa && previa.estado !== "presupuesto";
  const bloquea = confirmar || yaConfirmada;
  const estado = confirmar && (!previa || previa.estado === "presupuesto") ? "confirmada" : previa?.estado || "presupuesto";
  if (previa && ["retirada", "devuelta", "cerrada", "cancelada"].includes(previa.estado)) throw new Error(`La reserva está ${previa.estado}: ya no se puede modificar.`);

  if (bloquea) {
    const imp = impedimentosParaReservar(clienta, ctx.params.politicas);
    const ciFalta = imp.find((x) => x.includes("cédula"));
    if (ciFalta) throw new Error(`${ciFalta} Cargala en la ficha de la clienta antes de confirmar.`);
    if (imp.length && !(autorizacion.impedimentos && ctx.puede("reservas.aprobar"))) throw new Error(`No se puede confirmar sin autorización: ${imp.join(" ")}`);
    const { problemas, exclusividad } = revisarLineas(ctx, reserva, datos);
    if (problemas.length) throw new Error(`Hay prendas no disponibles:\n- ${problemas.join("\n- ")}`);
    if (exclusividad.length && !(autorizacion.exclusividad && ctx.puede("reservas.aprobar"))) throw new Error(`Exclusividad por evento:\n- ${exclusividad.join("\n- ")}\nSólo quien tiene el permiso Autorizar puede confirmarla igual.`);
    if (exclusividad.length) reserva.exclusividadAutorizadaPor = ctx.usuario.email;
    if (imp.length) reserva.impedimentosAutorizadosPor = ctx.usuario.email;
  }

  const totales = totalesDe(ctx, reserva);
  reserva.totales = { ...reserva.totales, ...totales };
  reserva.pagado = Number(previa?.pagado ?? reserva.pagado ?? 0);
  reserva.saldo = Math.max(0, totales.total - reserva.pagado);
  reserva.estado = estado;
  reserva.clienteNombre = nombreCompleto(clienta);
  reserva.clienteCi = clienta.documento || "";
  reserva.telefono = clienta.telefono || "";
  reserva.sucursalId = reserva.sucursalId || ctx.sucursal?.id || "";
  if (reserva.tipo === "confeccion" && !(reserva.pruebas || []).length) reserva.pruebas = planPruebas(reserva.fechas.evento, hoyISO());
  if (!reserva.numero) reserva.numero = (await siguienteNumero(ctx, "reserva")).numero;
  if (bloquea && !reserva.codigoSeguimiento) reserva.codigoSeguimiento = codigoSeguimiento();

  const ops = [{ ruta: ctx.rutaEmpresa("reservas"), id: reserva.id, doc: reserva }];
  const bloqueosFinales = datos.bloqueos.filter((b) => b.reservaId !== reserva.id);
  const modelosAfectados = [];
  const clave = normalizarEvento(reserva.evento?.nombre || "", reserva.fechas.evento);
  const previos = datos.bloqueos.filter((b) => b.reservaId === reserva.id && b.activo !== false);

  if (bloquea) {
    for (const l of reserva.lineas.filter((x) => x.tipo === "unidad")) {
      const u = datos.unidades.find((x) => x.id === l.unidadId);
      const r = rangoLinea(ctx, l, u, reserva.fechas);
      const existente = previos.find((b) => b.unidadId === u.id);
      const doc = { unidadId: u.id, modeloId: u.modeloId || "", reservaId: reserva.id, numeroReserva: reserva.numero, desde: r.desde, hasta: r.hasta, eventoClave: clave, color: u.color || "", talle: u.talle || "", activo: true };
      const idB = existente?.id || uid();
      ops.push({ ruta: ctx.rutaEmpresa("bloqueos"), id: idB, doc });
      bloqueosFinales.push({ ...doc, id: idB });
      modelosAfectados.push(u.modeloId);
      if ((u.estado || "disponible") === "disponible") ops.push(...opCambiarEstadoUnidad(ctx, u, "reservada", `Reserva ${reserva.numero}`, { tipo: "reserva", id: reserva.id, numero: reserva.numero }));
    }
    // Prendas que se sacaron de la reserva: se libera el bloqueo y, si no tiene otro, vuelve a disponible.
    for (const b of previos.filter((p) => !reserva.lineas.some((l) => l.unidadId === p.unidadId))) {
      ops.push({ ruta: ctx.rutaEmpresa("bloqueos"), id: b.id, doc: { activo: false } });
      modelosAfectados.push(b.modeloId);
      const u = datos.unidades.find((x) => x.id === b.unidadId);
      const otros = bloqueosFinales.some((x) => x.unidadId === b.unidadId && x.activo !== false);
      if (u && u.estado === "reservada" && !otros) ops.push(...opCambiarEstadoUnidad(ctx, u, "disponible", `Se quitó de ${reserva.numero}`, { tipo: "reserva", id: reserva.id }));
    }
  }

  // Reserva nacida de un pedido web: el pedido queda atendido en el MISMO lote (si la reserva falla, sigue pendiente).
  if (!previa && reserva.solicitudId) ops.push({ ruta: ctx.rutaPublica("solicitudes"), id: reserva.solicitudId, doc: { estado: "atendida", resultado: "reserva", reservaId: reserva.id, reservaNumero: reserva.numero, atendidaPor: ctx.usuario.email, atendidaEn: new Date().toISOString() } });

  const primeraConfirmacion = bloquea && (!previa || previa.estado === "presupuesto");
  if (primeraConfirmacion) {
    ops.push(opActualizarHistorial(ctx, clienta, { alquileres: 1, montoTotal: totales.total }));
    const citas = [];
    if (reserva.fechas.prueba) citas.push({ fecha: reserva.fechas.prueba, hora: reserva.horaPrueba || "", nombre: "Prueba" });
    for (const p of reserva.pruebas || []) if (p.fecha && p.fecha !== reserva.fechas.prueba) citas.push({ fecha: p.fecha, hora: "", nombre: p.nombre });
    for (const c of citas) {
      ops.push({
        ruta: ctx.rutaEmpresa("citas"), id: null,
        doc: { fecha: c.fecha, hora: c.hora, duracionMin: Number(ctx.params.general?.duracionCitaMin) || 45, tipo: "prueba", motivo: c.nombre, clienteId: clienta.id, clienteNombre: reserva.clienteNombre, telefono: reserva.telefono, reservaId: reserva.id, numeroReserva: reserva.numero, probador: "", sucursalId: reserva.sucursalId, estado: c.hora ? "confirmada" : "pendiente", origen: "tienda" },
      });
    }
  }
  if (bloquea) {
    ops.push(...(await opsCatalogoPublico(ctx, modelosAfectados, bloqueosFinales, datos.unidades)));
    const seg = opSeguimiento(ctx, reserva, clienta);
    if (seg) {
      ops.push(seg);
      reserva.seguimientoId = seg.id; // Entregas y caja actualizan el seguimiento público con este id.
    }
  }
  await ctx.db.escribir(ops, META(primeraConfirmacion ? "confirmación de reserva" : previa ? "modificación de reserva" : "presupuesto de reserva", `${reserva.numero} · ${reserva.clienteNombre} · ${reserva.evento?.nombre || reserva.fechas.evento}`));
  if (primeraConfirmacion) dispararEvento(ctx, "reserva.confirmada", { id: reserva.id, numero: reserva.numero, clienteNombre: reserva.clienteNombre, evento: reserva.evento?.nombre || "", fechaEvento: reserva.fechas?.evento || "", retiro: reserva.fechas?.retiro || "", devolucion: reserva.fechas?.devolucion || "", total: reserva.totales?.total ?? null, sena: reserva.totales?.sena ?? null, entrega: reserva.entrega?.modo || "tienda" });
  return reserva.id;
}

/** Cancela la reserva: libera prendas y bloqueos, registra lo que se devuelve según la política. */
export async function cancelarReserva(ctx, reservaId, motivo) {
  const datos = await cargarDatos(ctx);
  const r = datos.reservas.find((x) => x.id === reservaId);
  if (!r) throw new Error("No se encontró la reserva.");
  if (!["presupuesto", "confirmada", "en_ajuste", "lista"].includes(r.estado)) throw new Error("Sólo se cancela antes del retiro.");
  const calc = calcularCancelacion(r, ctx.params.politicas, hoyISO());
  const ops = [{ ruta: ctx.rutaEmpresa("reservas"), id: r.id, doc: { estado: "cancelada", cancelacion: { fecha: hoyISO(), motivo, por: ctx.usuario.email, diasAntes: calc.diasAntes, devolver: calc.devolver, retener: calc.retener } } }];
  const propios = datos.bloqueos.filter((b) => b.reservaId === r.id && b.activo !== false);
  const restantes = datos.bloqueos.filter((b) => b.reservaId !== r.id);
  for (const b of propios) {
    ops.push({ ruta: ctx.rutaEmpresa("bloqueos"), id: b.id, doc: { activo: false } });
    const u = datos.unidades.find((x) => x.id === b.unidadId);
    const otros = restantes.some((x) => x.unidadId === b.unidadId && x.activo !== false && !x.anulado);
    if (u && ["reservada", "en_ajuste", "lista_retiro"].includes(u.estado) && !otros) ops.push(...opCambiarEstadoUnidad(ctx, u, "disponible", `Cancelación ${r.numero}`, { tipo: "reserva", id: r.id, numero: r.numero }));
  }
  const clienta = datos.clientes.find((c) => c.id === r.clienteId);
  if (clienta && r.estado !== "presupuesto") ops.push(opActualizarHistorial(ctx, clienta, { cancelaciones: 1 }));
  const citas = await ctx.db.listar(ctx.rutaEmpresa("citas"), { donde: [["reservaId", "==", r.id]], fresco: true }).catch(() => []);
  for (const c of citas.filter((c) => ["pendiente", "confirmada"].includes(c.estado))) ops.push({ ruta: ctx.rutaEmpresa("citas"), id: c.id, doc: { estado: "cancelada" } });
  ops.push(...(await opsCatalogoPublico(ctx, propios.map((b) => b.modeloId), restantes, datos.unidades)));
  const seg = opSeguimiento(ctx, { ...r, estado: "cancelada" }, clienta);
  if (seg) ops.push(seg);
  await ctx.db.escribir(ops, META("cancelación de reserva", `${r.numero} · ${motivo} · devolver ${calc.devolver}`));
  return calc;
}

/** Cambia las fechas: vuelve a verificar disponibilidad con los colchones y mueve los bloqueos. */
export async function cambiarFecha(ctx, reservaId, { fechaEvento, fechaRetiro, fechaDevolucion, motivo }) {
  const datos = await cargarDatos(ctx);
  const r = datos.reservas.find((x) => x.id === reservaId);
  if (!r) throw new Error("No se encontró la reserva.");
  const no = puedeCambiarFecha(r, ctx.params.politicas, hoyISO());
  if (no && !ctx.puede("reservas.aprobar")) throw new Error(no);
  const nueva = { ...r, fechas: { ...r.fechas, evento: fechaEvento, retiro: fechaRetiro, devolucion: fechaDevolucion } };
  const { problemas } = revisarLineas(ctx, nueva, datos);
  if (problemas.length) throw new Error(`Con las fechas nuevas hay prendas ocupadas:\n- ${problemas.join("\n- ")}`);
  const cargo = Number(ctx.params.politicas?.cambioFecha?.cargo) || 0;
  const totalesIn = { ...r.totales, extras: (Number(r.totales?.extras) || 0) + cargo };
  const tot = calcularTotales(ctx.params, r.lineas || [], { retiro: fechaRetiro, devolucion: fechaDevolucion, extras: totalesIn.extras, descuento: r.totales?.descuento, garantia: r.garantiaManual });
  const doc = {
    fechas: nueva.fechas,
    cambiosFecha: Number(r.cambiosFecha || 0) + 1,
    historialFechas: [...(r.historialFechas || []), { de: r.fechas, a: nueva.fechas, motivo, por: ctx.usuario.email, fecha: hoyISO(), cargo, excepcion: no || "" }],
    totales: { ...r.totales, ...tot },
    saldo: Math.max(0, tot.total - (Number(r.pagado) || 0)),
  };
  const ops = [{ ruta: ctx.rutaEmpresa("reservas"), id: r.id, doc }];
  const clave = normalizarEvento(r.evento?.nombre || "", fechaEvento);
  const bloqueosFinales = datos.bloqueos.filter((b) => b.reservaId !== r.id);
  for (const b of datos.bloqueos.filter((x) => x.reservaId === r.id && x.activo !== false)) {
    const u = datos.unidades.find((x) => x.id === b.unidadId);
    const rg = calcularBloqueo(ctx.params, u?.tipo || "fiesta", fechaEvento, fechaRetiro, fechaDevolucion);
    ops.push({ ruta: ctx.rutaEmpresa("bloqueos"), id: b.id, doc: { desde: rg.desde, hasta: rg.hasta, eventoClave: clave } });
    bloqueosFinales.push({ ...b, desde: rg.desde, hasta: rg.hasta });
  }
  ops.push(...(await opsCatalogoPublico(ctx, bloqueosFinales.filter((b) => b.reservaId === r.id).map((b) => b.modeloId), bloqueosFinales, datos.unidades)));
  const clienta = datos.clientes.find((c) => c.id === r.clienteId);
  const seg = opSeguimiento(ctx, { ...r, ...doc }, clienta);
  if (seg) ops.push(seg);
  await ctx.db.escribir(ops, META("cambio de fecha", `${r.numero} · ${r.fechas?.evento} → ${fechaEvento} · ${motivo}`));
}

/** Agrega un ajuste a una línea. Si no es reversible y la política lo exige, queda pendiente de autorización. */
export async function agregarAjuste(ctx, reserva, { linea, descripcion, reversible, medida, notas }) {
  const lineas = (reserva.lineas || []).map((l) => ({ ...l, ajustes: [...(l.ajustes || [])] }));
  const i = Number(linea);
  if (!lineas[i]) throw new Error("Elegí la prenda.");
  const exige = ctx.params.politicas?.ajusteNoReversibleRequiereAprobacion !== false;
  const aj = { descripcion, reversible: Boolean(reversible), medida: medida || "", notas: notas || "", fecha: hoyISO(), por: ctx.usuario.email };
  if (!aj.reversible && exige && ctx.puede("reservas.aprobar")) aj.aprobadoPor = ctx.usuario.email;
  if (aj.reversible) aj.aprobadoPor = "";
  lineas[i].ajustes.push(aj);
  await ctx.db.guardar(ctx.rutaEmpresa("reservas"), { lineas }, reserva.id, META(aj.reversible ? "ajuste reversible" : "ajuste NO reversible", `${reserva.numero} · ${lineas[i].codigo} · ${descripcion}`));
  return aj;
}

/** Autoriza un ajuste no reversible (permiso Autorizar). */
export async function autorizarAjuste(ctx, reserva, iLinea, iAjuste) {
  if (!ctx.puede("reservas.aprobar")) throw new Error("Necesitás el permiso Autorizar en Reservas.");
  const lineas = (reserva.lineas || []).map((l) => ({ ...l, ajustes: [...(l.ajustes || [])] }));
  const a = lineas[iLinea]?.ajustes?.[iAjuste];
  if (!a) throw new Error("No se encontró el ajuste.");
  lineas[iLinea].ajustes[iAjuste] = { ...a, aprobadoPor: ctx.usuario.email, aprobadoEn: hoyISO() };
  await ctx.db.guardar(ctx.rutaEmpresa("reservas"), { lineas }, reserva.id, META("autorización de ajuste no reversible", `${reserva.numero} · ${lineas[iLinea].codigo} · ${a.descripcion}`));
}

/** Marca una prueba del plan como hecha / no hecha o cambia su fecha. */
export async function actualizarPruebas(ctx, reserva, pruebas) {
  const clienta = await ctx.db.obtener(ctx.rutaEmpresa("clientes"), reserva.clienteId).catch(() => null);
  const ops = [{ ruta: ctx.rutaEmpresa("reservas"), id: reserva.id, doc: { pruebas } }];
  const seg = opSeguimiento(ctx, { ...reserva, pruebas }, clienta);
  if (seg) ops.push(seg);
  await ctx.db.escribir(ops, META("plan de pruebas", `${reserva.numero} · ${pruebas.filter((p) => p.hecha).length}/${pruebas.length} hechas`));
}
