// Numeraciones de documentos. La serie (prefijo, dígitos, "proximo" como mínimo, timbrado) se configura en
// Configuración → Numeración; el contador real vive en empresas/{e}/contadores/{serie} y se incrementa
// en una transacción (sin saltos ni repetidos aunque dos personas guarden a la vez).

import { NUMERACION_DEFECTO } from "../config.js";
import { hoyISO } from "./utils.js";

export function serieDe(ctx, serie) {
  return { ...(NUMERACION_DEFECTO[serie] || { prefijo: "", digitos: 6, proximo: 1 }), ...(ctx.params?.numeracion?.[serie] || {}) };
}

export function formatear(cfg, n) {
  if (cfg.establecimiento) return `${cfg.establecimiento}-${cfg.punto}-${String(n).padStart(cfg.digitos || 7, "0")}`;
  return `${cfg.prefijo || ""}${String(n).padStart(cfg.digitos || 6, "0")}`;
}

/** Toma el próximo número de la serie. Devuelve { numero (texto), n (entero), timbrado? } */
export async function siguienteNumero(ctx, serie) {
  const cfg = serieDe(ctx, serie);
  if (cfg.establecimiento) {
    if (!cfg.timbrado) throw new Error(`Configurá el timbrado de "${serie}" en Configuración → Numeración.`);
    const hoy = hoyISO();
    if (cfg.vigenciaHasta && hoy > cfg.vigenciaHasta) throw new Error(`El timbrado ${cfg.timbrado} venció el ${cfg.vigenciaHasta}.`);
    if (cfg.vigenciaDesde && hoy < cfg.vigenciaDesde) throw new Error(`El timbrado ${cfg.timbrado} rige desde el ${cfg.vigenciaDesde}.`);
  }
  const clave = cfg.establecimiento ? `${serie}-${cfg.establecimiento}-${cfg.punto}` : serie;
  const n = await ctx.db.siguienteNumero(ctx.empresa.id, clave, Number(cfg.proximo) || 1);
  return { numero: formatear(cfg, n), n, timbrado: cfg.timbrado || "" };
}

/** Vista previa sin consumir el número (para mostrar en pantalla). */
export async function proximoNumero(ctx, serie) {
  const cfg = serieDe(ctx, serie);
  const clave = cfg.establecimiento ? `${serie}-${cfg.establecimiento}-${cfg.punto}` : serie;
  const doc = await ctx.db.obtener(`empresas/${ctx.empresa.id}/contadores`, clave).catch(() => null);
  return formatear(cfg, Math.max(Number(doc?.proximo || 0), Number(cfg.proximo) || 1));
}
