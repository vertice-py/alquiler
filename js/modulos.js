// REGISTRO CENTRAL de Vértice Alquiler. De esta tabla salen el menú, las rutas, los permisos de cada rol,
// la pantalla "Campos obligatorios" y las reglas de Firestore (herramientas/generar-reglas.mjs).
// Para agregar un módulo: sumarlo a MODULOS, crear js/modulos/<id>/index.js y, si tiene formularios,
// registrarlos en FORMULARIOS. Después: node herramientas/generar-reglas.mjs

export const ACCIONES = {
  ver: "Ver",
  crear: "Cargar",
  editar: "Modificar",
  anular: "Anular",
  aprobar: "Autorizar",
  exportar: "Exportar",
};

/*
 * id           carpeta js/modulos/<id>/ y prefijo del permiso ("reservas.crear")
 * grupo        sección del menú
 * acciones     permisos que existen para el módulo
 * colecciones  colecciones propias bajo empresas/{e}/ ("publico/x" = publico/{e}/x)
 * afecta       colecciones de OTROS módulos que este módulo también escribe (efectos laterales:
 *              p. ej. una reserva cambia el estado de la unidad). Formato de cada elemento:
 *                "unidades"                   → puede MODIFICAR documentos existentes (cualquier campo)
 *                "historialUnidad+"           → además puede CREAR documentos nuevos
 *                "clientes:historial,score"   → sólo puede modificar esos campos
 *              Las reglas lo permiten a quien tenga crear/editar/aprobar (o anular) en este módulo.
 * privado      las colecciones propias sólo las lee quien tiene "<id>.ver" (el resto: cualquier usuario de la empresa)
 */
