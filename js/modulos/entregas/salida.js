// Check-out: entrega de las prendas de una reserva (en la tienda o por delivery con PIN).

import { ESTADOS_RESERVA } from "../reservas/servicio.js";
import { FORM_ENTREGA } from "./formulario.js";
import { checklist, resumenItems } from "./checklist.js";
import { panelFirma } from "./firma.js";
import { impedimentosSalida, itemsDeReserva, generarPin, pinValido } from "./servicio.js";
import { leerReserva, leerUnidades, garantiaDeReserva, leerCliente, opsCambioEstado, opsStock, ruta } from "./datos.js";
import { renderFormulario } from "../../nucleo/formulario.js";
import { abrirModal, icon, toast, insignia } from "../../nucleo/ui.js";
import { esc, fmtGs, fmtFecha, hoyISO } from "../../nucleo/utils.js";
import { guardarImagen } from "../../nucleo/imagen.js";
import { siguienteNumero } from "../../nucleo/numeracion.js";
import { enlacePlantilla } from "../../nucleo/whatsapp.js";
import { dispararEvento } from "../plataforma/eventos.js";

const nombreCliente = (r) => r.clienteNombre || "(sin nombre)";

export async function abrirSalida(ctx, reservaId, alTerminar) {
  const reserva = await leerReserva(ctx, reservaId);
  if (!reserva) return toast("No se encontró la reserva.", "error");
  const items = itemsDeReserva(reserva);
  const unidades = await leerUnidades(ctx, items.filter((i) => i.tipo === "unidad").map((i) => i.unidadId));
  for (const it of items) if (it.tipo === "unidad" && unidades[it.unidadId]) it.codigo ||= unidades[it.unidadId].codigo;
  const [garantia, cliente] = await Promise.all([garantiaDeReserva(ctx, reserva.id), leerCliente(ctx, reserva.clienteId)]);
  const impedimentos = impedimentosSalida(reserva, Object.values(unidades), { politicas: ctx.params.politicas, garantia, hoy: hoyISO() });
  const puedeForzar = ctx.puede("reservas.aprobar");
  const pinDigitos = Number(ctx.params.politicas?.delivery?.pinDigitos) || 6;
  let pin = reserva.entrega?.pin || generarPin(pinDigitos);

  const cont = document.createElement("div");
  cont.innerHTML = `
    <div class="ficha-cab">
      <div class="ficha-titulo">
        <h2>${esc(reserva.numero || "Reserva")} · ${esc(nombreCliente(reserva))}</h2>
        <p class="tenue">${esc(reserva.evento?.nombre || "")} ${reserva.evento?.fecha ? `· evento ${esc(fmtFecha(reserva.evento.fecha))}` : ""} · devolución ${esc(fmtFecha(reserva.fechas?.devolucion || ""))}</p>
        <div class="chips">${insignia(`Saldo ${fmtGs(reserva.saldo || 0)}`, Number(reserva.saldo) > 0 ? "aviso" : "ok")}${garantia ? insignia(`Garantía ${garantia.numero || ""} ${fmtGs(garantia.monto || 0)}`, "ok") : insignia("Sin garantía", Number(reserva.totales?.garantia) ? "error" : "neutro")}${cliente?.listaNegra ? insignia("Lista negra", "error") : ""}</div>
      </div>
    </div>
    ${impedimentos.length ? `<div class="aviso-caja aviso-error">${icon("alert")}<div><strong>No se puede entregar todavía:</strong><ul>${impedimentos.map((i) => `<li>${esc(i)}</li>`).join("")}</ul>
      ${puedeForzar ? `<label class="casilla"><input type="checkbox" data-forzar> Autorizo la entrega igual (queda registrado a mi nombre)</label>` : `<p class="tenue">Pedí a una encargada que autorice (permiso Autorizar en Reservas).</p>`}</div></div>` : ""}
    <div data-check class="card card-plano"></div>
    <div data-form></div>
    <div data-pin class="pin-caja" hidden></div>
    <div data-firma></div>
    <p class="pista-ayuda">${icon("info")}<span>Antes de entregar: imprimí y hacé firmar el contrato y el pagaré (desde la reserva). Doble clic (o F1) en un campo para ver qué cargar.</span></p>`;

  const lista = checklist(cont.querySelector("[data-check]"), items);
  const form = renderFormulario(cont.querySelector("[data-form]"), FORM_ENTREGA, ctx, { modo: reserva.entrega?.modo || "tienda", direccion: reserva.entrega?.direccion || "", direccionLat: reserva.entrega?.lat ?? null, direccionLng: reserva.entrega?.lng ?? null }, {
    alCambiar: (_, v) => pintarPin(v),
  });
  const firma = panelFirma(cont.querySelector("[data-firma]"), { etiqueta: "Firma de quien recibe" });
  const cajaPin = cont.querySelector("[data-pin]");
  function pintarPin(v = form.valores()) {
    const delivery = v.modo === "delivery";
    cajaPin.hidden = !delivery;
    cont.querySelector("[data-firma]").hidden = delivery;
    if (!delivery) return;
    const tel = reserva.telefono || cliente?.telefono || "";
    const vars = { cliente: nombreCliente(reserva), numeroReserva: reserva.numero || "", pin, empresa: ctx.empresa.nombre || "" };
    cajaPin.innerHTML = `
      <div><span class="tenue">PIN de entrega</span><strong class="pin">${esc(pin)}</strong></div>
      <p class="ayuda">Enviá este PIN a la clienta por WhatsApp. El chofer se lo pide al entregar y te lo dicta: con eso confirmás la entrega desde el tablero ("Confirmar con PIN").</p>
      <div class="chips">${tel ? `<a class="btn btn-whatsapp btn-chico" target="_blank" rel="noopener noreferrer" href="${esc(enlacePlantilla(ctx, "pinDelivery", tel, vars))}">${icon("whatsapp")}<span>Enviar PIN</span></a>` : `<span class="tenue">La reserva no tiene teléfono.</span>`}
      <button type="button" class="btn btn-fantasma btn-chico" data-nuevo-pin>${icon("undo")}<span>Otro PIN</span></button></div>`;
    cajaPin.querySelector("[data-nuevo-pin]").addEventListener("click", () => { pin = generarPin(pinDigitos); pintarPin(); });
  }
  pintarPin();

  abrirModal({
    titulo: "Entregar prendas",
    ancho: "xl",
    contenido: cont,
    acciones: [
      { texto: "Cancelar" },
      {
        texto: "Confirmar entrega",
        clase: "btn-primario",
        icono: "check",
        onClick: async () => {
          if (impedimentos.length && !cont.querySelector("[data-forzar]")?.checked) throw new Error(impedimentos[0]);
          const v = form.leer();
          const delivery = v.modo === "delivery";
          if (items.some((i) => !i.escaneado)) throw new Error("Falta verificar piezas del checklist (escaneá o tildá cada una).");
          if (!delivery && firma.vacia()) throw new Error("Falta la firma de quien recibe.");
          let firmaId = "";
          if (!delivery) firmaId = await guardarImagen(ctx, ruta(ctx, "imagenesPrivadas"), firma.imagen(), { tipo: "png", nombre: `firma entrega ${reserva.numero || ""}`, modulo: "entregas" });
          const { numero } = await siguienteNumero(ctx, "entrega");
          const ahora = new Date().toISOString();
          const entrega = {
            numero, reservaId: reserva.id, reservaNumero: reserva.numero || "", clienteId: reserva.clienteId || "", clienteNombre: nombreCliente(reserva),
            tipo: "salida", fecha: ahora, modo: v.modo, sucursalId: ctx.sucursal?.id || "",
            retiraNombre: v.retiraNombre || "", retiraCi: v.retiraCi || "", direccion: v.direccion || "", lat: v.direccionLat ?? null, lng: v.direccionLng ?? null,
            chofer: delivery ? { nombre: v.choferNombre || "", chapa: v.choferChapa || "", telefono: v.choferTelefono || "", fotoId: v.choferFotoId || "" } : null,
            pinVerificado: !delivery, estado: delivery ? "en_camino" : "entregada",
            items: items.map(({ tipo, unidadId, productoId, codigo, descripcion, cantidad, escaneado }) => ({ tipo, unidadId: unidadId || "", productoId: productoId || "", codigo, descripcion, cantidad, escaneado })),
            fotos: [v.foto1, v.foto2].filter(Boolean), firmaId, observaciones: v.observaciones || "",
            forzada: impedimentos.length ? { motivos: impedimentos, por: ctx.usuario.email } : null,
          };
          const ops = [{ ruta: ruta(ctx, "entregas"), id: null, doc: entrega }];
          const ref = { tipo: "entrega", numero };
          for (const it of items.filter((i) => i.tipo === "unidad")) {
            const u = unidades[it.unidadId];
            if (u) ops.push(...opsCambioEstado(ctx, u, "alquilada", `Entrega ${numero} · reserva ${reserva.numero || ""}`, ref));
          }
          const cache = {};
          for (const it of items.filter((i) => i.tipo === "producto" && i.productoId)) ops.push(...(await opsStock(ctx, it.productoId, -(Number(it.cantidad) || 1), "salidaAlquiler", { tipo: "entrega", numero, reservaId: reserva.id }, cache)));
          ops.push({ ruta: ruta(ctx, "reservas"), id: reserva.id, doc: { estado: "retirada", retiradaEn: ahora, entrega: { ...(reserva.entrega || {}), modo: v.modo, direccion: v.direccion || "", lat: v.direccionLat ?? null, lng: v.direccionLng ?? null, pin: delivery ? pin : "", entregaSalida: numero } } });
          if (reserva.seguimientoId) ops.push({ ruta: ctx.rutaPublica("seguimiento"), id: reserva.seguimientoId, doc: { estado: "retirada", estadoNombre: ESTADOS_RESERVA.retirada.nombre, actualizado: hoyISO() } });
          // Seña con política "facturar al retiro": si quedó sin factura, se factura ahora, en el mismo lote.
          let avisoFactura = "";
          // La factura la emite quien tiene permiso de facturar (las reglas lo exigen); si no, queda pendiente en Facturación.
          if ((ctx.params.politicas?.facturarSena || "alCobrar") === "alRetiro" && ctx.puede("facturacion.crear")) {
            try {
              const { opFacturaSenasAlRetiro } = await import("../facturacion/servicio.js");
              const cobros = await ctx.db.listar(ruta(ctx, "cobros"), { donde: [["reservaId", "==", reserva.id]], fresco: true });
              const f = await opFacturaSenasAlRetiro(ctx, reserva, cliente, cobros);
              if (f) { ops.push(...f.ops); avisoFactura = ` Factura de la seña: ${f.factura.numero}.`; }
            } catch (e) {
              avisoFactura = ` La seña quedó sin facturar (${e.message}); facturala desde Facturación.`;
            }
          }
          await ctx.db.escribir(ops, { modulo: "entregas", accion: delivery ? "despacho por delivery" : "entrega de prendas", resumen: `${numero} · ${reserva.numero || ""} · ${resumenItems(items)}` });
          dispararEvento(ctx, "entrega.salida", { numero, reserva: reserva.numero || "", clienteNombre: reserva.clienteNombre || "", modo: delivery ? "delivery" : "tienda", direccion: delivery ? v.direccion || "" : "", lat: delivery ? v.direccionLat ?? null : null, lng: delivery ? v.direccionLng ?? null : null, devolucion: reserva.fechas?.devolucion || "" });
          toast((delivery ? `Despachado (${numero}). Confirmá con el PIN cuando el chofer entregue.` : `Entregado (${numero}).`) + avisoFactura);
          alTerminar?.();
        },
      },
    ],
  });
}

