// Panel de firma en pantalla (dedo, lápiz o mouse). Es un respaldo: la firma con valor legal es la del
// contrato y el pagaré impresos. Devuelve { vacia(), dataUrl(), limpiar() }.

import { icon } from "../../nucleo/ui.js";

export function panelFirma(cont, { etiqueta = "Firma de la clienta" } = {}) {
  cont.innerHTML = `
    <div class="firma-panel" title="Firmá con el dedo, un lápiz táctil o el mouse. Es un respaldo de la entrega: el contrato y el pagaré se firman en papel.">
      <div class="firma-cab"><span>${etiqueta}</span><button type="button" class="btn btn-fantasma btn-chico" data-limpiar>${icon("undo")}<span>Borrar</span></button></div>
      <canvas width="640" height="180" aria-label="${etiqueta}"></canvas>
    </div>`;
  const canvas = cont.querySelector("canvas");
  const c = canvas.getContext("2d");
  let trazos = 0;
  let dibujando = false;
  const limpiar = () => {
    c.fillStyle = "#fff";
    c.fillRect(0, 0, canvas.width, canvas.height);
    c.strokeStyle = "#e3dccf";
    c.beginPath();
    c.moveTo(20, canvas.height - 36);
    c.lineTo(canvas.width - 20, canvas.height - 36);
    c.stroke();
    trazos = 0;
  };
  const punto = (e) => {
    const r = canvas.getBoundingClientRect();
    return [((e.clientX - r.left) * canvas.width) / r.width, ((e.clientY - r.top) * canvas.height) / r.height];
  };
  canvas.addEventListener("pointerdown", (e) => {
    dibujando = true;
    canvas.setPointerCapture(e.pointerId);
    const [x, y] = punto(e);
    c.strokeStyle = "#1d1a22";
    c.lineWidth = 2.4;
    c.lineCap = "round";
    c.lineJoin = "round";
    c.beginPath();
    c.moveTo(x, y);
    trazos++;
  });
  canvas.addEventListener("pointermove", (e) => {
    if (!dibujando) return;
    const [x, y] = punto(e);
    c.lineTo(x, y);
    c.stroke();
  });
  const fin = () => (dibujando = false);
  canvas.addEventListener("pointerup", fin);
  canvas.addEventListener("pointercancel", fin);
  cont.querySelector("[data-limpiar]").addEventListener("click", limpiar);
  limpiar();
  return {
    vacia: () => trazos === 0,
    limpiar,
    dataUrl: () => canvas.toDataURL("image/png"),
    imagen: () => {
      const dataUrl = canvas.toDataURL("image/png");
      return { dataUrl, ancho: canvas.width, alto: canvas.height, bytes: Math.round((dataUrl.length * 3) / 4) };
    },
  };
}
