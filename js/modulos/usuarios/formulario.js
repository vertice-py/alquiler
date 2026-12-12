import { definirFormulario } from "../../nucleo/formulario.js";

export const FORM_USUARIO = definirFormulario({
  id: "usuario",
  titulo: "Usuario",
  modulo: "usuarios",
  campos: [
    { id: "email", etiqueta: "Correo de Google", tipo: "email", obligatorioBase: true, ancho: 2, ayuda: "Cuenta de Google (Gmail o Google Workspace) con la que la persona va a ingresar. Tiene que ser exactamente esa cuenta: es su llave de entrada.\n\nEjemplo: vendedora.ana@gmail.com" },
    { id: "nombre", etiqueta: "Nombre", tipo: "texto", obligatorioBase: true, ancho: 2, maxlength: 80, ayuda: "Nombre y apellido para reconocerla en la auditoría y en los documentos (\"atendida por\")." },
    { id: "rol", etiqueta: "Rol", tipo: "seleccion", obligatorioBase: true, opciones: (ctx) => Object.entries(ctx.roles).map(([id, r]) => ({ value: id, label: r.nombre })), ayuda: "Qué puede hacer en el sistema. Los permisos de cada rol se ajustan en Configuración → Roles y permisos." },
    { id: "sucursal", etiqueta: "Sucursal", tipo: "seleccion", vacio: "Todas las sucursales", opciones: (ctx) => ctx.sucursales.map((s) => ({ value: s.id, label: s.nombre })), ayuda: "Si trabaja en un solo local, elegilo: verá y operará esa sucursal por defecto. \"Todas\" para quien rota o supervisa." },
    { id: "telefono", etiqueta: "Teléfono", tipo: "telefono", ayuda: "Celular de contacto interno (opcional)." },
    { id: "activo", etiqueta: "Acceso", tipo: "casilla", textoCasilla: "Puede ingresar", defecto: true, ayuda: "Desmarcalo para cortar el acceso al instante (por ejemplo, si deja de trabajar en la tienda). Su historial y auditoría se conservan." },
  ],
});
