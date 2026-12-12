import { definirFormulario, renderFormulario } from "../../nucleo/formulario.js";
import { tablaEditable } from "../../nucleo/tablaEditable.js";
import { uid } from "../../nucleo/utils.js";
import { botonGuardar } from "./_editor.js";

export const FORM_PENALIDADES = definirFormulario({
  id: "penalidades",
  titulo: "Penalidades",
  modulo: "configuracion",
  campos: [
    { id: "atrasoPorDia", etiqueta: "Multa por día de atraso", tipo: "dinero", min: 0, obligatorioBase: true, ayuda: "Monto fijo por cada día de atraso en la devolución. Se calcula solo al registrar la devolución." },
    { id: "atrasoPctPorDia", etiqueta: "o % del alquiler por día", tipo: "numero", min: 0, max: 100, ayuda: "Alternativa: porcentaje del precio del alquiler por día de atraso. Si cargás ambos, se cobra el mayor." },
    { id: "toleranciaHoras", etiqueta: "Tolerancia (horas)", tipo: "numero", min: 0, max: 48, ayuda: "Horas de gracia antes de considerar el atraso. Ej.: 2 → si devuelve hasta 2 horas tarde no se cobra." },
  ],
});

export default {
  id: "penalidades",
  titulo: "Penalidades y daños",
  icono: "alert",
  descripcion: "Multa por atraso y tabla de daños que se descuenta de la garantía.",
  montar(cont, ctx, { soloVer }) {
    const p = ctx.params.penalidades;
    cont.innerHTML = `<div data-form></div><div class="config-bloque"><h3>Tabla de daños</h3><p class="ayuda">Al inspeccionar una devolución se eligen los daños de esta lista. El cargo es el monto fijo, o el % del valor de reposición de la prenda (si cargás ambos se usa el mayor). Un ruedo sucio o una mancha que sale en tintorería es desgaste normal: dejalo en 0.</p><div data-danos></div></div>`;
    const f = renderFormulario(cont.querySelector("[data-form]"), FORM_PENALIDADES, ctx, p, { soloLectura: soloVer });
    const tabla = tablaEditable(cont.querySelector("[data-danos]"), {
      soloLectura: soloVer,
      textoAgregar: "Agregar tipo de daño",
      nuevaFila: () => ({ id: uid(), nombre: "", monto: 0, pctReposicion: 0 }),
      columnas: [
        { id: "nombre", etiqueta: "Daño", ayuda: "Descripción que verá quien inspecciona. Ej.: Quemadura de cigarrillo" },
        { id: "monto", etiqueta: "Monto fijo", tipo: "dinero", ancho: "150px", ayuda: "Cargo fijo en guaraníes." },
        { id: "pctReposicion", etiqueta: "% reposición", tipo: "numero", ancho: "120px", ayuda: "Porcentaje del valor de reposición de la prenda (100 = la prenda completa)." },
        { id: "nota", etiqueta: "Nota interna", ayuda: "Aclaración para el personal (opcional)." },
      ],
      filas: p.danos || [],
    });
    botonGuardar(cont, soloVer, async () => {
      const v = f.leer();
      const danos = tabla.filas().filter((x) => x.nombre);
      await ctx.guardarParametros("penalidades", { ...v, danos });
    });
  },
};
