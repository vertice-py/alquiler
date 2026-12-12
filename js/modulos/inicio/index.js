// Tablero del día por sucursal: retiros, devoluciones, pruebas, atrasos, taller en riesgo, pedidos web,
// garantías retenidas e indicadores. Cada bloque se muestra sólo si el rol puede ver ese módulo.

import { resumenDelDia } from "./servicio.js";
import { encabezado, kpis, insignia, icon, cargando, estadoVacio } from "../../nucleo/ui.js";
import { esc, fmtGs, fmtFecha, hoyISO } from "../../nucleo/utils.js";
import { botonWhatsApp } from "../../nucleo/whatsapp.js";

const MAX = 8;

function bloque({ titulo, icono, tono = "neutro", filas, vacio, ir, verTodo }) {
  return `<section class="card tablero-bloque">
    <header class="tablero-cab">${icon(icono)}<h3>${esc(titulo)}</h3>${insignia(String(filas.length), filas.length ? tono : "neutro")}${verTodo ? `<button type="button" class="btn btn-fantasma btn-chico" data-ir="${esc(verTodo)}">Ver todo</button>` : ""}</header>
    ${filas.length ? `<ul class="tablero-lista">${filas.slice(0, MAX).map((f) => `<li>${ir ? `<button type="button" class="tablero-item" data-ir="${esc(ir(f))}">` : "<div class=\"tablero-item\">"}${f.html}${ir ? "</button>" : "</div>"}${f.extra || ""}</li>`).join("")}</ul>${filas.length > MAX ? `<p class="tenue">y ${filas.length - MAX} más…</p>` : ""}` : `<p class="tenue tablero-vacio">${esc(vacio)}</p>`}
  </section>`;
}

const linea = (principal, secundario) => `<strong>${esc(principal)}</strong><small>${esc(secundario)}</small>`;

