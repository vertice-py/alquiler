// Pestaña Copias de seguridad: exportar ahora (JSON con SHA-256), estado de la copia nocturna automática
// (repositorio privado vertice-py/respaldos) y restaurar un respaldo — SÓLO en el sandbox.
import { icon, toast, confirmar, renderTabla } from "../../nucleo/ui.js";
import { esc, fmtNum } from "../../nucleo/utils.js";
import { esSandbox, permiteModoLocal, ENTORNO } from "../../nucleo/entorno.js";
import { coleccionesEmpresa, COLECCIONES_PUBLICAS, COLECCIONES_PESADAS, armarRespaldo, validarRespaldo, estimarCuota, LIMITES_SPARK } from "./servicio.js";
import { escribirDocs, rutaColeccion, reconstruirAccesos } from "./copiador.js";

const REPO_RESPALDOS = "https://github.com/vertice-py/respaldos";

function descargar(nombre, texto) {
  const url = URL.createObjectURL(new Blob([texto], { type: "application/json" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = nombre;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export default {
  id: "copias",
  titulo: "Copias de seguridad",
  icono: "shield",
  descripcion: "Copia automática todas las noches (cifrada, en un repositorio privado) y copia manual cuando quieras. Restaurar se hace sólo en el sandbox.",
  async montar(cont, ctx) {
    const puedeRestaurar = esSandbox || permiteModoLocal();
    cont.innerHTML = `
      <div class="tarjetas-plataforma">
        <section class="card">
          <h3>${icon("clock")} Copia nocturna automática</h3>
          <p>Todas las noches un proceso de GitHub lee la base con una cuenta de <strong>sólo lectura</strong>, cifra el archivo y lo guarda en el repositorio privado <code>vertice-py/respaldos</code> (se conservan los últimos 30 días). La clave para descifrarlo la tiene sólo la administración.</p>
          <a class="btn btn-secundario" href="${esc(REPO_RESPALDOS)}/actions" target="_blank" rel="noopener">${icon("link")}<span>Ver las últimas copias en GitHub</span></a>
        </section>
        <section class="card">
          <h3>${icon("download")} Exportar ahora</h3>
          <p>Descarga un archivo con todos los datos de <strong>${esc(ctx.empresa.nombre)}</strong> (${esc(ENTORNO === "sandbox" ? "sandbox" : "producción")}), con una huella SHA-256 para comprobar que nadie lo modificó. Guardalo en un lugar seguro: tiene datos personales.</p>
          <label class="switch"><input type="checkbox" data-img><span class="switch-pista"></span><span class="switch-texto">Incluir imágenes (el archivo pesa mucho más)</span></label>
          <p><button class="btn btn-primario" data-exportar>${icon("download")}<span>Exportar</span></button> <span class="ayuda" data-est-exp></span></p>
        </section>
        <section class="card">
          <h3>${icon("upload")} Restaurar un respaldo</h3>
          ${puedeRestaurar ? `<p>Carga un respaldo en <strong>esta empresa del sandbox</strong> (reemplaza los documentos con el mismo id). Sirve para revisar cómo estaban los datos un día determinado. Para producción, se restaura en el sandbox y se recupera lo necesario a mano.</p>
            <label class="btn btn-secundario">${icon("upload")}<span>Elegir archivo de respaldo (.json)</span><input type="file" accept="application/json,.json" hidden data-archivo></label>
            <div data-rest></div>` : `<p>Por seguridad, restaurar se hace sólo en el <strong>sandbox</strong>: nunca se pisa producción con un archivo.</p>`}
        </section>
      </div>`;

    cont.querySelector("[data-exportar]").addEventListener("click", async (ev) => {
      const b = ev.currentTarget;
      b.disabled = true;
      const est = cont.querySelector("[data-est-exp]");
      try {
        const e = ctx.empresa.id;
        const conImg = cont.querySelector("[data-img]").checked;
        const colecciones = {};
        for (const c of [...coleccionesEmpresa(), "contadores"]) {
          if (!conImg && COLECCIONES_PESADAS.includes(c)) continue;
          est.textContent = `Leyendo ${c}…`;
          const docs = await ctx.db.listar(rutaColeccion(e, c), { fresco: true }).catch(() => []);
          colecciones[c] = Object.fromEntries(docs.map(({ id, ...d }) => [id, d]));
        }
        const publico = {};
        for (const c of COLECCIONES_PUBLICAS) {
          if (!conImg && c === "fotos") continue;
          if (c === "fotos" || c === "seguimiento") continue; // se pueden pedir por id, no listar: se regeneran al guardar modelos/reservas
          const docs = await ctx.db.listar(rutaColeccion(e, c, true), { fresco: true }).catch(() => []);
          publico[c] = Object.fromEntries(docs.map(({ id, ...d }) => [id, d]));
        }
        const empresa = await ctx.db.obtener("empresas", e);
        const r = await armarRespaldo({ entorno: ENTORNO, empresaId: e, empresa, colecciones, publico });
        const nombre = `respaldo-alquiler-${(ctx.empresa.nombre || e).replace(/[^\w-]+/g, "-").toLowerCase()}-${r.fecha.slice(0, 10)}.json`;
        descargar(nombre, JSON.stringify(r));
        const total = Object.values(r.conteos).reduce((s, n) => s + n, 0);
        est.textContent = `Listo: ${fmtNum(total)} documentos · SHA-256 ${r.sha256.slice(0, 16)}…`;
        await ctx.db.guardar(ctx.rutaEmpresa("integracionesLog"), { evento: "respaldo.exportado", exito: true, nombre: "Exportación manual", fecha: r.fecha, respuesta: `${total} documentos · ${r.sha256}` }, null, { modulo: "plataforma", accion: "exportación de respaldo", resumen: nombre, sinDetalle: true }).catch(() => {});
      } catch (e) {
        toast(e, "error", 8000);
        est.textContent = "";
      } finally {
        b.disabled = false;
      }
    });

    if (!puedeRestaurar) return;
    cont.querySelector("[data-archivo]").addEventListener("change", async (ev) => {
      const archivo = ev.target.files[0];
      if (!archivo) return;
      const zona = cont.querySelector("[data-rest]");
      try {
        const r = JSON.parse(await archivo.text());
        const v = await validarRespaldo(r);
        if (!v.ok) throw new Error(v.error);
        const est = estimarCuota(v.conteos);
        zona.innerHTML = `<p>${icon("check")} Respaldo válido de <strong>${esc(r.contenido.empresa?.nombre || r.empresaId)}</strong> (${esc(r.entorno)}), del ${esc(String(r.fecha).slice(0, 16).replace("T", " "))}. Huella verificada.</p>
          <div data-tabla></div>
          <div class="alerta ${est.excede.escrituras ? "alerta-error" : "alerta-info"}">${icon("info")}<span>Se escriben ≈ ${fmtNum(est.escrituras)} documentos (límite diario gratuito ${fmtNum(LIMITES_SPARK.escrituras)}).</span></div>
          <button class="btn btn-primario" data-restaurar>${icon("upload")}<span>Restaurar en ${esc(ctx.empresa.nombre)} (sandbox)</span></button> <span class="ayuda" data-est></span>`;
        renderTabla(zona.querySelector("[data-tabla]"), { buscar: false, columnas: [{ titulo: "Colección", campo: "c" }, { titulo: "Documentos", campo: "n", alinear: "der" }], filas: Object.entries(v.conteos).map(([c, n]) => ({ c, n })) });
        zona.querySelector("[data-restaurar]").addEventListener("click", async (e2) => {
          const b = e2.currentTarget;
          if (!(await confirmar(`Se van a reemplazar los datos de «${ctx.empresa.nombre}» en este ${esSandbox ? "sandbox" : "navegador de pruebas"} con los del respaldo. ¿Seguir?`, { textoOk: "Restaurar", peligro: true }))) return;
          b.disabled = true;
          const st = zona.querySelector("[data-est]");
          try {
            const e = ctx.empresa.id;
            for (const [c, docs] of Object.entries(r.contenido.colecciones)) {
              const lista = Object.entries(docs).map(([id, d]) => ({ ...d, id }));
              await escribirDocs(ctx, { empresaId: e, coleccion: c, docs: lista, origen: "restauración", progreso: (n) => { st.textContent = `${c}: ${fmtNum(n)}…`; } });
            }
            for (const [c, docs] of Object.entries(r.contenido.publico || {})) {
              await escribirDocs(ctx, { empresaId: e, coleccion: c, publica: true, docs: Object.entries(docs).map(([id, d]) => ({ ...d, id })), origen: "restauración" });
            }
            await reconstruirAccesos(ctx, e, ctx.empresa.nombre, Object.entries(r.contenido.colecciones.usuarios || {}).map(([id, d]) => ({ ...d, id })));
            st.textContent = "Listo.";
            toast("Respaldo restaurado.", "ok", 7000);
          } catch (err) {
            toast(err, "error", 9000);
          } finally {
            b.disabled = false;
          }
        });
      } catch (e) {
        zona.innerHTML = `<div class="alerta alerta-error">${icon("alert")}<span>${esc(e.message || e)}</span></div>`;
      } finally {
        ev.target.value = "";
      }
    });
  },
};