export const MODULOS = [
  { id: "inicio", nombre: "Tablero", icono: "home", grupo: "Operación", fijo: true, acciones: ["ver"], colecciones: [] },
  {
    id: "reservas", nombre: "Reservas", icono: "calendar", grupo: "Operación",
    descripcion: "Contratos de alquiler y venta: fechas, prendas, evento, ajustes, exclusividad y disponibilidad.",
    acciones: ["ver", "crear", "editar", "anular", "aprobar", "exportar"],
    colecciones: ["reservas", "bloqueos"],
    afecta: ["unidades", "historialUnidad+", "clientes:historial,score", "movimientosStock+", "publico/catalogo", "publico/seguimiento+", "citas+", "publico/solicitudes"],
  },
  {
    id: "agenda", nombre: "Agenda", icono: "clock", grupo: "Operación",
    descripcion: "Citas de medición, prueba, retiro y devolución por probador.",
    acciones: ["ver", "crear", "editar", "anular"],
    colecciones: ["citas"],
  },
  {
    id: "entregas", nombre: "Entregas y devoluciones", icono: "truck", grupo: "Operación",
    descripcion: "Check-out y check-in con QR, fotos, firma, delivery con PIN y registro de daños.",
    acciones: ["ver", "crear", "editar", "anular"],
    colecciones: ["entregas"],
    afecta: ["unidades", "historialUnidad+", "reservas", "ordenesTaller+", "garantias", "clientes:historial,score", "productos:stock", "movimientosStock+", "imagenes+", "imagenesIndice+", "imagenesPrivadas+", "publico/seguimiento"],
  },
  {
    id: "taller", nombre: "Taller y lavandería", icono: "scissors", grupo: "Operación",
    descripcion: "Ajustes, descosturas, reparaciones y tintorería con fecha límite según la próxima reserva.",
    acciones: ["ver", "crear", "editar", "anular"],
    colecciones: ["ordenesTaller"],
    afecta: ["unidades", "historialUnidad+"],
  },
  {
    id: "solicitudes", nombre: "Pedidos web", icono: "bell", grupo: "Operación",
    descripcion: "Pre-reservas y pedidos de cita que llegan del catálogo público.",
    acciones: ["ver", "editar"],
    colecciones: ["publico/solicitudes"],
    afecta: ["citas+", "clientes+:historial,score"],
  },
  {
    id: "catalogo", nombre: "Prendas", icono: "hanger", grupo: "Inventario",
    descripcion: "Modelos y unidades físicas con QR, medidas, costo, usos, ROI y estado.",
    acciones: ["ver", "crear", "editar", "anular", "exportar"],
    colecciones: ["modelos", "unidades", "historialUnidad", "imagenes", "imagenesIndice", "imagenesOriginales", "publico/catalogo", "publico/fotos"],
  },
  {
    id: "productos", nombre: "Accesorios y productos", icono: "tag", grupo: "Inventario",
    descripcion: "Artículos por cantidad (carteras, aros, enaguas…), stock por sucursal y kits.",
    acciones: ["ver", "crear", "editar", "anular"],
    colecciones: ["productos", "movimientosStock", "kits"],
  },
  {
    id: "clientes", nombre: "Clientas y clientes", icono: "users", grupo: "Clientes", privado: true,
    descripcion: "Fichas con cédula, WhatsApp, medidas, historial, score y lista negra.",
    acciones: ["ver", "crear", "editar", "anular", "aprobar", "exportar"],
    colecciones: ["clientes", "medidas", "imagenesPrivadas"],
  },
  {
    id: "caja", nombre: "Caja y cobros", icono: "wallet", grupo: "Dinero",
    descripcion: "Señas, saldos, garantías (pasivo), multas, daños, egresos y cierre de caja.",
    acciones: ["ver", "crear", "editar", "anular", "aprobar"],
    colecciones: ["cobros", "garantias", "cajas", "movimientosCaja"],
    afecta: ["reservas", "ventas", "clientes:historial,score", "facturas+", "publico/seguimiento"],
  },
  {
    id: "facturacion", nombre: "Facturación", icono: "receipt", grupo: "Dinero",
    descripcion: "Facturas y notas de crédito con timbrado; envío a SIFEN por el puente.",
    acciones: ["ver", "crear", "editar", "anular", "exportar"],
    colecciones: ["facturas", "notasCredito"],
    afecta: ["reservas:facturas", "cobros:facturaId,facturaNumero", "ventas:facturaId,facturaNumero"],
  },
  {
    id: "ventas", nombre: "Ventas", icono: "cart", grupo: "Dinero",
    descripcion: "Venta de prendas (nuevas u outlet) y productos.",
    acciones: ["ver", "crear", "editar", "anular"],
    colecciones: ["ventas"],
    afecta: ["unidades", "historialUnidad+", "productos:stock", "movimientosStock+", "publico/catalogo", "clientes:historial,score"],
  },
  {
    id: "reportes", nombre: "Reportes y análisis", icono: "chart", grupo: "Análisis",
    descripcion: "Ocupación, ROI, rotación, garantías, atrasos, cuentas por cobrar.",
    acciones: ["ver", "exportar"],
    colecciones: [],
  },
  {
    id: "configuracion", nombre: "Configuración", icono: "settings", grupo: "Sistema",
    descripcion: "Parámetros de la empresa: permisos, campos obligatorios, tarifas, políticas, textos…",
    acciones: ["ver", "editar"],
    colecciones: ["config", "sucursales"],
    afecta: ["publico/catalogo+", "imagenes+", "imagenesIndice+"], // _tienda: encabezado del catálogo web; logo de la empresa
  },
  {
    id: "usuarios", nombre: "Usuarios", icono: "key", grupo: "Sistema", soloAdmin: true,
    descripcion: "Quién entra al sistema, con qué rol y en qué sucursales.",
    acciones: ["ver", "editar"],
    colecciones: ["usuarios"],
  },
  {
    id: "plataforma", nombre: "Plataforma", icono: "layers", grupo: "Sistema", soloAdmin: true,
    descripcion: "Ambientes (sandbox y producción), copias de seguridad, integraciones (Gemini, Google Maps, webhooks, puente), imágenes y sesión.",
    acciones: ["ver", "editar"],
    colecciones: ["integraciones"],
    // Reprocesar imágenes (marca de agua, compresión).
    afecta: ["imagenes", "imagenesIndice+", "imagenesOriginales+"],
  },
  {
    id: "auditoria", nombre: "Auditoría", icono: "shield", grupo: "Sistema",
    descripcion: "Registro inborrable de cambios: quién, cuándo, qué.",
    acciones: ["ver"],
    colecciones: [],
  },
];

