import { PLANTILLAS_WA_DEFECTO } from "../../config.js";
import { definirFormulario } from "../../nucleo/formulario.js";
import { editorSeccion } from "./_editor.js";

const vars = "Variables: {cliente} {empresa} {numeroReserva} {fechaEvento} {fechaPrueba} {horaPrueba} {fechaRetiro} {fechaDevolucion} {sena} {saldo} {garantia} {garantiaDevuelta} {atrasoPorDia} {pin}";

const campo = (id, etiqueta, cuando) => ({ id, etiqueta, tipo: "area", filas: 3, ancho: "full", obligatorioBase: true, ayuda: `${cuando}\n\nEl sistema abre WhatsApp con este mensaje ya escrito para el número de la clienta; la persona lo revisa y lo envía (no se manda solo).\n\n${vars}` });

export const FORM_PLANTILLAS = definirFormulario({
  id: "plantillas",
  titulo: "Mensajes de WhatsApp",
  modulo: "configuracion",
  campos: [
    campo("confirmacion", "Confirmación de reserva", "Se ofrece al confirmar una reserva con seña."),
    campo("recordatorioPrueba", "Recordatorio de prueba (48 h antes)", "Aparece en el tablero y la agenda para las pruebas de los próximos 2 días."),
    campo("retiro", "Prenda lista para retirar", "Se ofrece cuando la prenda pasa a \"Lista para retiro\"."),
    campo("devolucion", "Aviso del día de devolución", "Aparece en el tablero el día en que vence la devolución."),
    campo("atraso", "Aviso de atraso", "Aparece en el tablero para las devoluciones vencidas."),
    campo("pinDelivery", "PIN para delivery", "Se ofrece al programar una entrega o retiro por chofer. {pin} es el código que la clienta le da al chofer."),
    campo("garantiaDevuelta", "Garantía devuelta", "Se ofrece al cerrar la inspección y devolver la garantía."),
  ],
});

export default {
  id: "plantillas",
  titulo: "Mensajes de WhatsApp",
  icono: "whatsapp",
  descripcion: "Textos de los mensajes que el sistema prepara para enviar por WhatsApp (enlaces wa.me, sin costo).",
  montar(cont, ctx, { soloVer }) {
    editorSeccion(cont, ctx, { seccion: "plantillas", formulario: FORM_PLANTILLAS, valores: { ...PLANTILLAS_WA_DEFECTO, ...ctx.params.plantillas }, soloVer });
  },
};
