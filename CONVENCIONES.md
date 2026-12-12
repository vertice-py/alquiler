# Vértice Alquiler — convenciones para construir módulos

Leé primero `ARQUITECTURA.md` (qué hace cada módulo). Este archivo dice **cómo** se programa. Referencia viva: `js/modulos/clientes/` (lista + ficha + formulario + servicio) y `js/modulos/configuracion/`.

## 1. Carpeta de un módulo

```
js/modulos/<id>/
  index.js        pantalla principal: export default { async montar(contenedor, ctx) {...} }
  formulario.js   formularios del módulo: export const FORM_X = definirFormulario({...})
  servicio.js     reglas de negocio PURAS (sin DOM ni ctx.db): cálculos, validaciones, transiciones
  <otra>.js       pantallas secundarias (detalle, impresión, kanban…)
```
- `<id>` es el del registro `js/modulos.js` (reservas, agenda, entregas, taller, solicitudes, catalogo, productos, caja, facturacion, ventas, reportes, inicio). La ruta `#/<id>` ya existe y apunta a `index.js`.
- Hoy cada uno tiene un `index.js` provisorio "En construcción": reemplazalo.
- Parámetros de la URL: `#/reservas?id=abc` → `ctx.parametrosRuta.id`.
- Textos de pantalla en español rioplatense/paraguayo ("cargá", "elegí"). Montos en guaraníes enteros (`fmtGs`). Fechas ISO `YYYY-MM-DD`.

## 2. ctx (lo que recibe `montar`)

| propiedad | qué es |
|---|---|
| `ctx.db` | acceso a datos (ver §4) |
| `ctx.empresa` | `{ id, nombre, razonSocial, ruc, dv, direccion, telefono, email, logoId }` |
| `ctx.sucursal` / `ctx.sucursales` | sucursal activa `{ id, nombre, establecimiento, … }` / todas |
| `ctx.usuario` | `{ email, nombre, foto }` |
| `ctx.rol`, `ctx.roles`, `ctx.esAdmin` | rol actual y definición de roles |
| `ctx.puede("reservas.crear")` | permiso (acciones: ver, crear, editar, anular, aprobar, exportar) |
| `ctx.params` | parámetros de la empresa ya fusionados con los valores por defecto de `js/config.js`: `general, buffers, tarifas, penalidades, politicas, textos, plantillas, numeracion, transiciones, sifen, iva` |
| `ctx.obligatorios` | perfil de campos obligatorios (lo usa el motor de formularios solo) |
| `ctx.rutaEmpresa("reservas")` | `"empresas/{e}/reservas"` |
| `ctx.rutaPublica("catalogo")` | `"publico/{e}/catalogo"` |
| `ctx.navegar("reservas?id=x")` | cambia de pantalla |
| `ctx.refrescar()` | vuelve a montar la pantalla actual |
| `ctx.guardarParametros(seccion, valor)` | reemplaza una sección de parámetros (sólo Configuración) |

## 3. Formularios (`js/nucleo/formulario.js`)

