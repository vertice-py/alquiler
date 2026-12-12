# Vértice Alquiler

Sistema web para tiendas de **alquiler y venta de vestidos de fiesta, novias, quinceañeras y trajes de caballero** en Paraguay.

- Aplicación: `https://vertice-py.github.io/alquiler/` (empleados, con usuario de Google).
- Catálogo público para clientas: `https://vertice-py.github.io/alquiler/portal.html` (sin usuario).
- Manual de uso para el personal: [MANUAL.md](MANUAL.md). Además, en cada formulario se puede hacer **doble clic (o F1) sobre un campo** para ver qué cargar.

## Qué hace

| Área | Módulos |
|---|---|
| Operación | Tablero del día, Reservas (con disponibilidad, días de colchón y exclusividad por evento), Agenda de pruebas, Entregas y devoluciones (QR, fotos, firma, delivery con PIN), Taller y lavandería, Pedidos web |
| Inventario | Prendas: modelos y unidades físicas con QR, estados, usos y ROI; trajes armados por piezas. Accesorios y productos con stock y kits |
| Clientes | Fichas con cédula (fotos), WhatsApp, medidas, historial, score y lista negra |
| Dinero | Caja (señas, saldos, garantías como pasivo, multas, daños, cierre de caja), Facturación (timbrado o SIFEN por el puente), Ventas |
| Análisis | Reportes: ocupación y fines de semana, ROI, rotación, mantenimiento por ciclo, retención de garantías, atrasos, cuentas por cobrar, ingresos por tipo y temporada, ranking de modelos, Libro IVA ventas |
| Sistema | Configuración (permisos por rol, campos obligatorios por formulario, numeraciones y timbrados, tarifas, colchones, penalidades, políticas, textos de contrato y pagaré, plantillas de WhatsApp, estados, SIFEN), Usuarios, Auditoría |

Reglas fiscales que aplica:
- Alquiler y venta con **IVA 10 % incluido** (IVA = total / 11).
- La **garantía no se factura**: se entrega un recibo interno y queda como dinero en custodia hasta devolverla o aplicarla a un daño (el cargo por daño sí se factura).
- **Seña**: por defecto se factura al cobrarla y el saldo al retiro. Se puede cambiar a "facturar la seña junto con el saldo al retiro" (Configuración → Políticas).
- Una factura aprobada por SIFEN no se anula: se cancela en SIFEN dentro de las 48 horas o se hace una nota de crédito.

## Tecnología

- HTML + JavaScript en módulos ES, sin compilación ni dependencias de npm en el navegador.
- Firebase Authentication (Google) y Cloud Firestore (plan Spark, sin Cloud Functions ni Storage). Las imágenes se guardan comprimidas en Firestore.
- Publicación en GitHub Pages.
- **Modo local** para probar sin Firebase: los datos quedan sólo en ese navegador (`localStorage`, clave `va:datos`). Existe **sólo** en la PC de desarrollo (localhost, 127.0.0.1, *.localhost, *.test): publicado no hay forma de activarlo ni de cambiar la conexión desde la pantalla.

## Estructura

```
index.html            aplicación interna        portal.html   catálogo público
css/                  base.css, app.css, portal.css
js/app.js             sesión, empresa y sucursal, menú, rutas
js/modulos.js         registro de módulos, permisos, colecciones y formularios (de acá salen las reglas)
js/config.js          valores por defecto de todos los parámetros
js/nucleo/            base de datos auditada, formularios con ayuda, permisos, numeración, QR, WhatsApp, SIFEN, impresión
js/modulos/<módulo>/  index.js (pantalla) · formulario.js (campos con ayuda) · servicio.js (reglas de negocio) · otros
js/portal/            catálogo público
herramientas/         generar-reglas.mjs, pruebas-reglas.mjs, pruebas-facturacion.mjs, puente/
ARQUITECTURA.md · CONVENCIONES.md · MODELO.md   documentación técnica para programar
```

## Puesta en marcha

1. **Firebase** (proyecto `vertice-alquiler`): Authentication con Google habilitado y el dominio `vertice-py.github.io` autorizado; Firestore en modo producción.
2. Copiá la configuración web de cada proyecto (producción y sandbox) en `js/nucleo/entorno.js`.
3. Reglas de seguridad:
   ```
   node herramientas/generar-reglas.mjs
   ```
   genera `firestore.rules` desde `js/modulos.js`. En el repositorio el administrador inicial figura como `tu_correo@gmail.com`: antes de publicar las reglas en la consola de Firebase reemplazalo por el correo real (no lo subas al repositorio público).
4. Publicá en GitHub Pages: **Settings → Pages → Source: GitHub Actions** (flujo `.github/workflows/pages.yml`). Creá la rama `sandbox` desde `main` para el ambiente de pruebas.
5. Ingresá con el correo administrador, creá la empresa y completá **Configuración**: sucursales, numeración y timbrado, tarifas, políticas, textos del contrato y del pagaré, y usuarios.

