import { TEXTOS_DEFECTO, VARIABLES_TEXTO } from "../../config.js";
import { definirFormulario } from "../../nucleo/formulario.js";
import { editorSeccion } from "./_editor.js";
import { esc } from "../../nucleo/utils.js";

const ayudaVars = `Podés usar estas variables entre llaves; al imprimir se reemplazan por los datos de la reserva:\n\n${VARIABLES_TEXTO.map((v) => `{${v}}`).join(" ")}`;

export const FORM_TEXTOS = definirFormulario({
  id: "textos",
  titulo: "Textos legales",
  modulo: "configuracion",
  campos: [
    { id: "contrato", etiqueta: "Contrato de locación", tipo: "area", filas: 16, ancho: "full", obligatorioBase: true, ayuda: `Texto del contrato que firma la clienta al retirar. Revisalo con tu abogado.\n\n${ayudaVars}` },
    { id: "pagare", etiqueta: "Pagaré a la vista", tipo: "area", filas: 12, ancho: "full", obligatorioBase: true, ayuda: `Pagaré por el valor de reposición de las prendas, que se firma en papel (es el respaldo ejecutable si no devuelven). {valorReposicionLetras} escribe el monto en letras.\n\n${ayudaVars}` },
    { id: "reciboGarantia", etiqueta: "Recibo de garantía", tipo: "area", filas: 6, ancho: "full", obligatorioBase: true, ayuda: `Recibo NO fiscal que se entrega al cobrar la garantía (la garantía no se factura: se devuelve o se aplica a daños).\n\n${ayudaVars}` },
  ],
});

export default {
  id: "textos",
  titulo: "Contrato y pagaré",
  icono: "file",
  descripcion: "Textos que se imprimen para firmar: contrato de locación, pagaré y recibo de garantía.",
  montar(cont, ctx, { soloVer }) {
    editorSeccion(cont, ctx, { seccion: "textos", formulario: FORM_TEXTOS, valores: { ...TEXTOS_DEFECTO, ...ctx.params.textos }, soloVer });
    cont.insertAdjacentHTML("afterbegin", `<p class="ayuda">Variables disponibles: ${VARIABLES_TEXTO.map((v) => `<code>{${esc(v)}}</code>`).join(" ")}</p>`);
  },
};
