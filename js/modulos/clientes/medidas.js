// Fichas de medidas: empresas/{e}/medidas, una por toma (se conserva el historial: el cuerpo cambia).

import { MEDIDAS, rubroDe } from "../../config.js";
import { definirFormulario, abrirFormulario } from "../../nucleo/formulario.js";
import { renderTabla, boton, toast } from "../../nucleo/ui.js";
import { esc, fmtFecha, hoyISO } from "../../nucleo/utils.js";
import { talleSugerido } from "./servicio.js";

export const FORM_MEDIDAS = definirFormulario({
  id: "medidas",
  titulo: "Ficha de medidas",
  modulo: "clientes",
  campos: [
    { id: "fecha", etiqueta: "Fecha de la toma", tipo: "fecha", obligatorioBase: true, ayuda: "Día en que se tomaron las medidas. Si pasan varios meses hasta el evento conviene volver a medir." },
    { id: "talleSugerido", etiqueta: "Talle sugerido", tipo: "texto", maxlength: 8, ayuda: "Se calcula solo con busto, cintura y cadera (orientativo). Podés corregirlo." },
    { id: "tomadaPor", etiqueta: "Tomadas por", tipo: "texto", maxlength: 60, ayuda: "Quién midió (modista o asesora)." },
    { id: "cuerpo", etiqueta: "Tipo de medidas", tipo: "seleccion", obligatorioBase: true, vacio: false, opciones: [{ value: "dama", label: "Dama (vestido)" }, { value: "caballero", label: "Caballero (traje)" }], ayuda: "Muestra sólo las medidas que hacen falta: de vestido (busto, talle, largo con taco…) o de traje (pecho, largo de saco y de pantalón, cuello…). Se propone según el rubro de la tienda (Configuración → Empresa y general)." },
    { tipo: "titulo", etiqueta: "Medidas en centímetros" },
    ...MEDIDAS.map((m) => ({ id: m.id, etiqueta: m.etiqueta, tipo: "numero", min: 0, max: 250, paso: 0.5, visible: (v) => m.grupos.includes(v.cuerpo || "dama"), obligatorioDefecto: (m.grupos.includes("dama") && ["busto", "cintura", "cadera"].includes(m.id)) || ["pecho"].includes(m.id), ayuda: `${m.etiqueta} en cm (se aceptan medios: 88.5). Medir con cinta, sin ajustar de más, con la ropa interior que usará en el evento.${m.id === "largoTaco" ? "\n\nLargo total desde el hombro (o la cintura, según el modelo) hasta el piso CON el calzado del evento." : ""}` })),
    { id: "notas", etiqueta: "Notas para la modista", tipo: "area", ancho: "full", filas: 3, maxlength: 1000, ayuda: "Particularidades: hombro más bajo, prefiere escote cerrado, usará corsé, etc." },
  ],
});

/** Pinta la lista de medidas de una clienta con botón "Nueva toma". */
export async function panelMedidas(cont, ctx, cliente) {
  const ruta = `empresas/${ctx.empresa.id}/medidas`;
  const puede = ctx.puede("clientes.editar") || ctx.puede("clientes.crear");
  const cargar = async () => {
    const filas = (await ctx.db.listar(ruta, { donde: [["clienteId", "==", cliente.id]], fresco: true })).filter((m) => !m.anulado).sort((a, b) => String(b.fecha).localeCompare(String(a.fecha)));
    cont.innerHTML = `<div class="fila-botones">${puede ? boton("Nueva toma de medidas", { icono: "ruler", clase: "btn-secundario", accion: "nueva" }) : ""}</div><div data-t></div>`;
    renderTabla(cont.querySelector("[data-t]"), {
      buscar: false,
      vacio: "Todavía no hay medidas cargadas.",
      columnas: [
        { titulo: "Fecha", campo: "fecha", formato: (v) => esc(fmtFecha(v)) },
        { titulo: "Talle", campo: "talleSugerido" },
        { titulo: "Busto", campo: "busto", alinear: "der" },
        { titulo: "Cintura", campo: "cintura", alinear: "der" },
        { titulo: "Cadera", campo: "cadera", alinear: "der" },
        { titulo: "Largo c/taco", campo: "largoTaco", alinear: "der" },
        { titulo: "Notas", campo: "notas" },
      ],
      filas,
      alClick: (m) => abrir(m),
    });
    cont.querySelector('[data-accion="nueva"]')?.addEventListener("click", () => abrir(null, filas[0]));
  };
  const abrir = (m, base = null) => {
    abrirFormulario(ctx, FORM_MEDIDAS, {
      titulo: m ? `Medidas del ${fmtFecha(m.fecha)}` : "Nueva toma de medidas",
      valores: m ? { cuerpo: m.cuerpo || (m.pecho && !m.busto ? "caballero" : "dama"), ...m } : { ...(base ? Object.fromEntries([...MEDIDAS.map((x) => [x.id, base[x.id]]), ["cuerpo", base.cuerpo]]) : {}), cuerpo: base?.cuerpo || (rubroDe(ctx).value === "caballero" ? "caballero" : "dama"), fecha: hoyISO(), tomadaPor: ctx.usuario.nombre },
      soloLectura: !puede,
      alCambiar: (campo, vals, api) => { if (["busto", "cintura", "cadera", "pecho", "cuerpo"].includes(campo)) api.set("talleSugerido", talleSugerido(vals)); },
      alGuardar: async (d) => {
        await ctx.db.guardar(ruta, { ...d, clienteId: cliente.id }, m?.id || null, { modulo: "clientes", accion: m ? "corrección de medidas" : "toma de medidas", resumen: `${cliente.nombre || ""} ${cliente.apellido || ""}`.trim() });
        toast("Medidas guardadas.");
        await cargar();
      },
    });
  };
  await cargar();
}
