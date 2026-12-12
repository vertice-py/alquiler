// Formularios de reservas: cabecera del contrato, ajuste de una prenda y cambio de fecha.
// Cada campo trae su ayuda (doble clic o F1 sobre el campo).

import { definirFormulario } from "../../nucleo/formulario.js";
import { TIPOS_EVENTO } from "../../config.js";
import { nombreCompleto } from "../clientes/servicio.js";

export const TIPOS_RESERVA = [
  { value: "alquiler", label: "Alquiler para un evento" },
  { value: "confeccion", label: "Novia / quinceañera (confección, varias pruebas)" },
  { value: "opcionCompra", label: "Alquiler con opción a compra" },
];

const despuesDe = (campo, nombre) => (v, valores) => (v && valores[campo] && v < valores[campo] ? `No puede ser anterior a ${nombre}.` : "");

export const FORM_RESERVA = definirFormulario({
  id: "reserva",
  titulo: "Reserva / contrato",
  modulo: "reservas",
  campos: [
    { tipo: "titulo", etiqueta: "Clienta y tipo de reserva" },
    {
      id: "clienteId", etiqueta: "Clienta / cliente", tipo: "busqueda", ancho: 2, obligatorioBase: true,
      busqueda: { ruta: (ctx) => ctx.rutaEmpresa("clientes"), etiqueta: (c) => nombreCompleto(c), detalle: (c) => `${c.documento || ""} · ${c.telefono || ""}`, filtro: (c) => !c.anulado },
      ayuda: "Escribí el nombre o la cédula y elegí de la lista.\n\nSi es una clienta nueva, usá el botón «Nueva clienta» de arriba: para confirmar la reserva su ficha debe tener la foto de la cédula (frente y dorso).",
    },
    {
      id: "tipo", etiqueta: "Tipo de reserva", tipo: "seleccion", ancho: 2, obligatorioBase: true, defecto: "alquiler", opciones: TIPOS_RESERVA,
      ayuda: "- Alquiler: un evento puntual (fiesta, graduación, madrina).\n- Novia / quinceañera: bloqueo largo y plan de pruebas escalonadas (diseño, primera, ajuste, final).\n- Opción a compra: se alquila y la clienta puede quedarse la prenda pagando la diferencia.",
    },
    { tipo: "titulo", etiqueta: "Evento" },
    { id: "eventoNombre", etiqueta: "Nombre del evento", tipo: "texto", ancho: 2, obligatorioDefecto: true, maxlength: 120, ayuda: "Cómo se llama el evento, para detectar si otra clienta va a la misma fiesta con el mismo modelo (exclusividad).\n\nEjemplo: Boda de Ana y Juan · Colación Colegio San José" },
    { id: "eventoInstitucion", etiqueta: "Institución / familia", tipo: "texto", ancho: 2, maxlength: 120, ayuda: "Colegio, universidad, club o familia que organiza.\n\nEjemplo: Colegio Internacional — Promo 2027" },
    { id: "eventoTipo", etiqueta: "Tipo de evento", tipo: "seleccion", opciones: TIPOS_EVENTO, ayuda: "Sirve para los reportes por tipo de evento y temporada." },
    { id: "fechaEvento", etiqueta: "Fecha del evento", tipo: "fecha", obligatorioBase: true, ayuda: "Día de la fiesta. Con esta fecha se calcula el precio de temporada y los días que la prenda queda bloqueada (antes y después) según Configuración → Colchones." },
    { id: "eventoLugar", etiqueta: "Lugar", tipo: "texto", ancho: 2, maxlength: 120, ayuda: "Salón o lugar del evento (opcional).\n\nEjemplo: Salón Las Palmas, Luque" },
    { tipo: "titulo", etiqueta: "Fechas de la reserva" },
    { id: "fechaPrueba", etiqueta: "Prueba", tipo: "fecha", ayuda: "Día de la prueba con la modista. Al confirmar se agenda una cita.\n\nEn novias y quinceañeras el sistema arma un plan de pruebas escalonadas; esta fecha es la primera que se agenda si la cargás." },
    { id: "horaPrueba", etiqueta: "Hora de prueba", tipo: "hora", ayuda: "Hora de la prueba (para la cita y el recordatorio de WhatsApp)." },
    { id: "fechaRetiro", etiqueta: "Retiro", tipo: "fecha", obligatorioDefecto: true, validar: (v, val) => (v && val.fechaEvento && v > val.fechaEvento ? "El retiro tiene que ser antes o el mismo día del evento." : ""), ayuda: "Día en que la clienta retira la prenda (o se entrega por delivery). Normalmente uno o dos días antes del evento." },
    { id: "fechaDevolucion", etiqueta: "Devolución", tipo: "fecha", obligatorioDefecto: true, validar: despuesDe("fechaEvento", "la fecha del evento"), ayuda: "Día límite para devolver. Después de esta fecha corre la multa por atraso (Configuración → Penalidades).\n\nSi entre retiro y devolución hay más días de los incluidos en la tarifa, se suma el recargo por día extra." },
    { tipo: "titulo", etiqueta: "Entrega" },
    { id: "entregaModo", etiqueta: "Forma de entrega", tipo: "seleccion", defecto: "tienda", opciones: [{ value: "tienda", label: "Retira en la tienda" }, { value: "delivery", label: "Delivery (chofer)" }], ayuda: "Delivery: al entregar, el chofer tiene que decir el PIN de 6 dígitos que se le manda a la clienta por WhatsApp. Sin PIN no se entrega." },
    { id: "direccionEntrega", etiqueta: "Dirección de entrega", tipo: "ubicacion", ancho: 3, maxlength: 200, visible: (v) => v.entregaModo === "delivery", ayuda: "Dirección completa y referencia para el chofer.\n\nEjemplo: Mcal. López 1234 c/ Brasilia, portón verde" },
    { tipo: "titulo", etiqueta: "Precio" },
    { id: "extras", etiqueta: "Extras", tipo: "dinero", ayuda: "Cargos adicionales: arreglos especiales, delivery, accesorios fuera del kit.\n\nSe suman al total del alquiler." },
    { id: "descuento", etiqueta: "Descuento", tipo: "dinero", ayuda: "Descuento en guaraníes sobre el total. Indicá el motivo." },
    { id: "motivoDescuento", etiqueta: "Motivo del descuento", tipo: "texto", ancho: 2, maxlength: 120, visible: (v) => Number(v.descuento) > 0, ayuda: "Por qué se hace el descuento (queda en la auditoría).\n\nEjemplo: Clienta frecuente · Promo graduación" },
    { id: "garantiaManual", etiqueta: "Garantía (si querés otro monto)", tipo: "dinero", ayuda: "Si lo dejás vacío se usa la garantía sugerida: el % del valor de reposición de cada prenda, con el mínimo de Configuración → Tarifas.\n\nLa garantía NO se factura: es un depósito que se devuelve después de inspeccionar las prendas." },
    { id: "precioCompra", etiqueta: "Precio de compra (opción a compra)", tipo: "dinero", visible: (v) => v.tipo === "opcionCompra", ayuda: "Cuánto paga la clienta si se queda la prenda (además de lo ya pagado por el alquiler)." },
    { id: "observaciones", etiqueta: "Observaciones", tipo: "area", ancho: "full", filas: 2, maxlength: 1000, ayuda: "Notas internas de la reserva: pedidos especiales, cómo contactarla, acuerdos." },
  ],
});

