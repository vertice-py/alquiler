// MOTOR DE FORMULARIOS declarativos.
//  - Cada campo trae su texto de ayuda (doble clic / F1 lo muestra) y si es obligatorio.
//  - Obligatorio = obligatorioBase (siempre, no se puede desmarcar)
//                  ó lo marcado por el administrador en Configuración → Campos obligatorios
//                  (empresas/{e}/config/camposObligatorios → { [formId]: { [campoId]: true|false } })
//                  ó obligatorioDefecto (obligatorio salvo que el administrador lo desmarque).
//  - Valida antes de guardar y marca en rojo lo que falta.

import { esc, fmtNum, parseNum, normalizar, separarRuc, debounce } from "./utils.js";
import { abrirModal, opciones, icon, toast } from "./ui.js";

const REGISTRO = new Map();

export const TIPOS_CAMPO = ["texto", "numero", "dinero", "fecha", "fechahora", "hora", "seleccion", "casilla", "area", "telefono", "email", "ci", "ruc", "imagen", "busqueda", "color", "colorHex", "titulo", "ubicacion"];

/**
 * Define (y registra) un formulario.
 * def = { id, titulo, modulo, campos: [ {
 *   id, etiqueta, tipo, ayuda,
 *   obligatorioBase?, obligatorioDefecto?, ancho? (1-4 | "full"), defecto?, placeholder?, min?, max?, paso?,
 *   opciones? ([{value,label}] o (ctx, valores) => [...]), mayusculas?, maxlength?, filas?, textoCasilla?,
 *   soloLectura?, visible? ((valores) => bool), validar? ((valor, valores, ctx) => "mensaje" | ""),
 *   busqueda? { ruta: (ctx) => "empresas/…/clientes", etiqueta: (doc) => "texto", detalle?: (doc) => "texto", filtro?: (doc) => bool },
 *   imagen? { ruta: (ctx) => "empresas/…/imagenesPrivadas", formato: "jpeg"|"png", maxAncho, maxAlto, modulo }
 * } ] }
 */
export function definirFormulario(def) {
  if (!def?.id) throw new Error("El formulario necesita id.");
  for (const c of def.campos) {
    if (!c.id && c.tipo !== "titulo") throw new Error(`Campo sin id en ${def.id}`);
    if (c.tipo && !TIPOS_CAMPO.includes(c.tipo)) throw new Error(`Tipo de campo desconocido "${c.tipo}" en ${def.id}.${c.id}`);
  }
  REGISTRO.set(def.id, def);
  return def;
}

export function formularioRegistrado(id) {
  return REGISTRO.get(id) || null;
}

export function esObligatorio(ctx, def, campo) {
  if (campo.tipo === "titulo") return false;
  if (campo.obligatorioBase) return true;
  const conf = ctx?.obligatorios?.[def.id]?.[campo.id];
  if (conf === true) return true;
  if (conf === false) return false;
  return Boolean(campo.obligatorioDefecto);
}

function anchoClase(a) {
  if (a === "full" || a === 4) return "span-full";
  if (a === 3) return "span-3";
  if (a === 2) return "span-2";
  return "";
}

function vacio(v) {
  return v === "" || v === null || v === undefined || (Array.isArray(v) && !v.length);
}

