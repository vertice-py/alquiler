// Formularios de Plataforma (sólo administración). Todos registrados en FORMULARIOS de js/modulos.js.
import { definirFormulario } from "../../nucleo/formulario.js";
import { EVENTOS } from "./servicio.js";

const POSICIONES = [
  { value: "abajo-derecha", label: "Abajo a la derecha" },
  { value: "abajo-izquierda", label: "Abajo a la izquierda" },
  { value: "arriba-derecha", label: "Arriba a la derecha" },
  { value: "arriba-izquierda", label: "Arriba a la izquierda" },
  { value: "centro", label: "Centro" },
  { value: "mosaico", label: "Mosaico (repetida en diagonal)" },
];

export const FORM_IMAGENES = definirFormulario({
  id: "configImagenes",
  titulo: "Imágenes y marca de agua",
  modulo: "plataforma",
  campos: [
    { tipo: "titulo", etiqueta: "Tamaño y peso" },
    { id: "maxLado", etiqueta: "Lado mayor de la foto (px)", tipo: "numero", min: 640, max: 2400, paso: 10, obligatorioBase: true, ancho: 2,
      ayuda: "Las fotos se achican en el navegador antes de guardarse: este es el ancho o alto máximo.\n\n- 1600 px: buena calidad en pantalla completa (recomendado).\n- 1200 px: más liviano, ideal si la conexión es lenta.\n\nNunca se agranda una foto chica." },
    { id: "calidad", etiqueta: "Calidad (0,4 a 0,95)", tipo: "numero", min: 0.4, max: 0.95, paso: 0.01, obligatorioBase: true, ancho: 2,
      ayuda: "Compresión WebP. 0,72 es el equilibrio recomendado entre nitidez y peso.\n\nSi una foto igual supera 600 KB, el sistema baja la calidad y después el tamaño hasta que entre (un documento de la base admite hasta 1 MB)." },
    { tipo: "titulo", etiqueta: "Marca de agua" },
    { id: "marcaActiva", etiqueta: "Marca de agua", tipo: "casilla", textoCasilla: "Poner marca de agua en las fotos del catálogo", ancho: "full",
      ayuda: "Si está activa, las fotos de prendas (modelos del catálogo) llevan la marca al subirlas. Protege tus fotos si alguien las copia del catálogo web.\n\nNunca se pone marca en cédulas, firmas ni fotos de evidencia de entregas.\n\nLas fotos ya subidas no cambian: usá «Reprocesar» en la galería." },
    { id: "marcaTipo", etiqueta: "Tipo de marca", tipo: "seleccion", opciones: [{ value: "texto", label: "Texto" }, { value: "logo", label: "Logo de la empresa" }], ancho: 2, visible: (v) => v.marcaActiva,
      ayuda: "Texto: por ejemplo el nombre de la tienda o tu Instagram.\nLogo: usa el logo cargado en Configuración → General (mejor si es PNG con fondo transparente)." },
    { id: "marcaTexto", etiqueta: "Texto de la marca", tipo: "texto", maxlength: 60, ancho: 2, visible: (v) => v.marcaActiva && v.marcaTipo !== "logo",
      ayuda: "Lo que se escribe sobre la foto.\n\nEjemplo: @boutique.fiesta" },
    { id: "marcaPosicion", etiqueta: "Posición", tipo: "seleccion", opciones: POSICIONES, ancho: 2, visible: (v) => v.marcaActiva,
      ayuda: "Dónde va la marca. «Mosaico» la repite en diagonal por toda la foto: es la más difícil de recortar, pero tapa más." },
    { id: "marcaOpacidad", etiqueta: "Opacidad (0,05 a 1)", tipo: "numero", min: 0.05, max: 1, paso: 0.05, ancho: 1, visible: (v) => v.marcaActiva,
      ayuda: "Qué tan visible es la marca. 0,35 se nota sin tapar la prenda; 1 es totalmente opaca." },
    { id: "marcaTamano", etiqueta: "Tamaño (% del lado mayor)", tipo: "numero", min: 2, max: 40, paso: 1, ancho: 1, visible: (v) => v.marcaActiva,
      ayuda: "Alto aproximado de la marca respecto de la foto. 6 % es discreto; 15 % o más se ve mucho." },
    { id: "guardarOriginal", etiqueta: "Original sin marca", tipo: "casilla", textoCasilla: "Guardar además la foto original sin marca", ancho: "full", visible: (v) => v.marcaActiva,
      ayuda: "Guarda una copia sin marca (sólo la ve el personal) para poder cambiar la marca más adelante y reprocesar todo.\n\nDuplica el espacio que ocupan las fotos de prendas." },
  ],
});

