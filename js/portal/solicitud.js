// Formulario público: pedido de cita, pre-reserva o consulta. Crea publico/{e}/solicitudes/{id}.
// Protección básica contra abuso: campo trampa para bots, límite de 3 envíos por hora en este navegador
// y tamaños máximos (las reglas de Firestore validan lo mismo del lado del servidor).

import { limpiarSolicitud } from "./datos.js";
import { esc } from "../nucleo/utils.js";

const CLAVE_ENVIOS = "va:portalEnvios";
const TEXTOS = {
  cita: { titulo: "Pedir cita de prueba", boton: "Pedir cita", pista: "Te escribimos por WhatsApp para confirmar día y hora." },
  prereserva: { titulo: "Pre-reservar", boton: "Enviar pre-reserva", pista: "La reserva queda firme cuando la tienda la confirma y abonás la seña." },
  consulta: { titulo: "Consulta", boton: "Enviar consulta", pista: "Te respondemos por WhatsApp." },
};

function puedeEnviar() {
  const hace1h = Date.now() - 3600000;
  const envios = (JSON.parse(localStorage.getItem(CLAVE_ENVIOS) || "[]") || []).filter((t) => t > hace1h);
  return envios.length < 3;
}
function registrarEnvio() {
  const hace1h = Date.now() - 3600000;
  const envios = (JSON.parse(localStorage.getItem(CLAVE_ENVIOS) || "[]") || []).filter((t) => t > hace1h);
  envios.push(Date.now());
  localStorage.setItem(CLAVE_ENVIOS, JSON.stringify(envios));
}

/** Pinta el formulario dentro de `cont`. inicial = { tipo, modeloId, modeloNombre, talle, fechaEvento } */
export function formularioSolicitud(cont, conexion, inicial = {}, { alEnviar } = {}) {
  const tipo = inicial.tipo || "cita";
  const t = TEXTOS[tipo] || TEXTOS.consulta;
  cont.innerHTML = `
    <form class="p-form" novalidate>
      <h2>${esc(t.titulo)}</h2>
      ${inicial.modeloNombre ? `<p class="p-elegido">Modelo: <strong>${esc(inicial.modeloNombre)}</strong>${inicial.talle ? ` · talle ${esc(inicial.talle)}` : ""}</p>` : ""}
      <div class="p-grid">
        <label>Tu nombre *<input name="nombre" required minlength="2" maxlength="80" autocomplete="name"></label>
        <label>WhatsApp *<input name="telefono" required maxlength="20" inputmode="tel" autocomplete="tel" placeholder="0981 123 456"></label>
        <label>Correo (opcional)<input name="email" type="email" maxlength="100" autocomplete="email"></label>
        <label>Fecha del evento<input name="fechaEvento" type="date" value="${esc(inicial.fechaEvento || "")}"></label>
        <label class="p-ancho">Evento (opcional)<input name="evento" maxlength="120" placeholder="Ej.: Boda de Ana y Juan · Colación 2027"></label>
        ${tipo !== "consulta" ? `<label class="p-ancho">¿Qué días u horarios te quedan bien?<input name="preferenciaCita" maxlength="60" placeholder="Ej.: sábados a la mañana"></label>` : ""}
        <label class="p-ancho">Mensaje (opcional)<textarea name="mensaje" maxlength="600" rows="3"></textarea></label>
        <label class="p-trampa" aria-hidden="true">No completar<input name="sitio" tabindex="-1" autocomplete="off"></label>
      </div>
      <label class="p-consent"><input type="checkbox" name="acepto" required> Acepto que la tienda use estos datos sólo para contactarme por este pedido.</label>
      <p class="p-pista">${esc(t.pista)}</p>
      <div class="p-error" role="alert" hidden></div>
      <button type="submit" class="p-btn">${esc(t.boton)}</button>
    </form>`;
  const form = cont.querySelector("form");
  const error = cont.querySelector(".p-error");
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    error.hidden = true;
    const f = Object.fromEntries(new FormData(form).entries());
    const boton = form.querySelector("button[type=submit]");
    try {
      if (f.sitio) throw new Error("No se pudo enviar.");
      if (!f.acepto) throw new Error("Tenés que aceptar el uso de tus datos para que te contactemos.");
      if (!puedeEnviar()) throw new Error("Ya enviaste varios pedidos. Esperá un rato o escribinos por WhatsApp.");
      const doc = limpiarSolicitud({ ...f, tipo, modeloId: inicial.modeloId, modeloNombre: inicial.modeloNombre, talle: inicial.talle });
      boton.disabled = true;
      await conexion.crearSolicitud(doc);
      registrarEnvio();
      cont.innerHTML = `<div class="p-ok"><h2>¡Listo, ${esc(doc.nombre.split(" ")[0])}!</h2><p>Recibimos tu pedido. ${esc(t.pista)}</p></div>`;
      alEnviar?.(doc);
    } catch (err) {
      const msg = String(err?.code || "").includes("permission") ? "La tienda no está recibiendo pedidos por la web en este momento. Escribinos por WhatsApp." : err.message || String(err);
      error.textContent = msg;
      error.hidden = false;
      boton.disabled = false;
    }
  });
}
