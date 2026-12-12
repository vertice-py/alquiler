import { definirFormulario, renderFormulario } from "../../nucleo/formulario.js";
import { tablaEditable } from "../../nucleo/tablaEditable.js";
import { uid } from "../../nucleo/utils.js";
import { botonGuardar } from "./_editor.js";

export const FORM_TARIFAS = definirFormulario({
  id: "tarifas",
  titulo: "Tarifas",
  modulo: "configuracion",
  campos: [
    { id: "diasIncluidos", etiqueta: "Días incluidos en el precio", tipo: "numero", min: 1, max: 30, obligatorioBase: true, ayuda: "El precio de alquiler es por evento e incluye este total de días entre el retiro y la devolución. Ej.: 3 = retira el viernes, devuelve el lunes." },
    { id: "recargoDiaExtraPct", etiqueta: "Recargo por día extra (%)", tipo: "numero", min: 0, max: 100, obligatorioBase: true, ayuda: "Por cada día adicional pedido al reservar, se suma este porcentaje del precio de alquiler. (El atraso NO pedido se cobra como penalidad, en Penalidades.)" },
    { id: "garantiaPct", etiqueta: "Garantía sugerida (% del valor de reposición)", tipo: "numero", min: 0, max: 100, obligatorioBase: true, ayuda: "Al reservar, el sistema propone como garantía este porcentaje del valor de reposición de las prendas. Se puede cambiar en cada reserva." },
    { id: "garantiaMinima", etiqueta: "Garantía mínima", tipo: "dinero", min: 0, ayuda: "La garantía propuesta nunca es menor que este monto." },
  ],
});

export default {
  id: "tarifas",
  titulo: "Tarifas y temporadas",
  icono: "dollar",
  descripcion: "Reglas de precio: días incluidos, recargos, garantía sugerida y temporadas con recargo.",
  montar(cont, ctx, { soloVer }) {
    const t = ctx.params.tarifas;
    cont.innerHTML = `<div data-form></div><div class="config-bloque"><h3>Temporadas</h3><p class="ayuda">En estas fechas (mes-día, se repiten todos los años) el precio de alquiler sube el porcentaje indicado. Si se superponen, se aplica el recargo mayor.</p><div data-temp></div></div>`;
    const f = renderFormulario(cont.querySelector("[data-form]"), FORM_TARIFAS, ctx, t, { soloLectura: soloVer });
    const tabla = tablaEditable(cont.querySelector("[data-temp]"), {
      soloLectura: soloVer,
      nuevaFila: () => ({ id: uid(), nombre: "", desde: "", hasta: "", recargoPct: 10 }),
      textoAgregar: "Agregar temporada",
      columnas: [
        { id: "nombre", etiqueta: "Temporada", ayuda: "Nombre para reconocerla. Ej.: Graduaciones" },
        { id: "desde", etiqueta: "Desde (MM-DD)", ancho: "130px", ayuda: "Mes y día de inicio, formato MM-DD. Ej.: 11-15" },
        { id: "hasta", etiqueta: "Hasta (MM-DD)", ancho: "130px", ayuda: "Mes y día de fin, formato MM-DD. Ej.: 12-31" },
        { id: "recargoPct", etiqueta: "Recargo %", tipo: "numero", ancho: "110px", ayuda: "Porcentaje que se suma al precio de alquiler." },
      ],
      filas: t.temporadas || [],
    });
    botonGuardar(cont, soloVer, async () => {
      const v = f.leer();
      const temporadas = tabla.filas().filter((x) => x.nombre || x.desde);
      for (const x of temporadas) if (!/^\d{2}-\d{2}$/.test(x.desde || "") || !/^\d{2}-\d{2}$/.test(x.hasta || "")) throw new Error(`Temporada "${x.nombre}": las fechas van como MM-DD (ej. 11-15).`);
      await ctx.guardarParametros("tarifas", { ...v, temporadas });
    });
  },
};
