// Check-in: devolución de las prendas, daños, atraso y multa; abre las órdenes de taller y muestra la
// cascada de conflictos (reservas futuras afectadas y reemplazos sugeridos).

import { ESTADOS_RESERVA } from "../reservas/servicio.js";
import { FORM_DEVOLUCION } from "./formulario.js";
import { checklist, resumenItems } from "./checklist.js";
import { itemsDeReserva, diasAtraso, totalesDevolucion, ordenesDespuesDeDevolucion, reservasAfectadas, pinValido } from "./servicio.js";
import { leerReserva, leerUnidades, leerCliente, garantiaDeReserva, opsCambioEstado, opsStock, bloqueosDeUnidad, valorReposicion, sugerirReemplazos, ruta } from "./datos.js";
import { fechaLimite } from "../taller/servicio.js";
import { opActualizarHistorial } from "../clientes/servicio.js";
import { renderFormulario } from "../../nucleo/formulario.js";
import { abrirModal, icon, toast, insignia, cargando } from "../../nucleo/ui.js";
import { esc, fmtGs, fmtFecha, hoyISO } from "../../nucleo/utils.js";
import { siguienteNumero } from "../../nucleo/numeracion.js";
import { enlaceWhatsApp } from "../../nucleo/whatsapp.js";
import { dispararEvento } from "../plataforma/eventos.js";

const ahoraLocal = () => {
  const d = new Date();
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 16);
};

