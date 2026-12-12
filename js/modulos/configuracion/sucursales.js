import { definirFormulario } from "../../nucleo/formulario.js";
import { vistaLista } from "../../nucleo/lista.js";
import { insignia } from "../../nucleo/ui.js";

export const FORM_SUCURSAL = definirFormulario({
  id: "sucursal",
  titulo: "Sucursal",
  modulo: "configuracion",
  campos: [
    { id: "nombre", etiqueta: "Nombre", tipo: "texto", obligatorioBase: true, ancho: 2, maxlength: 60, ayuda: "Cómo se llama el local dentro del sistema.\n\nEjemplo: Casa central, Shopping del Sol" },
    { id: "establecimiento", etiqueta: "Código de establecimiento", tipo: "texto", maxlength: 3, obligatorioDefecto: true, ayuda: "Número de establecimiento de tu timbrado para este local (3 dígitos). Es la primera parte del número de factura: 001-001-0000001.", validar: (v) => (v && !/^\d{3}$/.test(v) ? "Deben ser 3 dígitos, por ejemplo 001." : "") },
    { id: "telefono", etiqueta: "Teléfono", tipo: "telefono", ayuda: "Teléfono del local." },
    { id: "direccion", etiqueta: "Dirección", tipo: "ubicacion", ancho: "full", ayuda: "Dirección del local (para retiros y devoluciones). Es el punto de partida de la «Ruta del día» y el «Cómo llegar» del catálogo web.\n\nBotón «Mapa»: ubicala en Google Maps (si la tienda lo configuró) para que el chofer llegue directo." },
    { id: "activo", etiqueta: "Activa", tipo: "casilla", textoCasilla: "Sucursal en funcionamiento", defecto: true, ayuda: "Desmarcá si el local cerró: deja de aparecer para elegir, pero su historial se conserva." },
  ],
});

export default {
  id: "sucursales",
  titulo: "Sucursales",
  icono: "store",
  descripcion: "Locales de la empresa. Cada usuario puede quedar limitado a una o más sucursales.",
  montar(cont, ctx) {
    vistaLista(cont, ctx, {
      titulo: "",
      modulo: "configuracion",
      coleccion: "sucursales",
      formulario: FORM_SUCURSAL,
      tituloRegistro: "sucursal",
      femenino: true,
      anchoModal: "md",
      permisos: { crear: "configuracion.editar", editar: "configuracion.editar", anular: "configuracion.editar" },
      resumen: (d) => d.nombre,
      valoresNuevo: () => ({ activo: true, establecimiento: "001" }),
      columnas: [
        { titulo: "Nombre", campo: "nombre" },
        { titulo: "Establecimiento", campo: "establecimiento" },
        { titulo: "Dirección", campo: "direccion" },
        { titulo: "Estado", campo: "activo", formato: (v) => (v === false ? insignia("Inactiva", "neutro") : insignia("Activa", "ok")) },
      ],
      despuesDeGuardar: () => ctx.recargarConfig(),
    });
  },
};
