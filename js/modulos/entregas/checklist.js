// Tabla de checklist de prendas y accesorios con escaneo (salida y devolución).
// En la devolución cada fila además tiene estado (ok / faltante / dañado) y daños de la tabla de penalidades.

import { esc, fmtGs } from "../../nucleo/utils.js";
import { icon, toast, abrirModal } from "../../nucleo/ui.js";
import { escanearCodigo } from "../../nucleo/qr.js";
import { marcarEscaneo, montoDano } from "./servicio.js";

const ESTADOS = [
  { value: "ok", label: "Bien" },
  { value: "dañado", label: "Dañado" },
  { value: "faltante", label: "Faltante" },
];

/**
 * cont: elemento; items: lista mutable; opciones: { devolucion, danosTabla, alCambiar }
 * Devuelve { pintar(), escanear() }.
 */
export function checklist(cont, items, { devolucion = false, danosTabla = [], alCambiar } = {}) {
  const pintar = () => {
    const listos = items.filter((i) => i.escaneado).length;
    cont.innerHTML = `
      <div class="checklist-cab">
        <strong>Prendas y accesorios</strong>
        <span class="tenue">${listos} de ${items.length} verificados</span>
        <button type="button" class="btn btn-secundario btn-chico" data-escanear title="Abrí la cámara o usá un lector USB: cada código escaneado marca su fila. Si el código no se puede leer, tildá la fila a mano.">${icon("scan")}<span>Escanear</span></button>
      </div>
      <table class="tabla checklist">
        <thead><tr><th>✓</th><th>Código</th><th>Descripción</th><th class="der">Cant.</th>${devolucion ? "<th>Estado</th><th>Daños</th>" : ""}</tr></thead>
        <tbody>${items
          .map((it, i) => {
            const danos = (it.danos || []).reduce((s, d) => s + (Number(d.monto) || 0), 0);
            return `<tr class="${it.escaneado ? "fila-ok" : ""}">
              <td><input type="checkbox" data-check="${i}" ${it.escaneado ? "checked" : ""} title="Marcá la fila cuando tengas la pieza en la mano (o escaneala)."></td>
              <td><code>${esc(it.codigo || "—")}</code></td>
              <td>${esc(it.descripcion || "")}${it.kit ? ` <small class="tenue">(${esc(it.kit)})</small>` : ""}</td>
              <td class="der">${esc(String(it.cantidad || 1))}</td>
              ${devolucion ? `<td><select data-estado="${i}" title="Bien: volvió como salió (el desgaste normal no se cobra). Dañado: cargá el daño de la tabla. Faltante: no volvió; se cobra el valor de reposición.">${ESTADOS.map((e) => `<option value="${e.value}" ${it.estado === e.value ? "selected" : ""}>${e.label}</option>`).join("")}</select></td>
              <td>${it.estado === "dañado" || it.estado === "faltante" ? `<button type="button" class="btn btn-fantasma btn-chico" data-danos="${i}">${icon("alert")}<span>${danos ? esc(fmtGs(danos)) : "Cargar"}</span></button>` : ""}</td>` : ""}
            </tr>`;
          })
          .join("")}</tbody>
      </table>`;
    cont.querySelector("[data-escanear]").addEventListener("click", escanear);
    cont.querySelectorAll("[data-check]").forEach((c) => c.addEventListener("change", () => { items[+c.dataset.check].escaneado = c.checked; pintar(); alCambiar?.(); }));
    cont.querySelectorAll("[data-estado]").forEach((s) => s.addEventListener("change", () => {
      const it = items[+s.dataset.estado];
      it.estado = s.value;
      if (s.value === "ok") it.danos = [];
      if (s.value === "faltante" && !(it.danos || []).length) {
        const perdida = danosTabla.find((d) => d.id === (it.tipo === "unidad" ? "perdida_total" : "accesorio_perdido"));
        if (perdida) it.danos = [{ tipoDanoId: perdida.id, nombre: perdida.nombre, descripcion: perdida.nombre, monto: montoDano(perdida, it.valorReposicion) * (Number(it.cantidad) || 1) }];
      }
      pintar();
      alCambiar?.();
    }));
    cont.querySelectorAll("[data-danos]").forEach((b) => b.addEventListener("click", () => editarDanos(items[+b.dataset.danos], danosTabla, () => { pintar(); alCambiar?.(); })));
  };

  async function escanear() {
    for (;;) {
      const codigo = await escanearCodigo({ titulo: "Escanear prenda o accesorio" });
      if (!codigo) break;
      const i = marcarEscaneo(items, codigo);
      if (i >= 0) toast(`${items[i].codigo} verificado.`);
      else toast(`El código ${codigo} no corresponde a esta reserva (o ya estaba marcado).`, "error", 5000);
      pintar();
      alCambiar?.();
      if (items.every((x) => x.escaneado)) break;
    }
  }

  pintar();
  return { pintar, escanear };
}