### Pruebas

```
node herramientas/pruebas-facturacion.mjs     # IVA, seña/saldo, notas de crédito, CDC, ventas, tablero y reportes (15)
node herramientas/pruebas-modulos-c.mjs       # entregas, atrasos, daños, PIN, taller, garantías y cierre de caja (35)
node herramientas/pruebas-reservas.mjs        # buffers, superposición, exclusividad por evento, totales, reemplazos (29)
node herramientas/pruebas-catalogo.mjs        # estados de prenda, ROI, temporadas, stock y kits
node herramientas/pruebas-reglas.mjs          # reglas de Firestore en el emulador (81 casos; ver el encabezado del archivo)
```

En modo local, `localStorage["va:traza"]` guarda qué colecciones escribió cada módulo durante la prueba: sirve para comparar con el campo `afecta` de `js/modulos.js`. Con `sessionStorage["va:sinImprimir"]` las impresiones se guardan en `window.__impresiones` en vez de abrir el diálogo (pruebas automáticas).
```

### Proyecto Firebase

`js/nucleo/entorno.js` y `.firebaserc` apuntan a los proyectos `vertice-alquiler` (producción) y `vertice-alquiler-sb` (sandbox) (la configuración web no es secreta: la seguridad está en las reglas). Las reglas con el correo real del administrador se generan con `node herramientas/generar-reglas.mjs <correo>` (crea `reglas-consola.rules`, ignorado por git) y se pegan en la consola de Firebase.

## Facturación electrónica (SIFEN)

Emitir documentos electrónicos exige el certificado digital de la empresa (archivo .p12 y conexión con certificado de cliente), que no puede estar en un navegador. Por eso se usa el **puente SIFEN** (`herramientas/puente`), un pequeño servidor Node que corre en una PC de la tienda, guarda el certificado y firma y envía los documentos. Ver `herramientas/puente/LEEME.md`.

- Configuración → SIFEN: modo "puente", dirección del puente (por defecto `http://localhost:8787`), ambiente de pruebas o producción, actividad económica y datos del establecimiento.
- Al emitir, el sistema guarda **antes de enviar** el CDC calculado y el documento exacto, con estado "enviando". Si el navegador se cierra o se corta la conexión, el botón **Consultar SIFEN** pregunta por ese CDC y deja la factura aprobada o pendiente para reenviar el mismo documento. Así nunca queda una factura aprobada en SIFEN que el sistema no conozca.
- Sin puente, se factura con timbrado preimpreso o de autoimpresor (numeración y vigencia en Configuración → Numeración).

## Seguridad

- Lo que se publica para el catálogo web (`publico/{e}/catalogo`, `fotos`, `seguimiento`) no lleva correos del personal ni datos de clientas: sólo el id del registro de auditoría, que guarda quién y cuándo.

- **Acceso**: sólo entran correos dados de alta en `empresas/{e}/usuarios/{correo}` con un rol activo. Cada rol tiene permisos por acción (ver, cargar, modificar, anular, autorizar, exportar) y módulo, que las **reglas de Firestore** verifican en el servidor: ocultar un botón no es la única barrera.
- **Auditoría inborrable**: cada escritura va en un mismo lote con su registro en `auditoria` (quién, cuándo con hora del servidor, qué documento, antes y después). Las reglas exigen ese registro y no permiten modificarlo ni borrarlo. Los datos de negocio no se borran: se anulan con motivo.
  - Límite conocido: el contenido "antes/después" lo arma el navegador; las reglas garantizan quién, cuándo y qué documento.
- **Datos personales**: cédulas, fotos de cédula, medidas y firmas sólo las ve quien tiene permiso sobre Clientas. Las fotos de cédula van a una colección privada.
- **Catálogo público**: lee sólo una copia sin datos de personas (`publico/{e}/catalogo`) y sólo puede **crear** pedidos con campos y largos fijos (`publico/{e}/solicitudes`), sin leerlos.
- **Navegador**: política de seguridad de contenido (CSP) estricta, sin scripts externos salvo Firebase, y todo texto de la base se escapa antes de mostrarse.
- La clave del puente SIFEN se guarda aparte (`empresas/{e}/secretos/sifen`) y sólo la leen los roles que facturan.

## Plataforma (sólo administración)

Menú **Sistema → Plataforma** (`js/modulos/plataforma/`, una pestaña por archivo):

