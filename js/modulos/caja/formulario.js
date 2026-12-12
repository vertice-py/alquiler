import { definirFormulario } from "../../nucleo/formulario.js";
import { MEDIOS_PAGO } from "../../config.js";
import { CONCEPTOS_COBRO } from "./servicio.js";
import { fmtGs } from "../../nucleo/utils.js";

const MEDIOS = MEDIOS_PAGO.filter((m) => m.value !== "garantia");
const reservaBusqueda = {
  ruta: (ctx) => ctx.rutaEmpresa("reservas"),
  etiqueta: (r) => `${r.numero || ""} · ${r.clienteNombre || ""}`,
  detalle: (r) => `${r.estado || ""} · saldo ${fmtGs(r.saldo || 0)}`,
  filtro: (r) => !r.anulado && r.estado !== "cancelada",
};
const conReferencia = (v) => v.medio && v.medio !== "efectivo";

export const FORM_APERTURA_CAJA = definirFormulario({
  id: "aperturaCaja",
  titulo: "Apertura de caja",
  modulo: "caja",
  campos: [
    { id: "saldoInicial", etiqueta: "Efectivo inicial (cambio)", tipo: "dinero", obligatorioBase: true, ancho: 2, defecto: 0,
      ayuda: "Plata en efectivo que hay en la caja al empezar el día (el cambio). Contala antes de abrir.\n\nEjemplo: 200.000" },
    { id: "observaciones", etiqueta: "Observaciones", tipo: "area", filas: 2, ancho: "full", maxlength: 300,
      ayuda: "Cualquier aclaración de la apertura. Ejemplo: faltan monedas de 500." },
  ],
});

export const FORM_COBRO = definirFormulario({
  id: "cobro",
  titulo: "Cobro",
  modulo: "caja",
  campos: [
    { tipo: "titulo", etiqueta: "Qué se cobra" },
    { id: "reservaId", etiqueta: "Reserva", tipo: "busqueda", obligatorioBase: true, ancho: 2, busqueda: reservaBusqueda,
      ayuda: "Escribí el número de reserva (R-…) o el nombre de la clienta y elegila. Se muestra el saldo pendiente." },
    { id: "concepto", etiqueta: "Concepto", tipo: "seleccion", opciones: CONCEPTOS_COBRO.filter((c) => c.value !== "venta"), obligatorioBase: true, ancho: 2,
      ayuda: "- Seña: el pago que bloquea la fecha (por defecto 30%). Se factura al cobrar o al retiro, según Configuración → Políticas.\n- Saldo: el resto del alquiler, antes del retiro.\n- Extra: días adicionales, delivery, arreglos especiales.\n- Multa por atraso / Cargo por daños: los que dejó la devolución.\n\nLa garantía NO se cobra acá: va en la pestaña Garantías (no es ingreso ni se factura)." },
    { id: "monto", etiqueta: "Monto", tipo: "dinero", obligatorioBase: true, ancho: 2,
      ayuda: "Importe que entrega la clienta, en guaraníes. No puede superar el saldo pendiente de la reserva." },
    { id: "medio", etiqueta: "Medio de pago", tipo: "seleccion", opciones: MEDIOS, defecto: "efectivo", obligatorioBase: true, ancho: 2,
      ayuda: "Cómo pagó. Transferencias: verificá que el titular de la cuenta coincida con la clienta antes de entregar prendas." },
    { id: "referencia", etiqueta: "Referencia", tipo: "texto", ancho: 2, maxlength: 60, visible: conReferencia, obligatorioDefecto: true,
      ayuda: "N.º de transferencia, de voucher de tarjeta o de operación QR. Sirve para conciliar con el banco.\n\nEjemplo: SIPAP 0012345678." },
    { id: "observaciones", etiqueta: "Observaciones", tipo: "area", filas: 2, ancho: "full", maxlength: 300,
      ayuda: "Aclaraciones del cobro. Ejemplo: paga el saldo la madre de la clienta." },
  ],
});

// Cobro de una venta directa (Ventas → Cobrar). La venta se factura entera desde Ventas / Facturación.
export const FORM_COBRO_VENTA = definirFormulario({
  id: "cobroVenta",
  titulo: "Cobro de una venta",
  modulo: "caja",
  campos: [
    { id: "monto", etiqueta: "Monto", tipo: "dinero", obligatorioBase: true, ancho: 2,
      ayuda: "Importe que paga ahora. Puede ser una parte (seña de una compra) o el total pendiente de la venta." },
    { id: "medio", etiqueta: "Medio de pago", tipo: "seleccion", opciones: MEDIOS, defecto: "efectivo", obligatorioBase: true, ancho: 2,
      ayuda: "Cómo pagó. Transferencias: verificá que el titular de la cuenta coincida con quien compra." },
    { id: "referencia", etiqueta: "Referencia", tipo: "texto", ancho: 2, maxlength: 60, visible: conReferencia, obligatorioDefecto: true,
      ayuda: "N.º de transferencia, voucher de tarjeta u operación QR, para conciliar con el banco." },
    { id: "observaciones", etiqueta: "Observaciones", tipo: "area", filas: 2, ancho: "full", maxlength: 300,
      ayuda: "Aclaraciones del cobro." },
  ],
});

