// Formulario de cita (medición, prueba, retiro, devolución).

import { definirFormulario } from "../../nucleo/formulario.js";
import { nombreCompleto } from "../clientes/servicio.js";
import { TIPOS_CITA, ESTADOS_CITA } from "./servicio.js";

export const FORM_CITA = definirFormulario({
  id: "cita",
  titulo: "Cita",
  modulo: "agenda",
  campos: [
    { tipo: "titulo", etiqueta: "Cuándo" },
    { id: "fecha", etiqueta: "Fecha", tipo: "fecha", obligatorioBase: true, ayuda: "Día de la cita.\n\nEjemplo: 2027-03-01" },
    { id: "hora", etiqueta: "Hora", tipo: "hora", obligatorioBase: true, ayuda: "Hora de inicio. El sistema avisa si el probador ya está ocupado o si se supera la cantidad de probadores de la tienda (Configuración → General)." },
    { id: "duracionMin", etiqueta: "Duración (min)", tipo: "numero", min: 10, max: 480, paso: 5, defecto: 45, ayuda: "Cuánto dura la cita en minutos. Una prueba de novia suele llevar 60–90; un retiro, 15." },
    { id: "probador", etiqueta: "Probador", tipo: "seleccion", opciones: (ctx) => Array.from({ length: Number(ctx.params.general?.probadores) || 1 }, (_, i) => ({ value: String(i + 1), label: `Probador ${i + 1}` })), ayuda: "Probador donde se atiende. Si lo dejás vacío, el sistema asigna el primero libre." },
    { tipo: "titulo", etiqueta: "Quién y para qué" },
    {
      id: "clienteId", etiqueta: "Clienta", tipo: "busqueda", ancho: 2,
      busqueda: { ruta: (ctx) => ctx.rutaEmpresa("clientes"), etiqueta: (c) => nombreCompleto(c), detalle: (c) => `${c.documento || ""} · ${c.telefono || ""}`, filtro: (c) => !c.anulado },
      ayuda: "Escribí nombre o cédula y elegí. Si todavía no tiene ficha (por ejemplo, viene del catálogo web), completá nombre y WhatsApp abajo.",
    },
    { id: "nombre", etiqueta: "Nombre (si no tiene ficha)", tipo: "texto", maxlength: 80, visible: (v) => !v.clienteId, ayuda: "Nombre de la persona cuando todavía no tiene ficha de clienta." },
    { id: "telefono", etiqueta: "WhatsApp", tipo: "telefono", visible: (v) => !v.clienteId, ayuda: "Número para el recordatorio por WhatsApp.\n\nEjemplo: 0981 123 456" },
    { id: "tipo", etiqueta: "Tipo", tipo: "seleccion", obligatorioBase: true, defecto: "prueba", opciones: TIPOS_CITA, ayuda: "- Medición: se toman las medidas para elegir talle.\n- Prueba: la clienta se prueba la prenda y la modista marca ajustes.\n- Retiro / Devolución: entrega o vuelta de la prenda." },
    { id: "motivo", etiqueta: "Detalle", tipo: "texto", ancho: 2, maxlength: 120, ayuda: "Qué se hace en la cita.\n\nEjemplo: Primera prueba vestido de novia" },
    { id: "estado", etiqueta: "Estado", tipo: "seleccion", defecto: "pendiente", opciones: Object.entries(ESTADOS_CITA).map(([value, e]) => ({ value, label: e.nombre })), ayuda: "Pendiente: agendada sin confirmar. Confirmada: la clienta confirmó. Hecha / No vino: después de la cita (las ausencias quedan en el historial)." },
    { id: "notas", etiqueta: "Notas", tipo: "area", ancho: "full", filas: 2, maxlength: 600, ayuda: "Notas para quien atiende (qué traer, preferencias)." },
  ],
});