export const GRUPOS_MENU = ["Operación", "Inventario", "Clientes", "Dinero", "Análisis", "Sistema"];

export const RUTAS = Object.fromEntries(
  MODULOS.map((m) => [m.id, { titulo: m.nombre, icono: m.icono, modulo: m.id, empresa: true, vista: () => import(`./modulos/${m.id}/index.js`) }])
);

export const MENU = GRUPOS_MENU.map((g) => ({ grupo: g, rutas: MODULOS.filter((m) => m.grupo === g).map((m) => m.id) }));

// Colección → módulo dueño (para permisos en el cliente y para generar las reglas).
export const MODULO_DE_COLECCION = Object.fromEntries(MODULOS.flatMap((m) => m.colecciones.map((c) => [c, m.id])));

// "clientes:historial,score" → { col: "clientes", crear: false, campos: ["historial", "score"] }
export function leerAfecta(texto) {
  const [base, campos] = String(texto).split(":");
  const crear = base.endsWith("+");
  return { col: crear ? base.slice(0, -1) : base, crear, campos: campos ? campos.split(",").map((x) => x.trim()) : null };
}

// Colección → quién la escribe: [{ mod, dueno, crear, campos }]. El dueño crea y modifica todo.
export const EFECTOS_DE_COLECCION = (() => {
  const r = {};
  for (const m of MODULOS) {
    for (const c of m.colecciones) (r[c] ||= []).push({ mod: m.id, dueno: true, crear: true, campos: null });
    for (const a of (m.afecta || []).map(leerAfecta)) (r[a.col] ||= []).push({ mod: m.id, dueno: false, crear: a.crear, campos: a.campos });
  }
  return r;
})();

// Colección → módulos que la pueden escribir (dueño + quienes la "afectan").
export const ESCRITORES_DE_COLECCION = Object.fromEntries(Object.entries(EFECTOS_DE_COLECCION).map(([k, v]) => [k, [...new Set(v.map((x) => x.mod))]]));

/*
 * FORMULARIOS: cada formulario declarado con definirFormulario() se registra acá para que
 * Configuración → Campos obligatorios pueda listarlo. archivo es relativo a js/modulos/ y exporta
 * la constante indicada en "exporta".
 */
