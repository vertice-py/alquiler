// Formularios de Facturación (cada campo con su ayuda: doble clic o F1).

import { definirFormulario } from "../../nucleo/formulario.js";
import { MOTIVOS_NC } from "./servicio.js";

const etiquetaCliente = (c) => `${c.nombre || ""} ${c.apellido || ""}`.trim() || c.razonSocialFactura || "Sin nombre";

export const FORM_FACTURA = definirFormulario({
  id: "factura",
  titulo: "Factura",
  modulo: "facturacion",
  campos: [
    { tipo: "titulo", etiqueta: "Cliente" },
    {
      id: "clienteId", etiqueta: "Clienta / cliente", tipo: "busqueda", ancho: 2,
      busqueda: { ruta: (ctx) => ctx.rutaEmpresa("clientes"), etiqueta: etiquetaCliente, detalle: (c) => c.rucFactura || c.documento || "", filtro: (c) => !c.anulado },
      ayuda: "Buscá por nombre o cédula a quien se le factura. Si eligís una ficha, se completan solos el RUC o la cédula y la razón social (usa el RUC de facturación de la ficha si lo tiene).\n\nDejalo vacío para facturar a alguien sin ficha (completá abajo los datos).",
    },
    {
      id: "tipoDoc", etiqueta: "Tipo de documento", tipo: "seleccion", obligatorioBase: true, defecto: "ci",
      opciones: [{ value: "ruc", label: "RUC" }, { value: "ci", label: "Cédula" }, { value: "sinNombre", label: "Sin nombre (consumidor final)" }],
      ayuda: "RUC si la persona o empresa pide factura con RUC (crédito fiscal). Cédula si no tiene RUC. \"Sin nombre\" sólo para ventas chicas a consumidor final.",
    },
    {
      id: "ruc", etiqueta: "RUC o cédula", tipo: "texto", maxlength: 12, visible: (v) => v.tipoDoc !== "sinNombre",
      validar: (v, vals) => (vals.tipoDoc === "ruc" && v && !/^\d{3,9}$/.test(String(v).replace(/-.*/, "")) ? "Escribí el RUC sin DV (el DV va en el campo de al lado)." : ""),
      ayuda: "Número sin puntos. Para RUC, sin el dígito verificador.\n\nEjemplo: 80012345",
    },
    { id: "dv", etiqueta: "DV", tipo: "numero", min: 0, max: 9, ancho: 1, visible: (v) => v.tipoDoc === "ruc", ayuda: "Dígito verificador del RUC (el número después del guion). Ejemplo: en 80012345-6 el DV es 6." },
    { id: "razonSocial", etiqueta: "Nombre o razón social", tipo: "texto", obligatorioBase: true, ancho: 2, maxlength: 120, ayuda: "Como tiene que salir en la factura. Para empresas, la razón social exacta del RUC." },
    { tipo: "titulo", etiqueta: "Condiciones" },
    { id: "fecha", etiqueta: "Fecha de emisión", tipo: "fecha", obligatorioBase: true, ayuda: "Normalmente hoy. Para facturas electrónicas SIFEN admite hasta 72 horas hacia atrás." },
    {
      id: "condicion", etiqueta: "Condición", tipo: "seleccion", obligatorioBase: true, defecto: "contado",
      opciones: [{ value: "contado", label: "Contado" }, { value: "credito", label: "Crédito" }],
      ayuda: "Contado: se cobra en el momento (lo normal en alquileres). Crédito: queda un saldo a cobrar hasta el vencimiento (por ejemplo, empresas que pagan a 30 días).",
    },
    { id: "vencimiento", etiqueta: "Vencimiento", tipo: "fecha", visible: (v) => v.condicion === "credito", validar: (v, vals) => (vals.condicion === "credito" && !v ? "Una factura a crédito necesita vencimiento." : ""), ayuda: "Hasta cuándo tiene plazo para pagar una factura a crédito." },
    { id: "observaciones", etiqueta: "Observaciones", tipo: "area", ancho: "full", maxlength: 300, ayuda: "Texto libre que se imprime al pie (por ejemplo, número de orden de compra del cliente)." },
  ],
});

export const FORM_NOTA_CREDITO = definirFormulario({
  id: "notaCredito",
  titulo: "Nota de crédito",
  modulo: "facturacion",
  campos: [
    { id: "motivoCodigo", etiqueta: "Tipo de motivo", tipo: "seleccion", obligatorioBase: true, defecto: 2, opciones: MOTIVOS_NC, ayuda: "Motivo según la lista de SIFEN.\n\n- Devolución: se devuelve dinero (por ejemplo, cancelación de una reserva con seña facturada).\n- Descuento o bonificación: se rebaja el precio después de facturar.\n- Ajuste de precio: se facturó de más por error." },
    { id: "motivo", etiqueta: "Motivo (detalle)", tipo: "area", obligatorioBase: true, ancho: "full", maxlength: 300, ayuda: "Explicá por qué se hace la nota de crédito. Queda en el comprobante y en la auditoría.\n\nEjemplo: Cancelación de reserva R-000123; se devuelve el 50 % de la seña según política." },
    { id: "monto", etiqueta: "Monto (IVA incluido)", tipo: "dinero", obligatorioBase: true, min: 1, ayuda: "Cuánto se acredita, con IVA incluido. No puede superar lo que queda sin acreditar de la factura. Si es el total, la nota copia todas las líneas de la factura." },
  ],
});

export const COLUMNAS_LINEAS = [
  { id: "descripcion", etiqueta: "Descripción", tipo: "texto", ayuda: "Qué se cobra, como sale en la factura. Ejemplo: Alquiler vestido V-000123 · Boda Pérez 12/03." },
  { id: "cantidad", etiqueta: "Cant.", tipo: "numero", ancho: "80px", ayuda: "Cantidad. Para alquileres normalmente 1." },
  { id: "precio", etiqueta: "Precio unitario (IVA incl.)", tipo: "dinero", ancho: "160px", ayuda: "Precio con IVA incluido, en guaraníes." },
  { id: "iva", etiqueta: "IVA", tipo: "seleccion", ancho: "90px", opciones: [{ value: 10, label: "10 %" }, { value: 5, label: "5 %" }, { value: 0, label: "Exenta" }], ayuda: "Alquiler de prendas y ventas: 10 %. Usá exenta sólo si tu contador lo indica." },
];
