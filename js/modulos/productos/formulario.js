// Formularios de accesorios y productos por cantidad, movimientos de stock y kits (combos).

import { definirFormulario } from "../../nucleo/formulario.js";
import { MOTIVOS_STOCK, MOTIVOS_MANUALES } from "./servicio.js";

export const CATEGORIAS_PRODUCTO = [
  { value: "cartera", label: "Cartera / sobre" },
  { value: "bijou", label: "Aros, collares, pulseras" },
  { value: "tocado", label: "Tocados, coronas, peinetas" },
  { value: "velo", label: "Velo" },
  { value: "enagua", label: "Enagua / miriñaque" },
  { value: "chal", label: "Chal / estola / bolero" },
  { value: "calzado", label: "Calzado" },
  { value: "corbata", label: "Corbata / moño" },
  { value: "gemelos", label: "Gemelos / tirador / faja" },
  { value: "insumo", label: "Insumo (fundas, perchas)" },
  { value: "otro", label: "Otro" },
];

const sucursales = (ctx) => (ctx.sucursales || []).map((s) => ({ value: s.id, label: s.nombre }));

export const FORM_PRODUCTO = definirFormulario({
  id: "producto",
  titulo: "Accesorio / producto",
  modulo: "productos",
  campos: [
    { tipo: "titulo", etiqueta: "Qué es" },
    { id: "codigo", etiqueta: "Código", tipo: "texto", maxlength: 20, mayusculas: true, obligatorioDefecto: true, ayuda: "Código interno o de barras del artículo. Se puede escanear al entregar y al recibir.\n\nEjemplo: AROS-PERLA-01" },
    { id: "nombre", etiqueta: "Nombre", tipo: "texto", ancho: 2, maxlength: 80, obligatorioBase: true, ayuda: "Nombre claro para el personal y para la factura. Ej.: Aros de perla colgantes" },
    { id: "categoria", etiqueta: "Categoría", tipo: "seleccion", opciones: CATEGORIAS_PRODUCTO, obligatorioDefecto: true, ayuda: "Agrupa los artículos en listas y reportes." },
    { id: "color", etiqueta: "Color / terminación", tipo: "texto", maxlength: 40, ayuda: "Ej.: dorado, plateado, negro" },
    { id: "talle", etiqueta: "Talle / número", tipo: "texto", maxlength: 10, ayuda: "Sólo si corresponde (calzado, enaguas). Ej.: 37" },
    { tipo: "titulo", etiqueta: "Cómo se usa" },
    { id: "alquilable", etiqueta: "Se alquila", tipo: "casilla", textoCasilla: "Se alquila", defecto: true, ayuda: "Marcalo si se presta junto con las prendas (sale y vuelve). Se controla en la entrega y en la devolución." },
    { id: "vendible", etiqueta: "Se vende", tipo: "casilla", textoCasilla: "Se vende", ayuda: "Marcalo si también se vende (sale del stock para siempre)." },
    { id: "precioAlquiler", etiqueta: "Precio de alquiler", tipo: "dinero", min: 0, visible: (v) => v.alquilable === true, ayuda: "Precio por evento cuando se alquila suelto (IVA incluido). En combos puede tener otro precio (pestaña Kits)." },
    { id: "precioVenta", etiqueta: "Precio de venta", tipo: "dinero", min: 0, visible: (v) => v.vendible === true, ayuda: "Precio de venta al público, IVA incluido." },
    { id: "costo", etiqueta: "Costo unitario", tipo: "dinero", min: 0, ayuda: "Lo que costó cada unidad. Sirve para la rentabilidad." },
    { id: "valorReposicion", etiqueta: "Valor de reposición", tipo: "dinero", min: 0, obligatorioDefecto: true, visible: (v) => v.alquilable === true, ayuda: "Cuánto se cobra si la clienta lo pierde o lo rompe (tabla de daños: \"Pérdida de accesorio\")." },
    { id: "iva", etiqueta: "IVA", tipo: "seleccion", defecto: "10", opciones: [{ value: "10", label: "10 %" }, { value: "5", label: "5 %" }, { value: "0", label: "Exento" }], ayuda: "Tasa de IVA para facturar. Alquileres y accesorios: 10 %." },
    { tipo: "titulo", etiqueta: "Stock" },
    { id: "stockMinimo", etiqueta: "Stock mínimo por sucursal", tipo: "numero", min: 0, ayuda: "Si en una sucursal queda menos que esto, aparece el aviso \"bajo mínimo\" en la lista. Vacío = sin aviso." },
    { id: "stockInicial", etiqueta: "Stock inicial", tipo: "numero", min: 0, visible: (v) => !v.id, ayuda: "Sólo al dar de alta: cuántas unidades hay hoy en la sucursal elegida abajo. Queda registrado como movimiento \"Compra / ingreso\". Después el stock se mueve con la pestaña Movimientos." },
    { id: "sucursalInicial", etiqueta: "Sucursal del stock inicial", tipo: "seleccion", opciones: sucursales, visible: (v) => !v.id, ayuda: "Dónde están las unidades del stock inicial." },
    { id: "notas", etiqueta: "Notas", tipo: "area", ancho: "full", filas: 2, maxlength: 600, ayuda: "Cuidados, proveedor, detalles." },
    { id: "activo", etiqueta: "Activo", tipo: "casilla", textoCasilla: "Artículo activo", defecto: true, ayuda: "Desmarcalo si ya no se trabaja: deja de ofrecerse pero conserva su historial." },
  ],
});

