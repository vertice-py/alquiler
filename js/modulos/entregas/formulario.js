// Formularios de entregas (check-out) y devoluciones (check-in). La lista de prendas y accesorios
// (checklist con escaneo) la arma index.js; acá van los datos de cabecera, con su ayuda.

import { definirFormulario } from "../../nucleo/formulario.js";

const MODOS = [
  { value: "tienda", label: "En la tienda" },
  { value: "delivery", label: "Delivery (chofer)" },
];

const esDelivery = (v) => v.modo === "delivery";

export const FORM_ENTREGA = definirFormulario({
  id: "entrega",
  titulo: "Entrega de prendas (check-out)",
  modulo: "entregas",
  campos: [
    { tipo: "titulo", etiqueta: "Cómo se entrega" },
    { id: "modo", etiqueta: "Modo de entrega", tipo: "seleccion", opciones: MODOS, defecto: "tienda", obligatorioBase: true, ancho: 2,
      ayuda: "Dónde recibe la clienta las prendas.\n\n- En la tienda: la clienta (o quien ella autorice) retira en el local y firma en pantalla.\n- Delivery: las lleva un chofer. El sistema genera un PIN de 6 dígitos que se envía por WhatsApp a la clienta; el chofer se lo pide al entregar y recién ahí la entrega queda confirmada." },
    { id: "retiraNombre", etiqueta: "Quién retira", tipo: "texto", ancho: 2, maxlength: 80, visible: (v) => !esDelivery(v),
      ayuda: "Nombre de la persona que retira, si no es la clienta titular.\n\nEjemplo: María López (hermana). Dejalo vacío si retira la titular." },
    { id: "retiraCi", etiqueta: "C.I. de quien retira", tipo: "ci", ancho: 2, visible: (v) => !esDelivery(v) && Boolean(v.retiraNombre),
      ayuda: "Cédula de la persona autorizada que retira. Pedí ver el documento original." },
    { id: "direccion", etiqueta: "Dirección de entrega", tipo: "ubicacion", ancho: "full", maxlength: 200, visible: esDelivery, obligatorioDefecto: true,
      ayuda: "Dirección completa donde el chofer entrega.\n\nEjemplo: Av. España 1234 c/ Brasil, Asunción. Referencia: portón negro." },
    { id: "choferNombre", etiqueta: "Chofer", tipo: "texto", ancho: 2, maxlength: 80, visible: esDelivery, obligatorioDefecto: true,
      ayuda: "Nombre del chofer (propio, Bolt, Uber, MUV, moto delivery…).\n\nEjemplo: Juan Benítez (Bolt)." },
    { id: "choferChapa", etiqueta: "Chapa del vehículo", tipo: "texto", ancho: 1, maxlength: 12, mayusculas: true, visible: esDelivery,
      ayuda: "Número de chapa del auto o moto. Sirve si hay que reclamar a la aplicación.\n\nEjemplo: ABC 123." },
    { id: "choferTelefono", etiqueta: "Teléfono del chofer", tipo: "telefono", ancho: 1, visible: esDelivery,
      ayuda: "Celular del chofer para coordinar. Ejemplo: 0981 123456." },
    { id: "choferFotoId", etiqueta: "Foto del chofer o del vehículo", tipo: "imagen", ancho: 2, visible: esDelivery,
      imagen: { ruta: (ctx) => ctx.rutaEmpresa("imagenesPrivadas"), formato: "jpeg", maxAncho: 900, maxAlto: 900, modulo: "entregas" },
      ayuda: "Foto del chofer, de su documento o de la chapa, tomada al entregarle el paquete. Respaldo ante una pérdida." },
    { tipo: "titulo", etiqueta: "Estado de las prendas al salir" },
    { id: "foto1", etiqueta: "Foto 1", tipo: "imagen", ancho: 2,
      imagen: { ruta: (ctx) => ctx.rutaEmpresa("imagenes"), formato: "jpeg", maxAncho: 1200, maxAlto: 1200, modulo: "entregas" },
      ayuda: "Foto de la prenda al salir: frente completo, ruedo, cierres, pedrería. Evita discusiones a la vuelta." },
    { id: "foto2", etiqueta: "Foto 2", tipo: "imagen", ancho: 2,
      imagen: { ruta: (ctx) => ctx.rutaEmpresa("imagenes"), formato: "jpeg", maxAncho: 1200, maxAlto: 1200, modulo: "entregas" },
      ayuda: "Otra foto de detalle (espalda, cierre, bordados o accesorios)." },
    { id: "observaciones", etiqueta: "Observaciones", tipo: "area", filas: 2, ancho: "full", maxlength: 600,
      ayuda: "Detalles a tener en cuenta a la vuelta: una marca previa, un botón flojo, instrucciones de cuidado que se le dieron.\n\nEjemplo: tiene un hilo suelto en el ruedo izquierdo (ya estaba)." },
  ],
});

