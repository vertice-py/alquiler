// Códigos QR propios, sin librerías externas.
//  - qrSVG(texto): genera el QR (modo byte, corrección M, versiones 1 a 10: hasta ~200 caracteres) como SVG.
//  - escanearCodigo(): abre la cámara y lee QR / código de barras con BarcodeDetector (Chrome, Edge, Android);
//    si el navegador no lo soporta, ofrece escribir el código a mano o usar un lector USB (que "teclea" el código).
// Algoritmo según ISO/IEC 18004 (estructura basada en la implementación de referencia de Project Nayuki, MIT).

import { abrirModal, icon } from "./ui.js";
import { esc } from "./utils.js";

const ECC_POR_BLOQUE_M = [-1, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26];
const BLOQUES_M = [-1, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5];
const VERSION_MAX = 10;

const bit = (x, i) => ((x >>> i) & 1) !== 0;

function modulosCrudos(ver) {
  let r = (16 * ver + 128) * ver + 64;
  if (ver >= 2) {
    const n = Math.floor(ver / 7) + 2;
    r -= (25 * n - 10) * n - 55;
    if (ver >= 7) r -= 36;
  }
  return r;
}
const codewordsDatos = (ver) => Math.floor(modulosCrudos(ver) / 8) - ECC_POR_BLOQUE_M[ver] * BLOQUES_M[ver];

function gfMul(x, y) {
  let z = 0;
  for (let i = 7; i >= 0; i--) {
    z = (z << 1) ^ ((z >>> 7) * 0x11d);
    z ^= ((y >>> i) & 1) * x;
  }
  return z & 0xff;
}
function rsDivisor(grado) {
  const r = new Array(grado - 1).fill(0).concat([1]);
  let raiz = 1;
  for (let i = 0; i < grado; i++) {
    for (let j = 0; j < r.length; j++) {
      r[j] = gfMul(r[j], raiz);
      if (j + 1 < r.length) r[j] ^= r[j + 1];
    }
    raiz = gfMul(raiz, 0x02);
  }
  return r;
}
function rsResto(datos, divisor) {
  const r = divisor.map(() => 0);
  for (const b of datos) {
    const f = b ^ r.shift();
    r.push(0);
    divisor.forEach((c, i) => (r[i] ^= gfMul(c, f)));
  }
  return r;
}

function posicionesAlineacion(ver) {
  if (ver === 1) return [];
  const n = Math.floor(ver / 7) + 2;
  const tam = ver * 4 + 17;
  const paso = Math.ceil((ver * 4 + 4) / (n * 2 - 2)) * 2;
  const r = [6];
  for (let p = tam - 7; r.length < n; p -= paso) r.splice(1, 0, p);
  return r;
}

