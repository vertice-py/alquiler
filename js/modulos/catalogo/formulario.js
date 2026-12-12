// Formularios de prendas: modelo (lo que se ve en el catálogo) y unidad física (cada prenda con su QR).

import { definirFormulario } from "../../nucleo/formulario.js";
import { TIPOS_PRENDA, TIPOS_EVENTO, COMPONENTES_TRAJE, ESTADOS_UNIDAD, tiposDelRubro, rubroDe } from "../../config.js";

const fotoPrenda = (ayuda) => ({ tipo: "imagen", ancho: 1, imagen: { ruta: (ctx) => `empresas/${ctx.empresa.id}/imagenes`, modulo: "catalogo", marcaAgua: true }, ayuda });

const opcionesComponente = [
  { value: "no", label: "No lleva" },
  { value: "incluido", label: "Incluido siempre" },
  { value: "opcional", label: "Opcional" },
];

export const FORM_MODELO = definirFormulario({
  id: "modelo",
  titulo: "Modelo de prenda",
  modulo: "catalogo",
  campos: [
    { tipo: "titulo", etiqueta: "Identificación" },
    { id: "codigo", etiqueta: "Código del modelo", tipo: "texto", maxlength: 20, mayusculas: true, obligatorioDefecto: true, ayuda: "Código corto que identifica al MODELO (no a cada prenda física). Cada unidad física tiene después su propio código QR.\n\nEjemplo: SIRENA-ROJO" },
    { id: "nombre", etiqueta: "Nombre", tipo: "texto", ancho: 2, maxlength: 80, obligatorioBase: true, ayuda: "Nombre con el que se muestra en el sistema y en el catálogo web.\n\nEjemplo: Vestido sirena con pedrería" },
    { id: "tipo", etiqueta: "Tipo de prenda", tipo: "seleccion", obligatorioBase: true, opciones: (ctx, v) => { const t = tiposDelRubro(ctx); return v?.tipo && !t.some((x) => x.value === v.tipo) ? [...t, ...TIPOS_PRENDA.filter((x) => x.value === v.tipo)] : t; }, defecto: (ctx) => rubroDe(ctx).tipoDefecto, ayuda: "Los tipos que aparecen dependen del rubro de la tienda (Configuración → Empresa y general). Define los días que se bloquean antes y después del evento (Configuración → Buffers) y el prefijo del código QR.\n\n- Novia y quinceañera: bloqueos largos y plan de pruebas.\n- Traje: se arma por piezas (saco, pantalón, etc.)." },
    { id: "disenador", etiqueta: "Diseñador / marca", tipo: "texto", maxlength: 60, ayuda: "Quién lo diseñó o la marca. Ej.: Pronovias, diseño propio." },
    { id: "evento", etiqueta: "Ideal para", tipo: "seleccion", opciones: TIPOS_EVENTO, ayuda: "Tipo de evento principal. Sirve para filtrar el catálogo." },
    { id: "coloresTexto", etiqueta: "Colores", tipo: "texto", ancho: 2, maxlength: 120, ayuda: "Colores en los que existe este modelo, separados por coma. El color exacto de cada prenda se carga en la unidad.\n\nEjemplo: rojo vino, azul noche" },
    { id: "descripcion", etiqueta: "Descripción interna", tipo: "area", ancho: "full", filas: 2, maxlength: 800, ayuda: "Tela, corte, detalles a cuidar (pedrería, tul), cómo se lava. Sólo la ve el personal." },

    { tipo: "titulo", etiqueta: "Traje por piezas", ayuda: "Sólo para trajes de caballero: cada pieza es una unidad física con su QR y su talle." },
    { id: "esConjunto", etiqueta: "Se arma por piezas", tipo: "casilla", textoCasilla: "Es un conjunto (traje)", visible: (v) => v.tipo === "traje", ayuda: "Marcalo si el modelo es un traje que se alquila por piezas. Al reservar se elige saco, pantalón, etc. por separado, cada uno con su talle." },
    ...COMPONENTES_TRAJE.map((c) => ({
      id: `comp_${c.value}`, etiqueta: c.label, tipo: "seleccion", opciones: opcionesComponente, defecto: ["saco", "pantalon"].includes(c.value) ? "incluido" : "opcional",
      visible: (v) => v.tipo === "traje" && v.esConjunto === true,
      ayuda: `¿Este traje lleva ${c.label.toLowerCase()}?\n\n- Incluido siempre: la reserva no se confirma sin esa pieza.\n- Opcional: se puede agregar si la clienta lo pide.`,
    })),

    { tipo: "titulo", etiqueta: "Precios" },
    { id: "precioBase", etiqueta: "Alquiler (precio base)", tipo: "dinero", obligatorioBase: true, min: 0, ayuda: "Precio del alquiler por evento fuera de temporada, con IVA incluido. Incluye los días de Configuración → Tarifas (retiro, evento y devolución).\n\nEjemplo: 450.000" },
    { id: "precioTemporadaAlta", etiqueta: "Alquiler en temporada alta", tipo: "dinero", min: 0, ayuda: "Opcional. Precio propio para las temporadas de Configuración → Tarifas (fin de año, graduaciones). Vacío = precio base + el recargo de la temporada." },
    { id: "precioOpcionCompra", etiqueta: "Alquiler con opción a compra", tipo: "dinero", min: 0, ayuda: "Opcional. Precio si la clienta alquila con derecho a quedarse la prenda pagando la diferencia (común en novias)." },
    { id: "precioVenta", etiqueta: "Precio de venta", tipo: "dinero", min: 0, ayuda: "Precio si se vende la prenda (nueva o en outlet). Vacío = no está a la venta." },
    { id: "valorReposicion", etiqueta: "Valor de reposición", tipo: "dinero", obligatorioDefecto: true, min: 0, ayuda: "Lo que costaría reemplazar la prenda hoy. Se imprime en el pagaré y es la base de la garantía sugerida y de los cargos por daño (Configuración → Penalidades)." },
    { id: "limiteUsos", etiqueta: "Límite de usos", tipo: "numero", min: 1, max: 100, ayuda: "Cuántas veces se alquila cada prenda de este modelo antes de pasarla a outlet. Vacío = el valor de Configuración → Políticas (8).\n\nEn cada unidad se puede poner otro límite." },

    { tipo: "titulo", etiqueta: "Fotos y catálogo web" },
    { id: "foto1", etiqueta: "Foto principal", ...fotoPrenda("Foto de frente, con buena luz y fondo liso. Es la que se ve primero en la lista y en el catálogo web.") },
    { id: "foto2", etiqueta: "Foto 2", ...fotoPrenda("Otra vista: espalda, detalle de la tela o de la pedrería.") },
    { id: "foto3", etiqueta: "Foto 3", ...fotoPrenda("Otra vista o una foto puesta.") },
    { id: "foto4", etiqueta: "Foto 4", ...fotoPrenda("Otra vista o un detalle.") },
    { id: "publicar", etiqueta: "Catálogo web", tipo: "casilla", textoCasilla: "Mostrar en el catálogo web", ayuda: "Si lo marcás, el modelo aparece en el catálogo público con sus fotos, talles, colores y el precio desde. Nunca se muestran datos de clientas ni costos. Desmarcalo para ocultarlo." },
    { id: "mostrarPrecioVenta", etiqueta: "Precio de venta en la web", tipo: "casilla", textoCasilla: "Mostrar también el precio de venta", visible: (v) => v.publicar === true, ayuda: "Si está marcado, el catálogo web muestra el precio de venta además del de alquiler." },
    { id: "descripcionPublica", etiqueta: "Descripción para la web", tipo: "area", ancho: "full", filas: 2, maxlength: 600, visible: (v) => v.publicar === true, ayuda: "Texto que ve la clienta en el catálogo. Ej.: \"Sirena en crepé con escote corazón y pedrería artesanal\"." },
    { id: "activo", etiqueta: "Activo", tipo: "casilla", textoCasilla: "Modelo activo", defecto: true, ayuda: "Desmarcalo si ya no se trabaja este modelo: no aparece para reservar ni en la web, pero se conserva su historial." },
  ],
});