export const FORM_AJUSTE = definirFormulario({
  id: "ajusteReserva",
  titulo: "Ajuste de prenda",
  modulo: "reservas",
  campos: [
    { id: "linea", etiqueta: "Prenda", tipo: "seleccion", ancho: 2, obligatorioBase: true, opciones: (ctx, v) => v._lineas || [], ayuda: "Prenda de la reserva a la que se le hace el ajuste." },
    { id: "descripcion", etiqueta: "Qué se ajusta", tipo: "texto", ancho: 2, obligatorioBase: true, maxlength: 200, ayuda: "Detalle para la modista y para descoser al volver.\n\nEjemplo: Subir ruedo 3 cm · Pinzas en cintura 2 cm · Acortar breteles" },
    { id: "reversible", etiqueta: "Reversible", tipo: "casilla", defecto: true, textoCasilla: "Se puede deshacer sin cortar tela", ayuda: "Marcado = el ajuste se descose al volver y la prenda queda como estaba.\n\nSin marcar = corta tela o cambia la prenda para siempre: necesita autorización de la encargada (permiso Autorizar en Reservas) y baja el valor de reventa." },
    { id: "medida", etiqueta: "Medida", tipo: "texto", maxlength: 40, ayuda: "Medida del ajuste (opcional).\n\nEjemplo: 3 cm" },
    { id: "notas", etiqueta: "Notas", tipo: "area", ancho: "full", filas: 2, maxlength: 400, ayuda: "Notas técnicas para el taller." },
  ],
});

export const FORM_CAMBIO_FECHA = definirFormulario({
  id: "cambioFechaReserva",
  titulo: "Cambio de fecha",
  modulo: "reservas",
  campos: [
    { id: "fechaEvento", etiqueta: "Nueva fecha del evento", tipo: "fecha", obligatorioBase: true, ayuda: "Fecha nueva del evento. Se vuelve a verificar que las prendas estén libres con los colchones de antes y después." },
    { id: "fechaRetiro", etiqueta: "Nuevo retiro", tipo: "fecha", obligatorioBase: true, validar: (v, val) => (v && val.fechaEvento && v > val.fechaEvento ? "El retiro tiene que ser antes del evento." : ""), ayuda: "Nuevo día de retiro." },
    { id: "fechaDevolucion", etiqueta: "Nueva devolución", tipo: "fecha", obligatorioBase: true, validar: despuesDe("fechaEvento", "la fecha del evento"), ayuda: "Nuevo día límite de devolución." },
    { id: "motivo", etiqueta: "Motivo", tipo: "texto", ancho: 3, obligatorioBase: true, maxlength: 200, ayuda: "Por qué se cambia (queda en la auditoría).\n\nEjemplo: Se postergó la boda" },
  ],
});