export const FORM_SESION = definirFormulario({
  id: "configSesion",
  titulo: "Cierre de sesión automático",
  modulo: "plataforma",
  campos: [
    { id: "inactividadMin", etiqueta: "Cerrar tras inactividad (minutos)", tipo: "numero", min: 1, max: 480, paso: 1, obligatorioBase: true, ancho: 2,
      ayuda: "Si nadie toca el teclado, el mouse o la pantalla durante este tiempo, la sesión se cierra sola en todas las pestañas. Protege si alguien deja la PC del mostrador abierta.\n\nRecomendado: 30 minutos (15 en PCs compartidas)." },
    { id: "avisoSeg", etiqueta: "Avisar antes (segundos)", tipo: "numero", min: 10, max: 600, paso: 5, obligatorioBase: true, ancho: 1,
      ayuda: "Cuánto antes del cierre aparece el aviso con el botón «Seguir conectado». Recomendado: 60." },
    { id: "maxHoras", etiqueta: "Duración máxima (horas)", tipo: "numero", min: 1, max: 72, paso: 1, obligatorioBase: true, ancho: 1,
      ayuda: "Aunque haya actividad, pasado este tiempo desde que se ingresó hay que volver a entrar. Recomendado: 12 (un turno largo)." },
  ],
});

export const FORM_MAPAS = definirFormulario({
  id: "configMapas",
  titulo: "Google Maps",
  modulo: "plataforma",
  campos: [
    { id: "activo", etiqueta: "Google Maps", tipo: "casilla", textoCasilla: "Usar Google Maps en el sistema", ancho: "full",
      ayuda: "Activa el botón «Mapa» en las direcciones (clientas, sucursales, delivery) y la «Ruta del día» de entregas.\n\nSin Maps, el sistema igual funciona con la dirección escrita y enlaces a Google Maps." },
    { id: "clave", etiqueta: "Clave de API (navegador)", tipo: "texto", maxlength: 80, ancho: "full", visible: (v) => v.activo,
      ayuda: "Clave de Google Maps Platform con «Maps JavaScript API» habilitada (y «Geocoding API» para buscar direcciones).\n\nEs una clave de navegador: cualquiera que abra el sistema puede verla, por eso es OBLIGATORIO restringirla en Google Cloud → Credenciales → Restricciones de aplicaciones → Sitios web (referente HTTP): https://vertice-py.github.io/*\n\nRestringila también a esas dos APIs." },
    { id: "centroLat", etiqueta: "Centro del mapa: latitud", tipo: "numero", paso: 0.000001, ancho: 1, visible: (v) => v.activo,
      ayuda: "Dónde se abre el mapa cuando todavía no hay una dirección. Asunción: -25.2865" },
    { id: "centroLng", etiqueta: "Centro del mapa: longitud", tipo: "numero", paso: 0.000001, ancho: 1, visible: (v) => v.activo,
      ayuda: "Asunción: -57.647" },
    { id: "zoom", etiqueta: "Zoom inicial", tipo: "numero", min: 5, max: 19, paso: 1, ancho: 1, visible: (v) => v.activo,
      ayuda: "13 muestra una ciudad; 16 una cuadra." },
  ],
});

export const FORM_IA = definirFormulario({
  id: "configIA",
  titulo: "Gemini (inteligencia artificial)",
  modulo: "plataforma",
  campos: [
    { id: "activa", etiqueta: "Gemini", tipo: "casilla", textoCasilla: "Usar Gemini en el sistema", ancho: "full",
      ayuda: "Activa el asistente (botón ✦ arriba a la derecha) y «Describir desde la foto» en los modelos de prenda.\n\nFunciona con Firebase AI Logic: la clave de Gemini NO está en el navegador. Requiere habilitar AI Logic (Gemini Developer API) en la consola de Firebase del proyecto." },
    { id: "modelo", etiqueta: "Modelo", tipo: "texto", maxlength: 60, ancho: 2, visible: (v) => v.activa,
      ayuda: "Nombre del modelo de Gemini. Recomendado: gemini-3.5-flash-lite (rápido y con más cupo gratuito). gemini-3.5-flash razona mejor pero es más lento y en el plan gratuito suele estar saturado: si no responde, el sistema usa flash-lite automáticamente." },
    { id: "temperatura", etiqueta: "Creatividad (0 a 1)", tipo: "numero", min: 0, max: 1, paso: 0.05, ancho: 1, visible: (v) => v.activa,
      ayuda: "0,2 da respuestas precisas y repetibles; 0,8 más creativas (útil para descripciones de catálogo)." },
  ],
});

