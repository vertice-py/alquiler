// Vista estándar "lista + formulario" (alta, modificación y anulación auditadas).
// La usan los módulos simples (clientes, sucursales, productos…). Las pantallas complejas arman su
// propia vista, pero con las mismas piezas: renderTabla + abrirFormulario + ctx.db.guardar/escribir.

import { renderTabla, encabezado, boton, cargando, estadoVacio, toast, insignia, pedirMotivo } from "./ui.js";
import { abrirFormulario } from "./formulario.js";
import { traducirError } from "./auth.js";

/**
 * cfg = {
 *   titulo, subtitulo, modulo, coleccion, formulario (def de definirFormulario), columnas (renderTabla),
 *   tituloRegistro ("clienta"), femenino? (true → "Nueva clienta", "esta clienta"), resumen: (doc) => "texto para auditoría",
 *   filtro?: (doc) => bool, ordenar?: (a, b) => n, valoresNuevo?: () => ({}),
 *   antesDeGuardar?: async (datos, fila, filas) => datos  (lanzar Error para impedir),
 *   despuesDeGuardar?: async (doc, fila) => void,
 *   alAbrir?: (fila, api) => void   (reemplaza el formulario de edición, p. ej. una ficha completa),
 *   accionesFila?: [{ icono, titulo, onClick(fila, api), visible?(fila) }],
 *   botones?: html extra en el encabezado con data-accion, alAccion?: (accion, api) => void,
 *   anulable? (true), anchoModal? ("lg"),
 *   permisos?: { crear, editar, anular } → permiso a exigir en vez de "<modulo>.<accion>"
 * }
 * Devuelve api { recargar, editar(fila?), filas() }
 */
export function vistaLista(cont, ctx, cfg) {
  const { titulo, subtitulo = "", modulo, coleccion, formulario, columnas, tituloRegistro = "registro", anulable = true, anchoModal = "lg", femenino = false } = cfg;
  const nuevo = femenino ? "Nueva" : "Nuevo";
  const este = femenino ? "esta" : "este";
  const ruta = () => `empresas/${ctx.empresa.id}/${coleccion}`;
  const puede = (a) => ctx.puede(cfg.permisos?.[a] || `${modulo}.${a}`);
  let verAnulados = false;
  cont.innerHTML = `${encabezado(titulo, subtitulo, `${cfg.botones || ""}${anulable ? `<label class="switch switch-chico no-imprimir"><input type="checkbox" data-anulados><span class="switch-pista"></span><span class="switch-texto">Ver anulados</span></label>` : ""}${puede("crear") ? boton(nuevo, { icono: "plus", clase: "btn-primario", accion: "nuevo" }) : ""}`)}<div class="card" data-tabla>${cargando()}</div>`;
  let tabla;
  let todas = [];

  const columnasFinales = anulable
    ? [...columnas, { titulo: "", campo: "anulado", ordenable: false, formato: (v) => (v ? insignia("Anulado", "error") : "") }]
    : columnas;

  const visibles = () => {
    let r = todas.filter((d) => (verAnulados ? true : !d.anulado));
    if (cfg.filtro) r = r.filter(cfg.filtro);
    if (cfg.ordenar) r.sort(cfg.ordenar);
    return r;
  };

  const api = {
    async recargar() {
      todas = await ctx.db.listar(ruta(), { fresco: true });
      if (!tabla) {
        tabla = renderTabla(cont.querySelector("[data-tabla]"), {
          columnas: columnasFinales,
          filas: visibles(),
          filaClase: (f) => (f.anulado ? "fila-anulada" : ""),
          acciones: [
            ...(cfg.accionesFila || []).map((a) => ({ ...a, onClick: (f) => a.onClick(f, api) })),
            ...(puede("editar") ? [{ icono: "edit", titulo: "Modificar", visible: (f) => !f.anulado, onClick: (f) => api.editar(f) }] : []),
            ...(anulable && puede("anular") ? [{ icono: "ban", titulo: "Anular", peligro: true, visible: (f) => !f.anulado, onClick: (f) => api.anular(f) }] : []),
          ],
          alClick: (f) => (cfg.alAbrir ? cfg.alAbrir(f, api) : puede("editar") && !f.anulado ? api.editar(f) : api.ver(f)),
        });
      } else tabla.setFilas(visibles());
    },
    filas: () => todas,
    ver(fila) {
      abrirFormulario(ctx, formulario, { titulo: `${tituloRegistro[0].toUpperCase()}${tituloRegistro.slice(1)}`, valores: fila, soloLectura: true });
    },
    editar(fila = null) {
      abrirFormulario(ctx, formulario, {
        titulo: fila ? `Modificar ${tituloRegistro}` : `${nuevo} ${tituloRegistro}`,
        valores: fila || (cfg.valoresNuevo ? cfg.valoresNuevo() : {}),
        ancho: anchoModal,
        alGuardar: async (datos) => {
          const final = cfg.antesDeGuardar ? await cfg.antesDeGuardar(datos, fila, todas) : datos;
          const id = await ctx.db.guardar(ruta(), final, fila?.id || null, {
            modulo,
            accion: fila ? `modificación de ${tituloRegistro}` : `alta de ${tituloRegistro}`,
            resumen: cfg.resumen ? cfg.resumen({ ...fila, ...final }) : "",
          });
          await cfg.despuesDeGuardar?.({ ...fila, ...final, id }, fila);
          toast("Guardado.");
          await api.recargar();
        },
      });
    },
    async anular(fila) {
      const motivo = await pedirMotivo(`¿Anular ${este} ${tituloRegistro}? Queda registrado quién lo anuló y por qué; no se borra.`, { titulo: "Anular", textoOk: "Anular", obligatorio: true });
      if (motivo === null) return;
      await ctx.db.anular(ruta(), fila.id, motivo, { modulo, resumen: cfg.resumen ? cfg.resumen(fila) : "" });
      toast("Anulado.");
      await api.recargar();
    },
  };

  cont.querySelector('[data-accion="nuevo"]')?.addEventListener("click", () => api.editar());
  cont.querySelector("[data-anulados]")?.addEventListener("change", (e) => { verAnulados = e.target.checked; tabla?.setFilas(visibles()); });
  cont.querySelectorAll(".vista-acciones [data-accion]").forEach((b) => {
    if (b.dataset.accion !== "nuevo") b.addEventListener("click", () => cfg.alAccion?.(b.dataset.accion, api));
  });
  api.recargar().catch((e) => {
    console.error(e);
    cont.querySelector("[data-tabla]").innerHTML = estadoVacio("No se pudo cargar", traducirError(e));
  });
  return api;
}
