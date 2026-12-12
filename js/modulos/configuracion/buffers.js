import { TIPOS_PRENDA } from "../../config.js";
import { tablaEditable } from "../../nucleo/tablaEditable.js";
import { botonGuardar } from "./_editor.js";

export default {
  id: "buffers",
  titulo: "Días de bloqueo",
  icono: "calendar",
  descripcion: "Cuántos días antes y después del evento queda bloqueada la prenda (prueba final y ajustes antes; devolución, inspección y tintorería después).",
  montar(cont, ctx, { soloVer }) {
    const b = ctx.params.buffers;
    cont.innerHTML = `<div data-t></div><p class="ayuda">Ejemplo: vestido de fiesta para el sábado 15 con 2 antes y 3 después → la prenda no se puede alquilar a otra persona del jueves 13 al martes 18. Las novias y quinceañeras suelen necesitar bloqueos largos por las pruebas escalonadas.</p>`;
    const tabla = tablaEditable(cont.querySelector("[data-t]"), {
      soloLectura: soloVer,
      permitirAgregar: false,
      permitirQuitar: false,
      columnas: [
        { id: "nombre", etiqueta: "Tipo de prenda", soloLectura: true },
        { id: "antes", etiqueta: "Días antes", tipo: "numero", ancho: "130px", ayuda: "Días antes del evento en que la prenda ya queda reservada (prueba final, ajustes, planchado)." },
        { id: "despues", etiqueta: "Días después", tipo: "numero", ancho: "130px", ayuda: "Días después del evento hasta que vuelve a estar disponible (devolución, inspección, tintorería)." },
      ],
      filas: TIPOS_PRENDA.map((t) => ({ tipo: t.value, nombre: t.label, antes: b[t.value]?.antes ?? 2, despues: b[t.value]?.despues ?? 3 })),
    });
    botonGuardar(cont, soloVer, async () => {
      const valor = {};
      for (const f of tabla.filas()) {
        if (f.antes < 0 || f.despues < 0) throw new Error("Los días no pueden ser negativos.");
        valor[f.tipo] = { antes: Number(f.antes) || 0, despues: Number(f.despues) || 0 };
      }
      await ctx.guardarParametros("buffers", valor);
    });
  },
};