```js
import { definirFormulario, abrirFormulario, renderFormulario } from "../../nucleo/formulario.js";

export const FORM_CITA = definirFormulario({
  id: "cita",                 // único en todo el sistema
  titulo: "Cita",
  modulo: "agenda",
  campos: [
    { tipo: "titulo", etiqueta: "Cuándo" },
    { id: "fecha", etiqueta: "Fecha", tipo: "fecha", obligatorioBase: true,
      ayuda: "Día de la cita.\n\nEjemplo: 2027-03-01" },
    { id: "clienteId", etiqueta: "Clienta", tipo: "busqueda", obligatorioDefecto: true,
      busqueda: { ruta: (ctx) => ctx.rutaEmpresa("clientes"), etiqueta: (c) => `${c.nombre} ${c.apellido || ""}`, detalle: (c) => c.documento },
      ayuda: "Escribí nombre o cédula y elegí de la lista." },
    { id: "tipo", etiqueta: "Tipo", tipo: "seleccion", opciones: [{ value: "prueba", label: "Prueba" }], ayuda: "…" },
  ],
});
```
- **Todo campo lleva `ayuda`** (qué cargar, para qué sirve, un ejemplo). Doble clic o F1 la muestra; no hay que programar nada más. Párrafos con línea en blanco; viñetas con `- `.
- Obligatorio: `obligatorioBase: true` (siempre; el admin no lo puede quitar: usar sólo para claves e integridad), `obligatorioDefecto: true` (obligatorio salvo que el admin lo desmarque). El resto, opcional salvo que el admin lo marque en Configuración → Campos obligatorios.
- **Registrá cada formulario** en `FORMULARIOS` de `js/modulos.js`: `{ id: "cita", modulo: "agenda", titulo: "Cita", archivo: "agenda/formulario.js", exporta: "FORM_CITA" }`.
- Tipos: `texto, numero, dinero, fecha, fechahora, hora, seleccion, casilla, area, telefono, email, ci, ruc, imagen, busqueda, color, titulo`.
- Opciones extra por campo: `ancho` (1-4 o "full"), `defecto`, `placeholder`, `min`, `max`, `paso`, `maxlength`, `mayusculas`, `filas`, `textoCasilla`, `soloLectura`, `nota`, `visible: (valores) => bool`, `validar: (v, valores, ctx) => "mensaje" | ""`, `opciones` (lista o `(ctx, valores) => lista`).
- `busqueda`: guarda el id en el campo y el texto mostrado en `<campo>Texto`; `busqueda.alElegir(doc)` opcional.
- `imagen`: `imagen: { ruta: (ctx) => ctx.rutaEmpresa("imagenes"), formato: "jpeg", maxAncho, maxAlto, modulo }`. La foto se guarda al subirla (auditado) y el campo guarda su id. Fotos de prendas: `empresas/{e}/imagenes`; fotos para el catálogo web: `publico/{e}/fotos`; cédulas y firmas: `empresas/{e}/imagenesPrivadas`. Para mostrar: `obtenerImagen(ctx, ruta, id)` de `nucleo/imagen.js`.
- Abrir en ventana: `abrirFormulario(ctx, FORM_X, { titulo, valores, ancho: "md"|"lg"|"xl", alGuardar: async (datos, api) => {...}, alCambiar: (campoId, valores, api) => {...}, soloLectura })`. Si `alGuardar` lanza un Error, la ventana queda abierta y se muestra el mensaje.
- En página: `const api = renderFormulario(div, FORM_X, ctx, valores, { soloLectura, alCambiar })`; `api.leer()` valida y devuelve valores (o lanza Error con los campos marcados); `api.valores()` sin validar; `api.set(id, v)`; `api.marcarError(id, msg)`.
- Listas dentro de un formulario (líneas de una reserva, componentes): `tablaEditable(div, { columnas: [{ id, etiqueta, tipo, opciones, ancho, ayuda }], filas, nuevaFila, alCambiar })` de `nucleo/tablaEditable.js` → `api.filas()`.

## 4. Datos y auditoría (`ctx.db`)

**Toda escritura de negocio va auditada y en lote. No hay borrado: se anula.**

```js
// Un documento (alta si no existe o id null; si existe, fusiona campos):
const id = await ctx.db.guardar(ctx.rutaEmpresa("citas"), datos, idONull, { modulo: "agenda", accion: "alta de cita", resumen: "Prueba de Ana 01/03" });

// Varios documentos en UN lote atómico con UN registro de auditoría:
const [idReserva] = await ctx.db.escribir([
  { ruta: ctx.rutaEmpresa("reservas"), id: null, doc: reserva },                       // alta
  { ruta: ctx.rutaEmpresa("unidades"), id: unidad.id, doc: { estado: "reservada" } },  // modificación (merge)
  { ruta: ctx.rutaEmpresa("historialUnidad"), doc: { unidadId: unidad.id, de: "disponible", a: "reservada", motivo: "reserva R-000012" } },
  opActualizarHistorial(ctx, clienta, { alquileres: 1, montoTotal: total }),          // de clientes/servicio.js
], { modulo: "reservas", accion: "confirmación de reserva", resumen: "R-000012 · Ana" });

// Anular (pide motivo; registra quién y cuándo):
await ctx.db.anular(ctx.rutaEmpresa("reservas"), id, motivo, { modulo: "reservas", resumen: "R-000012" });

// Leer:
await ctx.db.listar(ruta, { donde: [["clienteId", "==", id]], ordenar: ["fecha", "desc"], limite: 200, fresco: true });
await ctx.db.obtener(ruta, id);
```
- Cada doc escrito recibe `_aud`, `_por` (email), `_en` (hora del servidor, en lecturas llega como ISO) y en el alta `_creadoPor`, `_creadoEn`. No los escribas a mano ni los cambies.
- Máximo 450 documentos por lote. Un lote no puede mezclar empresas.
- `meta.sinDetalle: true` si el documento tiene datos que no deben copiarse a la auditoría (claves).
- Consultas con `donde` de igualdad + `ordenar` por otro campo necesitan índice compuesto en Firestore: preferí filtrar por un campo y ordenar en memoria.
- `db.listar` cachea 60 s: usá `fresco: true` después de escribir.
- Lo anulado NO se filtra solo: filtrá `!d.anulado` donde corresponda (`vistaLista` ya lo hace con su interruptor "Ver anulados").

