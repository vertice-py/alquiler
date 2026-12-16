// Valores por defecto de Vértice Alquiler. Todo lo que está acá se puede cambiar por empresa desde
// Configuración: lo guardado en empresas/{e}/config/parametros se fusiona encima de PARAMETROS_DEFECTO.

export const APP = { nombre: "Vértice Alquiler", version: "0.2.0", prefijo: "va" };

export const IVA_TASA = 10;

// ---------- Prendas ----------
export const TIPOS_PRENDA = [
  { value: "fiesta", label: "Vestido de fiesta" },
  { value: "novia", label: "Vestido de novia" },
  { value: "quince", label: "Vestido de quinceañera" },
  { value: "madrina", label: "Madrina / cortejo" },
  { value: "graduacion", label: "Graduación" },
  { value: "traje", label: "Traje de caballero" },
  { value: "accesorio", label: "Accesorio" },
];

// Rubro de la tienda: qué ofrece. Ajusta tipos de prenda, medidas, textos del catálogo y el asistente.
export const RUBROS = [
  { value: "ambos", label: "Vestidos y trajes", descripcion: "vestidos de fiesta, novias, quinceañeras y trajes de caballero", tipos: null, tipoDefecto: "fiesta" },
  { value: "dama", label: "Vestidos (fiesta, novias, quinceañeras)", descripcion: "vestidos de fiesta, novias, quinceañeras y madrinas", tipos: ["fiesta", "novia", "quince", "madrina", "graduacion", "accesorio"], tipoDefecto: "fiesta" },
  { value: "caballero", label: "Trajes de caballero", descripcion: "trajes de caballero para casamientos, graduaciones y eventos", tipos: ["traje", "graduacion", "accesorio"], tipoDefecto: "traje" },
];
export const rubroDe = (ctx) => RUBROS.find((r) => r.value === ctx?.params?.general?.rubro) || RUBROS[0];
export const tiposDelRubro = (ctx) => { const r = rubroDe(ctx); return r.tipos ? TIPOS_PRENDA.filter((t) => r.tipos.includes(t.value)) : TIPOS_PRENDA; };

export const COMPONENTES_TRAJE = [
  { value: "saco", label: "Saco" },
  { value: "pantalon", label: "Pantalón" },
  { value: "chaleco", label: "Chaleco" },
  { value: "camisa", label: "Camisa" },
  { value: "corbata", label: "Corbata / moño" },
];

export const TIPOS_EVENTO = [
  { value: "boda", label: "Boda" },
  { value: "quince", label: "Quince años" },
  { value: "graduacion", label: "Graduación / colación" },
  { value: "gala", label: "Gala / cena formal" },
  { value: "bautismo", label: "Bautismo / comunión" },
  { value: "otro", label: "Otro" },
];

// Días que se bloquean antes (prueba final y ajustes) y después (devolución, inspección, tintorería) del evento.
export const BUFFERS_DEFECTO = {
  fiesta: { antes: 2, despues: 3 },
  graduacion: { antes: 2, despues: 3 },
  madrina: { antes: 2, despues: 3 },
  novia: { antes: 30, despues: 5 },
  quince: { antes: 30, despues: 5 },
  traje: { antes: 1, despues: 2 },
  accesorio: { antes: 1, despues: 1 },
};

// ---------- Máquina de estados de cada unidad física ----------
export const ESTADOS_UNIDAD = {
  disponible: { nombre: "Disponible", tono: "ok" },
  reservada: { nombre: "Reservada", tono: "info" },
  en_ajuste: { nombre: "En ajuste", tono: "aviso" },
  lista_retiro: { nombre: "Lista para retiro", tono: "acento" },
  alquilada: { nombre: "Alquilada", tono: "info" },
  en_inspeccion: { nombre: "En inspección", tono: "aviso" },
  en_lavanderia: { nombre: "En lavandería", tono: "aviso" },
  en_reparacion: { nombre: "En reparación", tono: "peligro" },
  outlet: { nombre: "En outlet", tono: "neutro" },
  vendida: { nombre: "Vendida", tono: "neutro" },
  baja: { nombre: "De baja", tono: "neutro" },
  perdida: { nombre: "Perdida", tono: "peligro" },
};

