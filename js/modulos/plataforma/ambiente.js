// Pestaña Ambiente: en qué ambiente estás, versiones, promover código a producción (GitHub), refrescar el sandbox
// con datos de producción (opcionalmente anonimizados) y pasar configuración del sandbox a producción.
import { icon, toast, confirmar, insignia, renderTabla } from "../../nucleo/ui.js";
import { esc, fmtNum } from "../../nucleo/utils.js";
import { APP } from "../../config.js";
import { ENTORNO, esSandbox, NOMBRE_ENTORNO, urlEntorno, URL_PROMOVER, firebaseConfigProduccion, configuracionValida, permiteModoLocal } from "../../nucleo/entorno.js";
import { iniciarFirebase } from "../../nucleo/firebase-config.js";
import { crearAccesoRemoto } from "../../nucleo/db.js";
import { planCopia, estimarCuota, LIMITES_SPARK, CONFIG_PROMOVIBLE, configParaProduccion, diferenciasConfig } from "./servicio.js";
import { escribirDocs, reconstruirAccesos, rutaColeccion } from "./copiador.js";

const CLAVE_PROGRESO = "va:copiaSandbox";

// Raíz del sitio en este mismo origen ("/alquiler/" publicado, "/" en la PC): así la lectura no sale del sitio.
function raizSitio() {
  return location.pathname.replace(/sandbox\/.*$/, "").replace(/[^/]*$/, "");
}

async function version(entorno) {
  try {
    const r = await fetch(`${raizSitio()}${entorno === "sandbox" ? "sandbox/" : ""}version.json?x=${Date.now()}`, { cache: "no-store" });
    if (!r.ok) return null;
    return await r.json();
  } catch {
    return null;
  }
}

// Sesión en el proyecto de PRODUCCIÓN (segunda instancia de Firebase con su propio inicio de sesión).
let prd = null;
export async function conectarProduccion() {
  if (prd) return prd;
  if (!configuracionValida(firebaseConfigProduccion)) throw new Error("Falta la configuración de producción en entorno.js.");
  const fb = await iniciarFirebase(firebaseConfigProduccion, "prd");
  // La sesión de producción queda guardada en el navegador: se espera a que Firebase la recupere antes de pedir otra.
  await fb.auth.authStateReady?.();
  let u = fb.auth.currentUser;
  if (!u) {
    const prov = new fb.authMod.GoogleAuthProvider();
    prov.setCustomParameters({ prompt: "select_account" });
    u = (await fb.authMod.signInWithPopup(fb.auth, prov)).user;
  }
  const usuario = { email: String(u.email || "").toLowerCase(), nombre: u.displayName || u.email };
  prd = { fb, usuario, remoto: crearAccesoRemoto(fb, usuario) };
  return prd;
}

const fila = (t, v) => `<div class="dato"><span>${esc(t)}</span><strong>${v}</strong></div>`;