export const FORM_UNIDAD = definirFormulario({
  id: "unidad",
  titulo: "Prenda física (unidad)",
  modulo: "catalogo",
  campos: [
    { tipo: "titulo", etiqueta: "Qué prenda es" },
    {
      id: "modeloId", etiqueta: "Modelo", tipo: "busqueda", ancho: 2, obligatorioBase: true,
      busqueda: { ruta: (ctx) => `empresas/${ctx.empresa.id}/modelos`, etiqueta: (m) => `${m.nombre}${m.codigo ? ` (${m.codigo})` : ""}`, detalle: (m) => m.tipo || "", filtro: (m) => !m.anulado && m.activo !== false },
      ayuda: "Escribí el nombre o código del modelo y elegilo. Si no existe, crealo antes en la pestaña Modelos.",
    },
    { id: "codigo", etiqueta: "Código QR", tipo: "texto", maxlength: 20, mayusculas: true, ayuda: "Código único de ESTA prenda; va en la etiqueta QR cosida o colgada. Vacío = el sistema lo asigna solo (ej. V-000123).\n\nSi la prenda ya tiene etiqueta de antes, escribí ese código." },
    { id: "cantidad", etiqueta: "Cantidad de prendas iguales", tipo: "numero", min: 1, max: 50, defecto: 1, visible: (v) => !v.id, ayuda: "Sólo al dar de alta: si tenés varias prendas idénticas (mismo modelo, talle y color), poné cuántas y el sistema crea una por cada una, con códigos QR consecutivos.\n\nEjemplo: 3 sacos talle 48 negros" },
    { id: "rolComponente", etiqueta: "Pieza del traje", tipo: "seleccion", opciones: COMPONENTES_TRAJE, vacio: "— (no es traje por piezas)", ayuda: "Sólo en trajes que se alquilan por piezas: qué pieza es esta unidad (saco, pantalón…). Cada pieza tiene su talle y su QR.\n\nEn vestidos dejalo vacío." },
    { id: "talle", etiqueta: "Talle", tipo: "texto", maxlength: 10, mayusculas: true, obligatorioBase: true, ayuda: "Talle real de esta prenda (puede no coincidir con la etiqueta de fábrica).\n\nEjemplos: S, M, 38, 42, 50 (saco)" },
    { id: "color", etiqueta: "Color", tipo: "texto", maxlength: 40, obligatorioDefecto: true, ayuda: "Color exacto de esta prenda. Se usa para la regla de exclusividad por evento y para buscar reemplazos.\n\nEjemplo: rojo vino" },
    { id: "sucursalId", etiqueta: "Sucursal", tipo: "seleccion", opciones: (ctx) => (ctx.sucursales || []).map((s) => ({ value: s.id, label: s.nombre })), ayuda: "Dónde está guardada la prenda." },
    { id: "ubicacion", etiqueta: "Ubicación", tipo: "texto", maxlength: 40, ayuda: "Percha, estante o depósito. Ej.: Perchero 3, posición 12" },

    { tipo: "titulo", etiqueta: "Medidas reales (cm)", ayuda: "Medidas de la prenda tal como está hoy, para comparar con la ficha de la clienta." },
    { id: "m_busto", etiqueta: "Busto", tipo: "numero", min: 0, max: 250, ayuda: "Contorno de busto de la prenda, en cm." },
    { id: "m_cintura", etiqueta: "Cintura", tipo: "numero", min: 0, max: 250, ayuda: "Contorno de cintura de la prenda, en cm." },
    { id: "m_cadera", etiqueta: "Cadera", tipo: "numero", min: 0, max: 250, ayuda: "Contorno de cadera de la prenda, en cm." },
    { id: "m_largo", etiqueta: "Largo", tipo: "numero", min: 0, max: 250, ayuda: "Largo total desde el hombro hasta el ruedo, en cm (en pantalones: largo de entrepierna)." },
    { id: "margenAjuste", etiqueta: "Margen para ajustar", tipo: "texto", ancho: 2, maxlength: 120, ayuda: "Cuánto se puede agrandar o achicar sin cortar tela. Ej.: costuras laterales +3 cm, ruedo +5 cm" },

    { tipo: "titulo", etiqueta: "Compra y vida útil" },
    { id: "costo", etiqueta: "Costo de compra", tipo: "dinero", min: 0, obligatorioDefecto: true, ayuda: "Lo que costó esta prenda (compra, confección o importación). Es la base del ROI." },
    { id: "fechaAlta", etiqueta: "Fecha de alta", tipo: "fecha", obligatorioDefecto: true, ayuda: "Cuándo entró al stock." },
    { id: "proveedor", etiqueta: "Proveedor", tipo: "texto", maxlength: 80, ayuda: "A quién se le compró o quién la confeccionó." },
    { id: "limiteUsos", etiqueta: "Límite de usos", tipo: "numero", min: 1, max: 100, ayuda: "Vacío = el del modelo o el de Configuración → Políticas. Al llegar, el sistema sugiere pasarla a outlet." },
    { id: "usos", etiqueta: "Usos hasta hoy", tipo: "numero", min: 0, defecto: 0, ayuda: "Cuántas veces se alquiló. Lo suma el sistema en cada devolución; cargalo a mano sólo al dar de alta prendas que ya se usaban." },
    { id: "ingresosAcum", etiqueta: "Ingresos acumulados", tipo: "dinero", min: 0, ayuda: "Lo que facturó esta prenda (alquileres). Lo suma el sistema; cargalo a mano sólo para prendas que ya tenían historia." },
    { id: "costosAcum", etiqueta: "Gastos acumulados", tipo: "dinero", min: 0, ayuda: "Tintorería, arreglos y reparaciones de esta prenda. Lo suma el taller." },
    { id: "foto", etiqueta: "Foto de esta prenda", tipo: "imagen", ancho: 2, imagen: { ruta: (ctx) => `empresas/${ctx.empresa.id}/imagenes`, formato: "jpeg", maxAncho: 1200, maxAlto: 1600, modulo: "catalogo" }, ayuda: "Opcional: foto del estado actual (sirve como evidencia en las devoluciones)." },
    { id: "notas", etiqueta: "Notas", tipo: "area", ancho: "full", filas: 2, maxlength: 800, ayuda: "Detalles de esta prenda: arreglos hechos, manchas antiguas que no se cobran, etc." },
  ],
});

/** Formulario chico para cambiar el estado a mano. */
export const FORM_CAMBIO_ESTADO = definirFormulario({
  id: "cambioEstadoUnidad",
  titulo: "Cambio de estado de una prenda",
  modulo: "catalogo",
  campos: [
    { id: "estado", etiqueta: "Nuevo estado", tipo: "seleccion", obligatorioBase: true, opciones: (ctx, v) => (v._permitidos || Object.keys(ESTADOS_UNIDAD)).map((e) => ({ value: e, label: ESTADOS_UNIDAD[e]?.nombre || e })), ayuda: "Sólo aparecen los estados permitidos desde el estado actual (Configuración → Estados).\n\nNormalmente el estado lo cambian solas las reservas, entregas y el taller: usá esto para corregir o para pasar a outlet o baja." },
    { id: "motivo", etiqueta: "Motivo", tipo: "texto", ancho: "full", maxlength: 300, obligatorioBase: true, ayuda: "Por qué se cambia. Queda en el historial de la prenda y en la auditoría.\n\nEjemplo: pasa a outlet por 9 usos" },
  ],
});