// Transiciones permitidas: estado actual → estados a los que puede pasar.
export const TRANSICIONES_DEFECTO = {
  disponible: ["reservada", "en_ajuste", "lista_retiro", "en_lavanderia", "en_reparacion", "outlet", "vendida", "baja", "perdida"],
  reservada: ["disponible", "en_ajuste", "lista_retiro", "en_reparacion"],
  en_ajuste: ["lista_retiro", "reservada", "disponible", "en_reparacion"],
  lista_retiro: ["alquilada", "reservada", "disponible", "vendida"],
  alquilada: ["en_inspeccion", "perdida"],
  en_inspeccion: ["disponible", "en_lavanderia", "en_reparacion", "baja"],
  en_lavanderia: ["disponible", "en_reparacion", "en_inspeccion"],
  en_reparacion: ["disponible", "en_lavanderia", "baja", "outlet"],
  outlet: ["disponible", "vendida", "baja"],
  vendida: [],
  baja: ["disponible"],
  perdida: ["disponible", "baja"],
};

// ---------- Dinero ----------
export const MEDIOS_PAGO = [
  { value: "efectivo", label: "Efectivo" },
  { value: "transferencia", label: "Transferencia (SIPAP)" },
  { value: "tarjeta_debito", label: "Tarjeta de débito" },
  { value: "tarjeta_credito", label: "Tarjeta de crédito" },
  { value: "qr", label: "Pago QR" },
  { value: "garantia", label: "Aplicación de garantía" },
];

export const TEMPORADAS_DEFECTO = [
  { id: "alta-fin-anio", nombre: "Fiestas de fin de año", desde: "11-15", hasta: "12-31", recargoPct: 20 },
  { id: "graduaciones", nombre: "Graduaciones", desde: "11-01", hasta: "12-20", recargoPct: 15 },
];

export const TARIFAS_DEFECTO = {
  diasIncluidos: 3, // el precio por evento incluye retiro, evento y devolución dentro de estos días
  recargoDiaExtraPct: 15, // por cada día adicional, % del precio del alquiler
  garantiaPct: 50, // garantía sugerida = % del valor de reposición
  garantiaMinima: 300000,
  temporadas: TEMPORADAS_DEFECTO,
};

export const PENALIDADES_DEFECTO = {
  atrasoPorDia: 50000,
  atrasoPctPorDia: 0, // alternativa: % del alquiler por día de atraso (si es > 0 se usa el mayor)
  toleranciaHoras: 2,
  danos: [
    { id: "mancha_leve", nombre: "Mancha leve (sale en tintorería)", monto: 0, pctReposicion: 0, nota: "Desgaste normal: no se cobra." },
    { id: "mancha_permanente", nombre: "Mancha permanente", monto: 0, pctReposicion: 40 },
    { id: "rotura", nombre: "Rotura / desgarro de tela", monto: 0, pctReposicion: 30 },
    { id: "pedreria", nombre: "Pérdida de pedrería o bordado", monto: 150000, pctReposicion: 0 },
    { id: "cierre", nombre: "Cierre o botones dañados", monto: 80000, pctReposicion: 0 },
    { id: "quemadura", nombre: "Quemadura", monto: 0, pctReposicion: 60 },
    { id: "ruedo", nombre: "Ruedo descosido", monto: 40000, pctReposicion: 0 },
    { id: "accesorio_perdido", nombre: "Pérdida de accesorio", monto: 0, pctReposicion: 100 },
    { id: "perdida_total", nombre: "Pérdida total o no devolución", monto: 0, pctReposicion: 100 },
  ],
};