function htmlControl(ctx, def, c, v, valores, soloLectura) {
  const id = `f_${def.id}_${c.id}`;
  const ro = soloLectura || c.soloLectura;
  const comunes = `name="${esc(c.id)}" id="${esc(id)}" ${ro ? "readonly" : ""} ${c.placeholder ? `placeholder="${esc(c.placeholder)}"` : ""}`;
  const valor = v ?? (typeof c.defecto === "function" ? c.defecto(ctx) : c.defecto) ?? "";
  switch (c.tipo) {
    case "seleccion": {
      const ops = typeof c.opciones === "function" ? c.opciones(ctx, valores) : c.opciones || [];
      return `<select ${comunes} ${ro ? "disabled" : ""}>${opciones(ops, valor, { vacio: c.vacio === false ? null : c.vacio ?? "—" })}</select>`;
    }
    case "casilla":
      return `<label class="switch"><input type="checkbox" name="${esc(c.id)}" id="${esc(id)}" ${valor ? "checked" : ""} ${ro ? "disabled" : ""}><span class="switch-pista"></span><span class="switch-texto">${esc(c.textoCasilla || c.etiqueta)}</span></label>`;
    case "area":
      return `<textarea ${comunes} rows="${c.filas || 3}" ${c.maxlength ? `maxlength="${c.maxlength}"` : ""}>${esc(valor)}</textarea>`;
    case "dinero":
      return `<input type="text" inputmode="numeric" class="input-dinero" ${comunes} value="${vacio(v) ? (c.defecto !== undefined ? fmtNum(c.defecto) : "") : fmtNum(v)}">`;
    case "numero":
      return `<input type="number" ${comunes} value="${esc(valor)}" ${c.min !== undefined ? `min="${c.min}"` : ""} ${c.max !== undefined ? `max="${c.max}"` : ""} step="${c.paso ?? "any"}">`;
    case "fecha":
      return `<input type="date" ${comunes} value="${esc(valor)}">`;
    case "fechahora":
      return `<input type="datetime-local" ${comunes} value="${esc(String(valor).slice(0, 16))}">`;
    case "hora":
      return `<input type="time" ${comunes} value="${esc(valor)}">`;
    case "telefono":
      return `<input type="tel" inputmode="tel" autocomplete="off" ${comunes} value="${esc(valor)}">`;
    case "email":
      return `<input type="email" autocomplete="off" ${comunes} value="${esc(valor)}">`;
    case "colorHex":
      return `<input type="color" ${comunes} value="${esc(/^#[0-9a-f]{6}$/i.test(valor) ? valor : c.defecto || "#000000")}">`;
    case "color":
      return `<input type="text" list="dl_colores" ${comunes} value="${esc(valor)}">`;
    case "ci":
      return `<input type="text" inputmode="numeric" autocomplete="off" ${comunes} value="${esc(valor)}" maxlength="${c.maxlength || 12}">`;
    case "ruc":
      return `<div class="input-ruc"><input type="text" autocomplete="off" ${comunes} value="${esc(valor)}"><span class="ruc-dv" data-dv-de="${esc(c.id)}"></span></div>`;
    case "ubicacion": {
      // Dirección escrita + coordenadas (campoLat / campoLng) que se eligen en el mapa (Google Maps, si está configurado).
      const la = valores[`${c.id}Lat`] ?? "";
      const ln = valores[`${c.id}Lng`] ?? "";
      return `<div class="input-ubicacion"><input type="text" ${comunes} value="${esc(valor)}" ${c.maxlength ? `maxlength="${c.maxlength}"` : ""}><input type="hidden" name="${esc(c.id)}Lat" value="${esc(la)}"><input type="hidden" name="${esc(c.id)}Lng" value="${esc(ln)}">${ro ? "" : `<button type="button" class="btn btn-secundario btn-chico" data-ubicar="${esc(c.id)}" title="Ubicar en el mapa">${icon("search")}<span>Mapa</span></button>`}<small class="ubicacion-estado" data-ubic-estado="${esc(c.id)}">${la !== "" && ln !== "" ? "Ubicada en el mapa" : ""}</small></div>`;
    }
    case "imagen":
      return `<div class="campo-imagen" data-imagen="${esc(c.id)}"><input type="hidden" name="${esc(c.id)}" value="${esc(valor)}"></div>`;
    case "busqueda":
      return `<div class="busqueda" data-busqueda="${esc(c.id)}"><input type="hidden" name="${esc(c.id)}" value="${esc(valor)}"><input type="text" class="busqueda-texto" id="${esc(id)}" autocomplete="off" ${ro ? "readonly" : ""} placeholder="${esc(c.placeholder || "Escribí para buscar…")}" value="${esc(valores[`${c.id}Texto`] || "")}"><div class="busqueda-lista" hidden></div></div>`;
    default:
      return `<input type="text" ${comunes} value="${esc(valor)}" ${c.maxlength ? `maxlength="${c.maxlength}"` : ""}>`;
  }
}