export const FORM_DEVOLUCION = definirFormulario({
  id: "devolucion",
  titulo: "Devolución de prendas (check-in)",
  modulo: "entregas",
  campos: [
    { tipo: "titulo", etiqueta: "Cuándo y cómo volvió" },
    { id: "fechaHora", etiqueta: "Fecha y hora de devolución", tipo: "fechahora", obligatorioBase: true, ancho: 2,
      ayuda: "Momento real en que las prendas volvieron al local. Con esto se calculan los días de atraso y la multa (Configuración → Penalidades)." },
    { id: "modo", etiqueta: "Cómo volvió", tipo: "seleccion", opciones: MODOS, defecto: "tienda", obligatorioBase: true, ancho: 2,
      ayuda: "En la tienda: la trajo la clienta. Delivery: la trajo un chofer; pedile el PIN que la clienta recibió por WhatsApp." },
    { id: "pin", etiqueta: "PIN que dice el chofer", tipo: "texto", ancho: 1, maxlength: 8, visible: esDelivery,
      ayuda: "El chofer tiene que decir el PIN de 6 dígitos que la clienta recibió. Si no coincide, no recibas el paquete sin hablar con la clienta." },
    { id: "choferNombre", etiqueta: "Chofer", tipo: "texto", ancho: 2, maxlength: 80, visible: esDelivery,
      ayuda: "Nombre del chofer que trae el paquete. Ejemplo: Carlos Ramírez (Uber)." },
    { id: "choferChapa", etiqueta: "Chapa", tipo: "texto", ancho: 1, maxlength: 12, mayusculas: true, visible: esDelivery,
      ayuda: "Chapa del vehículo del chofer. Ejemplo: XBC 987." },
    { tipo: "titulo", etiqueta: "Evidencia" },
    { id: "foto1", etiqueta: "Foto 1", tipo: "imagen", ancho: 2,
      imagen: { ruta: (ctx) => ctx.rutaEmpresa("imagenes"), formato: "jpeg", maxAncho: 1200, maxAlto: 1200, modulo: "entregas" },
      ayuda: "Foto del estado al volver. Si hay un daño, sacá la foto de cerca y con buena luz: respalda el cobro contra la garantía." },
    { id: "foto2", etiqueta: "Foto 2", tipo: "imagen", ancho: 2,
      imagen: { ruta: (ctx) => ctx.rutaEmpresa("imagenes"), formato: "jpeg", maxAncho: 1200, maxAlto: 1200, modulo: "entregas" },
      ayuda: "Otra foto de detalle del daño o de la prenda completa." },
    { id: "observaciones", etiqueta: "Observaciones", tipo: "area", filas: 2, ancho: "full", maxlength: 600,
      ayuda: "Lo que dijo la clienta, el estado general, si faltó algo y se comprometió a traerlo.\n\nEjemplo: la enagua la trae mañana." },
  ],
});