export async function abrirDevolucion(ctx, reservaId, alTerminar) {
  const reserva = await leerReserva(ctx, reservaId);
  if (!reserva) return toast("No se encontró la reserva.", "error");
  if (reserva.estado !== "retirada") return toast(`La reserva está "${reserva.estado}": sólo se reciben reservas retiradas.`, "error", 6000);
  // Lo que salió: la entrega de salida si existe, si no las líneas de la reserva.
  const salidas = await ctx.db.listar(ruta(ctx, "entregas"), { donde: [["reservaId", "==", reserva.id]], fresco: true }).catch(() => []);
  const salida = salidas.filter((e) => e.tipo === "salida" && !e.anulado).sort((a, b) => String(b.fecha).localeCompare(String(a.fecha)))[0];
  const items = (salida?.items?.length ? salida.items.map((i) => ({ ...i })) : itemsDeReserva(reserva)).map((i) => ({ ...i, escaneado: false, estado: "ok", danos: [] }));
  const unidades = await leerUnidades(ctx, items.filter((i) => i.tipo === "unidad").map((i) => i.unidadId));
  for (const it of items) {
    if (it.tipo === "unidad") it.valorReposicion = await valorReposicion(ctx, unidades[it.unidadId]);
    else if (it.productoId) {
      const p = await ctx.db.obtener(ruta(ctx, "productos"), it.productoId).catch(() => null);
      it.valorReposicion = Number(p?.valorReposicion) || Number(p?.precioVenta) || Number(p?.costo) || 0;
    }
  }
  const pen = ctx.params.penalidades || {};
  const montoAlquiler = Number(reserva.totales?.alquiler || reserva.totales?.total) || 0;

  const cont = document.createElement("div");
  cont.innerHTML = `
    <div class="ficha-cab"><div class="ficha-titulo">
      <h2>${esc(reserva.numero || "Reserva")} · ${esc(reserva.clienteNombre || "")}</h2>
      <p class="tenue">Retiró ${esc(fmtFecha((reserva.retiradaEn || "").slice(0, 10)))} · debía devolver el ${esc(fmtFecha(reserva.fechas?.devolucion || ""))}</p>
    </div></div>
    <div data-check class="card card-plano"></div>
    <div data-form></div>
    <div data-totales class="totales-caja"></div>`;
  const form = renderFormulario(cont.querySelector("[data-form]"), FORM_DEVOLUCION, ctx, { fechaHora: ahoraLocal(), modo: reserva.entrega?.modo || "tienda" }, { alCambiar: () => pintarTotales() });
  const tabla = checklist(cont.querySelector("[data-check]"), items, { devolucion: true, danosTabla: pen.danos || [], alCambiar: () => pintarTotales() });
  let totales = null;
  let dias = 0;
  function pintarTotales() {
    const v = form.valores();
    dias = diasAtraso(reserva.fechas?.devolucion, v.fechaHora || ahoraLocal(), pen.toleranciaHoras);
    totales = totalesDevolucion(items, { dias, penalidades: pen, montoAlquiler });
    cont.querySelector("[data-totales]").innerHTML = `
      <div><span>Días de atraso</span><strong>${dias}</strong></div>
      <div><span>Multa por atraso</span><strong>${esc(fmtGs(totales.multa))}</strong></div>
      <div><span>Daños y faltantes</span><strong>${esc(fmtGs(totales.totalDanos))}</strong></div>
      <div class="total"><span>Cargos a cobrar</span><strong>${esc(fmtGs(totales.total))}</strong></div>
      <p class="ayuda">${icon("info")} Los cargos se suman al saldo de la reserva. En Caja → Garantías se descuentan de la garantía (y se facturan) y se devuelve el resto.</p>`;
  }
  pintarTotales();

  abrirModal({
    titulo: "Recibir devolución",
    ancho: "xl",
    contenido: cont,
    acciones: [
      { texto: "Cancelar" },
      {
        texto: "Confirmar devolución",
        clase: "btn-primario",
        icono: "check",
        onClick: async () => {
          const v = form.leer();
          if (v.modo === "delivery") {
            const esperado = reserva.entrega?.pinDevolucion || reserva.entrega?.pin;
            if (esperado && !pinValido(esperado, v.pin)) throw new Error("El PIN que dicta el chofer no coincide.");
          }
          const sinVerificar = items.filter((i) => !i.escaneado && i.estado !== "faltante");
          if (sinVerificar.length) throw new Error(`Falta verificar: ${sinVerificar.map((i) => i.codigo || i.descripcion).join(", ")}. Si no volvió, marcalo como Faltante.`);
          pintarTotales();
          const { numero } = await siguienteNumero(ctx, "entrega");
          const ref = { tipo: "entrega", numero };
          const hoy = hoyISO();
          const entrega = {
            numero, reservaId: reserva.id, reservaNumero: reserva.numero || "", clienteId: reserva.clienteId || "", clienteNombre: reserva.clienteNombre || "",
            tipo: "devolucion", fecha: new Date(v.fechaHora).toISOString(), modo: v.modo, sucursalId: ctx.sucursal?.id || "",
            chofer: v.modo === "delivery" ? { nombre: v.choferNombre || "", chapa: v.choferChapa || "" } : null, pinVerificado: v.modo === "delivery",
            items: items.map(({ tipo, unidadId, productoId, codigo, descripcion, cantidad, escaneado, estado, danos }) => ({ tipo, unidadId: unidadId || "", productoId: productoId || "", codigo, descripcion, cantidad, escaneado, estado, danos: danos || [] })),
            atrasoDias: dias, multaAtraso: totales.multa, totalDanos: totales.totalDanos, totalCargos: totales.total,
            fotos: [v.foto1, v.foto2].filter(Boolean), observaciones: v.observaciones || "", estado: "recibida",
          };
          const ops = [{ ruta: ruta(ctx, "entregas"), id: null, doc: entrega }];
          // Prendas: a inspección (o perdida) y +1 uso.
          for (const it of items.filter((i) => i.tipo === "unidad")) {
            const u = unidades[it.unidadId];
            if (!u) continue;
            const destino = it.estado === "faltante" ? "perdida" : "en_inspeccion";
            ops.push(...opsCambioEstado(ctx, u, destino, `Devolución ${numero} · ${reserva.numero || ""}`, ref, { usos: (Number(u.usos) || 0) + 1 }));
          }
          // Órdenes de taller (lavandería siempre, descostura, reparación) con fecha límite por la próxima reserva.
          const ordenes = ordenesDespuesDeDevolucion(reserva, items);
          const bloqueosPorUnidad = {};
          for (const o of ordenes) {
            bloqueosPorUnidad[o.unidadId] ||= await bloqueosDeUnidad(ctx, o.unidadId);
            const lim = fechaLimite(bloqueosPorUnidad[o.unidadId].filter((b) => !b.anulado), { hoy, excluirReserva: reserva.id });
            const { numero: nOT } = await siguienteNumero(ctx, "ordenTaller");
            ops.push({ ruta: ruta(ctx, "ordenesTaller"), id: null, doc: { numero: nOT, unidadId: o.unidadId, codigo: o.codigo, tipo: o.tipo, descripcion: o.descripcion, reservaId: reserva.id, reservaNumero: reserva.numero || "", entregaNumero: numero, fechaLimite: lim.fecha, proximaReservaId: lim.reservaId, costo: 0, estado: "pendiente", asignadoA: "", sucursalId: ctx.sucursal?.id || "" } });
          }
          // Accesorios: vuelven al stock los que volvieron.
          const cache = {};
          for (const it of items.filter((i) => i.tipo === "producto" && i.productoId && i.estado !== "faltante")) ops.push(...(await opsStock(ctx, it.productoId, Number(it.cantidad) || 1, "devolucion", { tipo: "entrega", numero, reservaId: reserva.id }, cache)));
          // Reserva: devuelta, cargos sumados al saldo.
          const cargos = { multaAtraso: (Number(reserva.cargos?.multaAtraso) || 0) + totales.multa, danos: (Number(reserva.cargos?.danos) || 0) + totales.totalDanos };
          const garantia = await garantiaDeReserva(ctx, reserva.id);
          const saldoFinal = (Number(reserva.saldo) || 0) + totales.total;
          // Sin garantía que resolver ni nada que cobrar, la reserva queda cerrada; si no, Caja la cierra al devolver la garantía.
          const estadoFinal = saldoFinal === 0 && !(garantia && garantia.estado === "retenida") ? "cerrada" : "devuelta";
          ops.push({ ruta: ruta(ctx, "reservas"), id: reserva.id, doc: { estado: estadoFinal, devueltaEn: entrega.fecha, cargos, saldo: saldoFinal, entrega: { ...(reserva.entrega || {}), entregaDevolucion: numero } } });
          if (reserva.seguimientoId) ops.push({ ruta: ctx.rutaPublica("seguimiento"), id: reserva.seguimientoId, doc: { estado: estadoFinal, estadoNombre: ESTADOS_RESERVA[estadoFinal]?.nombre || "", actualizado: new Date().toISOString().slice(0, 10) } });
          // Garantía: queda marcado lo que hay que cobrarle (Caja la aplica y devuelve el resto).
          if (garantia && garantia.estado === "retenida") ops.push({ ruta: ruta(ctx, "garantias"), id: garantia.id, doc: { cargosPendientes: (Number(garantia.cargosPendientes) || 0) + totales.total, inspeccionada: true, entregaDevolucion: numero } });
          // Clienta: atrasos, daños, no devoluciones.
          const cliente = await leerCliente(ctx, reserva.clienteId);
          const unidadesFaltantes = items.filter((i) => i.tipo === "unidad" && i.estado === "faltante").length;
          if (cliente) ops.push(opActualizarHistorial(ctx, cliente, { atrasos: dias > 0 ? 1 : 0, diasAtraso: dias, danos: totales.totalDanos > 0 ? 1 : 0, noDevoluciones: unidadesFaltantes ? 1 : 0 }));
          await ctx.db.escribir(ops, { modulo: "entregas", accion: "devolución de prendas", resumen: `${numero} · ${reserva.numero || ""} · cargos ${fmtGs(totales.total)}` });
          dispararEvento(ctx, "entrega.devolucion", { numero, reserva: reserva.numero || "", clienteNombre: reserva.clienteNombre || "", diasAtraso: dias, cargos: totales.total, danos: totales.totalDanos, ordenesTaller: ordenes.length });
          toast(`Devolución registrada (${numero}). ${ordenes.length} orden(es) de taller abiertas.`);
          alTerminar?.();
          // Cascada de conflictos: prendas dañadas, perdidas o devueltas tarde.
          const problema = items.filter((i) => i.tipo === "unidad" && (i.estado !== "ok" || dias > 0));
          if (problema.length) mostrarCascada(ctx, reserva, problema.map((i) => unidades[i.unidadId]).filter(Boolean));
        },
      },
    ],
  });
}