export const FORM_MOVIMIENTO = definirFormulario({
  id: "movimientoStock",
  titulo: "Movimiento de stock",
  modulo: "productos",
  campos: [
    {
      id: "productoId", etiqueta: "Artículo", tipo: "busqueda", ancho: 2, obligatorioBase: true,
      busqueda: { ruta: (ctx) => `empresas/${ctx.empresa.id}/productos`, etiqueta: (p) => `${p.nombre}${p.codigo ? ` (${p.codigo})` : ""}`, detalle: (p) => p.categoria || "", filtro: (p) => !p.anulado && p.activo !== false },
      ayuda: "Escribí el nombre o el código del artículo y elegilo.",
    },
    { id: "motivo", etiqueta: "Motivo", tipo: "seleccion", obligatorioBase: true, opciones: MOTIVOS_STOCK.filter((m) => MOTIVOS_MANUALES.includes(m.value)), defecto: "compra", ayuda: "- Compra / ingreso: suma.\n- Ajuste: corrige el stock tras contar; poné la diferencia con signo (+2 o −1).\n- Pérdida o rotura: resta.\n- Traslado: pasa unidades de una sucursal a otra.\n\nLas salidas y devoluciones por alquiler y las ventas las registra el sistema solo." },
    { id: "sucursalId", etiqueta: "Sucursal", tipo: "seleccion", obligatorioBase: true, opciones: sucursales, ayuda: "Sucursal donde entra o sale la mercadería. En traslados: la sucursal de ORIGEN." },
    { id: "sucursalDestino", etiqueta: "Sucursal de destino", tipo: "seleccion", opciones: sucursales, visible: (v) => v.motivo === "traslado", obligatorioBase: true, ayuda: "A qué sucursal van las unidades.", validar: (d, v) => (d && d === v.sucursalId ? "El destino tiene que ser otra sucursal." : "") },
    { id: "cantidad", etiqueta: "Cantidad", tipo: "numero", obligatorioBase: true, paso: 1, ayuda: "Cuántas unidades. En ajustes podés poner negativo (ej. −2 si contaste dos menos de las que dice el sistema).", validar: (n, v) => (!Number(n) ? "La cantidad no puede ser cero." : v.motivo !== "ajuste" && Number(n) < 0 ? "Poné la cantidad en positivo: el motivo ya dice si suma o resta." : "") },
    { id: "nota", etiqueta: "Detalle", tipo: "texto", ancho: "full", maxlength: 300, obligatorioDefecto: true, ayuda: "Factura de compra, quién contó, qué se rompió… Queda en el historial y en la auditoría." },
  ],
});

export const FORM_KIT = definirFormulario({
  id: "kit",
  titulo: "Kit / combo de accesorios",
  modulo: "productos",
  campos: [
    { id: "nombre", etiqueta: "Nombre del kit", tipo: "texto", ancho: 2, maxlength: 80, obligatorioBase: true, ayuda: "Ej.: Combo novia clásico (velo + tocado + enagua)" },
    { id: "precioAlquiler", etiqueta: "Precio del combo", tipo: "dinero", min: 0, obligatorioDefecto: true, ayuda: "Precio de alquiler del combo completo, IVA incluido. Al lado ves cuánto saldrían los artículos sueltos." },
    { id: "descripcion", etiqueta: "Descripción", tipo: "texto", ancho: "full", maxlength: 200, ayuda: "Para qué look o tipo de evento sirve." },
    { id: "activo", etiqueta: "Activo", tipo: "casilla", textoCasilla: "Kit activo", defecto: true, ayuda: "Desmarcalo para dejar de ofrecerlo." },
  ],
});
