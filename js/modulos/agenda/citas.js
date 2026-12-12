// Alta y modificación de citas (lo usan la agenda y los pedidos web).

import { FORM_CITA } from "./formulario.js";
import { hayLugar, probadorLibre } from "./servicio.js";
import { abrirFormulario } from "../../nucleo/formulario.js";
import { confirmar, toast } from "../../nucleo/ui.js";
import { nombreCompleto } from "../clientes/servicio.js";

/**
 * Abre el formulario de cita. cita = documento existente (o null). valores = iniciales.
 * opsExtra(citaId) → operaciones adicionales para el mismo lote (p. ej. marcar el pedido web atendido).
 * meta = { modulo, accion, resumen } para la auditoría (por defecto agenda).
 */
export function abrirCita(ctx, { cita = null, valores = {}, opsExtra, meta, alGuardar } = {}) {
  return abrirFormulario(ctx, FORM_CITA, {
    titulo: cita ? "Modificar cita" : "Nueva cita",
    ancho: "lg",
    valores: cita ? { ...cita, clienteIdTexto: cita.clienteNombre || "" } : { duracionMin: Number(ctx.params.general?.duracionCitaMin) || 45, estado: "pendiente", tipo: "prueba", ...valores },
    alGuardar: async (d) => {
      const citas = await ctx.db.listar(ctx.rutaEmpresa("citas"), { donde: [["fecha", "==", d.fecha]], fresco: true });
      const probadores = Number(ctx.params.general?.probadores) || 1;
      const c = { ...d, id: cita?.id || "" };
      if (!c.probador) c.probador = probadorLibre(citas, c, probadores);
      const motivo = hayLugar(citas, c, probadores);
      if (motivo && !(await confirmar(`${motivo}\n\n¿Agendar igual?`, { titulo: "Agenda ocupada", textoOk: "Agendar igual" }))) throw new Error("No se guardó: elegí otra hora o probador.");
      let clienteNombre = d.nombre || "";
      let telefono = d.telefono || "";
      if (d.clienteId) {
        const cli = await ctx.db.obtener(ctx.rutaEmpresa("clientes"), d.clienteId).catch(() => null);
        if (cli) { clienteNombre = nombreCompleto(cli); telefono = cli.telefono || telefono; }
      }
      const { id: _x, clienteIdTexto, ...resto } = c;
      const doc = { ...resto, clienteNombre, telefono, sucursalId: cita?.sucursalId || ctx.sucursal?.id || "", origen: cita?.origen || valores.origen || "tienda" };
      if (cita && (cita.fecha !== doc.fecha || cita.hora !== doc.hora)) doc.recordatorioEnviado = false;
      const idCita = cita?.id || (await import("../../nucleo/utils.js")).uid();
      const ops = [{ ruta: ctx.rutaEmpresa("citas"), id: idCita, doc }, ...((await opsExtra?.(idCita)) || [])];
      await ctx.db.escribir(ops, meta || { modulo: "agenda", accion: cita ? "modificación de cita" : "alta de cita", resumen: `${doc.fecha} ${doc.hora} · ${clienteNombre} · ${doc.tipo}` });
      toast("Cita guardada.");
      await alGuardar?.(idCita);
    },
  });
}
