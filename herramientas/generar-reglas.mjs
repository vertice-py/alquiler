// Genera firestore.rules a partir del registro de módulos (js/modulos.js).
// Uso:  node herramientas/generar-reglas.mjs [correo-del-administrador-general]
// Sin argumento deja el marcador 'tu_correo@gmail.com' (así se sube al repositorio público);
// la versión con el correo real se pega en la consola de Firebase (o se guarda en reglas-consola.rules, ignorado por git).
//
// Lo que garantizan las reglas:
//  - Sólo entran cuentas de Google verificadas que estén en empresas/{e}/usuarios/{email} con activo != false
//    (o el administrador general). Los permisos salen de empresas/{e}/config/roles.
//  - Toda escritura de negocio va en un lote con su registro empresas/{e}/auditoria/{_aud}, creado en el mismo
//    instante (request.time), por el mismo usuario y que menciona ese documento. La auditoría no se modifica ni se borra.
//  - No hay borrado físico de datos de negocio (se anulan).
//  - El catálogo público sólo expone publico/{e}/catalogo y publico/{e}/fotos (sin datos de personas);
//    las solicitudes del portal sólo se pueden crear, con campos y tamaños fijos.

import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { MODULOS, ESCRITORES_DE_COLECCION, EFECTOS_DE_COLECCION, MODULO_DE_COLECCION } from "../js/modulos.js";

const aqui = dirname(fileURLToPath(import.meta.url));
const correo = (process.argv[2] || "tu_correo@gmail.com").toLowerCase();
const salida = process.argv[2] ? join(aqui, "..", "reglas-consola.rules") : join(aqui, "..", "firestore.rules");

const ESPECIALES = new Set(["config", "usuarios", "publico/solicitudes", "publico/seguimiento", "publico/catalogo", "publico/fotos"]);
const accionesDe = (mod) => MODULOS.find((m) => m.id === mod)?.acciones || [];
const permisos = (mods, acciones) => {
  const lista = [];
  for (const m of mods) for (const a of acciones) if (accionesDe(m).includes(a)) lista.push(`'${m}.${a}'`);
  return lista.length ? `puedeAlguno(e, [${lista.join(", ")}])` : "false";
};
const lectura = (col) => {
  const dueno = MODULO_DE_COLECCION[col];
  const m = MODULOS.find((x) => x.id === dueno);
  return m?.privado ? `puede(e, '${dueno}.ver')` : "miembro(e)";
};

// Quién puede crear / modificar una colección según EFECTOS_DE_COLECCION (dueño + efectos laterales).
// Se arma una sola llamada por grupo para no pasar el límite de 1000 expresiones por regla.
const lista = (ps) => `[${ps.map((p) => `'${p}'`).join(", ")}]`;
const permisosLista = (mods, acciones) => mods.flatMap((m) => acciones.filter((a) => accionesDe(m).includes(a)).map((a) => `${m}.${a}`));
function condCrear(col) {
  const mods = (EFECTOS_DE_COLECCION[col] || []).filter((x) => x.crear).map((x) => x.mod);
  const ps = permisosLista(mods, ["crear", "editar"]);
  return ps.length ? `puedeAlguno(e, ${lista(ps)})` : "false";
}
function condModificar(col) {
  const ef = EFECTOS_DE_COLECCION[col] || [];
  if (!ef.length) return "false";
  const libres = ef.filter((x) => !x.campos).map((x) => x.mod);
  const grupos = {};
  for (const x of ef.filter((y) => y.campos)) (grupos[[...x.campos].sort().join(",")] ||= []).push(x.mod);
  const MOD = ["crear", "editar", "aprobar"], ANU = ["anular", "editar"];
  const partes = [`puedeAlguno(e, anula() ? ${lista(permisosLista(libres, ANU))} : ${lista(permisosLista(libres, MOD))})`];
  for (const [campos, mods] of Object.entries(grupos)) {
    partes.push(`soloCampos(e, anula() ? ${lista(permisosLista(mods, ANU))} : ${lista(permisosLista(mods, MOD))}, ${lista([...campos.split(","), "_aud", "_por", "_en"])})`);
  }
  return partes.join(" || ");
}
function bloqueNegocio(col) {
  const esc = ESCRITORES_DE_COLECCION[col] || [];
  return `
    // ${col} — dueño: ${MODULO_DE_COLECCION[col]}; efectos de: ${esc.filter((x) => x !== MODULO_DE_COLECCION[col]).join(", ") || "—"}
    match /empresas/{e}/${col}/{id} {
      allow read: if ${lectura(col)};
      allow create: if (${condCrear(col)}) && alta() && auditado(e, '${col}/' + id);
      allow update: if (${condModificar(col)})
        && modificacion() && auditado(e, '${col}/' + id);
      allow delete: if false;
    }`;
}

