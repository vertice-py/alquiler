# Vértice Alquiler — arquitectura (documento de trabajo)

Sistema web de alquiler y venta de vestidos de fiesta, novias, quinceañeras y trajes de caballero, para Paraguay.
Repositorio `vertice-py/alquiler`, publicado en `https://vertice-py.github.io/alquiler/`. Firebase propio (Auth Google + Firestore, plan Spark, sin Cloud Functions ni Storage).
Misma base técnica que `erp` (PROYECT02): JS en módulos ES sin compilación, Firebase 10.14.1 por CDN, modo local (localStorage `va:datos`) para probar sin Firebase.

## 1. Estructura de carpetas (regla del usuario: cada cosa en su sitio, cada formulario en su carpeta)

```
index.html                  aplicación interna (empleados)
portal.html                 catálogo público para clientas (sin login) + seguimiento de reserva
css/base.css                variables, tipografía, componentes (copiado/adaptado de erp)
css/app.css                 layout de la aplicación, tablero, kanban, calendario
css/portal.css              estilo del catálogo público
js/app.js                   shell: sesión, empresa/sucursal activa, menú, router, ctx
js/modulos.js               REGISTRO: módulos, rutas, acciones, colecciones, menú, roles por defecto
js/nucleo/                  piezas compartidas, sin lógica del rubro
  firebase-config.js  db.js  auth.js  ui.js  utils.js  imagen.js  imprimir.js
  auditoria.js              registro inborrable (ver §5)
  permisos.js               puede(ctx, "modulo.accion"), roles
  formulario.js             MOTOR DE FORMULARIOS: campos declarativos + ayuda (doble clic) + obligatorios por perfil
  ayuda.js                  globo de ayuda contextual y tecla F1
  numeracion.js             contadores transaccionales
  sifen.js                  armado del DE (FE/NCE), CDC, KuDE, envío por puente (copiado de contable/js/sifen.js)
  whatsapp.js               enlaces wa.me con plantillas
  qr.js                     generar/leer QR de unidades (sin dependencias externas pesadas)
js/modulos/<modulo>/        UNA CARPETA POR MÓDULO
  index.js                  vista principal (lista / tablero); export default { montar(cont, ctx) }
  formulario.js             definición de campos del formulario (con textos de ayuda) + alta/edición
  servicio.js               reglas de negocio puras (sin DOM): validaciones, cálculos, transiciones
  [otros].js                pantallas secundarias del módulo (detalle, imprimir, etc.)
js/portal/                  catalogo.js, solicitud.js, seguimiento.js
herramientas/generar-reglas.mjs   genera firestore.rules desde js/modulos.js
herramientas/sifen-puente/        copia del puente de contable (origen vertice-py.github.io)
firestore.rules  firebase.json  .firebaserc  README.md  MANUAL.md (manual de usuario)
```