/** Devuelve la matriz booleana (true = módulo oscuro) del QR para el texto. */
export function qrMatriz(texto) {
  const bytes = Array.from(new TextEncoder().encode(String(texto)));
  let ver = 1;
  for (; ver <= VERSION_MAX; ver++) if (4 + (ver < 10 ? 8 : 16) + 8 * bytes.length <= codewordsDatos(ver) * 8) break;
  if (ver > VERSION_MAX) throw new Error("Texto demasiado largo para el QR.");
  // Bits de datos
  const bits = [];
  const poner = (v, n) => { for (let i = n - 1; i >= 0; i--) bits.push((v >>> i) & 1); };
  poner(0b0100, 4);
  poner(bytes.length, ver < 10 ? 8 : 16);
  bytes.forEach((b) => poner(b, 8));
  const cap = codewordsDatos(ver) * 8;
  poner(0, Math.min(4, cap - bits.length));
  poner(0, (8 - (bits.length % 8)) % 8);
  for (let p = 0xec; bits.length < cap; p ^= 0xec ^ 0x11) poner(p, 8);
  const datos = [];
  for (let i = 0; i < bits.length; i += 8) datos.push(bits.slice(i, i + 8).reduce((a, b) => (a << 1) | b, 0));
  // Corrección de errores e intercalado
  const nBloques = BLOQUES_M[ver];
  const eccLen = ECC_POR_BLOQUE_M[ver];
  const crudos = Math.floor(modulosCrudos(ver) / 8);
  const cortos = nBloques - (crudos % nBloques);
  const largoCorto = Math.floor(crudos / nBloques);
  const div = rsDivisor(eccLen);
  const bloques = [];
  for (let i = 0, k = 0; i < nBloques; i++) {
    const dat = datos.slice(k, k + largoCorto - eccLen + (i < cortos ? 0 : 1));
    k += dat.length;
    const ecc = rsResto(dat, div);
    if (i < cortos) dat.push(0);
    bloques.push(dat.concat(ecc));
  }
  const final = [];
  for (let i = 0; i < bloques[0].length; i++) bloques.forEach((b, j) => { if (i !== largoCorto - eccLen || j >= cortos) final.push(b[i]); });

  const tam = ver * 4 + 17;
  const m = Array.from({ length: tam }, () => new Array(tam).fill(false));
  const fn = Array.from({ length: tam }, () => new Array(tam).fill(false));
  const set = (x, y, v) => { m[y][x] = v; fn[y][x] = true; };
  for (let i = 0; i < tam; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
  for (const [cx, cy] of [[3, 3], [tam - 4, 3], [3, tam - 4]]) {
    for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
      const d = Math.max(Math.abs(dx), Math.abs(dy));
      const x = cx + dx, y = cy + dy;
      if (x >= 0 && x < tam && y >= 0 && y < tam) set(x, y, d !== 2 && d !== 4);
    }
  }
  const al = posicionesAlineacion(ver);
  al.forEach((x, i) => al.forEach((y, j) => {
    if ((i === 0 && j === 0) || (i === 0 && j === al.length - 1) || (i === al.length - 1 && j === 0)) return;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) set(x + dx, y + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
  }));
  const formato = (mask) => {
    const d = (0 << 3) | mask; // nivel M = 00
    let r = d;
    for (let i = 0; i < 10; i++) r = (r << 1) ^ ((r >>> 9) * 0x537);
    const b = ((d << 10) | r) ^ 0x5412;
    for (let i = 0; i <= 5; i++) set(8, i, bit(b, i));
    set(8, 7, bit(b, 6)); set(8, 8, bit(b, 7)); set(7, 8, bit(b, 8));
    for (let i = 9; i < 15; i++) set(14 - i, 8, bit(b, i));
    for (let i = 0; i < 8; i++) set(tam - 1 - i, 8, bit(b, i));
    for (let i = 8; i < 15; i++) set(8, tam - 15 + i, bit(b, i));
    set(8, tam - 8, true);
  };
  formato(0);
  if (ver >= 7) {
    let r = ver;
    for (let i = 0; i < 12; i++) r = (r << 1) ^ ((r >>> 11) * 0x1f25);
    const b = (ver << 12) | r;
    for (let i = 0; i < 18; i++) { const a = tam - 11 + (i % 3), c = Math.floor(i / 3); set(a, c, bit(b, i)); set(c, a, bit(b, i)); }
  }
  // Datos en zigzag
  let i = 0;
  for (let der = tam - 1; der >= 1; der -= 2) {
    if (der === 6) der = 5;
    for (let v = 0; v < tam; v++) for (let j = 0; j < 2; j++) {
      const x = der - j;
      const y = ((der + 1) & 2) === 0 ? tam - 1 - v : v;
      if (!fn[y][x] && i < final.length * 8) { m[y][x] = bit(final[i >>> 3], 7 - (i & 7)); i++; }
    }
  }
  const mascara = (k, x, y) => [
    (x + y) % 2 === 0, y % 2 === 0, x % 3 === 0, (x + y) % 3 === 0,
    (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0, ((x * y) % 2) + ((x * y) % 3) === 0,
    (((x * y) % 2) + ((x * y) % 3)) % 2 === 0, (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
  ][k];
  const aplicar = (k) => { for (let y = 0; y < tam; y++) for (let x = 0; x < tam; x++) if (!fn[y][x] && mascara(k, x, y)) m[y][x] = !m[y][x]; };
  const penalidad = () => {
    let p = 0;
    for (let a = 0; a < 2; a++) for (let y = 0; y < tam; y++) {
      let run = 1;
      for (let x = 1; x <= tam; x++) {
        const prev = a ? m[x - 1]?.[y] : m[y][x - 1];
        const cur = x < tam ? (a ? m[x][y] : m[y][x]) : null;
        if (cur === prev) run++;
        else { if (run >= 5) p += 3 + run - 5; run = 1; }
      }
    }
    for (let y = 0; y < tam - 1; y++) for (let x = 0; x < tam - 1; x++) { const c = m[y][x]; if (c === m[y][x + 1] && c === m[y + 1][x] && c === m[y + 1][x + 1]) p += 3; }
    const oscuros = m.flat().filter(Boolean).length;
    p += Math.floor(Math.abs(oscuros * 20 - tam * tam * 10) / (tam * tam)) * 10;
    return p;
  };
  let mejor = 0, minimo = Infinity;
  for (let k = 0; k < 8; k++) {
    aplicar(k); formato(k);
    const p = penalidad();
    if (p < minimo) { minimo = p; mejor = k; }
    aplicar(k);
  }
  aplicar(mejor); formato(mejor);
  return m;
}

/** SVG del QR (con zona de silencio). tamano en px. */
export function qrSVG(texto, { tamano = 160, margen = 4 } = {}) {
  const m = qrMatriz(texto);
  const n = m.length + margen * 2;
  let d = "";
  m.forEach((fila, y) => fila.forEach((v, x) => { if (v) d += `M${x + margen},${y + margen}h1v1h-1z`; }));
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n} ${n}" width="${tamano}" height="${tamano}" shape-rendering="crispEdges" role="img" aria-label="QR ${esc(texto)}"><rect width="${n}" height="${n}" fill="#fff"/><path d="${d}" fill="#000"/></svg>`;
}

/**
 * Pide un código: cámara (si hay BarcodeDetector) o escritura manual / lector USB.
 * Devuelve el texto leído o null si se canceló.
 */
export function escanearCodigo({ titulo = "Escanear código" } = {}) {
  return new Promise((resolve) => {
    let stream = null;
    let activo = true;
    let resuelto = false;
    const terminar = (v) => {
      if (resuelto) return;
      resuelto = true;
      activo = false;
      stream?.getTracks().forEach((t) => t.stop());
      resolve(v);
    };
    const soporta = "BarcodeDetector" in window && navigator.mediaDevices?.getUserMedia;
    const modal = abrirModal({
      titulo,
      ancho: "sm",
      contenido: `
        ${soporta ? `<div class="escaner"><video playsinline muted></video><div class="escaner-marco"></div></div>` : `<p class="ayuda">${icon("info")} Este navegador no lee códigos con la cámara. Escribí el código o usá un lector USB.</p>`}
        <div class="campo"><label for="codigo-manual">Código</label><input id="codigo-manual" type="text" autocomplete="off" placeholder="Escaneá o escribí el código y Enter"></div>`,
      acciones: [{ texto: "Cancelar" }, { texto: "Usar código", clase: "btn-primario", onClick: ({ cuerpo }) => { const v = cuerpo.querySelector("#codigo-manual").value.trim(); if (!v) throw new Error("Escribí el código."); terminar(v); } }],
      alCerrar: () => terminar(null),
    });
    const input = modal.cuerpo.querySelector("#codigo-manual");
    input.addEventListener("keydown", (e) => { if (e.key === "Enter" && input.value.trim()) { e.preventDefault(); const v = input.value.trim(); terminar(v); modal.cerrar(); } });
    if (!soporta) return;
    const video = modal.cuerpo.querySelector("video");
    navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } }).then(async (s) => {
      stream = s;
      if (!activo) return terminar(null);
      video.srcObject = s;
      await video.play().catch(() => {});
      const det = new window.BarcodeDetector({ formats: ["qr_code", "code_128", "code_39", "ean_13"] });
      const ciclo = async () => {
        if (!activo) return;
        try {
          const r = await det.detect(video);
          if (r.length) { const v = r[0].rawValue; terminar(v); modal.cerrar(); return; }
        } catch { /* cuadro no listo */ }
        setTimeout(ciclo, 250);
      };
      ciclo();
    }).catch(() => {
      modal.cuerpo.querySelector(".escaner")?.replaceWith(Object.assign(document.createElement("p"), { className: "ayuda", textContent: "No se pudo abrir la cámara (permiso denegado o sin cámara). Escribí el código." }));
    });
  });
}