function htmlCampo(ctx, def, c, valores, soloLectura) {
  if (c.tipo === "titulo") return `<div class="form-titulo span-full">${esc(c.etiqueta)}${c.ayuda ? `<small>${esc(c.ayuda)}</small>` : ""}</div>`;
  const req = esObligatorio(ctx, def, c);
  const ayuda = c.ayuda ? ` data-ayuda="${esc(c.ayuda)}"` : "";
  const etiqueta = c.tipo === "casilla" ? `<span class="etiqueta-casilla">${esc(c.etiquetaSuperior || "")}</span>` : `<label for="f_${esc(def.id)}_${esc(c.id)}">${esc(c.etiqueta)}${req ? ' <span class="req" title="Obligatorio">*</span>' : ""}${c.ayuda ? ` <span class="marca-ayuda" title="Ayuda: doble clic o F1">?</span>` : ""}</label>`;
  return `<div class="campo ${anchoClase(c.ancho)} ${c.tipo === "casilla" ? "campo-check" : ""}" data-campo="${esc(c.id)}"${ayuda} data-titulo="${esc(c.etiqueta)}">
    ${etiqueta}
    ${htmlControl(ctx, def, c, valores[c.id], valores, soloLectura)}
    ${c.nota ? `<small class="ayuda">${esc(c.nota)}</small>` : ""}
    <small class="error-campo" data-error="${esc(c.id)}"></small>
  </div>`;
}

function leerValor(raiz, c) {
  const input = raiz.querySelector(`[name="${c.id}"]`);
  if (!input) return undefined;
  switch (c.tipo) {
    case "casilla": return input.checked;
    case "dinero": return input.value.trim() === "" ? null : parseNum(input.value);
    case "numero": return input.value === "" ? null : Number(input.value);
    case "ci": return input.value.replace(/\D/g, "");
    case "ruc": return input.value.trim().toUpperCase();
    case "telefono": return input.value.replace(/[^\d+]/g, "");
    default: {
      let v = typeof input.value === "string" ? input.value.trim() : input.value;
      if (c.mayusculas && typeof v === "string") v = v.toUpperCase();
      return v;
    }
  }
}

/**
 * Pinta el formulario dentro de "contenedor" y devuelve su API.
 * api.leer() valida (obligatorios, formato, validar()) y devuelve los valores o lanza Error.
 */