/** Lista las reservas futuras de las prendas con problema y propone reemplazos. */
export async function mostrarCascada(ctx, reserva, unidades) {
  const cont = document.createElement("div");
  cont.innerHTML = cargando("Buscando reservas afectadas…");
  const modal = abrirModal({ titulo: "Reservas afectadas por esta devolución", ancho: "xl", contenido: cont, acciones: [{ texto: "Cerrar" }] });
  const hoy = hoyISO();
  const bloques = [];
  for (const u of unidades) {
    const afectadas = reservasAfectadas((await bloqueosDeUnidad(ctx, u.id)).filter((b) => !b.anulado), { unidadId: u.id, reservaActual: reserva.id, hoy });
    for (const b of afectadas) {
      const r = await ctx.db.obtener(ruta(ctx, "reservas"), b.reservaId).catch(() => null);
      const reemplazos = await sugerirReemplazos(ctx, u, { desde: b.desde, hasta: b.hasta });
      bloques.push({ u, b, r, reemplazos });
    }
  }
  if (!bloques.length) {
    cont.innerHTML = `<p>${icon("check")} Ninguna reserva futura usa estas prendas. No hay conflicto.</p>`;
    return modal;
  }
  cont.innerHTML = `<p class="aviso-caja aviso-error">${icon("alert")} <span>Estas reservas tienen asignada una prenda que volvió con problemas o tarde. Revisá si el taller llega a tiempo; si no, cambiá la prenda en la reserva por un reemplazo y avisá a la clienta.</span></p>
    ${bloques.map(({ u, b, r, reemplazos }) => `
      <div class="card card-plano cascada">
        <h4>${esc(r?.numero || b.reservaId)} · ${esc(r?.clienteNombre || "")} ${insignia(`${fmtFecha(b.desde)} → ${fmtFecha(b.hasta)}`, "aviso")}</h4>
        <p class="tenue">Prenda afectada: <code>${esc(u.codigo || "")}</code> ${esc(u.modeloNombre || "")} talle ${esc(u.talle || "—")} (${esc(u.estado || "")})</p>
        ${reemplazos.length ? `<table class="tabla"><thead><tr><th>Reemplazo</th><th>Modelo</th><th>Talle</th><th>Color</th><th>Estado</th></tr></thead><tbody>${reemplazos.map((x) => `<tr><td><code>${esc(x.codigo || "")}</code></td><td>${esc(x.modeloNombre || "")}</td><td>${esc(x.talle || "")}</td><td>${esc(x.color || "")}</td><td>${esc(x.estado || "")}</td></tr>`).join("")}</tbody></table>` : `<p class="tenue">No hay prendas libres parecidas para esas fechas.</p>`}
        <div class="chips">
          ${r ? `<a class="btn btn-secundario btn-chico" href="#/reservas?id=${encodeURIComponent(b.reservaId)}">${icon("calendar")}<span>Abrir reserva</span></a>` : ""}
          ${r?.telefono ? `<a class="btn btn-whatsapp btn-chico" target="_blank" rel="noopener noreferrer" href="${esc(enlaceWhatsApp(r.telefono, `Hola ${r.clienteNombre || ""}, te escribimos de ${ctx.empresa.nombre || ""} por tu reserva ${r.numero || ""}. Necesitamos coordinar un cambio de prenda. ¿Podés venir a probarte una alternativa?`))}">${icon("whatsapp")}<span>Avisar a la clienta</span></a>` : ""}
        </div>
      </div>`).join("")}`;
  return modal;
}
