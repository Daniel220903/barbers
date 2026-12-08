# Producto — Micrositios comerciales

**Estado:** alcance POC confirmado; diseño técnico propuesto. **Fecha:** 2026-12-03.

## Visión
Vender presencia digital a pequeños negocios con buena demanda local. Una web atractiva, rápida, económica y ampliable por módulos. Proyecto independiente del CRM. Barbería como primera demostración, no como restricción de dominio. Futuras industrias: tatuajes, autolavados, restaurantes, estéticas y otras; sus reglas particulares se investigarán después.

## Usuarios e interfaces
- Visitante: consulta información, catálogo, precios, horarios, ubicación y galería; puede reservar y conversar con el asistente si los módulos están habilitados.
- Cliente: no crea cuenta; identifica su reservación con nombre y teléfono; administra esa cita con enlace privado y consulta lealtad mediante enlace privado/QR.
- Propietario: único usuario administrativo por negocio en el POC; acceso por correo y contraseña. Administra agenda, servicios, precios, recursos, horarios, bloqueos, visitas y recompensas. No edita el diseño del sitio.
- Proveedor: configura identidad visual, plantilla, imágenes, contenido comercial y módulos; alta y soporte manuales, sin portal SaaS de administración ni facturación en el POC.

## Módulos
| Módulo | Alcance |
|---|---|
| Web comercial | Responsive, identidad visual, catálogo, galería, horarios, ubicación, enlace WhatsApp opcional, QR del sitio y enlace público a reseñas. |
| Reservaciones | Un servicio, recurso específico o cualquiera compatible, disponibilidad, confirmación automática, cambio/cancelación según reglas. |
| Panel | Agenda diaria/semanal, citas manuales, configuración operativa, completar citas, visitas sin cita y canjes. |
| Lealtad | Tarjeta digital, visitas elegibles, sellos, recompensas acumulables, vencimiento y ciclos versionados. |
| Asistente IA | Preguntas sobre el negocio, disponibilidad real y creación de citas con confirmación explícita. |

Web es obligatoria; citas, lealtad e IA son opcionales. Lealtad puede funcionar sin citas; IA sin citas responde información, pero no ofrece reservas. Panel aparece cuando hay operación dinámica. Una sola sucursal por negocio. No se implementa capacidad de mesas, reservas grupales ni simultáneas de varios recursos: los restaurantes podrán iniciar con menú y lealtad, y se diseñarán reglas sectoriales cuando corresponda.

## Demos
Misma barbería ficticia, Classic Barber, con configuraciones separadas y datos de prueba aislados:
1. Web + citas.
2. Web + citas + IA.
3. Web + citas + IA + lealtad.

Configuración de ejemplo: 3 barberos, 4 servicios, horario 10:00–20:00, intervalo 15 min, anticipación 60 min a 30 días, cambio/cancelación hasta 120 min antes; 5 visitas por corte gratis, recompensa válida 90 días. Español, MXN, zona America/Mexico_City. Valores modificables, no reglas globales.

## Criterios de éxito
- Un visitante puede reservar desde el móvil y el propietario ve la cita en su agenda sin usar otro servicio de agenda.
- El propietario cambia un precio u horario y la web refleja el cambio sin redeploy.
- Dos solicitudes concurrentes no generan citas superpuestas de un recurso ni del mismo cliente.
- Completar un servicio elegible añade exactamente un sello; se puede registrar una visita sin cita y canjear una recompensa una sola vez.
- El cliente abre su tarjeta sin instalar una app ni recibir SMS; los enlaces son privados y revocables.
- La IA usa las mismas reglas que la interfaz y nunca confirma una cita que no exista.
- Se pueden desactivar módulos y aprovisionar otro negocio sin duplicar la aplicación.

## Fuera de alcance
CRM, inventario, ventas, caja, facturación, pagos, aplicaciones nativas, WhatsApp API/Meta, SMS, cuentas de clientes, acceso de empleados, múltiples sucursales por negocio, editor visual, planes y cobros automáticos, campañas de marketing y reportes avanzados. Recordatorios automáticos y Apple/Google Wallet se posponen. No se asume correo del cliente: confirmación inicial en pantalla, con enlace privado; correo transaccional solo para propietarios (recuperación, si se habilita proveedor de email).

## Comercialización
Implementación inicial más mensualidad por módulos. Precios aún no aprobados; validar costo real, soporte, dominios y demanda con prospectos. No se ha iniciado búsqueda comercial ni contratado infraestructura.