export default {
  id: "ambiente",
  titulo: "Ambiente",
  icono: "layers",
  descripcion: "Sandbox para probar sin miedo y Producción para trabajar. El código se prueba en sandbox y se promueve a producción desde GitHub.",
  async montar(cont, ctx) {
    const [vPrd, vSb] = await Promise.all([version("produccion"), version("sandbox")]);
    const puedeCopiar = esSandbox || permiteModoLocal();
    cont.innerHTML = `
      <div class="datos-grid">
        ${fila("Estás en", insignia(NOMBRE_ENTORNO, esSandbox ? "aviso" : "ok"))}
        ${fila("Versión de esta pantalla", `v${esc(APP.version)}`)}
        ${fila("Producción publicada", vPrd ? `v${esc(vPrd.version)} · ${esc(String(vPrd.fecha || "").slice(0, 10))}` : "—")}
        ${fila("Sandbox publicado", vSb ? `v${esc(vSb.version)} · ${esc(String(vSb.fecha || "").slice(0, 10))}` : "—")}
      </div>
      <div class="tarjetas-plataforma">
        <section class="card">
          <h3>${icon("upload")} Promover código a producción</h3>
          <p>Lo nuevo se sube siempre a la rama <strong>sandbox</strong> del repositorio y se prueba en el sandbox. Cuando funciona bien, el flujo «Promover sandbox a producción» de GitHub une la rama <code>sandbox</code> en <code>main</code> (producción), comprueba que el código no tenga errores de sintaxis y vuelve a publicar el sitio.</p>
          <ol class="pasos"><li>Abrí el enlace (con tu usuario de GitHub).</li><li>Tocá <strong>Run workflow</strong>, escribí <strong>PROMOVER</strong> y confirmá.</li><li>En 1 o 2 minutos producción muestra la versión nueva.</li></ol>
          <p class="ayuda">El sistema no guarda ninguna clave de GitHub: la aprobación la hacés vos en GitHub.</p>
          <a class="btn btn-primario" href="${esc(URL_PROMOVER)}" target="_blank" rel="noopener">${icon("link")}<span>Abrir «Promover» en GitHub</span></a>
          ${!esSandbox ? ` <a class="btn btn-secundario" href="${esc(urlEntorno("sandbox"))}" target="_blank" rel="noopener">${icon("eye")}<span>Abrir el sandbox</span></a>` : ""}
        </section>
        <section class="card">
          <h3>${icon("download")} Refrescar el sandbox con datos de producción</h3>
          ${puedeCopiar ? `<p>Copia una empresa de producción a este sandbox para experimentar con datos reales. Con <strong>anonimizar</strong>, nombres, cédulas, teléfonos y direcciones se reemplazan por datos ficticios y no se copian las fotos de cédulas ni las firmas.</p>
            <div class="opciones-copia">
              <label class="switch"><input type="checkbox" data-anon checked><span class="switch-pista"></span><span class="switch-texto">Anonimizar datos personales</span></label>
              <label class="switch"><input type="checkbox" data-img checked><span class="switch-pista"></span><span class="switch-texto">Incluir fotos de prendas</span></label>
            </div>
            <button class="btn btn-secundario" data-conectar>${icon("key")}<span>Conectar con producción</span></button>
            <div data-copia></div>` : `<p>Se hace <strong>desde el sandbox</strong> (Plataforma → Ambiente), nunca desde producción: así es imposible pisar producción por error.</p>`}
        </section>
        <section class="card">
          <h3>${icon("settings")} Pasar configuración del sandbox a producción</h3>
          ${puedeCopiar ? `<p>Sólo configuración (roles y permisos, campos obligatorios, tarifas, políticas, textos, plantillas, imágenes, sesión…). Nunca movimientos, contadores, datos de clientas ni la configuración de SIFEN. Antes de escribir se muestran las diferencias.</p>
            <button class="btn btn-secundario" data-config>${icon("eye")}<span>Ver diferencias con producción</span></button>
            <div data-difs></div>` : `<p>Se hace desde el sandbox, después de probar la configuración allí.</p>`}
        </section>
      </div>`;
    if (!puedeCopiar) return;

    const zona = cont.querySelector("[data-copia]");
    cont.querySelector("[data-conectar]").addEventListener("click", async (ev) => {
      const b = ev.currentTarget;
      b.disabled = true;
      try {
        if (ctx.modo === "local") throw new Error("En modo local no hay producción a la que conectarse. Probalo en el sandbox publicado.");
        if (!ctx.superadmin) throw new Error("Lo puede hacer sólo el administrador general del sistema.");
        const { remoto, usuario } = await conectarProduccion();
        const empresas = (await remoto.listar("empresas")).filter((e) => !e.anulado);
        zona.innerHTML = `<p class="ayuda">Conectado a producción como ${esc(usuario.email)}.</p>
          <label class="campo"><span>Empresa de producción a copiar</span><select data-emp>${empresas.map((e) => `<option value="${esc(e.id)}">${esc(e.nombre)}</option>`).join("")}</select></label>
          <button class="btn btn-secundario" data-calcular>${icon("chart")}<span>Calcular cuánto se lee y escribe</span></button>
          <div data-plan></div>`;
        zona.querySelector("[data-calcular]").addEventListener("click", () => calcular(empresas));
      } catch (e) {
        toast(e.message || e, "error", 8000);
      } finally {
        b.disabled = false;
      }
    });

    async function calcular(empresas) {
      const empresaId = zona.querySelector("[data-emp]").value;
      const empresa = empresas.find((e) => e.id === empresaId);
      const anon = cont.querySelector("[data-anon]").checked;
      const img = cont.querySelector("[data-img]").checked;
      const plan = planCopia({ anonimizar: anon, incluirImagenes: img }).filter((p) => !p.omitir);
      plan.push({ coleccion: "contadores", publica: false });
      const caja = zona.querySelector("[data-plan]");
      caja.innerHTML = `<p class="ayuda">Contando documentos…</p>`;
      const conteos = {};
      for (const p of plan) conteos[`${p.publica ? "publico/" : ""}${p.coleccion}`] = (await prd.remoto.contar(rutaColeccion(empresaId, p.coleccion, p.publica))) ?? 0;
      const est = estimarCuota(conteos);
      const progreso = JSON.parse(localStorage.getItem(CLAVE_PROGRESO) || "null");
      const reanuda = progreso?.empresaId === empresaId ? progreso.hechas || [] : [];
      caja.innerHTML = `<div data-tabla></div>
        <div class="alerta ${est.excede.lecturas || est.excede.escrituras ? "alerta-error" : "alerta-info"}">${icon("info")}<span>Se leen ≈ ${fmtNum(est.lecturas)} documentos en producción y se escriben ≈ ${fmtNum(est.escrituras)} en el sandbox (límite gratuito diario: ${fmtNum(LIMITES_SPARK.lecturas)} lecturas y ${fmtNum(LIMITES_SPARK.escrituras)} escrituras por proyecto).
          ${est.excede.lecturas || est.excede.escrituras ? ` Supera el límite de un día: se corta al llegar y se puede <strong>reanudar mañana</strong> (necesita ${est.diasMinimos} día(s)). Producción NO se ve afectada en escrituras, pero las lecturas cuentan para su límite diario: hacelo fuera del horario de atención.` : ""}</span></div>
        ${reanuda.length ? `<p class="ayuda">Hay una copia anterior a medias: se saltean ${reanuda.length} colección(es) ya copiadas.</p>` : ""}
        <button class="btn btn-primario" data-copiar>${icon("download")}<span>Copiar ${esc(empresa.nombre)} al sandbox</span></button> <span class="ayuda" data-estado></span>`;
      renderTabla(caja.querySelector("[data-tabla]"), {
        buscar: false,
        columnas: [{ titulo: "Colección", campo: "c" }, { titulo: "Documentos", campo: "n", alinear: "der" }],
        filas: Object.entries(conteos).map(([c, n]) => ({ c, n })),
      });
      caja.querySelector("[data-copiar]").addEventListener("click", async (ev) => {
        const b = ev.currentTarget;
        if (!(await confirmar(`Se van a REEMPLAZAR en el sandbox los datos de «${empresa.nombre}» por los de producción${anon ? " (anonimizados)" : ""}. ¿Seguir?`, { textoOk: "Copiar", peligro: true }))) return;
        b.disabled = true;
        const estado = caja.querySelector("[data-estado]");
        const prog = { empresaId, hechas: [...reanuda] };
        try {
          // 1) La empresa (el administrador general puede crearla en el sandbox).
          const { id: _x, ...emp } = empresa;
          await ctx.db.escribir([{ ruta: "empresas", id: empresaId, doc: Object.fromEntries(Object.entries(emp).filter(([k]) => !k.startsWith("_"))), reemplazar: true }], { modulo: "plataforma", accion: "copia de producción: empresa", resumen: empresa.nombre, sinDetalle: true });
          let usuarios = [];
          for (const p of plan) {
            const clave = `${p.publica ? "publico/" : ""}${p.coleccion}`;
            if (prog.hechas.includes(clave)) continue;
            const ruta = rutaColeccion(empresaId, p.coleccion, p.publica);
            let cursor = null;
            let total = 0;
            for (;;) {
              const pagina = await prd.remoto.pagina(ruta, cursor, 400);
              if (!pagina.length) break;
              cursor = pagina[pagina.length - 1].id;
              total += await escribirDocs(ctx, { empresaId, coleccion: p.coleccion, publica: p.publica, docs: pagina, anonimizar: anon, origen: "copia de producción", progreso: () => { estado.textContent = `${clave}: ${fmtNum(total)}…`; } });
              if (p.coleccion === "usuarios") usuarios.push(...pagina);
              if (pagina.length < 400) break;
            }
            prog.hechas.push(clave);
            localStorage.setItem(CLAVE_PROGRESO, JSON.stringify(prog));
          }
          if (!usuarios.length) usuarios = await ctx.db.listar(rutaColeccion(empresaId, "usuarios"), { fresco: true });
          await reconstruirAccesos(ctx, empresaId, empresa.nombre, usuarios);
          localStorage.removeItem(CLAVE_PROGRESO);
          estado.textContent = "Listo.";
          toast("Sandbox actualizado con los datos de producción.", "ok", 7000);
        } catch (e) {
          localStorage.setItem(CLAVE_PROGRESO, JSON.stringify(prog));
          toast(`Se detuvo: ${e.message || e}. Podés reanudar (se saltean las colecciones ya copiadas).`, "error", 10000);
        } finally {
          b.disabled = false;
        }
      });
    }

    cont.querySelector("[data-config]").addEventListener("click", async (ev) => {
      const b = ev.currentTarget;
      b.disabled = true;
      const caja = cont.querySelector("[data-difs]");
      try {
        if (ctx.modo === "local") throw new Error("En modo local no hay producción. Probalo en el sandbox publicado.");
        const { remoto } = await conectarProduccion();
        const e = ctx.empresa.id;
        const filas = [];
        for (const id of CONFIG_PROMOVIBLE) {
          const sb = await ctx.db.obtener(`empresas/${e}/config`, id);
          if (!sb) continue;
          const pr = await remoto.obtener(`empresas/${e}/config`, id).catch(() => null);
          const difs = diferenciasConfig(configParaProduccion(id, sb), pr ? configParaProduccion(id, pr) : null);
          if (difs.length) filas.push({ id, difs, doc: configParaProduccion(id, sb) });
        }
        if (!filas.length) { caja.innerHTML = `<p class="ayuda">${icon("check")} La configuración de esta empresa es igual en sandbox y producción.</p>`; return; }
        const val = (v) => esc(v === undefined || v === null ? "—" : typeof v === "object" ? JSON.stringify(v).slice(0, 120) : String(v).slice(0, 120));
        caja.innerHTML = `${filas.map((f) => `<details class="dif-config"><summary><label><input type="checkbox" data-sec="${esc(f.id)}" checked> <strong>${esc(f.id)}</strong> · ${f.difs.length} diferencia(s)</label></summary>
            <table class="tabla tabla-chica"><thead><tr><th>Campo</th><th>Producción</th><th>Sandbox (queda)</th></tr></thead><tbody>${f.difs.slice(0, 40).map((d) => `<tr><td>${esc(d.campo)}</td><td>${val(d.produccion)}</td><td>${val(d.sandbox)}</td></tr>`).join("")}</tbody></table></details>`).join("")}
          <button class="btn btn-primario" data-pasar>${icon("upload")}<span>Pasar lo marcado a producción</span></button>`;
        caja.querySelector("[data-pasar]").addEventListener("click", async () => {
          const elegidas = filas.filter((f) => caja.querySelector(`[data-sec="${f.id}"]`).checked);
          if (!elegidas.length) return toast("No marcaste ninguna sección.", "aviso");
          if (!(await confirmar(`Se va a reemplazar en PRODUCCIÓN: ${elegidas.map((f) => f.id).join(", ")}. Queda registrado en la auditoría de producción. ¿Seguir?`, { textoOk: "Pasar a producción", peligro: true }))) return;
          await remoto.escribir(elegidas.map((f) => ({ ruta: `empresas/${e}/config`, id: f.id, doc: f.doc, reemplazar: true })), { modulo: "plataforma", accion: "configuración desde sandbox", resumen: elegidas.map((f) => f.id).join(", ") });
          toast("Configuración pasada a producción.", "ok", 7000);
          caja.innerHTML = "";
        });
      } catch (e2) {
        toast(e2.message || e2, "error", 8000);
      } finally {
        b.disabled = false;
      }
    });
  },
};

export { ENTORNO };