function bloquePublico(col, { lecturaPublica, listaPublica }) {
  const sub = col.split("/")[1];
  const esc = ESCRITORES_DE_COLECCION[col] || [];
  return `
    // ${col} — visible sin login${listaPublica ? "" : " sólo por código (get), sin listado"}. Escriben: ${esc.join(", ")}
    match /publico/{e}/${sub}/{id} {
      allow get: if ${lecturaPublica};
      allow list: if ${listaPublica ? "true" : "miembro(e)"};
      allow create: if (${condCrear(col)}) && auditadoPublico(e, '${col}/' + id);
      allow update: if (${condModificar(col)}) && auditadoPublico(e, '${col}/' + id);
      allow delete: if false;
    }`;
}
const colecciones = Object.keys(ESCRITORES_DE_COLECCION).filter((c) => !ESPECIALES.has(c)).sort();

const reglas = `rules_version = '2';
// GENERADO por herramientas/generar-reglas.mjs desde js/modulos.js — no editar a mano.
service cloud.firestore {
  match /databases/{database}/documents {

    // ---------- Identidad y permisos ----------
    function autenticado() { return request.auth != null && request.auth.token.email_verified == true; }
    function email() { return request.auth.token.email.lower(); }
    function superadmin() { return autenticado() && email() in ['${correo}']; }
    function rutaFicha(e) { return /databases/$(database)/documents/empresas/$(e)/usuarios/$(email()); }
    function miembro(e) { return superadmin() || (autenticado() && exists(rutaFicha(e)) && get(rutaFicha(e)).data.get('activo', true) != false); }
    function rol(e) { return get(rutaFicha(e)).data.rol; }
    function esAdmin(e) { return superadmin() || (miembro(e) && rol(e) == 'admin'); }
    function permisosDe(e) { return get(/databases/$(database)/documents/empresas/$(e)/config/roles).data.roles.get(rol(e), {'permisos': {}}).get('permisos', {}); }
    function puede(e, p) { return esAdmin(e) || (miembro(e) && permisosDe(e).get(p, false) == true); }
    // config/roles sólo guarda los permisos concedidos (valor true): alcanza con que exista alguna de las claves.
    function puedeAlguno(e, ps) { return ps.size() > 0 && (esAdmin(e) || (miembro(e) && permisosDe(e).keys().hasAny(ps))); }
    // Efecto lateral limitado: quien tiene alguno de esos permisos sólo puede cambiar esos campos.
    function soloCampos(e, ps, campos) { return ps.size() > 0 && miembro(e) && permisosDe(e).keys().hasAny(ps) && request.resource.data.diff(resource.data).affectedKeys().hasOnly(campos); }

    // ---------- Auditoría obligatoria en el mismo lote ----------
    // El documento escrito lleva _aud/_por/_en; el registro empresas/{e}/auditoria/{_aud} debe existir DESPUÉS del lote,
    // haberse creado en este mismo instante, por esta misma persona, y mencionar la clave de este documento.
    function auditado(e, clave) {
      let d = request.resource.data;
      let reg = getAfter(/databases/$(database)/documents/empresas/$(e)/auditoria/$(d._aud)).data;
      return d._aud is string && d._por == email() && d._en == request.time
        && reg.fecha == request.time && reg.usuario == email() && clave in reg.rutas;
    }
    // Lo público (publico/{e}/…) lo puede leer cualquiera: no lleva correos ni horas del personal, sólo _aud.
    // Quién y cuándo quedan en el registro de auditoría (que sólo ve quien tiene auditoria.ver).
    function auditadoPublico(e, clave) {
      let d = request.resource.data;
      let reg = getAfter(/databases/$(database)/documents/empresas/$(e)/auditoria/$(d._aud)).data;
      return d._aud is string && !d.keys().hasAny(['_por', '_en', '_creadoPor', '_creadoEn'])
        && reg.fecha == request.time && reg.usuario == email() && clave in reg.rutas;
    }
    function alta() { return request.resource.data._creadoPor == email(); }
    function modificacion() { return !request.resource.data.diff(resource.data).affectedKeys().hasAny(['_creadoPor', '_creadoEn']); }
    function anula() { return request.resource.data.get('anulado', false) == true && resource.data.get('anulado', false) != true; }

    // ---------- Administración general ----------
    match /sistema/{doc} {
      allow read: if superadmin();
      allow write: if false;
    }

    // Índice "en qué empresas tiene ficha cada correo". Cada admin sólo toca la entrada de su empresa.
    match /accesos/{correo} {
      allow get: if autenticado() && (correo == email() || superadmin());
      allow list: if false;
      allow create: if superadmin() || (request.resource.data._empresa is string && esAdmin(request.resource.data._empresa)
        && request.resource.data.empresas.keys().hasOnly([request.resource.data._empresa]));
      allow update: if superadmin() || (request.resource.data._empresa is string && esAdmin(request.resource.data._empresa)
        && request.resource.data.empresas.diff(resource.data.empresas).affectedKeys().hasOnly([request.resource.data._empresa]));
      allow delete: if false;
    }

    // ---------- Empresa ----------
    match /empresas/{e} {
      allow get: if miembro(e);
      allow list: if superadmin();
      allow create: if superadmin() && alta() && auditado(e, 'empresa');
      allow update: if esAdmin(e) && modificacion() && auditado(e, 'empresa');
      allow delete: if false;
    }

    match /empresas/{e}/usuarios/{u} {
      allow get: if (autenticado() && u == email()) || miembro(e);
      allow list: if miembro(e);
      allow create: if esAdmin(e) && request.resource.data.email == u && alta() && auditado(e, 'usuarios/' + u);
      allow update: if esAdmin(e) && request.resource.data.email == u && modificacion() && auditado(e, 'usuarios/' + u);
      allow delete: if false;
    }

    // Parámetros (una sección por documento). Roles: sólo administradores.
    match /empresas/{e}/config/{doc} {
      allow read: if miembro(e);
      allow create: if (doc == 'roles' ? esAdmin(e) : puede(e, 'configuracion.editar')) && alta() && auditado(e, 'config/' + doc);
      allow update: if (doc == 'roles' ? esAdmin(e) : puede(e, 'configuracion.editar')) && modificacion() && auditado(e, 'config/' + doc);
      allow delete: if false;
    }

    // Clave del puente SIFEN: sólo configuración y facturación.
    match /empresas/{e}/secretos/{doc} {
      allow read: if puede(e, 'configuracion.editar') || puede(e, 'facturacion.crear');
      allow create: if puede(e, 'configuracion.editar') && alta() && auditado(e, 'secretos/' + doc);
      allow update: if puede(e, 'configuracion.editar') && modificacion() && auditado(e, 'secretos/' + doc);
      allow delete: if false;
    }

    // Registro de ejecuciones de integraciones (webhooks, IA, puente): lo crea quien dispara el evento,
    // con su auditoría en el mismo lote; sólo lo leen quienes ven la Plataforma; nunca se modifica.
    match /empresas/{e}/integracionesLog/{id} {
      allow read: if puede(e, 'plataforma.ver');
      allow create: if miembro(e) && alta() && auditado(e, 'integracionesLog/' + id)
        && request.resource.data.evento is string && request.resource.data.evento.size() <= 60;
      allow update, delete: if false;
    }

    // Contadores de numeración: sólo suben.
    match /empresas/{e}/contadores/{serie} {
      allow read: if miembro(e);
      allow create: if miembro(e) && request.resource.data.keys().hasOnly(['proximo']) && request.resource.data.proximo is int && request.resource.data.proximo >= 2;
      allow update: if miembro(e) && request.resource.data.keys().hasOnly(['proximo']) && request.resource.data.proximo is int && request.resource.data.proximo > resource.data.proximo;
      allow delete: if false;
    }

    // Registro de auditoría: se crea (por la persona que hace el cambio, con la hora del servidor) y nunca más se toca.
    match /empresas/{e}/auditoria/{id} {
      allow read: if puede(e, 'auditoria.ver');
      allow create: if miembro(e) && request.resource.data.usuario == email() && request.resource.data.fecha == request.time
        && request.resource.data.rutas is list && request.resource.data.rutas.size() > 0 && request.resource.data.rutas.size() <= 450;
      allow update, delete: if false;
    }

    // ---------- Colecciones de negocio (generadas desde el registro de módulos) ----------${colecciones.map(bloqueNegocio).join("\n")}

    // ---------- Catálogo público ----------${bloquePublico("publico/catalogo", { lecturaPublica: "true", listaPublica: true })}
${bloquePublico("publico/fotos", { lecturaPublica: "true", listaPublica: false })}
${bloquePublico("publico/seguimiento", { lecturaPublica: "true", listaPublica: false })}

    // Pedidos del catálogo web: cualquiera puede CREAR uno (con campos y tamaños fijos) si la tienda activó el catálogo.
    // Nadie de afuera puede leerlos ni modificarlos.
    function texto(d, k, max) { return !(k in d) || (d[k] is string && d[k].size() <= max); }
    match /publico/{e}/solicitudes/{id} {
      allow read: if puede(e, 'solicitudes.ver');
      allow create: if get(/databases/$(database)/documents/empresas/$(e)/config/general).data.valor.get('portalActivo', false) == true
        && request.resource.data.keys().hasOnly(['tipo', 'nombre', 'telefono', 'email', 'modeloId', 'modeloNombre', 'talle', 'fechaEvento', 'evento', 'preferenciaCita', 'mensaje', 'estado', 'creada'])
        && request.resource.data.keys().hasAll(['tipo', 'nombre', 'telefono', 'estado', 'creada'])
        && request.resource.data.tipo in ['cita', 'prereserva', 'consulta']
        && request.resource.data.estado == 'nueva' && request.resource.data.creada == request.time
        && request.resource.data.nombre is string && request.resource.data.nombre.size() >= 2 && request.resource.data.nombre.size() <= 80
        && request.resource.data.telefono is string && request.resource.data.telefono.size() >= 6 && request.resource.data.telefono.size() <= 20
        && texto(request.resource.data, 'email', 100) && texto(request.resource.data, 'modeloId', 40) && texto(request.resource.data, 'modeloNombre', 120)
        && texto(request.resource.data, 'talle', 12) && texto(request.resource.data, 'fechaEvento', 10) && texto(request.resource.data, 'evento', 120)
        && texto(request.resource.data, 'preferenciaCita', 60) && texto(request.resource.data, 'mensaje', 600);
      allow update: if ${permisos(ESCRITORES_DE_COLECCION["publico/solicitudes"] || ["solicitudes"], ["editar", "crear", "aprobar"])} && auditadoPublico(e, 'publico/solicitudes/' + id)
        && request.resource.data.diff(resource.data).affectedKeys().hasOnly(['estado', 'resultado', 'reservaId', 'reservaNumero', 'citaId', 'motivoRechazo', 'atendidaPor', 'atendidaEn', '_aud']);
      allow delete: if false;
    }
  }
}
`;

writeFileSync(salida, reglas);
console.log(`Reglas escritas en ${salida} (${colecciones.length} colecciones de negocio, administrador general: ${correo}).`);
