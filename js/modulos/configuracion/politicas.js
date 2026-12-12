import { definirFormulario } from "../../nucleo/formulario.js";
import { editorSeccion } from "./_editor.js";

export const FORM_POLITICAS = definirFormulario({
  id: "politicas",
  titulo: "Políticas",
  modulo: "configuracion",
  campos: [
    { tipo: "titulo", etiqueta: "Seña y saldo" },
    { id: "senaPct", etiqueta: "Seña (% del total)", tipo: "numero", min: 0, max: 100, obligatorioBase: true, ayuda: "Porcentaje mínimo del total que se cobra para bloquear la fecha. Sin seña la reserva queda como presupuesto." },
    { id: "facturarSena", etiqueta: "Facturación de la seña", tipo: "seleccion", obligatorioBase: true, opciones: [{ value: "alCobrar", label: "Factura al cobrar la seña (recomendado)" }, { value: "alRetiro", label: "Recibo ahora, factura total al retirar" }], ancho: 2, ayuda: "Alcobrar: se emite factura por la seña y otra por el saldo al retirar (criterio más seguro ante la DNIT: la seña que fija precio y fecha es un pago a cuenta gravado).\n\nAlRetiro: se entrega un recibo por la seña y una sola factura por el total al retirar. Consultá con tu contador." },
    { id: "saldoAntesDeRetiro", etiqueta: "Saldo", tipo: "casilla", textoCasilla: "Exigir el saldo pagado antes de entregar la prenda", ayuda: "Si está marcado, Entregas no deja hacer el check-out mientras quede saldo pendiente (salvo autorización del encargado)." },
    { tipo: "titulo", etiqueta: "Identidad y riesgo" },
    { id: "ciObligatoriaParaConfirmar", etiqueta: "Cédula", tipo: "casilla", textoCasilla: "Exigir foto de la cédula (ambos lados) para confirmar una reserva", ancho: 2, ayuda: "Protege contra reservas con documentos ajenos. La foto se guarda en una zona privada que sólo ven los roles con permiso de ver clientas." },
    { id: "scoreMinimo", etiqueta: "Score mínimo", tipo: "numero", min: 0, max: 100, ayuda: "Cada clienta tiene un puntaje de 0 a 100 según su historial (atrasos, daños, no devoluciones). Por debajo de este valor, confirmar una reserva requiere autorización del encargado." },
    { tipo: "titulo", etiqueta: "Cambios y cancelaciones" },
    { id: "cambioFecha_permitido", etiqueta: "Cambio de fecha", tipo: "casilla", textoCasilla: "Permitir cambiar la fecha del evento", ayuda: "Si se permite, la clienta puede mover su reserva a otra fecha disponible, con las condiciones de abajo." },
    { id: "cambioFecha_diasMinimos", etiqueta: "Hasta cuántos días antes", tipo: "numero", min: 0, ayuda: "El cambio sólo se acepta si faltan al menos estos días para el evento original." },
    { id: "cambioFecha_cargo", etiqueta: "Cargo por cambio", tipo: "dinero", min: 0, ayuda: "Monto que se cobra por cada cambio de fecha (0 = sin cargo)." },
    { id: "cambioFecha_vecesMax", etiqueta: "Cambios permitidos", tipo: "numero", min: 0, ayuda: "Cuántas veces se puede cambiar la fecha de una misma reserva." },
    { id: "cancelacion_diasParaDevolverSena", etiqueta: "Devolver seña si cancela con (días)", tipo: "numero", min: 0, ayuda: "Si la clienta cancela con al menos estos días de anticipación, se le devuelve parte de la seña (ver %). Si cancela después, la seña queda como penalidad." },
    { id: "cancelacion_devolucionPct", etiqueta: "% de la seña que se devuelve", tipo: "numero", min: 0, max: 100, ayuda: "Porcentaje de la seña que se devuelve cuando la cancelación es a tiempo. Si la seña estaba facturada, el sistema propone la nota de crédito." },
    { id: "cancelacion_texto", etiqueta: "Texto de la política", tipo: "area", ancho: "full", ayuda: "Texto que se imprime en el contrato y se muestra en el catálogo web." },
    { tipo: "titulo", etiqueta: "Operación" },
    { id: "exclusividadPorEvento", etiqueta: "Exclusividad por evento", tipo: "seleccion", obligatorioBase: true, opciones: [{ value: "modelo", label: "No repetir el mismo modelo en un evento" }, { value: "modelo_color", label: "No repetir mismo modelo y color" }, { value: "desactivada", label: "Sin control" }], ancho: 2, ayuda: "Regla de oro del rubro: dos clientas que van a la misma fiesta no deben llevar el mismo vestido. Al reservar se pide el evento (nombre, institución y fecha) y el sistema avisa si ya hay ese modelo para ese evento." },
    { id: "limiteUsosAlerta", etiqueta: "Alerta de usos", tipo: "numero", min: 1, ayuda: "Cuando una prenda llega a esta cantidad de alquileres, el sistema sugiere evaluarla para outlet (venta de liquidación)." },
    { id: "ajusteNoReversibleRequiereAprobacion", etiqueta: "Ajustes", tipo: "casilla", textoCasilla: "Ajustes no reversibles (cortes) requieren autorización", ancho: 2, ayuda: "Cortar un ruedo o entallar sin poder volver atrás baja el valor de la prenda. Si está marcado, sólo un rol con permiso de autorizar reservas puede aprobarlo." },
    { id: "delivery_habilitado", etiqueta: "Delivery", tipo: "casilla", textoCasilla: "Entregas y devoluciones por delivery", ayuda: "Permite registrar entregas y retiros por chofer (Bolt, Uber, propio) validados con un PIN que se envía por WhatsApp a la clienta." },
    { id: "delivery_costoBase", etiqueta: "Costo base de delivery", tipo: "dinero", min: 0, ayuda: "Monto sugerido por cada viaje (se puede cambiar en cada entrega)." },
  ],
});

const PLANOS = ["cambioFecha", "cancelacion", "delivery"];

export default {
  id: "politicas",
  titulo: "Políticas",
  icono: "book",
  descripcion: "Seña, facturación de la seña, identidad, cambios de fecha, cancelaciones, exclusividad, ajustes y delivery.",
  montar(cont, ctx, { soloVer }) {
    const p = ctx.params.politicas;
    const valores = { ...p };
    for (const g of PLANOS) for (const [k, v] of Object.entries(p[g] || {})) valores[`${g}_${k}`] = v;
    editorSeccion(cont, ctx, {
      seccion: "politicas",
      formulario: FORM_POLITICAS,
      valores,
      soloVer,
      aValor: (vals) => {
        const out = {};
        for (const [k, v] of Object.entries(vals)) {
          const [g, sub] = k.split("_");
          if (sub && PLANOS.includes(g)) (out[g] ||= {})[sub] = v;
          else if (!k.endsWith("Texto")) out[k] = v;
        }
        return out;
      },
    });
  },
};