export const FORMULARIOS = [
  { id: "empresa", modulo: "configuracion", titulo: "Datos de la empresa", archivo: "configuracion/general.js", exporta: "FORM_EMPRESA" },
  { id: "sucursal", modulo: "configuracion", titulo: "Sucursal", archivo: "configuracion/sucursales.js", exporta: "FORM_SUCURSAL" },
  { id: "usuario", modulo: "usuarios", titulo: "Usuario", archivo: "usuarios/formulario.js", exporta: "FORM_USUARIO" },
  { id: "cliente", modulo: "clientes", titulo: "Ficha de clienta / cliente", archivo: "clientes/formulario.js", exporta: "FORM_CLIENTE" },
  { id: "medidas", modulo: "clientes", titulo: "Ficha de medidas", archivo: "clientes/medidas.js", exporta: "FORM_MEDIDAS" },
  { id: "modelo", modulo: "catalogo", titulo: "Modelo de prenda", archivo: "catalogo/formulario.js", exporta: "FORM_MODELO" },
  { id: "unidad", modulo: "catalogo", titulo: "Prenda física (unidad)", archivo: "catalogo/formulario.js", exporta: "FORM_UNIDAD" },
  { id: "cambioEstadoUnidad", modulo: "catalogo", titulo: "Cambio de estado de una prenda", archivo: "catalogo/formulario.js", exporta: "FORM_CAMBIO_ESTADO" },
  { id: "producto", modulo: "productos", titulo: "Accesorio / producto", archivo: "productos/formulario.js", exporta: "FORM_PRODUCTO" },
  { id: "movimientoStock", modulo: "productos", titulo: "Movimiento de stock", archivo: "productos/formulario.js", exporta: "FORM_MOVIMIENTO" },
  { id: "kit", modulo: "productos", titulo: "Kit / combo de accesorios", archivo: "productos/formulario.js", exporta: "FORM_KIT" },
  { id: "entrega", modulo: "entregas", titulo: "Entrega de prendas (check-out)", archivo: "entregas/formulario.js", exporta: "FORM_ENTREGA" },
  { id: "devolucion", modulo: "entregas", titulo: "Devolución de prendas (check-in)", archivo: "entregas/formulario.js", exporta: "FORM_DEVOLUCION" },
  { id: "ordenTaller", modulo: "taller", titulo: "Orden de taller", archivo: "taller/formulario.js", exporta: "FORM_ORDEN_TALLER" },
  { id: "terminarOrdenTaller", modulo: "taller", titulo: "Terminar orden de taller", archivo: "taller/formulario.js", exporta: "FORM_TERMINAR_ORDEN" },
  { id: "aperturaCaja", modulo: "caja", titulo: "Apertura de caja", archivo: "caja/formulario.js", exporta: "FORM_APERTURA_CAJA" },
  { id: "cobro", modulo: "caja", titulo: "Cobro", archivo: "caja/formulario.js", exporta: "FORM_COBRO" },
  { id: "cobroVenta", modulo: "caja", titulo: "Cobro de una venta", archivo: "caja/formulario.js", exporta: "FORM_COBRO_VENTA" },
  { id: "garantia", modulo: "caja", titulo: "Garantía", archivo: "caja/formulario.js", exporta: "FORM_GARANTIA" },
  { id: "aplicarGarantia", modulo: "caja", titulo: "Aplicar garantía a cargos", archivo: "caja/formulario.js", exporta: "FORM_APLICAR_GARANTIA" },
  { id: "devolverGarantia", modulo: "caja", titulo: "Devolver garantía", archivo: "caja/formulario.js", exporta: "FORM_DEVOLVER_GARANTIA" },
  { id: "egresoCaja", modulo: "caja", titulo: "Egreso de caja", archivo: "caja/formulario.js", exporta: "FORM_EGRESO" },
  { id: "factura", modulo: "facturacion", titulo: "Factura", archivo: "facturacion/formulario.js", exporta: "FORM_FACTURA" },
  { id: "notaCredito", modulo: "facturacion", titulo: "Nota de crédito", archivo: "facturacion/formulario.js", exporta: "FORM_NOTA_CREDITO" },
  { id: "venta", modulo: "ventas", titulo: "Venta", archivo: "ventas/formulario.js", exporta: "FORM_VENTA" },
  { id: "reserva", modulo: "reservas", titulo: "Reserva / contrato", archivo: "reservas/formulario.js", exporta: "FORM_RESERVA" },
  { id: "ajusteReserva", modulo: "reservas", titulo: "Ajuste de prenda", archivo: "reservas/formulario.js", exporta: "FORM_AJUSTE" },
  { id: "cambioFechaReserva", modulo: "reservas", titulo: "Cambio de fecha de reserva", archivo: "reservas/formulario.js", exporta: "FORM_CAMBIO_FECHA" },
  { id: "cita", modulo: "agenda", titulo: "Cita", archivo: "agenda/formulario.js", exporta: "FORM_CITA" },
  { id: "configImagenes", modulo: "plataforma", titulo: "Imágenes y marca de agua", archivo: "plataforma/formulario.js", exporta: "FORM_IMAGENES" },
  { id: "configSesion", modulo: "plataforma", titulo: "Cierre de sesión automático", archivo: "plataforma/formulario.js", exporta: "FORM_SESION" },
  { id: "configMapas", modulo: "plataforma", titulo: "Google Maps", archivo: "plataforma/formulario.js", exporta: "FORM_MAPAS" },
  { id: "configIA", modulo: "plataforma", titulo: "Gemini (inteligencia artificial)", archivo: "plataforma/formulario.js", exporta: "FORM_IA" },
  { id: "integracion", modulo: "plataforma", titulo: "Conector HTTP / Webhook", archivo: "plataforma/formulario.js", exporta: "FORM_INTEGRACION" },
  { id: "exportarVertice", modulo: "plataforma", titulo: "Enviar ventas a Vértice ERP / Contable", archivo: "plataforma/formulario.js", exporta: "FORM_EXPORTAR_VERTICE" },
];

