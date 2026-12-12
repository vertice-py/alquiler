// Respuestas rápidas de WhatsApp: bienvenida, ausencia y una lista de respuestas con atajo.
// Se usan de dos formas: copiándolas a WhatsApp Business (Herramientas para la empresa) y desde el sistema,
// con el botón «Respuestas» de la ficha de la clienta y de los pedidos web (abre wa.me con el texto escrito).
import { icon, toast } from "../../nucleo/ui.js";
import { esc } from "../../nucleo/utils.js";
import { respuestasRapidas, variablesTienda, rellenar } from "../../nucleo/whatsapp.js";

const VARS = ["cliente", "empresa", "catalogo", "cita", "seguimiento", "horarios", "ubicacion", "instagram"];

export default {
  id: "respuestas",
  titulo: "Respuestas rápidas",
  icono: "whatsapp",
  descripcion: "Bienvenida, ausencia y respuestas rápidas de WhatsApp: para copiar en WhatsApp Business y para enviar desde el sistema.",
  montar(cont, ctx, { soloVer }) {
    const datos = structuredClone(respuestasRapidas(ctx));
    const v = variablesTienda(ctx);
    const vista = (t) => esc(rellenar(t, { ...v, cliente: "María" })).replace(/\n/g, "<br>");
    const area = (id, etiqueta, ayuda, valor) => `<div class="campo span-full" data-ayuda="${esc(ayuda)}" data-titulo="${esc(etiqueta)}"><label>${esc(etiqueta)} <span class="marca-ayuda">?</span></label>
      <textarea rows="5" data-${id} ${soloVer ? "disabled" : ""}>${esc(valor)}</textarea>
      <div class="fila-botones"><button type="button" class="btn btn-secundario btn-chico" data-copiar-${id}>${icon("copy")}<span>Copiar para WhatsApp Business</span></button></div></div>`;
    const pintar = () => {
      cont.innerHTML = `
        <div class="alerta alerta-info">${icon("info")}<span>En el celular de la tienda: WhatsApp Business → <strong>Herramientas para la empresa</strong>. Copiá la bienvenida en «Mensaje de bienvenida», la ausencia en «Mensaje de ausencia» y cada respuesta en «Respuestas rápidas» con su atajo. Desde el sistema, el botón <strong>Respuestas</strong> de la ficha de la clienta y de los pedidos web abre WhatsApp con el texto ya escrito.</span></div>
        <p class="ayuda">Variables: ${VARS.map((x) => `<code>{${x}}</code>`).join(" ")} — el catálogo, la cita y el seguimiento se completan con los enlaces de tu tienda; la ubicación con el enlace de Google Maps de Configuración → Empresa y general.</p>
        <div class="form-grid">
          ${area("bienvenida", "Mensaje de bienvenida", "Lo recibe automáticamente quien escribe por primera vez (WhatsApp Business → Mensaje de bienvenida).", datos.bienvenida)}
          ${area("ausencia", "Mensaje de ausencia", "Se envía solo fuera del horario de atención (WhatsApp Business → Mensaje de ausencia → Fuera del horario comercial).", datos.ausencia)}
        </div>
        <h3 class="form-titulo">Respuestas rápidas</h3>
        <div class="respuestas-lista">${datos.lista.map((r, i) => `<div class="respuesta-item" data-i="${i}">
          <div class="form-grid">
            <div class="campo" data-ayuda="Palabra corta sin espacios: en WhatsApp Business se escribe / y el atajo para insertar el texto." data-titulo="Atajo"><label>Atajo <span class="marca-ayuda">?</span></label><input data-c="atajo" maxlength="25" value="${esc(r.atajo)}" ${soloVer ? "disabled" : ""}></div>
            <div class="campo span-2"><label>Título</label><input data-c="titulo" maxlength="60" value="${esc(r.titulo || "")}" ${soloVer ? "disabled" : ""}></div>
            <div class="campo span-full"><label>Texto</label><textarea rows="4" data-c="texto" ${soloVer ? "disabled" : ""}>${esc(r.texto)}</textarea></div>
          </div>
          <details><summary>Vista previa</summary><p class="vista-previa">${vista(r.texto)}</p></details>
          <div class="fila-botones"><button type="button" class="btn btn-secundario btn-chico" data-copiar="${i}">${icon("copy")}<span>Copiar</span></button>${soloVer ? "" : `<button type="button" class="btn-icon peligro" data-quitar="${i}" title="Quitar">${icon("trash")}</button>`}</div>
        </div>`).join("")}</div>
        ${soloVer ? "" : `<button type="button" class="btn btn-fantasma btn-chico" data-agregar>${icon("plus")}<span>Agregar respuesta</span></button>
        <div class="config-pie"><button type="button" class="btn btn-primario" data-guardar>${icon("check")}<span>Guardar cambios</span></button></div>`}`;
      const leer = () => {
        datos.bienvenida = cont.querySelector("[data-bienvenida]").value;
        datos.ausencia = cont.querySelector("[data-ausencia]").value;
        datos.lista = [...cont.querySelectorAll(".respuesta-item[data-i]")].map((el) => ({
          atajo: el.querySelector('[data-c="atajo"]').value.trim().replace(/^\/+/, "").replace(/\s+/g, "").slice(0, 25),
          titulo: el.querySelector('[data-c="titulo"]').value.trim().slice(0, 60),
          texto: el.querySelector('[data-c="texto"]').value.slice(0, 1000),
        }));
      };
      const copiar = async (t) => { try { await navigator.clipboard.writeText(rellenar(t, v)); toast("Copiado: pegalo en WhatsApp Business."); } catch { toast("No se pudo copiar.", "aviso"); } };
      cont.querySelector("[data-copiar-bienvenida]").addEventListener("click", () => copiar(cont.querySelector("[data-bienvenida]").value));
      cont.querySelector("[data-copiar-ausencia]").addEventListener("click", () => copiar(cont.querySelector("[data-ausencia]").value));
      cont.querySelectorAll("[data-copiar]").forEach((b) => b.addEventListener("click", () => copiar(cont.querySelector(`.respuesta-item[data-i="${b.dataset.copiar}"] [data-c="texto"]`).value)));
      cont.querySelectorAll("[data-quitar]").forEach((b) => b.addEventListener("click", () => { leer(); datos.lista.splice(Number(b.dataset.quitar), 1); pintar(); }));
      cont.querySelector("[data-agregar]")?.addEventListener("click", () => { leer(); datos.lista.push({ atajo: "", titulo: "", texto: "" }); pintar(); });
      cont.querySelector("[data-guardar]")?.addEventListener("click", async (e) => {
        const b = e.currentTarget;
        leer();
        const vacios = datos.lista.filter((r) => !r.atajo || !r.texto.trim());
        if (vacios.length) return toast("Cada respuesta necesita atajo y texto.", "aviso");
        const atajos = datos.lista.map((r) => r.atajo.toLowerCase());
        if (new Set(atajos).size !== atajos.length) return toast("Hay atajos repetidos.", "aviso");
        b.disabled = true;
        try { await ctx.guardarParametros("respuestas", datos); toast("Respuestas guardadas."); pintar(); }
        catch (err) { toast(err, "error", 6000); }
        finally { b.disabled = false; }
      });
    };
    pintar();
  },
};