### Qué colecciones puede escribir cada módulo
Lo define `js/modulos.js` (`colecciones` = propias; `afecta` = efectos laterales). Las reglas de Firestore se generan de ahí:
- `"unidades"`: puede modificar documentos existentes; `"historialUnidad+"`: también crear; `"clientes:historial,score"`: sólo esos campos.
- **Clientas desde otro módulo: sólo `historial` y `score`, y siempre con `opActualizarHistorial()`.**
- Si tu módulo necesita escribir una colección nueva o de otro módulo, agregala en `colecciones`/`afecta` y regenerá las reglas: `node herramientas/generar-reglas.mjs`. Sin eso, en modo local funciona pero en Firebase da "permiso denegado".

### Numeración
```js
import { siguienteNumero, proximoNumero } from "../../nucleo/numeracion.js";
const { numero } = await siguienteNumero(ctx, "reserva");          // "R-000013" (consume el número)
const { numero, timbrado } = await siguienteNumero(ctx, "factura"); // "001-001-0000001", valida timbrado vigente
```
Series: `reserva, garantia, ordenTaller, recibo, venta, cita, entrega, factura, notaCredito`. Pedí el número justo antes de `escribir` (si falla el lote queda un salto, que es aceptable y visible).

## 5. Pantallas

- Lista estándar con alta/modificación/anulación: `vistaLista(cont, ctx, { titulo, subtitulo, modulo, coleccion, formulario, columnas, tituloRegistro, femenino, resumen, valoresNuevo, antesDeGuardar, despuesDeGuardar, alAbrir, accionesFila, botones, alAccion, filtro, ordenar, permisos })` de `nucleo/lista.js`.
- Piezas de `nucleo/ui.js`: `encabezado, boton, renderTabla (columnas {titulo, campo, valor, formato(v, fila) → HTML ESCAPADO, alinear:"der", total}), kpis, insignia(texto, tono ok|info|aviso|error|acento|neutro), abrirModal, confirmar, pedirMotivo, toast, cargando, estadoVacio, icon(nombre), opciones`.
- **Seguridad de HTML**: todo dato que venga de la base se escapa con `esc()` antes de ponerlo en `innerHTML`. `renderTabla` escapa solo si la columna no tiene `formato`; si tiene, escapá vos.
- Íconos disponibles: home, calendar, clock, truck, scissors, bell, hanger, tag, users, wallet, receipt, cart, chart, settings, key, shield, qr, whatsapp, ruler, star, store, help, plus, edit, trash, ban, check, check2, alert, info, printer, image, search, list, layers, file, dollar, user, link, bolt, eye, undo, download, upload, scan, building, box, book.
- Imprimir: `imprimirHtml(ctx, { titulo, cuerpo /* HTML escapado */ })` y `textoLegalHtml(ctx.params.textos.contrato, variables)` de `nucleo/imprimir.js`. Pagaré: `numeroALetras(monto)` de `nucleo/utils.js`.
- WhatsApp: `botonWhatsApp(ctx, "confirmacion", telefono, variables)` o `enlacePlantilla(...)` de `nucleo/whatsapp.js` (plantillas en `ctx.params.plantillas`).
- QR: `qrSVG(texto, { tamano })` y `await escanearCodigo()` de `nucleo/qr.js` (cámara o lector USB / manual).
- SIFEN: `armarDocumentoElectronico(ctx, comprobante, persona)` y `puente.emitir(ctx, documento)` de `nucleo/sifen.js` (FE iTiDE 1, NCE iTiDE 5). Sin puente configurado (`ctx.params.sifen.modo === "ninguno"`) se factura con timbrado preimpreso/autoimpresor.
- Utilidades (`nucleo/utils.js`): `esc, fmtGs, fmtNum, parseNum, fmtFecha, fmtFechaHora, hoyISO, sumarDias, diasEntre, rangosSeSuperponen, redondear, calcularIVA(montoIncluido, tasa), numeroALetras, normalizar, uid, sumBy, groupBy, descargarCSV, toCSV`.

