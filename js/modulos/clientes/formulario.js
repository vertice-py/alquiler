import { definirFormulario } from "../../nucleo/formulario.js";
import { validarDocumento } from "./servicio.js";

const privada = (ctx) => `empresas/${ctx.empresa.id}/imagenesPrivadas`;

export const FORM_CLIENTE = definirFormulario({
  id: "cliente",
  titulo: "Ficha de clienta / cliente",
  modulo: "clientes",
  campos: [
    { tipo: "titulo", etiqueta: "Identidad" },
    { id: "tipoDocumento", etiqueta: "Tipo de documento", tipo: "seleccion", obligatorioBase: true, defecto: "ci", opciones: [{ value: "ci", label: "Cédula paraguaya" }, { value: "ruc", label: "RUC" }, { value: "pasaporte", label: "Pasaporte" }, { value: "extranjero", label: "Documento extranjero" }], ayuda: "Documento con el que se identifica la persona que firma el contrato y el pagaré." },
    { id: "documento", etiqueta: "Número de documento", tipo: "texto", obligatorioBase: true, maxlength: 20, ayuda: "Número exactamente como figura en el documento, sin puntos. Se usa para buscar la ficha y para detectar fichas duplicadas.\n\nEjemplo: 4567890", validar: (v, vals) => validarDocumento(vals.tipoDocumento, v) },
    { id: "nombre", etiqueta: "Nombres", tipo: "texto", obligatorioBase: true, maxlength: 60, ayuda: "Nombres como en la cédula. Ej.: María José" },
    { id: "apellido", etiqueta: "Apellidos", tipo: "texto", obligatorioDefecto: true, maxlength: 60, ayuda: "Apellidos como en la cédula. Ej.: González Benítez" },
    { id: "fechaNacimiento", etiqueta: "Fecha de nacimiento", tipo: "fecha", ayuda: "Sirve para saludar en el cumpleaños y para saber si es menor de edad (las quinceañeras: el contrato lo firma madre, padre o tutor)." },
    { id: "genero", etiqueta: "Atención", tipo: "seleccion", opciones: [{ value: "dama", label: "Dama" }, { value: "caballero", label: "Caballero" }, { value: "nina", label: "Niña / niño" }], ayuda: "Para filtrar catálogo y medidas (vestidos o trajes)." },
    { tipo: "titulo", etiqueta: "Contacto" },
    { id: "telefono", etiqueta: "WhatsApp", tipo: "telefono", obligatorioDefecto: true, ayuda: "Celular con WhatsApp: ahí llegan confirmaciones, recordatorios de prueba y retiro, y el PIN de delivery.\n\nEjemplo: 0981 123 456" },
    { id: "telefonoAlternativo", etiqueta: "Contacto alternativo", tipo: "telefono", ayuda: "Otro número (familiar o trabajo) para ubicarla si no responde, sobre todo en atrasos de devolución." },
    { id: "email", etiqueta: "Correo", tipo: "email", ancho: 2, ayuda: "Correo para enviar la factura electrónica (KuDE) si la pide." },
    { id: "direccion", etiqueta: "Dirección", tipo: "ubicacion", ancho: 2, obligatorioDefecto: true, maxlength: 160, ayuda: "Domicilio real: se imprime en el contrato y en el pagaré, y se usa para delivery.\n\nBotón «Mapa»: ubicala en Google Maps (si la tienda lo configuró) para que el chofer llegue directo." },
    { id: "ciudad", etiqueta: "Ciudad / barrio", tipo: "texto", maxlength: 60, ayuda: "Ciudad y barrio. Ej.: Lambaré, barrio Valle Apu'a" },
    { id: "comoNosConocio", etiqueta: "¿Cómo nos conoció?", tipo: "seleccion", opciones: [{ value: "instagram", label: "Instagram" }, { value: "facebook", label: "Facebook" }, { value: "tiktok", label: "TikTok" }, { value: "recomendacion", label: "Recomendación" }, { value: "pasaba", label: "Pasaba por el local" }, { value: "web", label: "Catálogo web" }, { value: "otro", label: "Otro" }], ayuda: "Para saber qué publicidad funciona (aparece en Reportes)." },
    { tipo: "titulo", etiqueta: "Cédula (zona privada)", ayuda: "Sólo la ven los roles con permiso para ver clientas." },
    { id: "ciFrenteId", etiqueta: "Foto de la cédula (frente)", tipo: "imagen", ancho: 2, imagen: { ruta: privada, formato: "jpeg", maxAncho: 1400, maxAlto: 1000, modulo: "clientes" }, ayuda: "Foto nítida del frente de la cédula vigente. Según la política de la tienda puede ser obligatoria para confirmar una reserva (protege contra reservas con documentos ajenos). Desde el celular se abre la cámara." },
    { id: "ciDorsoId", etiqueta: "Foto de la cédula (dorso)", tipo: "imagen", ancho: 2, imagen: { ruta: privada, formato: "jpeg", maxAncho: 1400, maxAlto: 1000, modulo: "clientes" }, ayuda: "Foto del dorso de la cédula." },
    { tipo: "titulo", etiqueta: "Facturación" },
    { id: "razonSocialFactura", etiqueta: "Facturar a nombre de", tipo: "texto", ancho: 2, maxlength: 120, ayuda: "Sólo si pide factura a nombre de otra persona o empresa. Vacío = a su nombre." },
    { id: "rucFactura", etiqueta: "RUC para la factura", tipo: "ruc", ayuda: "RUC con dígito verificador para la factura. Vacío = se factura con su cédula." },
    { tipo: "titulo", etiqueta: "Riesgo y notas" },
    { id: "listaNegra", etiqueta: "Lista negra", tipo: "casilla", textoCasilla: "No alquilarle (lista negra)", ayuda: "Marcala si no devolvió, dañó prendas a propósito o usó documentos ajenos. Su score pasa a 0 y no se le puede confirmar una reserva." },
    { id: "motivoListaNegra", etiqueta: "Motivo", tipo: "texto", ancho: 3, ayuda: "Por qué está en lista negra (lo ve el personal al intentar reservar).", visible: (v) => v.listaNegra === true, obligatorioBase: true },
    { id: "notas", etiqueta: "Notas", tipo: "area", ancho: "full", filas: 2, maxlength: 1000, ayuda: "Preferencias, estilo, alergias a telas, quién la acompaña a las pruebas, etc." },
  ],
});
