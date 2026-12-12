// Formulario de venta (cabecera). Las líneas se cargan con el buscador de prendas y productos de la pantalla.

import { definirFormulario } from "../../nucleo/formulario.js";

export const FORM_VENTA = definirFormulario({
  id: "venta",
  titulo: "Venta",
  modulo: "ventas",
  campos: [
    { id: "fecha", etiqueta: "Fecha", tipo: "fecha", obligatorioBase: true, ayuda: "Día de la venta. Normalmente hoy." },
    {
      id: "clienteId", etiqueta: "Clienta / cliente", tipo: "busqueda", ancho: 2, obligatorioDefecto: false,
      busqueda: { ruta: (ctx) => ctx.rutaEmpresa("clientes"), etiqueta: (c) => `${c.nombre || ""} ${c.apellido || ""}`.trim(), detalle: (c) => c.documento || "", filtro: (c) => !c.anulado },
      ayuda: "Buscá por nombre o cédula. Conviene cargarla siempre: suma la compra a su historial y se usa para la factura.\n\nPara una venta chica a consumidor final se puede dejar vacío (salvo que el administrador lo haga obligatorio).",
    },
    {
      id: "canal", etiqueta: "Canal", tipo: "seleccion", defecto: "tienda",
      opciones: [{ value: "tienda", label: "En tienda" }, { value: "whatsapp", label: "WhatsApp" }, { value: "web", label: "Web / redes" }, { value: "feria", label: "Feria / evento" }],
      ayuda: "Por dónde llegó la venta. Sirve para los reportes de ventas por canal.",
    },
    { id: "observaciones", etiqueta: "Observaciones", tipo: "area", ancho: "full", maxlength: 300, ayuda: "Notas internas de la venta (arreglos incluidos, fecha de retiro, etc.). No se imprimen en la factura." },
  ],
});

export const COLUMNAS_LINEAS_VENTA = [
  { id: "descripcion", etiqueta: "Descripción", tipo: "texto", soloLectura: true, ayuda: "Prenda o producto que se vende. Se agrega con el buscador de arriba." },
  { id: "cantidad", etiqueta: "Cant.", tipo: "numero", ancho: "80px", ayuda: "Cantidad. Las prendas únicas (con código QR) siempre son 1." },
  { id: "precio", etiqueta: "Precio (IVA incl.)", tipo: "dinero", ancho: "170px", ayuda: "Precio final con IVA incluido. Se sugiere el precio de venta u outlet del modelo; podés cambiarlo." },
];