export function todosLosPermisos() {
  return MODULOS.flatMap((m) => m.acciones.map((a) => `${m.id}.${a}`));
}

const P = (lista) => Object.fromEntries(lista.map((p) => [p, true]));
const todo = (id) => (MODULOS.find((m) => m.id === id)?.acciones || []).map((a) => `${id}.${a}`);

export const ROLES_DEFECTO = {
  admin: { nombre: "Administrador", descripcion: "Todo, incluidos usuarios y configuración.", permisos: {} },
  encargado: {
    nombre: "Encargada/o de tienda",
    descripcion: "Opera todo y autoriza excepciones; no administra usuarios.",
    permisos: P([...todo("reservas"), ...todo("agenda"), ...todo("entregas"), ...todo("taller"), ...todo("solicitudes"), ...todo("catalogo"), ...todo("productos"), ...todo("clientes"), ...todo("caja"), ...todo("facturacion"), ...todo("ventas"), ...todo("reportes"), "configuracion.ver", "auditoria.ver", "inicio.ver"]),
  },
  vendedora: {
    nombre: "Vendedora / asesora",
    descripcion: "Atiende clientas, reserva, agenda pruebas y entrega.",
    permisos: P(["inicio.ver", "reservas.ver", "reservas.crear", "reservas.editar", "agenda.ver", "agenda.crear", "agenda.editar", "entregas.ver", "entregas.crear", "entregas.editar", "solicitudes.ver", "solicitudes.editar", "catalogo.ver", "productos.ver", "clientes.ver", "clientes.crear", "clientes.editar", "ventas.ver", "ventas.crear", "caja.ver", "caja.crear"]),
  },
  caja: {
    nombre: "Caja",
    descripcion: "Cobra, devuelve garantías, factura y cierra caja.",
    permisos: P(["inicio.ver", "reservas.ver", "clientes.ver", "catalogo.ver", "productos.ver", ...todo("caja").filter((p) => p !== "caja.aprobar"), "facturacion.ver", "facturacion.crear", "facturacion.editar", "ventas.ver", "ventas.crear"]),
  },
  taller: {
    nombre: "Taller / modista",
    descripcion: "Órdenes de trabajo, inspección y estado de las prendas.",
    permisos: P(["inicio.ver", "taller.ver", "taller.crear", "taller.editar", "catalogo.ver", "entregas.ver", "entregas.editar", "reservas.ver", "agenda.ver", "clientes.ver"]),
  },
  lectura: {
    nombre: "Sólo lectura",
    descripcion: "Consulta sin modificar nada.",
    permisos: P(MODULOS.filter((m) => !m.soloAdmin).flatMap((m) => (m.acciones.includes("ver") ? [`${m.id}.ver`] : []))),
  },
};