export const POLITICAS_DEFECTO = {
  senaPct: 30,
  facturarSena: "alCobrar", // alCobrar | alRetiro
  saldoAntesDeRetiro: true,
  ciObligatoriaParaConfirmar: true,
  cambioFecha: { permitido: true, diasMinimos: 7, cargo: 0, vecesMax: 1 },
  cancelacion: { diasParaDevolverSena: 15, devolucionPct: 50, texto: "La seña no es reembolsable a menos de 15 días del evento." },
  exclusividadPorEvento: "modelo", // modelo | modelo_color | desactivada
  limiteUsosAlerta: 8,
  diasAlertaDevolucion: 0,
  ajusteNoReversibleRequiereAprobacion: true,
  delivery: { habilitado: true, costoBase: 30000, pinDigitos: 6 },
  scoreMinimo: 40, // por debajo se pide autorización del encargado
};

// ---------- Textos de contrato y pagaré ({variables} se reemplazan al imprimir) ----------
export const VARIABLES_TEXTO = [
  "empresa", "empresaRuc", "empresaDireccion", "ciudad", "fecha", "fechaLetras",
  "cliente", "clienteCI", "clienteDireccion", "clienteTelefono",
  "numeroReserva", "prendas", "evento", "fechaEvento", "fechaRetiro", "fechaDevolucion",
  "precio", "sena", "saldo", "garantia", "valorReposicion", "valorReposicionLetras", "atrasoPorDia",
];

export const TEXTOS_DEFECTO = {
  contrato: `CONTRATO DE LOCACIÓN DE PRENDAS N.º {numeroReserva}

En {ciudad}, a {fecha}, entre {empresa} (RUC {empresaRuc}), con domicilio en {empresaDireccion}, en adelante LA LOCADORA, y {cliente}, C.I. N.º {clienteCI}, con domicilio en {clienteDireccion}, teléfono {clienteTelefono}, en adelante LA LOCATARIA, se conviene:

PRIMERA. Objeto: LA LOCADORA entrega en alquiler las siguientes prendas: {prendas}, para el evento {evento} del {fechaEvento}.
SEGUNDA. Plazo: el retiro será el {fechaRetiro} y la devolución a más tardar el {fechaDevolucion}. Cada día de atraso tendrá un recargo de {atrasoPorDia}.
TERCERA. Precio: Gs. {precio}. Seña abonada: Gs. {sena}. Saldo a abonar antes del retiro: Gs. {saldo}.
CUARTA. Garantía: LA LOCATARIA deja una garantía de Gs. {garantia}, que se devolverá tras la inspección de las prendas, descontando los cargos por daños según la tabla vigente que declara conocer.
QUINTA. Cuidado: queda prohibido lavar, planchar, cortar o modificar las prendas. Los ajustes sólo los realiza LA LOCADORA.
SEXTA. Daños y pérdida: en caso de daño irreparable, pérdida o no devolución, LA LOCATARIA abonará el valor de reposición de Gs. {valorReposicion}, para lo cual suscribe un pagaré a la vista por dicho monto.

Firmas: ______________________ LA LOCADORA        ______________________ LA LOCATARIA`,
  pagare: `PAGARÉ A LA VISTA                                    Gs. {valorReposicion}

{ciudad}, {fecha}

A la vista, pagaré/mos solidariamente a la orden de {empresa} la suma de guaraníes {valorReposicionLetras} (Gs. {valorReposicion}) por igual valor recibido en prendas a mi entera satisfacción (reserva N.º {numeroReserva}).
La falta de pago a su presentación producirá la mora automática sin necesidad de protesto ni interpelación alguna. Para todos los efectos legales, el deudor constituye domicilio especial en {clienteDireccion} y se somete a la jurisdicción de los tribunales de {ciudad}.

Deudor: {cliente}          C.I. N.º {clienteCI}

Firma: ______________________     Aclaración: ______________________`,
  reciboGarantia: `RECIBO DE GARANTÍA (documento no fiscal)

Recibimos de {cliente} (C.I. {clienteCI}) la suma de Gs. {garantia} en concepto de garantía por la reserva N.º {numeroReserva}. Se devolverá tras la inspección de las prendas, descontando los cargos que correspondan.`,
};