- **Ambiente** (`ambiente.js`): producción = raíz del sitio (`https://vertice-py.github.io/alquiler/`, rama `main`); sandbox = `…/alquiler/sandbox/` (rama `sandbox`), con su propio proyecto Firebase (`vertice-alquiler-sb`). Producción se publica desde la rama `main` y el sandbox desde la rama `sandbox` (en `…/sandbox/`), con el flujo `.github/workflows/pages.yml` (GitHub → **Settings → Pages → Source: GitHub Actions**). La carpeta `herramientas/`, la documentación y los archivos de configuración del repositorio no se publican. El ambiente se detecta por la ruta (`js/nucleo/entorno.js`); el sandbox muestra una franja ámbar y `[SB]` en la pestaña.
  - *Promover código*: el flujo de GitHub Actions `.github/workflows/promover.yml` (Run workflow escribiendo `PROMOVER`, con la sesión de GitHub del admin) comprueba la sintaxis de la rama `sandbox`, la une en `main` y vuelve a publicar. El sistema no guarda tokens de GitHub. Los cambios nuevos se suben siempre a la rama `sandbox`.
  - *Refrescar el sandbox con datos de producción* (sólo desde el sandbox y sólo el administrador general): segunda sesión de Firebase contra producción, copia por lotes de 400 con auditoría, **anonimización** opcional (nombres, CI, teléfonos, direcciones; sin fotos de cédulas ni firmas), estimación de lecturas/escrituras contra el límite diario del plan Spark (50.000/20.000) y reanudación.
  - *Pasar configuración del sandbox a producción*: sólo secciones de configuración (roles, campos obligatorios, tarifas, políticas, textos, plantillas, imágenes, sesión, Maps, IA…), nunca SIFEN, contadores ni datos; muestra diferencias y escribe auditado en producción.
- **Copias de seguridad** (`copias.js`): exportar ahora (JSON con SHA-256), enlace a la copia nocturna cifrada del repositorio privado `vertice-py/respaldos`, y **restaurar sólo en el sandbox**.
- **App Check (Gemini):** Firebase exige App Check para usar Firebase AI Logic. Cada ambiente trae su clave de sitio de reCAPTCHA Enterprise (pública) en `js/nucleo/entorno.js` y App Check se inicia antes de la primera consulta a Gemini. Firestore y Authentication no lo exigen, así que si reCAPTCHA falla el sistema sigue funcionando y sólo la IA muestra un aviso. En `localhost` se usa el modo depuración: la primera vez el navegador muestra en la consola un *App Check debug token* que hay que registrar en Firebase → App Check → Apps → Administrar tokens de depuración.
- **Integraciones** (`integraciones.js`, `ia.js`, `eventos.js`):
  - *Gemini* con **Firebase AI Logic** (SDK web 12, backend Gemini Developer API): sin clave en el navegador. Asistente lateral (✦) y «Describir desde la foto» en los modelos. Paso único en la consola: *AI Logic → Comenzar → Gemini Developer API*.
  - *Google Maps*: clave de navegador cargada por el admin (restringirla a `https://vertice-py.github.io/*` y a Maps JavaScript API + Geocoding API). Campo de formulario `ubicacion` (dirección + lat/lng) en clientas, sucursales y delivery; «Ruta del día» en Entregas con enlace de recorrido; «Cómo llegar» en el catálogo web. Sin clave, todo funciona con enlaces a Google Maps.
  - *Webhooks por evento* (`reserva.confirmada`, `entrega.salida`, `entrega.devolucion`, `factura.emitida`, `cobro.registrado`): por el **puente** (`herramientas/puente`, `POST /proxy` con lista blanca de hosts y secretos sólo en su `config.json`) o directo (sólo dominios permitidos por la CSP). Cada ejecución queda en `integracionesLog` (sólo se crea, auditada).
  - *Enviar a Vértice ERP / Contable*: paquete `vertice-paquete` con las facturas y notas de crédito del período.
- **Imágenes** (`imagenes.js`, núcleo `js/nucleo/imagen.js`): WebP, lado mayor configurable (1600 px), imagen grande ≤ 600 KB en su documento, miniatura de 320 px en el índice `imagenesIndice` y en el documento del modelo publicado (los listados nunca bajan la grande), marca de agua opcional (texto o logo, posición o mosaico, opacidad, tamaño) con vista previa; nunca en cédulas, firmas ni evidencias; galería con peso total y «Reprocesar».
- **Sesión** (`sesion.js`, núcleo `js/nucleo/sesion.js`): cierre automático por inactividad (30 min por defecto, aviso 1 min antes con «Seguir conectado») y por duración máxima (12 h); cierra Firebase, limpia lo que hay en memoria y se sincroniza entre pestañas.

## Limitaciones de la versión actual

- No hay pagos en línea en el catálogo público: la clienta pide cita o pre-reserva y la tienda confirma.
- WhatsApp se usa con enlaces `wa.me` (la persona revisa y envía el mensaje); no hay envío automático ni recordatorios programados.
- Los porcentajes, tasas y textos legales por defecto son de referencia: revisalos con tu contador y tu abogado.
- Sin Cloud Functions, los reportes se calculan en el navegador leyendo las colecciones; con muchos años de datos conviene filtrar por período.
- En modo local los datos no se comparten entre computadoras.