export const FORM_GARANTIA = definirFormulario({
  id: "garantia",
  titulo: "Garantía",
  modulo: "caja",
  campos: [
    { id: "reservaId", etiqueta: "Reserva", tipo: "busqueda", obligatorioBase: true, ancho: 2, busqueda: reservaBusqueda,
      ayuda: "La reserva por la que se deja la garantía. Una reserva tiene una sola garantía vigente." },
    { id: "monto", etiqueta: "Monto de la garantía", tipo: "dinero", obligatorioBase: true, ancho: 2,
      ayuda: "Lo que deja la clienta como garantía. Se sugiere el de la reserva (por defecto 50% del valor de reposición, con un mínimo; Configuración → Tarifas).\n\nNo es un ingreso: se guarda y se devuelve después de inspeccionar las prendas, descontando daños." },
    { id: "medio", etiqueta: "Medio", tipo: "seleccion", opciones: MEDIOS, defecto: "efectivo", obligatorioBase: true, ancho: 2,
      ayuda: "Cómo dejó la garantía. Si fue con tarjeta, anotá el voucher en Referencia; se devuelve por el mismo medio." },
    { id: "referencia", etiqueta: "Referencia", tipo: "texto", ancho: 2, maxlength: 60, visible: conReferencia,
      ayuda: "N.º de transferencia o voucher. Ejemplo: Voucher 004512." },
    { id: "observaciones", etiqueta: "Observaciones", tipo: "area", filas: 2, ancho: "full", maxlength: 300,
      ayuda: "Aclaraciones. Ejemplo: deja también el pagaré firmado por Gs. 4.500.000." },
  ],
});

export const FORM_APLICAR_GARANTIA = definirFormulario({
  id: "aplicarGarantia",
  titulo: "Aplicar garantía a cargos",
  modulo: "caja",
  campos: [
    { id: "monto", etiqueta: "Monto a aplicar", tipo: "dinero", obligatorioBase: true, ancho: 2,
      ayuda: "Parte de la garantía que se queda la tienda para cubrir daños, faltantes o multas de la devolución. Se registra como cobro (medio: garantía), baja el saldo de la reserva y se factura." },
    { id: "motivo", etiqueta: "Motivo", tipo: "texto", obligatorioBase: true, ancho: 2, maxlength: 160,
      ayuda: "Qué se cobra. Ejemplo: cierre dañado + 2 días de atraso (devolución E-000045)." },
  ],
});

export const FORM_DEVOLVER_GARANTIA = definirFormulario({
  id: "devolverGarantia",
  titulo: "Devolver garantía",
  modulo: "caja",
  campos: [
    { id: "monto", etiqueta: "Monto a devolver", tipo: "dinero", obligatorioBase: true, ancho: 2,
      ayuda: "Lo que se le devuelve a la clienta. Por defecto, todo lo que queda de la garantía después de aplicar los cargos." },
    { id: "medio", etiqueta: "Medio", tipo: "seleccion", opciones: MEDIOS, defecto: "efectivo", obligatorioBase: true, ancho: 2,
      ayuda: "Cómo se devuelve. Lo habitual es por el mismo medio con que la dejó. En efectivo sale de la caja del día." },
    { id: "referencia", etiqueta: "Referencia", tipo: "texto", ancho: 2, maxlength: 60, visible: conReferencia,
      ayuda: "N.º de transferencia o de anulación del voucher." },
  ],
});

export const FORM_EGRESO = definirFormulario({
  id: "egresoCaja",
  titulo: "Egreso de caja",
  modulo: "caja",
  campos: [
    { id: "concepto", etiqueta: "Concepto", tipo: "texto", obligatorioBase: true, ancho: 2, maxlength: 120,
      ayuda: "Para qué salió la plata. Ejemplo: pago tintorería Central ticket 4512; compra de hilos; retiro del dueño." },
    { id: "monto", etiqueta: "Monto", tipo: "dinero", obligatorioBase: true, ancho: 1,
      ayuda: "Importe que sale de la caja, en guaraníes." },
    { id: "medio", etiqueta: "Medio", tipo: "seleccion", opciones: MEDIOS, defecto: "efectivo", obligatorioBase: true, ancho: 1,
      ayuda: "Normalmente efectivo. Si pagaste por transferencia, elegí transferencia para que no descuadre el efectivo." },
    { id: "comprobante", etiqueta: "Comprobante", tipo: "texto", ancho: 2, maxlength: 40,
      ayuda: "N.º de factura o recibo del gasto, para la contabilidad. Ejemplo: 001-002-0004512." },
  ],
});