// ---------- WhatsApp (enlaces wa.me, sin API paga) ----------
export const PLANTILLAS_WA_DEFECTO = {
  confirmacion: "Hola {cliente}! Tu reserva {numeroReserva} en {empresa} está confirmada para el {fechaEvento}. Prueba: {fechaPrueba}. Retiro: {fechaRetiro}. Seña recibida: Gs. {sena}. ¡Gracias!",
  recordatorioPrueba: "Hola {cliente}, te recordamos tu prueba en {empresa} el {fechaPrueba} a las {horaPrueba}. Si necesitás cambiarla, respondé este mensaje.",
  retiro: "Hola {cliente}, tu prenda ya está lista para retirar desde el {fechaRetiro}. Saldo pendiente: Gs. {saldo}. Traé tu cédula.",
  devolucion: "Hola {cliente}, te recordamos que hoy {fechaDevolucion} vence la devolución de tu reserva {numeroReserva}. ¡Gracias por elegirnos!",
  atraso: "Hola {cliente}, la reserva {numeroReserva} debía devolverse el {fechaDevolucion}. Cada día de atraso tiene un recargo de Gs. {atrasoPorDia}. Por favor comunicate con nosotros.",
  pinDelivery: "Hola {cliente}, el código para entregar/recibir tu pedido {numeroReserva} por delivery es {pin}. Dáselo SÓLO al chofer en el momento de la entrega.",
  garantiaDevuelta: "Hola {cliente}, ya inspeccionamos tus prendas. Te devolvemos Gs. {garantiaDevuelta} de la garantía. ¡Gracias!",
};

// Respuestas rápidas de WhatsApp: textos para copiar en WhatsApp Business (bienvenida, ausencia, respuestas
// rápidas) y para abrir un chat ya escrito desde la ficha de la clienta o un pedido web.
// Variables: {cliente} {empresa} {catalogo} {cita} {seguimiento} {horarios} {ubicacion} {instagram}
export const RESPUESTAS_DEFECTO = {
  bienvenida: "¡Hola! Bienvenida/o a {empresa} ✨\nAlquiler y venta de prendas para casamientos, graduaciones y eventos.\n\nMirá la colección y la disponibilidad para tu fecha:\n{catalogo}\n\nContanos la fecha de tu evento y en breve te atendemos.",
  ausencia: "¡Gracias por escribirnos! En este momento estamos fuera de horario.\nAtendemos: {horarios}.\n\nMientras tanto podés ver la colección y pedir tu cita de prueba acá:\n{cita}\n\nTe respondemos apenas abramos.",
  lista: [
    { atajo: "catalogo", titulo: "Catálogo", texto: "Esta es nuestra colección, con disponibilidad según la fecha de tu evento 👇\n{catalogo}\nSi te gusta algún modelo, mandanos captura y te reservamos la prueba." },
    { atajo: "cita", titulo: "Agendar prueba", texto: "¡Agendemos tu prueba! Podés elegir día y hora acá:\n{cita}\nO decinos qué día te queda bien y te confirmamos." },
    { atajo: "precios", titulo: "Precios", texto: "Los alquileres empiezan desde Gs. [monto] e incluyen [qué incluye].\nEl precio de cada modelo figura en el catálogo:\n{catalogo}" },
    { atajo: "condiciones", titulo: "Condiciones del alquiler", texto: "Así funciona el alquiler:\n• Seña para reservar: [monto o %]\n• Retiro: [cuándo]\n• Devolución: [cuándo]\n• Garantía: [monto], se devuelve al entregar en buen estado\n• Ajustes incluidos: [sí/no]\nCualquier duda, ¡consultanos!" },
    { atajo: "ubicacion", titulo: "Ubicación y horarios", texto: "📍 Así llegás a {empresa}: {ubicacion}\n🕘 Atendemos: {horarios}." },
    { atajo: "reserva", titulo: "Estado de la reserva", texto: "Podés ver el estado de tu reserva (prueba, retiro, devolución y saldo) acá:\n{seguimiento}\nNecesitás el código que figura en tu comprobante." },
    { atajo: "gracias", titulo: "Agradecimiento", texto: "¡Gracias por elegir {empresa}! ✨ Esperamos que tu evento sea inolvidable. Si nos etiquetás en Instagram ({instagram}), nos encanta compartir tu foto 📸" },
  ],
};

