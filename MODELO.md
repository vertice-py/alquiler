# Modelo de datos compartido (contrato entre módulos)

Todo bajo `empresas/{e}/` salvo `publico/{e}/…`. Campos de sello (`_aud`, `_por`, `_en`, `_creadoPor`, `_creadoEn`) los pone el núcleo. Montos en Gs enteros. Fechas `YYYY-MM-DD`; fecha-hora ISO.
Quien es dueño de la colección escribe su forma; los demás módulos sólo escriben lo que dice "afecta" en `js/modulos.js`.

## catalogo
- `modelos/{id}`: `{ codigo, nombre, tipo: "fiesta"|"novia"|"quince"|"traje"|"accesorio_prenda", disenador, evento: [..], colores: [..], descripcion, fotos: [imagenId], precios: { base, temporadaAlta, opcionCompra, venta }, valorReposicion, esConjunto: bool, componentes: [{ rol: "saco"|"pantalon"|"chaleco"|"camisa"|"corbata", obligatorio }], publicar: bool, activo }`
- `unidades/{id}`: `{ codigo (QR, único, ej. V-000123), modeloId, modeloNombre, tipo, rolComponente (trajes), talle, medidas: {busto,cintura,cadera,largo,...}, color, sucursalId, costo, fechaAlta, usos, limiteUsos, ingresosAcum, costosAcum (taller/lavandería), estado (máquina de estados de config), ubicacion, notas, fotos }`
- `historialUnidad/{id}`: `{ unidadId, de, a, motivo, ref: {tipo, id}, fecha }`

## productos
- `productos/{id}`: `{ codigo, nombre, categoria, alquilable: bool, vendible: bool, precioAlquiler, precioVenta, costo, stock: { [sucursalId]: n }, valorReposicion, activo }`
- `kits/{id}`: `{ nombre, items: [{ productoId, cantidad }], precioAlquiler }`
- `movimientosStock/{id}`: `{ productoId, sucursalId, cantidad (+/-), motivo: "compra"|"ajuste"|"salidaAlquiler"|"devolucion"|"venta"|"perdida", ref }`

## reservas (contrato)
- `reservas/{id}`: `{ numero (R-…), clienteId, clienteNombre, clienteCi, telefono, tipo: "alquiler"|"confeccion"|"opcionCompra", evento: { nombre, institucion, fecha, lugar }, sucursalId,
  lineas: [{ tipo: "unidad"|"producto"|"kit", unidadId?, modeloId?, codigo, descripcion, talle, color, productoId?, cantidad, precio, ajustes: [{ descripcion, reversible: bool, aprobadoPor? }] }],
  fechas: { prueba?, retiro, evento, devolucion }, pruebas: [{ fecha, tipo: "diseño"|"primera"|"ajuste"|"final", hecha: bool }],
  totales: { alquiler, extras, descuento, total, sena, garantia }, pagado, saldo,
  entrega: { modo: "tienda"|"delivery", direccion?, pin? },
  estado: "presupuesto"|"confirmada"|"en_ajuste"|"lista"|"retirada"|"devuelta"|"cerrada"|"cancelada",
  codigoSeguimiento (10 car.), observaciones }`
- `bloqueos/{id}`: uno por unidad reservada: `{ unidadId, modeloId, reservaId, desde, hasta (con buffer), eventoClave (normalizado nombre+fecha), color, activo }` — base del chequeo de disponibilidad y de exclusividad.
- El módulo reservas mantiene `publico/{e}/catalogo/{modeloId}` = `{ nombre, tipo, colores, talles: [..], fotos: [publico/fotos ids], precioDesde, bloqueos: [{ desde, hasta, talle }] }` (sin datos de personas) y `publico/{e}/seguimiento/{codigo}` = `{ estado, fechas, ci4 (últimos 4 de CI) }`.

## agenda
- `citas/{id}`: `{ fecha, hora, duracionMin, tipo: "medicion"|"prueba"|"retiro"|"devolucion"|"otro", clienteId, clienteNombre, telefono, reservaId?, probador, sucursalId, estado: "pendiente"|"confirmada"|"hecha"|"ausente"|"cancelada", origen: "tienda"|"web" }`

## solicitudes (portal)
- `publico/{e}/solicitudes/{id}`: `{ tipo: "cita"|"prereserva", nombre, telefono, ci, fechaEvento, modeloId?, talle?, mensaje, estado: "nueva", creadoEn }` (create público validado). La tienda la pasa a `estado: "atendida"|"rechazada"` y crea cita/reserva.

## entregas
- `entregas/{id}`: `{ reservaId, tipo: "salida"|"devolucion", fecha, modo: "tienda"|"delivery", chofer?: { nombre, chapa, foto }, pinVerificado: bool, items: [{ unidadId|productoId, codigo, escaneado: bool, estado: "ok"|"faltante"|"dañado", danos: [{ tipoDanoId, descripcion, monto }] , fotos }], firma (imagenId), atrasoDias, multaAtraso, totalDanos, observaciones }`
- Efectos: unidades.estado (lista_retiro→alquilada→en_inspeccion), reservas.estado, movimientosStock de accesorios, crea ordenesTaller (lavado/descostura/reparación), clientes historial/score vía `opActualizarHistorial`.

## taller
- `ordenesTaller/{id}`: `{ numero (OT-…), unidadId, codigo, tipo: "ajuste"|"descostura"|"reparacion"|"lavanderia"|"tintoreria_externa", reservaId?, descripcion, proveedor?, fechaLimite (próxima reserva − buffer), costo, estado: "pendiente"|"en_proceso"|"terminada"|"cancelada", asignadoA }` — al terminar: unidad a disponible/lista_retiro y suma costosAcum.

## caja
- `cajas/{id}`: apertura/cierre por sucursal y día: `{ sucursalId, fecha, abiertaPor, saldoInicial, estado: "abierta"|"cerrada", totales por medio, diferencia }`
- `cobros/{id}`: `{ numero, reservaId?, ventaId?, clienteId, concepto: "sena"|"saldo"|"extra"|"multa"|"dano"|"venta", monto, medio: "efectivo"|"transferencia"|"tarjeta"|"qr", referencia, cajaId, facturaId?, estado: "emitido"|"anulado" }` → actualiza reservas.pagado/saldo.
- `garantias/{id}`: `{ numero (G-…), reservaId, clienteId, monto, medio, estado: "retenida"|"devuelta"|"aplicada"|"parcial", aplicaciones: [{ monto, motivo, entregaId }], devueltoMonto }` — recibo NO fiscal, pasivo.
- `movimientosCaja/{id}`: `{ cajaId, tipo: "ingreso"|"egreso", concepto, monto, medio, ref }`

## facturacion
- `facturas/{id}`: `{ numero (001-001-0000001), timbrado, fecha, clienteId, ruc/ci, razonSocial, condicion: "contado"|"credito", lineas: [{ descripcion, cantidad, precio, iva: 10|5|0 }], totales: { gravada10, iva10, exenta, total }, origen: { tipo: "reserva"|"venta"|"cobro", id }, sifen: { estado: "no_aplica"|"pendiente"|"aprobado"|"rechazado", cdc, xml?, mensaje }, estado: "emitida"|"anulada" }`
- `notasCredito/{id}`: idem con `facturaId`, motivo.

## ventas
- `ventas/{id}`: `{ numero, clienteId, lineas: [{ tipo: "unidad"|"producto", id, descripcion, cantidad, precio }], total, estado, facturaId }` → unidad a `vendida`, stock −.