## 6. Catálogo público (portal.html, sin login)
- Lee sólo `publico/{e}/catalogo/{modeloId}` (`{ nombre, tipo, colores, talles, fotos:[idFoto], precioDesde, descripcion, bloqueos:[{ desde, hasta, talle }] }` — **nunca datos de personas**) y `publico/{e}/fotos/{id}`. Lo mantienen catálogo/reservas/entregas/taller/ventas al cambiar algo.
- Escribe sólo `publico/{e}/solicitudes/{id}` con estos campos exactos: `tipo ("cita"|"prereserva"|"consulta"), nombre (2-80), telefono (6-20), email?, modeloId?, modeloNombre?, talle?, fechaEvento? (YYYY-MM-DD), evento?, preferenciaCita?, mensaje? (≤600), estado: "nueva", creada: serverTimestamp()`. Sólo funciona si `config/general.valor.portalActivo` es true.
- Seguimiento: `publico/{e}/seguimiento/{codigo}` (código de 10 caracteres + últimos 4 de la CI como id) con sólo estado y fechas.

## 6 bis. Plataforma: imágenes, ubicaciones, eventos y sesión
- **Imágenes** (`nucleo/imagen.js`): `procesarConConfig(ctx, archivo, { marcaAgua, privada, maxLado })` → `{ grande, mini, original?, conMarca, formato }` (WebP, ≤ 600 KB, miniatura 320 px); `guardarImagen(ctx, ruta, img, { nombre, idAnterior, modulo })` escribe en un lote la imagen y, si es `empresas/{e}/imagenes`, su índice liviano `imagenesIndice` (y el original sin marca en `imagenesOriginales` si la empresa lo pide). Listados: `obtenerMiniatura(ctx, ruta, id)`; detalle: `obtenerImagen`. En formularios, `imagen: { marcaAgua: true }` sólo en fotos para mostrar (catálogo); nunca en `imagenesPrivadas`. El módulo que guarde imágenes necesita `"imagenes+", "imagenesIndice+"` en `afecta`.
- **Ubicación**: campo `tipo: "ubicacion"` (dirección + botón Mapa). Guarda el texto en el campo y las coordenadas en `<campo>Lat` / `<campo>Lng`. Mapas y enlaces: `nucleo/mapas.js` (`elegirUbicacion`, `mapaParadas`, `enlaceMaps`, `enlaceRuta`); sin clave degrada a enlaces.
- **Eventos para integraciones**: después de guardar, `dispararEvento(ctx, "reserva.confirmada", datos)` de `modulos/plataforma/eventos.js` (no bloquea ni lanza errores; queda en `integracionesLog`). Datos mínimos: número, fechas, montos, nombre.
- **Ambiente**: `ctx.entorno` / `ctx.esSandbox` (de `nucleo/entorno.js`). Nunca leer configuración de Firebase de otro lado.
- **Sesión**: no hace falta nada en los módulos; `nucleo/sesion.js` cierra sola la sesión.

## 7. Verificar antes de entregar
1. `node --check` de cada archivo.
2. Modo local (`.claude/launch.json` → "alquiler", puerto 5521): probar el circuito, sin errores en consola.
3. Si tocaste `js/modulos.js`: `node herramientas/generar-reglas.mjs` y correr `herramientas/pruebas-reglas.mjs` en el emulador (ver su encabezado), agregando casos para tus colecciones.