export function renderFormulario(contenedor, def, ctx, valores = {}, { soloLectura = false, alCambiar } = {}) {
  const estadoValores = { ...valores };
  contenedor.innerHTML = `<form class="form-grid" novalidate data-form="${esc(def.id)}">${def.campos.map((c) => htmlCampo(ctx, def, c, estadoValores, soloLectura)).join("")}</form>
    <datalist id="dl_colores">${["Negro", "Blanco", "Marfil", "Champagne", "Dorado", "Plateado", "Rojo", "Bordó", "Rosa", "Fucsia", "Lila", "Violeta", "Azul", "Azul marino", "Celeste", "Verde", "Verde esmeralda", "Nude", "Gris"].map((x) => `<option value="${x}">`).join("")}</datalist>`;
  const form = contenedor.querySelector("form");

  const actualizarVisibles = () => {
    const vals = api.valores();
    for (const c of def.campos) {
      if (!c.visible || !c.id) continue;
      const nodo = form.querySelector(`[data-campo="${c.id}"]`);
      if (nodo) nodo.hidden = !c.visible(vals);
    }
  };

  // Dinero con separador de miles
  form.querySelectorAll(".input-dinero").forEach((inp) => {
    inp.addEventListener("focus", () => inp.select());
    inp.addEventListener("blur", () => { if (inp.value.trim() !== "") inp.value = fmtNum(parseNum(inp.value)); });
  });
  // RUC con dígito verificador
  form.querySelectorAll(".input-ruc input").forEach((inp) => {
    const marca = form.querySelector(`[data-dv-de="${inp.name}"]`);
    const act = () => {
      const { ruc, dv, dvIngresado } = separarRuc(inp.value);
      if (!ruc) { marca.textContent = ""; marca.className = "ruc-dv"; return; }
      marca.textContent = `DV ${dv}`;
      marca.className = `ruc-dv ${dvIngresado === null || dvIngresado === dv ? "ok" : "mal"}`;
    };
    inp.addEventListener("input", act);
    act();
  });
  // Búsquedas (lookup)
  for (const c of def.campos.filter((x) => x.tipo === "busqueda")) {
    const caja = form.querySelector(`[data-busqueda="${c.id}"]`);
    conectarBusqueda(caja, c, ctx, estadoValores, () => { actualizarVisibles(); alCambiar?.(c.id, api.valores(), api); });
  }
  // Ubicaciones (mapa)
  for (const c of def.campos.filter((x) => x.tipo === "ubicacion")) {
    form.querySelector(`[data-ubicar="${c.id}"]`)?.addEventListener("click", async () => {
      const { elegirUbicacion } = await import("./mapas.js");
      const txt = form.querySelector(`[name="${c.id}"]`);
      const la = form.querySelector(`[name="${c.id}Lat"]`);
      const ln = form.querySelector(`[name="${c.id}Lng"]`);
      const r = await elegirUbicacion(ctx, { direccion: txt.value, lat: la.value, lng: ln.value, titulo: c.etiqueta });
      if (!r) return;
      if (r.direccion && !txt.value.trim()) txt.value = r.direccion;
      la.value = r.lat;
      ln.value = r.lng;
      const est = form.querySelector(`[data-ubic-estado="${c.id}"]`);
      if (est) est.textContent = "Ubicada en el mapa";
      alCambiar?.(c.id, api.valores(), api);
    });
  }
  // Imágenes
  for (const c of def.campos.filter((x) => x.tipo === "imagen")) {
    const caja = form.querySelector(`[data-imagen="${c.id}"]`);
    const oculto = caja.querySelector("input");
    const vista = document.createElement("div");
    caja.appendChild(vista);
    import("./imagen.js").then(({ selectorImagen }) =>
      selectorImagen(vista, {
        ctx,
        ruta: c.imagen?.ruta ? c.imagen.ruta(ctx) : `empresas/${ctx.empresa.id}/imagenes`,
        modulo: c.imagen?.modulo || def.modulo,
        id: oculto.value,
        titulo: c.etiqueta,
        formato: c.imagen?.formato === "png" ? "png" : "auto",
        marcaAgua: Boolean(c.imagen?.marcaAgua),
        maxAncho: c.imagen?.maxAncho || 0,
        maxAlto: c.imagen?.maxAlto || 0,
        soloLectura: soloLectura || c.soloLectura,
        alCambiar: (id, info) => { oculto.value = id; c.imagen?.alCambiar?.(id, info, api); alCambiar?.(c.id, api.valores(), api); },
      })
    );
  }
  form.addEventListener("input", (e) => {
    const nodo = e.target.closest("[data-campo]");
    if (nodo) nodo.classList.remove("con-error");
    actualizarVisibles();
    if (nodo) alCambiar?.(nodo.dataset.campo, api.valores(), api);
  });
  form.addEventListener("change", (e) => {
    const nodo = e.target.closest("[data-campo]");
    actualizarVisibles();
    if (nodo && e.target.type !== "text") alCambiar?.(nodo.dataset.campo, api.valores(), api);
  });

  const api = {
    raiz: form,
    def,
    // Valores actuales sin validar.
    valores() {
      const out = { ...estadoValores };
      for (const c of def.campos) {
        if (!c.id || c.tipo === "titulo") continue;
        const v = leerValor(form, c);
        if (v !== undefined) out[c.id] = v;
        if (c.tipo === "ubicacion") {
          for (const k of ["Lat", "Lng"]) {
            const h = form.querySelector(`[name="${c.id}${k}"]`);
            if (h) out[`${c.id}${k}`] = h.value === "" ? null : Number(h.value);
          }
        }
      }
      return out;
    },
    set(campoId, valor) {
      const c = def.campos.find((x) => x.id === campoId);
      const input = form.querySelector(`[name="${campoId}"]`);
      if (!c || !input) return;
      if (c.tipo === "casilla") input.checked = Boolean(valor);
      else if (c.tipo === "dinero") input.value = vacio(valor) ? "" : fmtNum(valor);
      else input.value = valor ?? "";
      actualizarVisibles();
    },
    marcarError(campoId, mensaje) {
      const nodo = form.querySelector(`[data-campo="${campoId}"]`);
      if (!nodo) return;
      nodo.classList.add("con-error");
      const e = nodo.querySelector(`[data-error="${campoId}"]`);
      if (e) e.textContent = mensaje;
    },
    leer() {
      form.querySelectorAll(".con-error").forEach((n) => n.classList.remove("con-error"));
      form.querySelectorAll("[data-error]").forEach((n) => (n.textContent = ""));
      const vals = api.valores();
      const errores = [];
      for (const c of def.campos) {
        if (!c.id || c.tipo === "titulo") continue;
        if (c.visible && !c.visible(vals)) continue;
        const v = vals[c.id];
        if (esObligatorio(ctx, def, c) && (c.tipo === "casilla" ? v !== true : vacio(v))) {
          errores.push([c.id, `${c.etiqueta}: Obligatorio.`]);
          continue;
        }
        if (vacio(v)) continue;
        if (c.tipo === "email" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) errores.push([c.id, "Correo no válido."]);
        if (c.tipo === "ci" && !/^\d{4,10}$/.test(v)) errores.push([c.id, "La cédula debe tener sólo números (4 a 10 dígitos)."]);
        if (c.tipo === "telefono" && String(v).replace(/\D/g, "").length < 6) errores.push([c.id, "Teléfono incompleto."]);
        if (c.tipo === "ruc") {
          const r = separarRuc(v);
          if (r.ruc && r.dvIngresado !== null && r.dvIngresado !== r.dv) errores.push([c.id, `El dígito verificador no coincide (corresponde ${r.dv}).`]);
        }
        if ((c.tipo === "numero" || c.tipo === "dinero") && c.min !== undefined && v < c.min) errores.push([c.id, `Debe ser al menos ${fmtNum(c.min)}.`]);
        if ((c.tipo === "numero" || c.tipo === "dinero") && c.max !== undefined && v > c.max) errores.push([c.id, `No puede superar ${fmtNum(c.max)}.`]);
      }
      for (const c of def.campos) {
        if (!c.validar || errores.some(([id]) => id === c.id)) continue;
        if (c.visible && !c.visible(vals)) continue;
        const msg = c.validar(vals[c.id], vals, ctx);
        if (msg) errores.push([c.id, msg]);
      }
      if (errores.length) {
        for (const [id, m] of errores) api.marcarError(id, m.replace(/^.*?: /, ""));
        form.querySelector(`[data-campo="${errores[0][0]}"] input:not([type=hidden]), [data-campo="${errores[0][0]}"] select, [data-campo="${errores[0][0]}"] textarea`)?.focus();
        const err = new Error(errores.length === 1 ? errores[0][1] : `Faltan o están mal ${errores.length} campos: ${errores.slice(0, 3).map(([id]) => def.campos.find((c) => c.id === id)?.etiqueta).join(", ")}${errores.length > 3 ? "…" : ""}.`);
        err.errores = errores;
        throw err;
      }
      // Se quitan los campos ocultos por "visible" y los textos auxiliares de búsqueda se conservan.
      for (const c of def.campos) if (c.visible && !c.visible(vals)) delete vals[c.id];
      return vals;
    },
  };
  actualizarVisibles();
  return api;
}

