// Google Maps: ubicar direcciones (clientas, sucursales, entregas por delivery) y la "Ruta del día" del chofer.
// La clave es de NAVEGADOR (pública por naturaleza): se guarda en Plataforma → Integraciones y debe estar
// restringida en Google Cloud por referente HTTP a https://vertice-py.github.io/*. El script de Maps se carga
// sólo cuando la empresa lo activó. Sin clave, todo sigue funcionando con la dirección escrita y un enlace a
// Google Maps (que no necesita clave).

import { MAPAS_DEFECTO } from "../config.js";

// ---------- Puro ----------

export function configMapas(ctx) {
  const c = ctx?.params?.mapas || {};
  return { ...MAPAS_DEFECTO, ...c, centro: { ...MAPAS_DEFECTO.centro, ...(c.centro || {}) } };
}

export function mapasActivos(ctx) {
  const c = configMapas(ctx);
  return Boolean(c.activo && /^[A-Za-z0-9_-]{20,}$/.test(String(c.clave || "")));
}

const num = (v) => (v === "" || v === null || v === undefined || !Number.isFinite(Number(v)) ? null : Number(v));

/** Coordenadas válidas o null. */
export function coordenadas(lat, lng) {
  const a = num(lat);
  const b = num(lng);
  if (a === null || b === null || Math.abs(a) > 90 || Math.abs(b) > 180 || (a === 0 && b === 0)) return null;
  return { lat: Math.round(a * 1e6) / 1e6, lng: Math.round(b * 1e6) / 1e6 };
}

/** Texto de búsqueda para Google Maps: coordenadas si hay, si no la dirección (con país por defecto). */
export function consultaLugar({ direccion = "", lat, lng } = {}) {
  const c = coordenadas(lat, lng);
  if (c) return `${c.lat},${c.lng}`;
  const d = String(direccion || "").trim();
  if (!d) return "";
  return /paraguay/i.test(d) ? d : `${d}, Paraguay`;
}

/** Enlace "ver en Google Maps" (no necesita clave). */
export function enlaceMaps(lugar) {
  const q = consultaLugar(lugar);
  return q ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}` : "";
}

/**
 * Enlace de recorrido para el chofer: origen (la tienda) → paradas en orden → última parada.
 * Google Maps admite hasta 9 paradas intermedias por enlace; si hay más, se cortan (se avisa en pantalla).
 */
export function enlaceRuta(paradas, origen = null) {
  const qs = paradas.map(consultaLugar).filter(Boolean);
  if (!qs.length) return "";
  const destino = qs[qs.length - 1];
  const intermedias = qs.slice(0, -1).slice(0, 9);
  const p = new URLSearchParams({ api: "1", destination: destino, travelmode: "driving" });
  const o = origen ? consultaLugar(origen) : "";
  if (o) p.set("origin", o);
  if (intermedias.length) p.set("waypoints", intermedias.join("|"));
  return `https://www.google.com/maps/dir/?${p.toString()}`;
}

// ---------- Navegador ----------

