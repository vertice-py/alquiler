// Catálogo público (portal.html?e=<empresa>): colección con filtros por fecha del evento, talle, color y
// tipo; ficha del modelo con fotos y talles libres; pedido de cita / pre-reserva y seguimiento.

import { conectar, libreEnFecha, tallesLibres, unidadesPorTalle } from "./datos.js";
import { formularioSolicitud } from "./solicitud.js";
import { vistaSeguimiento } from "./seguimiento.js";
import { esc, fmtGs, fmtFecha } from "../nucleo/utils.js";
import { enlaceMaps } from "../nucleo/mapas.js";

const TIPOS = { fiesta: "Fiesta", novia: "Novia", quince: "Quinceañera", madrina: "Madrina / cortejo", graduacion: "Graduación", traje: "Traje de caballero", accesorio: "Accesorio" };
const raiz = document.getElementById("portal");
const fotosCache = new Map();
const norm = (t) => String(t || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
const hoy = () => new Date().toISOString().slice(0, 10);

let conexion;
let modelos = [];
let tienda = {};
const filtros = { fecha: "", talle: "", color: "", tipo: "" };

async function foto(id) {
  if (!id) return "";
  if (fotosCache.has(id)) return fotosCache.get(id);
  const p = conexion.obtener("fotos", id).then((d) => (d && !d.anulado && String(d.dataUrl || "").startsWith("data:image/") ? d.dataUrl : "")).catch(() => "");
  fotosCache.set(id, p);
  return p;
}
// Listados: miniatura que viene en el mismo documento del modelo (no se descarga la foto grande).
function miniatura(m) {
  const u = (m.minis || [])[0] || "";
  return String(u).startsWith("data:image/") ? u : "";
}
async function ponerFotos(cont) {
  for (const img of cont.querySelectorAll("img[data-foto]")) {
    const url = await foto(img.dataset.foto);
    if (url) img.src = url;
    else img.closest(".p-foto")?.classList.add("sin-foto");
  }
}

function visibles() {
  return modelos.filter((m) => {
    if (filtros.tipo && m.tipo !== filtros.tipo) return false;
    if (filtros.color && !(m.colores || []).some((c) => norm(c).includes(norm(filtros.color)))) return false;
    if (filtros.talle && !Object.keys(unidadesPorTalle(m)).some((t) => norm(t) === norm(filtros.talle))) return false;
    if (filtros.fecha && !libreEnFecha(m, filtros.fecha, filtros.talle)) return false;
    return true;
  });
}

function pintarCatalogo() {
  const tipos = [...new Set(modelos.map((m) => m.tipo).filter(Boolean))];
  const talles = [...new Set(modelos.flatMap((m) => Object.keys(unidadesPorTalle(m))))].sort();
  raiz.innerHTML = `
    <section class="p-hero ${tienda.portadaFoto ? "con-portada" : ""}">
      ${tienda.portadaFoto ? `<img class="p-portada" alt="" data-foto="${esc(tienda.portadaFoto)}">` : ""}
      <div class="p-hero-texto"><h1>${esc(tienda.titulo || "Nuestra colección")}</h1>
      <p>${esc(tienda.texto || (tienda.rubro === "caballero" ? "Elegí tu traje, mirá la disponibilidad para tu fecha y pedí tu cita de prueba." : tienda.rubro === "dama" ? "Elegí tu vestido, mirá la disponibilidad para tu fecha y pedí tu cita de prueba." : "Elegí tu modelo, mirá la disponibilidad para tu fecha y pedí tu cita de prueba."))}</p></div>
    </section>
    ${(tienda.galeria || []).length ? `<section class="p-galeria-tienda" aria-label="Galería">${tienda.galeria.map((id) => `<button type="button" class="p-foto-tienda" data-ampliar="${esc(id)}"><img alt="" data-foto="${esc(id)}" loading="lazy"></button>`).join("")}</section>` : ""}
    <section class="p-filtros" aria-label="Filtros">
      <label>Fecha de tu evento<input type="date" data-f="fecha" min="${hoy()}" value="${esc(filtros.fecha)}"></label>
      <label>Talle<select data-f="talle"><option value="">Todos</option>${talles.map((t) => `<option ${t === filtros.talle ? "selected" : ""}>${esc(t)}</option>`).join("")}</select></label>
      <label>Color<input type="search" data-f="color" placeholder="Ej.: rojo" value="${esc(filtros.color)}"></label>
      <label>Tipo<select data-f="tipo"><option value="">Todos</option>${tipos.map((t) => `<option value="${esc(t)}" ${t === filtros.tipo ? "selected" : ""}>${esc(TIPOS[t] || t)}</option>`).join("")}</select></label>
    </section>
    <p class="p-cuenta" data-cuenta></p>
    <section class="p-grilla" data-grilla></section>`;
  ponerFotos(raiz.querySelector(".p-hero"));
  const gal = raiz.querySelector(".p-galeria-tienda");
  if (gal) {
    ponerFotos(gal);
    gal.querySelectorAll("[data-ampliar]").forEach((b) => b.addEventListener("click", async () => {
      const url = await foto(b.dataset.ampliar);
      if (!url) return;
      const d = document.createElement("dialog");
      d.className = "p-visor";
      d.innerHTML = `<img alt="" src="${esc(url)}"><button type="button" aria-label="Cerrar">✕</button>`;
      document.body.appendChild(d);
      d.addEventListener("close", () => d.remove());
      d.addEventListener("click", () => d.close());
      d.showModal();
    }));
  }
  const pintarGrilla = () => {
    const lista = visibles();
    raiz.querySelector("[data-cuenta]").textContent = filtros.fecha
      ? `${lista.length} modelo(s) con disponibilidad para el ${fmtFecha(filtros.fecha)}${filtros.talle ? ` en talle ${filtros.talle}` : ""}.`
      : `${lista.length} modelo(s). Elegí la fecha de tu evento para ver sólo lo disponible.`;
    const g = raiz.querySelector("[data-grilla]");
    g.innerHTML = lista.length
      ? lista.map((m) => `<article class="p-tarjeta" data-m="${esc(m.id)}" tabindex="0" role="button" aria-label="${esc(m.nombre)}">
          <div class="p-foto">${miniatura(m) ? `<img alt="${esc(m.nombre)}" src="${esc(miniatura(m))}" loading="lazy">` : `<img alt="${esc(m.nombre)}" data-foto="${esc((m.fotos || [])[0] || "")}" loading="lazy">`}</div>
          <div class="p-info"><h3>${esc(m.nombre)}</h3><p>${esc(TIPOS[m.tipo] || m.tipo || "")}${(m.colores || []).length ? ` · ${esc(m.colores.slice(0, 3).join(", "))}` : ""}</p>
          <p class="p-precio">${m.precioDesde ? `desde ${esc(fmtGs(m.precioDesde))}` : "Consultar precio"}</p>
          ${filtros.fecha ? `<p class="p-talles">Talles libres: ${esc(tallesLibres(m, filtros.fecha).join(", ") || "—")}</p>` : `<p class="p-talles">Talles: ${esc(Object.keys(unidadesPorTalle(m)).join(", ") || "—")}</p>`}</div>
        </article>`).join("")
      : `<p class="p-vacio">No hay modelos con esos filtros. Probá con otra fecha o talle, o escribinos: puede que tengamos algo para vos.</p>`;
    g.querySelectorAll("[data-m]").forEach((a) => {
      const abrir = () => abrirModelo(modelos.find((m) => m.id === a.dataset.m));
      a.addEventListener("click", abrir);
      a.addEventListener("keydown", (e) => { if (e.key === "Enter") abrir(); });
    });
    ponerFotos(g);
  };
  raiz.querySelectorAll("[data-f]").forEach((x) => x.addEventListener("input", () => { filtros[x.dataset.f] = x.value; pintarGrilla(); }));
  pintarGrilla();
}

function dialogo(html) {
  const d = document.createElement("dialog");
  d.className = "p-dialogo";
  d.innerHTML = `<button type="button" class="p-cerrar" aria-label="Cerrar">×</button><div class="p-dialogo-cuerpo">${html}</div>`;
  document.body.appendChild(d);
  d.querySelector(".p-cerrar").addEventListener("click", () => d.close());
  d.addEventListener("close", () => d.remove());
  d.addEventListener("click", (e) => { if (e.target === d) d.close(); });
  d.showModal();
  return d;
}

function abrirModelo(m) {
  if (!m) return;
  const talles = Object.keys(unidadesPorTalle(m));
  const d = dialogo(`
    <div class="p-modelo">
      <div class="p-galeria">${(m.fotos || []).length ? m.fotos.map((f) => `<div class="p-foto"><img alt="${esc(m.nombre)}" data-foto="${esc(f)}"></div>`).join("") : '<div class="p-foto sin-foto"></div>'}</div>
      <div class="p-modelo-info">
        <h2>${esc(m.nombre)}</h2>
        <p class="p-tipo">${esc(TIPOS[m.tipo] || m.tipo || "")}${m.disenador ? ` · ${esc(m.disenador)}` : ""}</p>
        ${m.descripcion ? `<p>${esc(m.descripcion)}</p>` : ""}
        <p class="p-precio">${m.precioDesde ? `Alquiler desde ${esc(fmtGs(m.precioDesde))}` : "Consultar precio"}${m.precioVenta ? ` · Venta ${esc(fmtGs(m.precioVenta))}` : ""}</p>
        ${(m.colores || []).length ? `<p>Colores: ${esc(m.colores.join(", "))}</p>` : ""}
        <label>Fecha de tu evento<input type="date" data-fecha min="${hoy()}" value="${esc(filtros.fecha)}"></label>
        <div class="p-talles-lista" data-talles></div>
        <div class="p-acciones">
          <button type="button" class="p-btn" data-pedir="cita">Pedir cita de prueba</button>
          <button type="button" class="p-btn p-btn-sec" data-pedir="prereserva">Pre-reservar</button>
        </div>
        <p class="p-pista">La disponibilidad es orientativa: la tienda te confirma por WhatsApp.</p>
      </div>
    </div>`);
  let talleElegido = filtros.talle || "";
  const pintarTalles = () => {
    const fecha = d.querySelector("[data-fecha]").value;
    d.querySelector("[data-talles]").innerHTML = talles.length
      ? `<p>${fecha ? `Disponibilidad para el ${esc(fmtFecha(fecha))}:` : "Talles:"}</p>${talles.map((t) => {
          const libre = libreEnFecha(m, fecha, t);
          return `<button type="button" class="p-talle ${libre ? "" : "ocupado"} ${t === talleElegido ? "elegido" : ""}" data-t="${esc(t)}" ${libre ? "" : "disabled"} title="${libre ? "Disponible" : "Ocupado para esa fecha"}">${esc(t)}</button>`;
        }).join("")}`
      : "<p>Consultá talles disponibles.</p>";
    d.querySelectorAll("[data-t]").forEach((b) => b.addEventListener("click", () => { talleElegido = b.dataset.t; pintarTalles(); }));
  };
  d.querySelector("[data-fecha]").addEventListener("input", pintarTalles);
  pintarTalles();
  ponerFotos(d);
  d.querySelectorAll("[data-pedir]").forEach((b) => b.addEventListener("click", () => {
    const cuerpo = d.querySelector(".p-dialogo-cuerpo");
    formularioSolicitud(cuerpo, conexion, { tipo: b.dataset.pedir, modeloId: m.id, modeloNombre: m.nombre, talle: talleElegido, fechaEvento: d.querySelector("[data-fecha]").value });
  }));
}

function seccion(nombre) {
  document.querySelectorAll("[data-seccion]").forEach((b) => b.classList.toggle("activo", b.dataset.seccion === nombre));
  if (nombre === "catalogo") return pintarCatalogo();
  if (nombre === "cita") {
    raiz.innerHTML = '<section class="p-panel"></section>';
    return formularioSolicitud(raiz.firstElementChild, conexion, { tipo: "cita", fechaEvento: filtros.fecha });
  }
  raiz.innerHTML = '<section class="p-panel"></section>';
  vistaSeguimiento(raiz.firstElementChild, conexion);
}

const HEX = (v) => (/^#[0-9a-f]{6}$/i.test(String(v || "")) ? v : "");
const httpsSeguro = (u) => { try { const x = new URL(u); return x.protocol === "https:" ? x.href : ""; } catch { return ""; } };
/** Mezcla un color con blanco (p>0) o negro (p<0) para obtener variantes claras y oscuras. */
function mezclar(hex, p) {
  const n = parseInt(hex.slice(1), 16);
  const c = [n >> 16, (n >> 8) & 255, n & 255].map((v) => Math.round(p >= 0 ? v + (255 - v) * p : v * (1 + p)));
  return "#" + c.map((v) => v.toString(16).padStart(2, "0")).join("");
}
const ICONOS_RED = {
  instagram: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="5" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="12" cy="12" r="4" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="17.5" cy="6.5" r="1.2" fill="currentColor"/></svg>',
  facebook: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M14 8h3V4h-3c-2.8 0-4 1.8-4 4.3V10H7v4h3v8h4v-8h3l1-4h-4V8.6c0-.4.3-.6.6-.6z"/></svg>',
  tiktok: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M16 3c.4 2.3 1.9 3.8 4 4v3.2c-1.5 0-2.9-.4-4-1.2V15a6 6 0 1 1-6-6v3.3a2.7 2.7 0 1 0 2.7 2.7V3z"/></svg>',
  web: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2"/><path d="M3 12h18M12 3c3 3.5 3 14.5 0 18M12 3c-3 3.5-3 14.5 0 18" fill="none" stroke="currentColor" stroke-width="2"/></svg>',
  whatsapp: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm5.3 14.2c-.2.6-1.3 1.2-1.8 1.2-.5.1-1 .2-3.3-.7-2.8-1.1-4.5-3.9-4.7-4.1-.1-.2-1.1-1.5-1.1-2.9s.7-2 1-2.3c.2-.3.5-.3.7-.3h.5c.2 0 .4 0 .6.5l.9 2.1c.1.2.1.4 0 .5l-.4.6-.3.3c-.1.2-.3.3-.1.6.2.3.8 1.3 1.7 2.1 1.2 1 2.1 1.3 2.4 1.5.3.1.5.1.6-.1l.9-1c.2-.3.4-.2.6-.1l2 1c.3.1.5.2.5.3.1.1.1.7-.2 1.3z"/></svg>',
};
function aplicarMarca() {
  const col = tienda.colores || {};
  const r = document.documentElement.style;
  const oscuro = HEX(col.oscuro), acento = HEX(col.acento), dorado = HEX(col.dorado);
  if (oscuro) { r.setProperty("--oscuro", oscuro); document.querySelector('meta[name="theme-color"]')?.setAttribute("content", oscuro); }
  if (acento) { r.setProperty("--acento", acento); r.setProperty("--acento-fuerte", mezclar(acento, -0.15)); }
  if (dorado) { r.setProperty("--oro", dorado); r.setProperty("--oro-claro", mezclar(dorado, 0.35)); }
  if (tienda.logoFoto) foto(tienda.logoFoto).then((u) => { if (u) { const img = document.querySelector(".p-marca img"); img.src = u; img.classList.add("logo-tienda"); } });
  const redes = Object.entries(tienda.redes || {}).map(([k, u]) => [k, httpsSeguro(u)]).filter(([k, u]) => u && ICONOS_RED[k]);
  const wa = String(tienda.whatsapp || "").replace(/\D/g, "");
  const numWa = wa ? (wa.startsWith("595") ? wa : "595" + wa.replace(/^0/, "")) : "";
  const nombresRed = { instagram: "Instagram", facebook: "Facebook", tiktok: "TikTok", web: "Sitio web" };
  if (redes.length) {
    const nav = document.createElement("nav");
    nav.className = "p-redes";
    nav.setAttribute("aria-label", "Redes sociales");
    nav.innerHTML = redes.map(([k, u]) => `<a href="${esc(u)}" target="_blank" rel="noopener" title="${nombresRed[k]}" aria-label="${nombresRed[k]}">${ICONOS_RED[k]}</a>`).join("");
    document.querySelector(".p-pie").prepend(nav);
  }
  if (numWa) {
    const a = document.createElement("a");
    a.className = "p-wa";
    a.href = `https://wa.me/${numWa}?text=${encodeURIComponent(`Hola ${tienda.nombre || ""}, vi el catálogo web y quiero consultar.`)}`;
    a.target = "_blank";
    a.rel = "noopener";
    a.title = "Escribinos por WhatsApp";
    a.setAttribute("aria-label", "Escribinos por WhatsApp");
    a.innerHTML = ICONOS_RED.whatsapp;
    document.body.appendChild(a);
  }
}

async function iniciar() {
  raiz.innerHTML = '<p class="p-cargando">Cargando la colección…</p>';
  try {
    conexion = await conectar();
    if (!conexion.empresa) throw new Error("Este enlace no indica qué tienda mostrar. Pedile a la tienda su enlace del catálogo (está en Configuración → Empresa y general).");
    const docs = await conexion.listar("catalogo");
    tienda = docs.find((d) => d.id === "_tienda") || {};
    modelos = docs.filter((d) => !d.id.startsWith("_") && d.activo !== false && !d.anulado).sort((a, b) => String(a.nombre).localeCompare(String(b.nombre), "es"));
  } catch (e) {
    raiz.innerHTML = `<p class="p-vacio">${esc(e.message || "No se pudo cargar el catálogo.")}</p>`;
    return;
  }
  aplicarMarca();
  if (tienda.nombre) {
    document.querySelector("[data-tienda-nombre]").textContent = tienda.nombre;
    document.title = `${tienda.nombre} · Catálogo`;
  }
  if (tienda.horarios) document.querySelector("[data-tienda-horarios]").textContent = tienda.horarios;
    document.querySelector("[data-tienda-pie]").textContent = [tienda.nombre, tienda.direccionLocal || tienda.direccion, tienda.whatsapp && `WhatsApp ${tienda.whatsapp}`].filter(Boolean).join(" · ");
    const llegar = httpsSeguro(tienda.mapsUrl || "") || enlaceMaps({ direccion: tienda.direccionLocal || tienda.direccion || "", lat: tienda.lat, lng: tienda.lng });
    if (llegar) {
      const a = document.createElement("a");
      a.href = llegar;
      a.target = "_blank";
      a.rel = "noopener";
      a.className = "p-llegar";
      a.textContent = "Cómo llegar (Google Maps)";
      document.querySelector("[data-tienda-pie]").after(a);
    }
  if (tienda.activo === false) {
    raiz.innerHTML = `<p class="p-vacio">El catálogo web de ${esc(tienda.nombre || "esta tienda")} no está disponible en este momento.${tienda.whatsapp ? ` Escribinos por WhatsApp al ${esc(tienda.whatsapp)}.` : ""}</p>`;
    return;
  }
  document.querySelectorAll("[data-seccion]").forEach((b) => b.addEventListener("click", () => seccion(b.dataset.seccion)));
  const inicial = new URLSearchParams(location.search).get("ver");
  seccion(["cita", "seguimiento"].includes(inicial) ? inicial : "catalogo");
}

iniciar();
