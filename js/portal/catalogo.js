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
    <section class="p-hero">
      <h1>${esc(tienda.titulo || "Nuestra colección")}</h1>
      <p>${esc(tienda.texto || "Elegí tu vestido, mirá la disponibilidad para tu fecha y pedí tu cita de prueba.")}</p>
    </section>
    <section class="p-filtros" aria-label="Filtros">
      <label>Fecha de tu evento<input type="date" data-f="fecha" min="${hoy()}" value="${esc(filtros.fecha)}"></label>
      <label>Talle<select data-f="talle"><option value="">Todos</option>${talles.map((t) => `<option ${t === filtros.talle ? "selected" : ""}>${esc(t)}</option>`).join("")}</select></label>
      <label>Color<input type="search" data-f="color" placeholder="Ej.: rojo" value="${esc(filtros.color)}"></label>
      <label>Tipo<select data-f="tipo"><option value="">Todos</option>${tipos.map((t) => `<option value="${esc(t)}" ${t === filtros.tipo ? "selected" : ""}>${esc(TIPOS[t] || t)}</option>`).join("")}</select></label>
    </section>
    <p class="p-cuenta" data-cuenta></p>
    <section class="p-grilla" data-grilla></section>`;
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
  if (tienda.nombre) {
    document.querySelector("[data-tienda-nombre]").textContent = tienda.nombre;
    document.title = `${tienda.nombre} · Catálogo`;
  }
  if (tienda.horarios) document.querySelector("[data-tienda-horarios]").textContent = tienda.horarios;
    document.querySelector("[data-tienda-pie]").textContent = [tienda.nombre, tienda.direccionLocal || tienda.direccion, tienda.whatsapp && `WhatsApp ${tienda.whatsapp}`].filter(Boolean).join(" · ");
    const llegar = enlaceMaps({ direccion: tienda.direccionLocal || tienda.direccion || "", lat: tienda.lat, lng: tienda.lng });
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