function editarDanos(item, tabla, listo) {
  const filas = [...(item.danos || [])];
  const cont = document.createElement("div");
  const pintar = () => {
    cont.innerHTML = `
      <p class="ayuda">${icon("info")} Elegí el daño de la tabla (Configuración → Penalidades). El monto se calcula con el valor de reposición de la prenda (${esc(fmtGs(item.valorReposicion || 0))}); podés corregirlo si corresponde.</p>
      <table class="tabla"><thead><tr><th>Daño</th><th>Detalle</th><th class="der">Monto</th><th></th></tr></thead><tbody>
      ${filas.map((d, i) => `<tr>
        <td><select data-tipo="${i}" title="Tipo de daño según la tabla de penalidades.">${tabla.map((t) => `<option value="${esc(t.id)}" ${t.id === d.tipoDanoId ? "selected" : ""}>${esc(t.nombre)}</option>`).join("")}</select></td>
        <td><input type="text" data-desc="${i}" value="${esc(d.descripcion || "")}" maxlength="160" title="Dónde está y cómo es el daño. Ej.: mancha de vino en la falda, lado izquierdo."></td>
        <td class="der"><input type="number" min="0" step="1000" data-monto="${i}" value="${esc(String(d.monto || 0))}" title="Monto a cobrar por este daño, en guaraníes."></td>
        <td><button type="button" class="btn-icon" data-quitar="${i}" title="Quitar">${icon("trash")}</button></td></tr>`).join("") || `<tr><td colspan="4" class="tenue">Sin daños cargados.</td></tr>`}
      </tbody></table>
      <button type="button" class="btn btn-secundario btn-chico" data-agregar>${icon("plus")}<span>Agregar daño</span></button>`;
    cont.querySelector("[data-agregar]").addEventListener("click", () => {
      const t = tabla.find((x) => Number(x.monto) || Number(x.pctReposicion)) || tabla[0] || { id: "otro", nombre: "Otro" };
      filas.push({ tipoDanoId: t.id, nombre: t.nombre, descripcion: "", monto: montoDano(t, item.valorReposicion) });
      pintar();
    });
    cont.querySelectorAll("[data-tipo]").forEach((s) => s.addEventListener("change", () => {
      const t = tabla.find((x) => x.id === s.value) || {};
      Object.assign(filas[+s.dataset.tipo], { tipoDanoId: t.id, nombre: t.nombre, monto: montoDano(t, item.valorReposicion) });
      pintar();
    }));
    cont.querySelectorAll("[data-desc]").forEach((x) => x.addEventListener("input", () => (filas[+x.dataset.desc].descripcion = x.value)));
    cont.querySelectorAll("[data-monto]").forEach((x) => x.addEventListener("input", () => (filas[+x.dataset.monto].monto = Math.max(0, Math.round(Number(x.value) || 0)))));
    cont.querySelectorAll("[data-quitar]").forEach((x) => x.addEventListener("click", () => { filas.splice(+x.dataset.quitar, 1); pintar(); }));
  };
  pintar();
  abrirModal({
    titulo: `Daños · ${item.codigo || item.descripcion}`,
    ancho: "lg",
    contenido: cont,
    acciones: [{ texto: "Cancelar" }, { texto: "Aceptar", clase: "btn-primario", onClick: () => { item.danos = filas; listo(); } }],
  });
}

export function resumenItems(items) {
  return items.map((i) => `${i.codigo || ""} ${i.descripcion || ""}`.trim()).join(", ");
}

