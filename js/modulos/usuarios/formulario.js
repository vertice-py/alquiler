import { definirFormulario } from "../../nucleo/formulario.js";

export const FORM_USUARIO = definirFormulario({
  id: "usuario",
  titulo: "Usuario",
  modulo: "usuarios",
  campos: [
    { id: "email", etiqueta: "Correo", tipo: "email", obligatorioBase: true, ancho: 2, ayuda: "Correo con el que la persona va a ingresar; es su llave de entrada, tiene que ser exactamente ése.\n\n• Gmail o Google Workspace: entra con «Ingresar con Google».\n• Cualquier otro (iCloud, Outlook, Yahoo, el de la empresa): en la pantalla de ingreso elige «¿Tu correo no es de Google?» y recibe un enlace para entrar sin contraseña.\n\nEjemplo: ventas.tienda@icloud.com" },
    { id: "nombre", etiqueta: "Nombre", tipo: "texto", obligatorioBase: true, ancho: 2, maxlength: 80, ayuda: "Nombre y apellido para reconocerla en la auditoría y en los documentos (\"atendida por\")." },
    { id: "rol", etiqueta: "Rol", tipo: "seleccion", obligatorioBase: true, opciones: (ctx) => Object.entries(ctx.roles).map(([id, r]) => ({ value: id, label: r.nombre })), ayuda: "Qué puede hacer en el sistema. Los permisos de cada rol se ajustan en Configuración → Roles y permisos." },
    { id: "sucursal", etiqueta: "Sucursal", tipo: "seleccion", vacio: "Todas las sucursales", opciones: (ctx) => ctx.sucursales.map((s) => ({ value: s.id, label: s.nombre })), ayuda: "Si trabaja en un solo local, elegilo: verá y operará esa sucursal por defecto. \"Todas\" para quien rota o supervisa." },
    { id: "telefono", etiqueta: "Teléfono", tipo: "telefono", ayuda: "Celular de contacto interno (opcional)." },
    { id: "activo", etiqueta: "Acceso", tipo: "casilla", textoCasilla: "Puede ingresar", defecto: true, ayuda: "Desmarcalo para cortar el acceso al instante (por ejemplo, si deja de trabajar en la tienda). Su historial y auditoría se conservan." },
  ],
});
