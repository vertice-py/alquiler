// Disparo de integraciones por evento (webhooks). Los módulos llaman a dispararEvento() DESPUÉS de guardar;
// nunca frena ni hace fallar la operación: si el envío falla, queda registrado en integracionesLog.
//
// Eventos: reserva.confirmada, entrega.salida, entrega.devolucion, factura.emitida, cobro.registrado.

import { cuerpoWebhook, leerCabeceras } from "./servicio.js";
import { configSifen, tokenPuente } from "../../nucleo/sifen.js";

let cache = { empresa: "", ts: 0, lista: [] };

async function integracionesActivas(ctx) {
  const e = ctx.empresa?.id;
  if (!e) return [];
  if (cache.empresa === e && Date.now() - cache.ts < 120_000) return cache.lista;
  let lista = [];
  try {
    lista = (await ctx.db.listar(`empresas/${e}/integraciones`, { fresco: true })).filter((i) => !i.anulado && i.activo !== false);
  } catch {
    lista = [];
  }
  cache = { empresa: e, ts: Date.now(), lista };
  return lista;
}

export function olvidarIntegraciones() {
  cache = { empresa: "", ts: 0, lista: [] };
}

/** Envía un pedido por el puente (/proxy) o directo. Devuelve { status, exito, cuerpo }. */
export async function enviarHttp(ctx, { url, metodo = "POST", cabeceras = {}, cuerpo, modo = "puente", secreto = "" }) {
  if (modo === "directo") {
    const r = await fetch(url, { method: metodo, headers: { "Content-Type": "application/json", ...cabeceras }, body: metodo === "GET" ? undefined : JSON.stringify(cuerpo), mode: "cors", redirect: "error" });
    return { status: r.status, exito: r.ok, cuerpo: (await r.text()).slice(0, 2000) };
  }
  const cfg = configSifen(ctx);
  if (!cfg.urlPuente) throw new Error("No hay puente configurado (Configuración → SIFEN → Dirección del puente).");
  const token = await tokenPuente(ctx);
  let r;
  try {
    r = await fetch(`${cfg.urlPuente.replace(/\/+$/, "")}/proxy`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify({ url, metodo, cabeceras, cuerpo, secreto: secreto || undefined }),
    });
  } catch {
    throw new Error(`No se pudo conectar con el puente en ${cfg.urlPuente}. ¿Está encendido?`);
  }
  const d = await r.json().catch(() => ({}));
  if (!r.ok || d.ok === false) throw new Error(d.error || `El puente respondió ${r.status}.`);
  return { status: d.status, exito: d.exito, cuerpo: String(d.cuerpo || "").slice(0, 2000) };
}

async function registrar(ctx, integracion, evento, resultado) {
  try {
    await ctx.db.guardar(`empresas/${ctx.empresa.id}/integracionesLog`, {
      integracionId: integracion.id || "", nombre: integracion.nombre || "", evento,
      exito: Boolean(resultado.exito), status: resultado.status ?? null, error: String(resultado.error || "").slice(0, 300),
      respuesta: String(resultado.cuerpo || "").slice(0, 500), fecha: new Date().toISOString(),
    }, null, { modulo: "plataforma", accion: `integración: ${evento}`, resumen: integracion.nombre || "", sinDetalle: true });
  } catch {
    /* el registro no debe molestar */
  }
}

/** Ejecuta una integración concreta (también lo usa el botón «Probar»). */
export async function ejecutarIntegracion(ctx, integracion, evento, datos) {
  try {
    const cuerpo = cuerpoWebhook(integracion, evento, datos, ctx.empresa);
    const r = await enviarHttp(ctx, { url: integracion.url, metodo: integracion.metodo || "POST", cabeceras: leerCabeceras(integracion.cabecerasTexto), cuerpo, modo: integracion.modo, secreto: integracion.secreto });
    await registrar(ctx, integracion, evento, r);
    return r;
  } catch (e) {
    const r = { exito: false, status: null, error: e.message || String(e) };
    await registrar(ctx, integracion, evento, r);
    return r;
  }
}

/**
 * Llamar después de guardar. datos: lo mínimo útil para el otro sistema (número, fechas, montos, nombre).
 * No espera respuesta (se ejecuta en segundo plano) y nunca lanza errores.
 */
export function dispararEvento(ctx, evento, datos = {}) {
  setTimeout(async () => {
    try {
      const lista = (await integracionesActivas(ctx)).filter((i) => i.tipo === "webhook" && i.evento === evento && i.url);
      for (const i of lista) await ejecutarIntegracion(ctx, i, evento, datos);
    } catch {
      /* nunca interrumpe */
    }
  }, 0);
}