function conectarBusqueda(caja, c, ctx, valores, avisar) {
  const oculto = caja.querySelector('input[type="hidden"]');
  const texto = caja.querySelector(".busqueda-texto");
  const lista = caja.querySelector(".busqueda-lista");
  let docs = null;
  const cargar = async () => {
    if (docs) return docs;
    docs = await ctx.db.listar(c.busqueda.ruta(ctx));
    if (c.busqueda.filtro) docs = docs.filter(c.busqueda.filtro);
    docs = docs.filter((d) => !d.anulado);
    return docs;
  };
  // Si hay valor pero no texto, se completa la etiqueta.
  if (oculto.value && !texto.value) cargar().then((ds) => { const d = ds.find((x) => x.id === oculto.value); if (d) texto.value = c.busqueda.etiqueta(d); }).catch(() => {});
  const pintar = debounce(async () => {
    const q = normalizar(texto.value);
    const ds = await cargar();
    const r = ds.filter((d) => !q || normalizar(`${c.busqueda.etiqueta(d)} ${c.busqueda.detalle ? c.busqueda.detalle(d) : ""}`).includes(q)).slice(0, 30);
    lista.innerHTML = r.length
      ? r.map((d) => `<button type="button" class="busqueda-item" data-id="${esc(d.id)}"><strong>${esc(c.busqueda.etiqueta(d))}</strong>${c.busqueda.detalle ? `<small>${esc(c.busqueda.detalle(d))}</small>` : ""}</button>`).join("")
      : `<div class="busqueda-vacio">Sin resultados</div>`;
    lista.hidden = false;
    lista.querySelectorAll(".busqueda-item").forEach((b) =>
      b.addEventListener("mousedown", (e) => {
        e.preventDefault();
        const d = ds.find((x) => x.id === b.dataset.id);
        oculto.value = d.id;
        texto.value = c.busqueda.etiqueta(d);
        valores[`${c.id}Texto`] = texto.value;
        lista.hidden = true;
        c.busqueda.alElegir?.(d);
        avisar();
      })
    );
  }, 120);
  if (texto.readOnly) return;
  texto.addEventListener("focus", pintar);
  texto.addEventListener("input", () => { oculto.value = ""; pintar(); });
  texto.addEventListener("blur", () => setTimeout(() => (lista.hidden = true), 150));
}