export default {
  async montar(cont, ctx) {
    const hoy = hoyISO();
    const suc = ctx.sucursal?.id || "";
    cont.innerHTML = `${encabezado(`Hola${ctx.usuario?.nombre ? `, ${ctx.usuario.nombre.split(" ")[0]}` : ""}`, `${fmtFecha(hoy)} · ${ctx.sucursal?.nombre || "todas las sucursales"}`)}<div data-t>${cargando()}</div>`;
    const t = cont.querySelector("[data-t]");
    const puede = (m) => ctx.puede(`${m}.ver`);
    const leer = (permiso, ruta) => (puede(permiso) ? ctx.db.listar(ruta, { fresco: true }).catch(() => []) : Promise.resolve([]));
    try {
      const [reservas, citas, ordenesTaller, solicitudes, garantias, cobros, unidades] = await Promise.all([
        leer("reservas", ctx.rutaEmpresa("reservas")),
        leer("agenda", ctx.rutaEmpresa("citas")),
        leer("taller", ctx.rutaEmpresa("ordenesTaller")),
        leer("solicitudes", ctx.rutaPublica("solicitudes")),
        leer("caja", ctx.rutaEmpresa("garantias")),
        leer("caja", ctx.rutaEmpresa("cobros")),
        leer("catalogo", ctx.rutaEmpresa("unidades")),
      ]);
      const r = resumenDelDia({ reservas, citas, ordenesTaller, solicitudes, garantias, cobros, unidades }, hoy, suc);
      const k = r.kpis;
      const pen = ctx.params?.penalidades || {};
      const bloques = [];
      if (puede("reservas")) {
        bloques.push(bloque({ titulo: "Retiros de hoy", icono: "truck", tono: "info", vacio: "No hay retiros programados para hoy.", verTodo: "entregas", ir: (f) => `reservas?id=${f.id}`,
          filas: r.retiros.map((x) => ({ ...x, html: linea(`${x.numero} · ${x.clienteNombre || ""}`, `${x.evento?.nombre || ""}${Number(x.saldo) > 0 ? ` · saldo ${fmtGs(x.saldo)}` : " · pagado"}${x.entrega?.modo === "delivery" ? " · delivery" : ""}`) })) }));
        bloques.push(bloque({ titulo: "Devoluciones de hoy", icono: "undo", tono: "info", vacio: "No vence ninguna devolución hoy.", verTodo: "entregas", ir: (f) => `reservas?id=${f.id}`,
          filas: r.devoluciones.map((x) => ({ ...x, html: linea(`${x.numero} · ${x.clienteNombre || ""}`, x.evento?.nombre || ""), extra: botonWhatsApp(ctx, "devolucion", x.telefono, { cliente: x.clienteNombre, numeroReserva: x.numero, fechaDevolucion: fmtFecha(x.fechas?.devolucion) }, "Recordar") })) }));
        bloques.push(bloque({ titulo: "Devoluciones atrasadas", icono: "alert", tono: "error", vacio: "Sin atrasos. ¡Bien!", ir: (f) => `reservas?id=${f.id}`,
          filas: r.atrasadas.map((x) => ({ ...x, html: linea(`${x.numero} · ${x.clienteNombre || ""}`, `${x.diasAtraso} día(s) de atraso · vencía ${fmtFecha(x.fechas.devolucion)}`), extra: botonWhatsApp(ctx, "atraso", x.telefono, { cliente: x.clienteNombre, numeroReserva: x.numero, fechaDevolucion: fmtFecha(x.fechas.devolucion), atrasoPorDia: (pen.atrasoPorDia || 0).toLocaleString("es-PY") }, "Avisar") })) }));
        bloques.push(bloque({ titulo: "Retiros próximos con saldo", icono: "wallet", tono: "aviso", vacio: "Ningún retiro de esta semana tiene saldo pendiente.", ir: (f) => `reservas?id=${f.id}`,
          filas: r.retirosConSaldo.map((x) => ({ ...x, html: linea(`${x.numero} · ${x.clienteNombre || ""}`, `retiro ${fmtFecha(x.fechas.retiro)} · saldo ${fmtGs(x.saldo)}`), extra: botonWhatsApp(ctx, "retiro", x.telefono, { cliente: x.clienteNombre, fechaRetiro: fmtFecha(x.fechas.retiro), saldo: Number(x.saldo || 0).toLocaleString("es-PY") }, "Avisar") })) }));
      }
      if (puede("agenda") || puede("reservas")) {
        bloques.push(bloque({ titulo: "Pruebas y citas de hoy", icono: "clock", tono: "info", vacio: "Sin citas para hoy.", verTodo: "agenda", ir: (f) => (f.reservaId && !f.hora ? `reservas?id=${f.reservaId}` : "agenda"),
          filas: [...r.citas.map((c) => ({ ...c, html: linea(`${c.hora || ""} · ${c.clienteNombre || ""}`, `${c.tipo || "cita"}${c.probador ? ` · probador ${c.probador}` : ""}${c.origen === "web" ? " · pedida por la web" : ""}`) })),
            ...r.pruebasReserva.map((p) => ({ ...p, html: linea(`${p.numero} · ${p.clienteNombre || ""}`, `prueba ${p.tipo || ""} (plan de la reserva)`) }))] }));
      }
      if (puede("taller")) {
        bloques.push(bloque({ titulo: "Taller en riesgo", icono: "scissors", tono: "error", vacio: "Todas las órdenes llegan a tiempo.", verTodo: "taller", ir: () => "taller",
          filas: r.tallerEnRiesgo.map((o) => ({ ...o, html: linea(`${o.numero || ""} · ${o.codigo || ""} · ${o.tipo || ""}`, `${o.vencida ? "VENCIDA" : "límite"} ${fmtFecha(o.fechaLimite)}${o.asignadoA ? ` · ${o.asignadoA}` : ""}`) })) }));
      }
      if (puede("solicitudes")) {
        bloques.push(bloque({ titulo: "Pedidos web sin atender", icono: "bell", tono: "aviso", vacio: "No hay pedidos nuevos del catálogo web.", verTodo: "solicitudes", ir: () => "solicitudes",
          filas: r.solicitudes.map((s) => ({ ...s, html: linea(`${s.nombre || ""} · ${s.tipo || ""}`, `${s.modeloNombre || ""}${s.fechaEvento ? ` · evento ${fmtFecha(s.fechaEvento)}` : ""}`) })) }));
      }
      if (puede("caja")) {
        bloques.push(bloque({ titulo: "Garantías retenidas", icono: "shield", tono: "acento", vacio: "No hay garantías retenidas.", verTodo: "caja", ir: () => "caja",
          filas: r.garantias.map((g) => ({ ...g, html: linea(`${g.numero || ""} · ${g.clienteNombre || ""}`, `${fmtGs(g.monto)}${g.reservaNumero ? ` · ${g.reservaNumero}` : ""}`) })) }));
      }
      const indicadores = [
        ...(puede("caja") ? [{ titulo: "Cobrado hoy", valor: fmtGs(k.ingresosHoy), icono: "dollar", tono: "ok" }, { titulo: "Garantías en custodia", valor: fmtGs(k.garantiasMonto), icono: "shield", tono: "acento" }] : []),
        ...(puede("catalogo") ? [{ titulo: "Prendas en la calle", valor: `${k.alquiladas} <small>${k.ocupacionAhora} % del inventario</small>`, icono: "hanger", tono: "info" }, { titulo: "En taller / lavado", valor: String(k.enMantenimiento), icono: "scissors", tono: k.enMantenimiento ? "aviso" : "ok" }] : []),
        ...(puede("reservas") ? [{ titulo: "Retiros en 7 días", valor: String(k.reservasProx7), icono: "calendar", tono: "info" }, { titulo: "Atrasos", valor: String(r.atrasadas.length), icono: "alert", tono: r.atrasadas.length ? "error" : "ok" }] : []),
      ];
      t.innerHTML = `${indicadores.length ? kpis(indicadores) : ""}${bloques.length ? `<div class="tablero-grilla">${bloques.join("")}</div>` : estadoVacio("Bienvenida", "Tu rol no tiene módulos operativos asignados. Pedile al administrador los permisos que necesitás.")}`;
      t.querySelectorAll("[data-ir]").forEach((b) => b.addEventListener("click", () => ctx.navegar(b.dataset.ir)));
    } catch (e) {
      console.error(e);
      t.innerHTML = estadoVacio("No se pudo cargar el tablero", String(e.message || e));
    }
  },
};