## 2. Módulos (id → carpeta)
| id | qué hace | colecciones (bajo empresas/{e}/) |
|---|---|---|
| inicio | tablero del día: retiros, devoluciones, pruebas, atrasos, alertas de conflicto, KPI | — |
| catalogo | **modelos** (diseñador, tipo, evento, colores, talle nominal, fotos, precios por temporada) y **unidades físicas** (QR, talle real, medidas, costo, usos, límite de usos, ROI, estado). Trajes: modelo tipo "conjunto" con componentes (saco, pantalón, chaleco, camisa, corbata), cada componente es unidad con QR | modelos, unidades, historialUnidad |
| productos | accesorios y artículos por cantidad (carteras, aros, enaguas, corbatas), stock por sucursal, kits/combos | productos, movimientosStock, kits |
| clientes | CI/RUC, WhatsApp, foto CI ambos lados (obligatoria antes de confirmar), fichas de medidas con fecha, score, lista negra, historial | clientes, medidas |
| reservas | contrato: clienta, evento (nombre, institución, fecha, lugar), líneas (unidad/componentes/productos/kit), fechas de prueba/retiro/evento/devolución, tipo (fiesta, novia/15 "confección" con plan de pruebas, venta, alquiler con opción a compra), bloqueos con buffer, chequeo de disponibilidad y de **exclusividad por evento**, ajustes (reversible/no reversible con aprobación), estados | reservas, bloqueos |
| agenda | citas de prueba/medición/retiro/devolución, capacidad por probador, recordatorios wa.me | citas |
| entregas | check-out y check-in escaneando QR, checklist por pieza y accesorio, fotos, firma en pantalla (respaldo), delivery con PIN de 6 dígitos y datos del chofer, registro de daños → cascada de conflictos (reservas futuras afectadas + reemplazos sugeridos) | entregas |
| taller | órdenes de trabajo (ajuste, descostura al volver, reparación, tintorería interna/externa), fecha límite = próxima reserva − buffer, kanban por urgencia, costos | ordenesTaller |
| caja | cobros (seña, saldo, extras, multas, daños), garantías (pasivo, recibo no fiscal, devolución o aplicación), egresos, apertura/cierre de caja por sucursal, medios (efectivo, transferencia, tarjeta, QR) | cobros, garantias, cajas, movimientosCaja |
| facturacion | facturas (alquiler IVA 10%, venta), notas de crédito, timbrado y numeración, envío SIFEN por puente, KuDE | facturas, notasCredito |
| ventas | venta directa de prendas (nuevas u outlet) y productos | ventas |
| solicitudes | pre-reservas y pedidos de cita llegados del portal; confirmar → crea reserva/cita, rechazar con motivo | (raíz) solicitudes |
| reportes | ocupación, ocupación de fin de semana, ROI por unidad/modelo/talle, rotación, costo de mantenimiento por ciclo, índice de retención de garantías, atrasos, cuentas por cobrar, ingresos por tipo/temporada, ranking de modelos, garantías vigentes | — |
| configuracion | general, sucursales, **permisos (roles × acciones)**, **campos obligatorios (perfiles por formulario)**, numeraciones y timbrados, tarifas y temporadas, buffers por tipo de prenda, penalidades (atraso por día, tabla de daños), políticas (seña %, cambio de fecha, cancelación), textos de contrato y pagaré, plantillas WhatsApp, estados y transiciones, SIFEN | config/* |
| usuarios | usuarios de la empresa con rol y sucursal | usuarios |
| auditoria | consulta del registro (filtros por usuario, fecha, módulo, documento) — sólo lectura | auditoria |

## 3. Estados de una unidad (tabla configurable de transiciones; cada cambio va a historialUnidad)
disponible → reservada → en_ajuste → lista_retiro → alquilada → en_inspeccion → (en_lavanderia | en_reparacion) → disponible.
Además: outlet, vendida, baja, perdida. Una unidad sólo puede salir si está lista_retiro. Un cambio no permitido se rechaza en servicio.js.

## 4. Formularios: ayuda y obligatorios
- Cada formulario declara sus campos en `formulario.js`: `{ id, etiqueta, tipo, ayuda, obligatorioBase, opciones, ... }`. `ayuda` es el texto del manual para ese campo (qué cargar, ejemplo, para qué sirve).
- Doble clic sobre el campo o su etiqueta (o F1 con el foco) abre el globo de ayuda. Un icono "?" discreto junto a la etiqueta indica que hay ayuda.
- `config/camposObligatorios` = `{ "<formularioId>": { "<campoId>": true|false } }` (por empresa). El admin lo edita en Configuración → Campos obligatorios, que lista todos los formularios registrados con sus campos (registro en `js/modulos.js` → `FORMULARIOS`). `obligatorioBase:true` = obligatorio siempre (no se puede desmarcar: claves e integridad).
- El motor valida antes de guardar y marca los campos faltantes.

## 5. Auditoría inborrable
- Toda escritura de negocio usa `db.escribirVarios` en un **batch** que incluye `auditoria/{idAud}` con `{ usuario: email, fecha: serverTimestamp, modulo, accion, ruta, docId, resumen, antes, despues }`.
- Cada documento de negocio lleva `_aud: idAud` y `_por: email`, `_en: serverTimestamp`.
- Reglas: en colecciones de negocio `create/update` exigen `existsAfter(auditoria/idAud)` y que `getAfter(...).data.usuario == request.auth.token.email` y `ruta/docId` coincidan; `auditoria` sólo `create` (usuario = auth.email, fecha == request.time); `update, delete: if false`. No hay borrado físico de negocio: se anula (estado) con motivo.
- Limitación documentada: el contenido antes/después lo arma el cliente; quién, cuándo y qué documento están garantizados por las reglas.

## 6. Seguridad
- Acceso: `empresas/{e}/usuarios/{email}` con `rol` y `activo`; permisos en `empresas/{e}/config/roles`. Las reglas leen ambos (sin custom claims).
- Datos de clientas (CI, fotos CI, medidas): sólo roles con `clientes.ver`. Fotos CI se guardan comprimidas en `empresas/{e}/imagenesPrivadas` (no en Storage).
- Portal público: lee sólo `publico/{e}/catalogo/{modeloId}` = `{ nombre, tipo, colores, talles, fotos, precioDesde, bloqueos:[{desde,hasta,talle,unidad?}] }` **sin datos de personas** (lo mantiene la app al reservar/liberar). Escribe sólo `publico/{e}/solicitudes/{id}` con `create` validado (campos y tamaños fijos, estado "nueva"), sin lectura pública. Seguimiento de reserva: código de 10 caracteres + últimos 4 de CI → documento `publico/{e}/seguimiento/{codigo}` con sólo estado y fechas.
- CSP por `<meta>` (scripts sólo self + gstatic), escape de HTML en todo lo que muestra datos, sin `innerHTML` con datos crudos.

## 7. Fiscal / caja (Paraguay)
- Alquiler: servicio gravado IVA 10%. Venta: IVA 10%.
- Garantía: **no se factura**; recibo interno; pasivo; se devuelve o se aplica a daños (al aplicarla se factura el cargo por daño).
- Seña: configurable `facturarSena: "alCobrar" (defecto) | "alRetiro"`. Con "alCobrar": FE por la seña y FE por el saldo al retiro. Si se cancela y se devuelve: NCE de la FE de la seña. Si se retiene como penalidad: queda la FE original.
- Pagaré a la vista por valor de reposición + contrato de locación, imprimibles para firma física (textos editables en configuración).
- SIFEN: FE (iTiDE 1) y NCE (iTiDE 5) vía puente local (copiar `herramientas/sifen-puente` de contable). Sin puente: factura preimpresa/autoimpresor con timbrado.

## 8. Convenciones
- Español en nombres y textos. Montos en guaraníes enteros (utils.redondear). Fechas ISO `YYYY-MM-DD`.
- `servicio.js` exporta funciones puras testeables con node.
- Cada módulo exporta `default { montar(contenedor, ctx) }`; ctx = { db, empresa, sucursal, usuario, rol, puede, params, config, navegar, auditar }.