// ---------- Numeraciones ----------
export const NUMERACION_DEFECTO = {
  reserva: { prefijo: "R-", digitos: 6, proximo: 1 },
  garantia: { prefijo: "G-", digitos: 6, proximo: 1 },
  ordenTaller: { prefijo: "OT-", digitos: 5, proximo: 1 },
  recibo: { prefijo: "RC-", digitos: 6, proximo: 1 },
  venta: { prefijo: "VT-", digitos: 6, proximo: 1 },
  cita: { prefijo: "C-", digitos: 6, proximo: 1 },
  entrega: { prefijo: "E-", digitos: 6, proximo: 1 },
  // Código de cada prenda física (QR). El prefijo lo pone el tipo de prenda (V- vestido, N- novia, Q- quince, T- traje, A- accesorio).
  unidad: { prefijo: "", digitos: 6, proximo: 1 },
  factura: { establecimiento: "001", punto: "001", digitos: 7, proximo: 1, timbrado: "", vigenciaDesde: "", vigenciaHasta: "" },
  notaCredito: { establecimiento: "001", punto: "001", digitos: 7, proximo: 1, timbrado: "", vigenciaDesde: "", vigenciaHasta: "" },
};

export const SIFEN_DEFECTO = {
  modo: "ninguno", // ninguno | puente
  ambiente: "test", // test | prod
  urlPuente: "http://localhost:8787",
  token: "",
  urlConsultaPublica: "https://ekuatia.set.gov.py/consultas/",
  tipoContribuyente: 2,
  tipoRegimen: 8,
  codigoActividad: "",
  timbradoFecha: "",
  departamento: 1,
  departamentoDescripcion: "CAPITAL",
  distrito: 1,
  distritoDescripcion: "ASUNCION (DISTRITO)",
  ciudad: 1,
  ciudadDescripcion: "ASUNCION (DISTRITO)",
  tipoTransaccion: 2, // 2 = prestación de servicios (alquiler)
};

export const TIPOS_DE_SIFEN = {
  1: { codigo: "FACTURA", nombre: "Factura electrónica" },
  5: { codigo: "NOTA_CREDITO", nombre: "Nota de crédito electrónica" },
};

export const GENERAL_DEFECTO = {
  ciudad: "Asunción",
  moneda: "PYG",
  portalActivo: false,
  portalTitulo: "Nuestra colección",
  portalTexto: "Elegí tu modelo, mirá la disponibilidad para tu fecha y pedí tu cita de prueba.",
  rubro: "ambos",
  whatsappTienda: "",
  horarios: "Lunes a viernes 9:00 a 19:00 · Sábados 9:00 a 13:00",
  probadores: 2,
  duracionCitaMin: 45,
  auditoria: true,
};