let cargando = null;
/** Carga el script de Google Maps una sola vez. Devuelve window.google.maps o lanza un Error claro. */
export function cargarMaps(ctx) {
  if (window.google?.maps?.Map) return Promise.resolve(window.google.maps);
  if (!mapasActivos(ctx)) return Promise.reject(new Error("Google Maps no está configurado (Plataforma → Integraciones)."));
  if (cargando) return cargando;
  const { clave } = configMapas(ctx);
  cargando = new Promise((resolve, reject) => {
    const cb = `__vaMapsListo${Date.now()}`;
    window[cb] = () => { delete window[cb]; resolve(window.google.maps); };
    window.gm_authFailure = () => reject(new Error("Google rechazó la clave de Maps (revisá que la API esté habilitada y la restricción de referente)."));
    const s = document.createElement("script");
    s.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(clave)}&v=weekly&language=es&region=PY&callback=${cb}`;
    s.async = true;
    s.onerror = () => { cargando = null; reject(new Error("No se pudo cargar Google Maps (sin conexión o bloqueado).")); };
    document.head.appendChild(s);
    setTimeout(() => reject(new Error("Google Maps tardó demasiado en cargar.")), 20000);
  });
  return cargando;
}

/** Dirección → coordenadas con el Geocoder de Maps (requiere también "Geocoding API" habilitada en la clave). */
export async function geocodificar(ctx, direccion) {
  const maps = await cargarMaps(ctx);
  const geocoder = new maps.Geocoder();
  const { results } = await geocoder.geocode({ address: consultaLugar({ direccion }), region: "py" });
  if (!results?.length) throw new Error("No se encontró esa dirección. Ubicala a mano en el mapa.");
  const r = results[0];
  return { direccion: r.formatted_address, lat: r.geometry.location.lat(), lng: r.geometry.location.lng() };
}

/**
 * Ventana para ubicar una dirección en el mapa (buscar, hacer clic o arrastrar el marcador).
 * Devuelve { direccion, lat, lng } o null si se canceló. Sin Maps, ofrece abrir Google Maps y no cambia nada.
 */
export async function elegirUbicacion(ctx, { direccion = "", lat = null, lng = null, titulo = "Ubicar en el mapa" } = {}) {
  const { abrirModal, icon, toast } = await import("./ui.js");
  const { esc } = await import("./utils.js");
  if (!mapasActivos(ctx)) {
    const url = enlaceMaps({ direccion, lat, lng });
    abrirModal({
      titulo,
      contenido: `<p>Google Maps no está configurado. Podés ver la dirección en Google Maps igualmente.</p>
        ${url ? `<p><a class="btn btn-secundario" href="${esc(url)}" target="_blank" rel="noopener">${icon("link")}<span>Abrir en Google Maps</span></a></p>` : ""}
        <p class="ayuda">Para ubicar con el mapa dentro del sistema, el administrador carga la clave en Plataforma → Integraciones → Google Maps.</p>`,
    });
    return null;
  }
  return new Promise((resolve) => {
    let elegido = coordenadas(lat, lng);
    let texto = direccion;
    let resuelto = false;
    const fin = (v) => { if (!resuelto) { resuelto = true; resolve(v); } };
    const cuerpo = document.createElement("div");
    cuerpo.innerHTML = `<div class="mapa-buscar"><input type="text" data-buscar placeholder="Dirección, barrio o lugar" value="${esc(direccion)}"><button type="button" class="btn btn-secundario" data-ir>${icon("search")}<span>Buscar</span></button></div>
      <div class="mapa" data-mapa></div>
      <p class="ayuda" data-coord>${elegido ? `Ubicación: ${elegido.lat}, ${elegido.lng}` : "Hacé clic en el mapa o arrastrá el marcador hasta el lugar exacto."}</p>`;
    abrirModal({
      titulo, ancho: "lg", contenido: cuerpo, alCerrar: () => fin(null),
      acciones: [
        { texto: "Cancelar", onClick: () => fin(null) },
        { texto: "Usar esta ubicación", clase: "btn-primario", icono: "check", onClick: () => { if (!elegido) { toast("Marcá el lugar en el mapa.", "aviso"); return false; } fin({ direccion: texto || cuerpo.querySelector("[data-buscar]").value.trim(), ...elegido }); } },
      ],
    });
    cargarMaps(ctx).then((maps) => {
      const cfg = configMapas(ctx);
      const mapa = new maps.Map(cuerpo.querySelector("[data-mapa]"), { center: elegido || cfg.centro, zoom: elegido ? 16 : cfg.zoom, streetViewControl: false, mapTypeControl: false });
      const marcador = new maps.Marker({ map: mapa, position: elegido || cfg.centro, draggable: true, visible: Boolean(elegido) });
      const poner = (pos, centrar = false) => {
        elegido = coordenadas(pos.lat(), pos.lng());
        marcador.setPosition(pos);
        marcador.setVisible(true);
        if (centrar) { mapa.setCenter(pos); mapa.setZoom(16); }
        cuerpo.querySelector("[data-coord]").textContent = `Ubicación: ${elegido.lat}, ${elegido.lng}`;
      };
      mapa.addListener("click", (e) => poner(e.latLng));
      marcador.addListener("dragend", (e) => poner(e.latLng));
      const buscar = async () => {
        const q = cuerpo.querySelector("[data-buscar]").value.trim();
        if (!q) return;
        try {
          const r = await geocodificar(ctx, q);
          texto = r.direccion;
          poner(new maps.LatLng(r.lat, r.lng), true);
        } catch (e) {
          toast(e.message || "No se pudo buscar la dirección. Ubicala a mano en el mapa.", "aviso", 6000);
        }
      };
      cuerpo.querySelector("[data-ir]").addEventListener("click", buscar);
      cuerpo.querySelector("[data-buscar]").addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); buscar(); } });
    }).catch((e) => {
      cuerpo.querySelector("[data-mapa]").innerHTML = `<div class="alerta alerta-aviso">${icon("alert")}<span>${esc(e.message)}</span></div>`;
    });
  });
}

/**
 * Mapa con paradas numeradas (ruta del día) + lista + enlace de recorrido para el chofer.
 * paradas: [{ titulo, detalle, direccion, lat, lng }]; origen: { direccion, lat, lng } (la sucursal).
 */
export async function mapaParadas(cont, ctx, paradas, { origen = null } = {}) {
  const { icon } = await import("./ui.js");
  const { esc } = await import("./utils.js");
  const ruta = enlaceRuta(paradas, origen);
  cont.innerHTML = `
    ${mapasActivos(ctx) ? `<div class="mapa mapa-ruta" data-mapa></div>` : `<div class="alerta alerta-info">${icon("info")}<span>Sin Google Maps configurado: se muestra la lista con enlaces.</span></div>`}
    <ol class="lista-paradas">${paradas.map((p) => `<li><strong>${esc(p.titulo || "")}</strong> <span>${esc(p.detalle || "")}</span><br><small>${esc(p.direccion || "Sin dirección")}${coordenadas(p.lat, p.lng) ? "" : " · sin ubicar en el mapa"}</small> ${enlaceMaps(p) ? `<a href="${esc(enlaceMaps(p))}" target="_blank" rel="noopener">Ver</a>` : ""}</li>`).join("")}</ol>
    ${ruta ? `<p><a class="btn btn-primario" href="${esc(ruta)}" target="_blank" rel="noopener">${icon("truck")}<span>Abrir recorrido en Google Maps</span></a>${paradas.length > 10 ? ` <small class="ayuda">Google Maps admite 10 paradas por enlace: se incluyen las primeras.</small>` : ""}</p>` : ""}`;
  if (!mapasActivos(ctx)) return;
  try {
    const maps = await cargarMaps(ctx);
    const cfg = configMapas(ctx);
    const mapa = new maps.Map(cont.querySelector("[data-mapa]"), { center: cfg.centro, zoom: cfg.zoom, streetViewControl: false, mapTypeControl: false });
    const limites = new maps.LatLngBounds();
    const o = origen ? coordenadas(origen.lat, origen.lng) : null;
    if (o) { new maps.Marker({ map: mapa, position: o, title: "Tienda", label: { text: "T", color: "#fff" } }); limites.extend(o); }
    paradas.forEach((p, i) => {
      const c = coordenadas(p.lat, p.lng);
      if (!c) return;
      new maps.Marker({ map: mapa, position: c, title: `${i + 1}. ${p.titulo || ""}`, label: String(i + 1) });
      limites.extend(c);
    });
    if (!limites.isEmpty()) mapa.fitBounds(limites, 40);
  } catch (e) {
    const m = cont.querySelector("[data-mapa]");
    if (m) m.innerHTML = `<div class="alerta alerta-aviso">${icon("alert")}<span>${esc(e.message)}</span></div>`;
  }
}