/** Confirma una entrega por delivery con el PIN que dicta el chofer. */
export function confirmarConPin(ctx, entrega, reserva, alTerminar) {
  abrirModal({
    titulo: `Confirmar entrega ${entrega.numero}`,
    ancho: "sm",
    contenido: `<p class="ayuda">${icon("info")} Pedile al chofer el PIN que la clienta le dio al recibir.</p>
      <div class="campo"><label for="pin-chofer">PIN</label><input id="pin-chofer" inputmode="numeric" maxlength="8" autocomplete="off" title="El PIN de ${esc(String((reserva?.entrega?.pin || "").length || 6))} dígitos que la clienta recibió por WhatsApp."></div>`,
    acciones: [
      { texto: "Cancelar" },
      {
        texto: "Confirmar",
        clase: "btn-primario",
        onClick: async ({ cuerpo }) => {
          const ingresado = cuerpo.querySelector("#pin-chofer").value;
          if (!pinValido(reserva?.entrega?.pin, ingresado)) throw new Error("El PIN no coincide. No des por entregado: comunicate con la clienta.");
          await ctx.db.escribir([{ ruta: ruta(ctx, "entregas"), id: entrega.id, doc: { pinVerificado: true, estado: "entregada", entregadaEn: new Date().toISOString() } }], { modulo: "entregas", accion: "confirmación de delivery con PIN", resumen: `${entrega.numero} · ${reserva?.numero || ""}` });
          toast("Entrega confirmada.");
          alTerminar?.();
        },
      },
    ],
  });
}
