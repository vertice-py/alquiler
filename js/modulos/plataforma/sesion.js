// Pestaña Sesión: cierre automático por inactividad y duración máxima.
import { renderFormulario } from "../../nucleo/formulario.js";
import { toast, icon } from "../../nucleo/ui.js";
import { configSesion } from "../../nucleo/sesion.js";
import { FORM_SESION } from "./formulario.js";

export default {
  id: "sesion",
  titulo: "Sesión",
  icono: "clock",
  descripcion: "Cierre automático de la sesión por inactividad y por duración máxima, en todas las pestañas a la vez.",
  async montar(cont, ctx) {
    const c = configSesion(ctx.params);
    cont.innerHTML = `<div data-form></div><div class="acciones-form"><button class="btn btn-primario" data-guardar>${icon("check")}<span>Guardar</span></button></div>
      <p class="ayuda">Al cerrarse, se borra lo que el sistema tenía en memoria y hay que volver a ingresar con Google. Lo que ya estaba guardado no se pierde.</p>`;
    const f = renderFormulario(cont.querySelector("[data-form]"), FORM_SESION, ctx, c);
    cont.querySelector("[data-guardar]").addEventListener("click", async (e) => {
      const b = e.currentTarget;
      b.disabled = true;
      try {
        const v = f.leer();
        await ctx.guardarParametros("sesion", configSesion({ sesion: v }));
        toast("Listo. Rige desde ahora en esta pestaña y desde el próximo ingreso en las demás.");
      } catch (err) {
        toast(err, "error");
      } finally {
        b.disabled = false;
      }
    });
  },
};