/**
 * Abre el formulario en una ventana. alGuardar(valores, api) se ejecuta al confirmar;
 * si lanza un error la ventana queda abierta y se muestra el mensaje.
 */
export function abrirFormulario(ctx, def, { titulo, valores = {}, ancho = "lg", alGuardar, textoGuardar = "Guardar", soloLectura = false, extra, alMontar, alCambiar } = {}) {
  const cont = document.createElement("div");
  let api;
  const modal = abrirModal({
    titulo: titulo || def.titulo,
    ancho,
    contenido: cont,
    acciones: soloLectura
      ? [{ texto: "Cerrar" }]
      : [
          { texto: "Cancelar" },
          {
            texto: textoGuardar,
            clase: "btn-primario",
            icono: "check",
            onClick: async () => {
              const datos = api.leer();
              await alGuardar(datos, api);
            },
          },
        ],
  });
  api = renderFormulario(cont, def, ctx, valores, { soloLectura, alCambiar });
  if (extra) cont.insertAdjacentHTML("beforeend", extra);
  cont.insertAdjacentHTML("afterbegin", `<p class="pista-ayuda">${icon("info")}<span>Doble clic (o F1) sobre un campo para ver qué cargar. Los campos con <span class="req">*</span> son obligatorios.</span></p>`);
  api.raiz.addEventListener("submit", (e) => {
    e.preventDefault();
    modal.overlay.querySelector(".modal-footer .btn-primario")?.click();
  });
  alMontar?.(api, modal);
  return { ...modal, api };
}

/** Avisa el error de validación sin cerrar nada (para formularios en página). */
export function avisarError(e) {
  toast(e, "error", 6000);
}
