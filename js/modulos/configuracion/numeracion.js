import { NUMERACION_DEFECTO } from "../../config.js";
import { tablaEditable } from "../../nucleo/tablaEditable.js";
import { definirFormulario, renderFormulario } from "../../nucleo/formulario.js";
import { botonGuardar } from "./_editor.js";

const NOMBRES = { reserva: "Reservas / contratos", garantia: "Recibos de garantía", ordenTaller: "Órdenes de taller", recibo: "Recibos de cobro", venta: "Ventas", cita: "Citas", entrega: "Entregas", unidad: "Código de prendas (QR; el prefijo lo pone el tipo de prenda)" };

const campoFiscal = (pre, titulo) => [
  { tipo: "titulo", etiqueta: titulo },
  { id: `${pre}_timbrado`, etiqueta: "Timbrado", tipo: "texto", maxlength: 8, ayuda: "Número de timbrado (8 dígitos) que te otorgó la SET para este tipo de documento.", validar: (v) => (v && !/^\d{8}$/.test(v) ? "El timbrado tiene 8 dígitos." : "") },
  { id: `${pre}_vigenciaDesde`, etiqueta: "Vigente desde", tipo: "fecha", ayuda: "Inicio de vigencia del timbrado. Antes de esta fecha el sistema no deja emitir." },
  { id: `${pre}_vigenciaHasta`, etiqueta: "Vigente hasta", tipo: "fecha", ayuda: "Vencimiento del timbrado. Vencido, el sistema no deja emitir y avisa." },
  { id: `${pre}_establecimiento`, etiqueta: "Establecimiento", tipo: "texto", maxlength: 3, ayuda: "Primer bloque del número (001). Si tenés varias sucursales con distinto establecimiento, cargá cada una en su sucursal." },
  { id: `${pre}_punto`, etiqueta: "Punto de expedición", tipo: "texto", maxlength: 3, ayuda: "Segundo bloque del número (001)." },
  { id: `${pre}_proximo`, etiqueta: "Próximo número", tipo: "numero", min: 1, ayuda: "Desde qué número seguir. Si ya emitiste facturas en papel o en otro sistema, poné el siguiente al último emitido. El sistema nunca repite ni retrocede." },
];

export const FORM_NUMERACION_FISCAL = definirFormulario({
  id: "numeracionFiscal",
  titulo: "Timbrado",
  modulo: "configuracion",
  campos: [...campoFiscal("factura", "Facturas"), ...campoFiscal("notaCredito", "Notas de crédito")],
});

export default {
  id: "numeracion",
  titulo: "Numeración y timbrado",
  icono: "list",
  descripcion: "Prefijos y correlativos de cada documento, timbrado y vigencia de facturas y notas de crédito.",
  montar(cont, ctx, { soloVer }) {
    const n = ctx.params.numeracion;
    cont.innerHTML = `<div class="config-bloque"><h3>Documentos internos</h3><div data-series></div></div><div class="config-bloque"><h3>Documentos fiscales</h3><div data-fiscal></div></div>`;
    const series = Object.keys(NUMERACION_DEFECTO).filter((k) => !NUMERACION_DEFECTO[k].establecimiento);
    const tabla = tablaEditable(cont.querySelector("[data-series]"), {
      soloLectura: soloVer,
      permitirAgregar: false,
      permitirQuitar: false,
      columnas: [
        { id: "nombre", etiqueta: "Documento", soloLectura: true },
        { id: "prefijo", etiqueta: "Prefijo", ancho: "110px", ayuda: "Letras que van antes del número. Ej.: R- → R-000123" },
        { id: "digitos", etiqueta: "Dígitos", tipo: "numero", ancho: "90px", ayuda: "Cantidad de dígitos con ceros a la izquierda." },
        { id: "proximo", etiqueta: "Empezar desde", tipo: "numero", ancho: "130px", ayuda: "Número mínimo para el próximo documento (si migrás de otro sistema)." },
      ],
      filas: series.map((k) => ({ clave: k, nombre: NOMBRES[k] || k, ...n[k] })),
    });
    const valores = {};
    for (const pre of ["factura", "notaCredito"]) for (const k of ["timbrado", "vigenciaDesde", "vigenciaHasta", "establecimiento", "punto", "proximo"]) valores[`${pre}_${k}`] = n[pre]?.[k];
    const fiscal = renderFormulario(cont.querySelector("[data-fiscal]"), FORM_NUMERACION_FISCAL, ctx, valores, { soloLectura: soloVer });
    botonGuardar(cont, soloVer, async () => {
      const v = fiscal.leer();
      const nuevo = structuredClone(n);
      for (const f of tabla.filas()) nuevo[f.clave] = { prefijo: f.prefijo || "", digitos: Number(f.digitos) || 6, proximo: Number(f.proximo) || 1 };
      for (const pre of ["factura", "notaCredito"]) {
        nuevo[pre] = { ...nuevo[pre] };
        for (const k of ["timbrado", "vigenciaDesde", "vigenciaHasta", "establecimiento", "punto"]) nuevo[pre][k] = v[`${pre}_${k}`] || "";
        nuevo[pre].proximo = Number(v[`${pre}_proximo`]) || 1;
      }
      await ctx.guardarParametros("numeracion", nuevo);
    });
  },
};