// ---------- Plataforma ----------
// Imágenes: se procesan en el navegador (WebP, tamaño máximo, miniatura) y, si la empresa lo elige, llevan marca de agua.
export const IMAGENES_DEFECTO = {
  maxLado: 1600, // píxeles del lado mayor de la imagen grande
  calidad: 0.72, // 0,4 a 0,95 (WebP)
  ladoMiniatura: 320,
  marcaAgua: { activa: false, tipo: "texto", texto: "", logoId: "", posicion: "abajo-derecha", opacidad: 0.35, tamano: 6 }, // tamano: % del lado mayor
  guardarOriginal: false, // guarda además la foto sin marca (privada) para poder reprocesar
};
// Cierre de sesión automático.
export const SESION_DEFECTO = { inactividadMin: 30, avisoSeg: 60, maxHoras: 12 };
// Google Maps (clave de navegador, restringida por referente HTTP a https://vertice-py.github.io/*).
export const MAPAS_DEFECTO = { activo: false, clave: "", centro: { lat: -25.2865, lng: -57.647 }, zoom: 13 };
// Inteligencia artificial (Gemini mediante Firebase AI Logic: sin clave en el navegador).
export const IA_DEFECTO = { activa: false, modelo: "gemini-3.5-flash-lite", temperatura: 0.4 };
// Google retiró los modelos 1.x y 2.x para proyectos nuevos: si quedó guardado uno de ésos se usa el vigente.
export const modeloGeminiVigente = (m) => (!m || /^gemini-[12][.-]/.test(String(m).trim()) ? "gemini-3.5-flash-lite" : String(m).trim());

export const PARAMETROS_DEFECTO = {
  general: GENERAL_DEFECTO,
  buffers: BUFFERS_DEFECTO,
  tarifas: TARIFAS_DEFECTO,
  penalidades: PENALIDADES_DEFECTO,
  politicas: POLITICAS_DEFECTO,
  textos: TEXTOS_DEFECTO,
  plantillas: PLANTILLAS_WA_DEFECTO,
  respuestas: RESPUESTAS_DEFECTO,
  numeracion: NUMERACION_DEFECTO,
  transiciones: TRANSICIONES_DEFECTO,
  sifen: SIFEN_DEFECTO,
  imagenes: IMAGENES_DEFECTO,
  sesion: SESION_DEFECTO,
  mapas: MAPAS_DEFECTO,
  ia: IA_DEFECTO,
  iva: IVA_TASA,
};

export const APARIENCIA_DEFECTO = { tema: "claro", densidad: "normal" };

// Medidas de la ficha de la clienta (cm). Configurables más adelante si hiciera falta.
// grupos: "dama" (vestidos) y/o "caballero" (trajes). En la ficha se elige el tipo de medidas y se ven sólo las que corresponden.
export const MEDIDAS = [
  { id: "busto", etiqueta: "Busto", grupos: ["dama"] },
  { id: "bajoBusto", etiqueta: "Bajo busto", grupos: ["dama"] },
  { id: "pecho", etiqueta: "Pecho", grupos: ["caballero"] },
  { id: "cintura", etiqueta: "Cintura", grupos: ["dama", "caballero"] },
  { id: "cadera", etiqueta: "Cadera", grupos: ["dama", "caballero"] },
  { id: "hombros", etiqueta: "Ancho de hombros", grupos: ["dama", "caballero"] },
  { id: "talleDelantero", etiqueta: "Talle delantero", grupos: ["dama"] },
  { id: "talleEspalda", etiqueta: "Talle espalda", grupos: ["dama"] },
  { id: "largoTaco", etiqueta: "Largo total con taco", grupos: ["dama"] },
  { id: "alturaTaco", etiqueta: "Altura del taco", grupos: ["dama"] },
  { id: "brazo", etiqueta: "Contorno de brazo", grupos: ["dama", "caballero"] },
  { id: "largoManga", etiqueta: "Largo de manga", grupos: ["dama", "caballero"] },
  { id: "cuello", etiqueta: "Cuello", grupos: ["caballero"] },
  { id: "largoSaco", etiqueta: "Largo de saco", grupos: ["caballero"] },
  { id: "largoPantalon", etiqueta: "Largo de pantalón", grupos: ["caballero"] },
  { id: "entrepierna", etiqueta: "Entrepierna", grupos: ["caballero"] },
];