export const FORM_INTEGRACION = definirFormulario({
  id: "integracion",
  titulo: "Conector",
  modulo: "plataforma",
  campos: [
    { id: "nombre", etiqueta: "Nombre", tipo: "texto", maxlength: 60, obligatorioBase: true, ancho: 2,
      ayuda: "Para reconocerlo en la lista.\n\nEjemplo: Aviso a la planilla de pedidos" },
    { id: "tipo", etiqueta: "Tipo", tipo: "seleccion", opciones: [{ value: "webhook", label: "HTTP / Webhook" }], obligatorioBase: true, ancho: 1, defecto: "webhook",
      ayuda: "HTTP / Webhook: cuando pasa algo en el sistema (una reserva confirmada, una devolución…) se envía un aviso a la dirección de otro sistema (Zapier, Make, n8n, una planilla, tu ERP)." },
    { id: "activo", etiqueta: "Activo", tipo: "casilla", textoCasilla: "Activo", ancho: 1, defecto: true,
      ayuda: "Desactivalo para pausarlo sin perder la configuración." },
    { id: "evento", etiqueta: "Evento", tipo: "seleccion", ancho: "full", opciones: EVENTOS.map((e) => ({ value: e.id, label: e.nombre })), obligatorioBase: true,
      ayuda: "Cuándo se dispara el aviso. Para avisar varios eventos al mismo destino, creá un conector por cada evento (podés duplicarlo)." },
    { id: "url", etiqueta: "Dirección (https://…)", tipo: "texto", maxlength: 300, obligatorioBase: true, ancho: "full",
      ayuda: "La dirección que te da el otro sistema para recibir avisos. Tiene que empezar con https://\n\nEjemplo: https://hooks.zapier.com/hooks/catch/123/abc/" },
    { id: "metodo", etiqueta: "Método", tipo: "seleccion", opciones: ["POST", "PUT", "PATCH"].map((m) => ({ value: m, label: m })), ancho: 1, defecto: "POST",
      ayuda: "Casi siempre POST." },
    { id: "modo", etiqueta: "Cómo se envía", tipo: "seleccion", ancho: 3, defecto: "puente",
      opciones: [{ value: "puente", label: "Por el puente de la tienda (recomendado)" }, { value: "directo", label: "Directo desde el navegador" }],
      ayuda: "Por el puente: lo envía el programa «puente» que corre en una PC de la tienda (el mismo de SIFEN). Admite claves secretas y cualquier destino que esté en su lista blanca.\n\nDirecto: lo envía el navegador. Sólo funciona si el destino acepta pedidos de navegadores (CORS) y si su dominio está permitido en la política de seguridad del sistema; nunca pongas claves en este modo." },
    { id: "secreto", etiqueta: "Nombre del secreto en el puente", tipo: "texto", maxlength: 60, ancho: 2, visible: (v) => v.modo !== "directo",
      ayuda: "Si el destino pide una clave, escribila SÓLO en el config.json del puente (proxy.secretos) con un nombre, y poné acá ese nombre. Ejemplo: mi-api\n\nLa clave nunca pasa por el navegador ni por la base." },
    { id: "cabecerasTexto", etiqueta: "Cabeceras (una por línea)", tipo: "area", filas: 2, ancho: "full",
      ayuda: "Opcional. Formato «Nombre: valor», una por línea. Sin claves (usá el secreto del puente).\n\nEjemplo: X-Origen: vertice-alquiler" },
    { id: "plantilla", etiqueta: "Cuerpo (JSON con {variables})", tipo: "area", filas: 5, ancho: "full",
      ayuda: "Opcional. Si lo dejás vacío se envía { evento, empresa, fecha, datos }.\n\nPodés armar tu propio JSON usando {variables} del evento, por ejemplo:\n{ \"texto\": \"Reserva {numero} de {clienteNombre} para el {fechaEvento}\" }\n\nVariables comunes: {evento}, {empresa}, {fecha}, {numero}, {clienteNombre}, {total}, {fechaEvento}." },
  ],
});

export const FORM_EXPORTAR_VERTICE = definirFormulario({
  id: "exportarVertice",
  titulo: "Enviar ventas a Vértice ERP / Contable",
  modulo: "plataforma",
  campos: [
    { id: "desde", etiqueta: "Desde", tipo: "fecha", obligatorioBase: true, ancho: 2, ayuda: "Primer día del período (normalmente el 1 del mes que vas a declarar)." },
    { id: "hasta", etiqueta: "Hasta", tipo: "fecha", obligatorioBase: true, ancho: 2, ayuda: "Último día del período." },
  ],
});
