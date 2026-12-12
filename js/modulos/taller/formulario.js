import { definirFormulario } from "../../nucleo/formulario.js";
import { TIPOS_ORDEN } from "./servicio.js";

const externa = (v) => v.tipo === "tintoreria_externa";

export const FORM_ORDEN_TALLER = definirFormulario({
  id: "ordenTaller",
  titulo: "Orden de taller",
  modulo: "taller",
  campos: [
    { tipo: "titulo", etiqueta: "Qué prenda y qué trabajo" },
    { id: "unidadId", etiqueta: "Prenda", tipo: "busqueda", obligatorioBase: true, ancho: 2,
      busqueda: { ruta: (ctx) => ctx.rutaEmpresa("unidades"), etiqueta: (u) => `${u.codigo || ""} · ${u.modeloNombre || ""}`, detalle: (u) => `Talle ${u.talle || "—"} · ${u.estado || ""}`, filtro: (u) => !u.anulado && !["vendida", "baja"].includes(u.estado) },
      ayuda: "Escribí o escaneá el código de la prenda (el del QR) o el nombre del modelo y elegila de la lista.\n\nEjemplo: V-000123." },
    { id: "tipo", etiqueta: "Tipo de trabajo", tipo: "seleccion", opciones: TIPOS_ORDEN, obligatorioBase: true, ancho: 2,
      ayuda: "- Ajuste: adaptar la prenda a la clienta de una reserva (ruedo, pinzas, breteles). Si no es reversible, necesita aprobación.\n- Descostura: deshacer los ajustes de un alquiler para que vuelva a su medida original.\n- Reparación: arreglar un daño (cierre, rotura, pedrería).\n- Lavandería interna o Tintorería externa: limpieza después de cada uso." },
    { id: "descripcion", etiqueta: "Qué hay que hacer", tipo: "area", filas: 2, ancho: "full", obligatorioDefecto: true, maxlength: 600,
      ayuda: "Detalle del trabajo para la modista o la tintorería.\n\nEjemplo: subir ruedo 3 cm con hilván (reversible); cambiar cierre invisible de 50 cm." },
    { id: "reversible", etiqueta: "¿Se puede deshacer?", tipo: "casilla", textoCasilla: "Sí, el ajuste es reversible (no se corta tela)", defecto: true, ancho: 2, visible: (v) => v.tipo === "ajuste",
      ayuda: "Marcá si el ajuste se puede deshacer al volver (hilván, pinzas sin cortar). Un ajuste NO reversible baja el valor de la prenda y requiere autorización de la encargada." },
    { tipo: "titulo", etiqueta: "Plazos y costo" },
    { id: "fechaLimite", etiqueta: "Fecha límite", tipo: "fecha", ancho: 1,
      ayuda: "Hasta cuándo tiene que estar terminada. Si la dejás vacía, se calcula sola: el día anterior al primer día bloqueado por la próxima reserva de la prenda (o en 7 días si no tiene reserva)." },
    { id: "fechaEstimada", etiqueta: "Terminación estimada", tipo: "fecha", ancho: 1,
      ayuda: "Cuándo calcula la modista o la tintorería que va a estar lista. Si es posterior a la fecha límite, la orden aparece con la alerta \"No llega\"." },
    { id: "asignadoA", etiqueta: "Asignada a", tipo: "texto", ancho: 2, maxlength: 80,
      ayuda: "Quién hace el trabajo. Ejemplo: Rosa (modista) o Lavandería del local." },
    { id: "proveedor", etiqueta: "Tintorería", tipo: "texto", ancho: 2, maxlength: 80, visible: externa, obligatorioDefecto: true,
      ayuda: "Nombre de la tintorería externa. Ejemplo: Tintorería Central (sucursal Villa Morra)." },
    { id: "fechaEnvio", etiqueta: "Enviada el", tipo: "fecha", ancho: 1, visible: externa,
      ayuda: "Día en que la prenda salió hacia la tintorería." },
    { id: "comprobante", etiqueta: "N.º de ticket", tipo: "texto", ancho: 1, maxlength: 30, visible: externa,
      ayuda: "Número del ticket o remito de la tintorería, para reclamar la prenda." },
    { id: "costo", etiqueta: "Costo", tipo: "dinero", ancho: 1,
      ayuda: "Lo que cuesta el trabajo (tintorería, hilos, cierre, horas de la modista). Se suma al costo acumulado de la prenda para calcular su rentabilidad real (ROI)." },
    { id: "observaciones", etiqueta: "Observaciones", tipo: "area", filas: 2, ancho: "full", maxlength: 600,
      ayuda: "Cualquier otra indicación. Ejemplo: no planchar la pedrería; lavar en seco solamente." },
  ],
});

export const FORM_TERMINAR_ORDEN = definirFormulario({
  id: "terminarOrdenTaller",
  titulo: "Terminar orden de taller",
  modulo: "taller",
  campos: [
    { id: "costo", etiqueta: "Costo final", tipo: "dinero", ancho: 2,
      ayuda: "Costo real del trabajo terminado (ticket de tintorería, repuestos, horas). Queda sumado al costo acumulado de la prenda." },
    { id: "resultado", etiqueta: "Resultado", tipo: "seleccion", ancho: 2, defecto: "ok", obligatorioBase: true,
      opciones: [{ value: "ok", label: "Quedó bien" }, { value: "baja", label: "No tiene arreglo (dar de baja)" }, { value: "outlet", label: "Pasar a outlet (venta)" }],
      ayuda: "Si la prenda quedó bien vuelve a estar disponible (o lista para retiro si tiene una reserva en los próximos días). Si no tiene arreglo, se da de baja o pasa al outlet." },
    { id: "notas", etiqueta: "Notas", tipo: "area", filas: 2, ancho: "full", maxlength: 400,
      ayuda: "Qué se hizo, para el historial de la prenda. Ejemplo: se cambió el cierre; quedó una marca leve en el forro." },
  ],
});
