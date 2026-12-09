# Reglas de negocio

**Leyenda:** C = confirmado por el usuario; P = decisión técnica/operativa propuesta, modificable. Los P no representan aprobación explícita.

## Generales
| ID | Estado | Regla |
|---|---|---|
| GEN-01 | C | Una sucursal por negocio; primera demo barbería, dominio agnóstico a industria. |
| GEN-02 | C | El proveedor configura el diseño; el dueño administra precios, servicios y horarios. |
| GEN-03 | C | Únicamente el propietario tiene acceso administrativo; correo y contraseña. |
| GEN-04 | P | Un negocio tiene un propietario activo; sin registro público de propietarios, alta manual. |
| GEN-05 | P | Nombre y teléfono normalizado E.164; identidad única por negocio y teléfono, no global. No se verifica propiedad del número por SMS. |
| GEN-06 | P | Módulos opcionales independientes; validar su activación en servidor, no solo interfaz. |
| GEN-07 | P | Zona IANA por negocio; instantes en UTC, precios enteros en centavos, MXN demo. |
| GEN-08 | P | Desactivar servicios/recursos preserva historial; impedir si hay citas futuras sin resolver. |

## Reservaciones
| ID | Estado | Regla |
|---|---|---|
| RES-01 | C | Una sucursal por negocio. |
| RES-02 | C | Nombre y teléfono; sin cuenta tradicional de cliente. |
| RES-03 | C | Recurso específico o cualquiera disponible y compatible. |
| RES-04 | C | Confirmación automática si existe disponibilidad. |
| RES-05 | C | Horario general del negocio. |
| RES-06 | C | Excepciones individuales de horario por recurso. |
| RES-07 | C | Cliente cancela/reprograma sujeto a configuración. |
| RES-08 | C | Solo el propietario administra citas. |
| RES-09 | P | Propietario puede crear citas manualmente; mismos controles de solapamiento. |
| RES-10 | C | Sin crear cuenta para reservar. |
| RES-11 | C | Duración fija configurable por servicio. |
| RES-12 | C | Un servicio por reservación. |
| RES-13 | C | Intervalo de horarios configurable por negocio. |
| RES-14 | C | Anticipación mínima y máxima configurable por negocio. |
| RES-15 | C | Tiempo mínimo configurable para cambio/cancelación por cliente. |
| RES-16 | C | Varias citas por cliente siempre que no se superpongan. |
| RES-17 | P | Estados: confirmed, completed, cancelled, no_show; terminales no reactivables. Reprogramar actualiza la cita confirmada con historial. |
| RES-18 | P | Intervalos semiabiertos [inicio, fin); inicio alineado al intervalo desde apertura; el servicio completo debe caber dentro de horario libre. |
| RES-19 | P | Excepción semanal de recurso sustituye horario del día; sin excepción hereda el general. Horario efectivo se intersecta con horario general; bloqueos por negocio/recurso prevalecen. No hay turnos nocturnos cruzando medianoche en POC: dividirlos. |
| RES-20 | P | Elegir cualquiera asigna un recurso concreto del conjunto elegible (orden determinista por menor carga diaria, luego ID); reintentar otro si hay conflicto. |
| RES-21 | P | Duración, precio y nombre del servicio se conservan en snapshot de cita; reprogramar conserva servicio y snapshot. Cambios del catálogo no alteran citas existentes. |
| RES-22 | P | Disponibilidad es informativa; alta/reprogramación debe validar nuevamente en servidor y garantizar exclusión atómica en D1. |
| RES-23 | P | Citas confirmadas no se eliminan; propietario puede marcar completada/no-show tras inicio del servicio, no anticipadamente. |
| RES-24 | P | Bloqueos/cambios de horario que afecten citas confirmadas se rechazan hasta resolverlas. |
| RES-25 | P | Enlace de gestión por cita, aleatorio y revocable; se entrega en pantalla al reservar. Recuperación por propietario tras verificar identidad. No permite consultar otras citas ni lealtad. |
| RES-26 | P | Propietario puede gestionar una cita fuera del plazo público con registro de motivo, sin saltarse disponibilidad; alta manual puede omitir antelación mínima/máxima, no crear citas en el pasado. |

## Lealtad
| ID | Estado | Regla |
|---|---|---|
| LOY-01 | C | Sellos por visitas realizadas. |
| LOY-02 | C | Un programa activo por negocio. |
| LOY-03 | C | Recompensa configurable. |
| LOY-04 | C | Número de visitas configurable. |
| LOY-05 | C | Registro manual de visitas sin cita. |
| LOY-06 | C | Tarjeta accesible mediante enlace privado. |
| LOY-07 | C | QR personal. |
| LOY-08 | C | Al alcanzar umbral se genera recompensa y comienza siguiente ciclo sin esperar canje. |
| LOY-09 | P | Solo propietario valida visitas y canjes. |
| LOY-10 | P | Reservar no otorga sellos; solo completar visita elegible. |
| LOY-11 | C | Propietario elige servicios participantes. |
| LOY-12 | C | Vencimiento configurable. |
| LOY-13 | C | Recuperación de acceso mediante verificación por propietario y nuevo enlace. |
| LOY-14 | C | Cambios preservan recompensas y progreso; nuevas reglas aplican al siguiente ciclo. |
| LOY-15 | P | Versionar umbral, recompensa, vencimiento y servicios elegibles; el ciclo abierto usa su versión hasta completarse. Si no hay ciclo abierto, usar versión vigente al registrar primera visita elegible. |
| LOY-16 | P | Una visita elegible por registro de servicio, máximo un sello por visita; cita completada genera máximo una visita; visita manual requiere servicio y clave de idempotencia. |
| LOY-17 | P | Las recompensas guardan descripción y fecha de vencimiento al emitirse. Si no hay vencimiento, fecha nula. Canje único por recompensa disponible, solo antes de vencer. |
| LOY-18 | P | Si una visita no es elegible para la versión del ciclo, se registra sin sello. No se transfieren sellos o recompensas entre negocios. |
| LOY-19 | P | Si se deshabilita el módulo, detener nuevas visitas de lealtad; preservar historial y recompensas. Política de cumplimiento de recompensas existentes deberá resolverse antes de producción. |
| LOY-20 | P | Enlace privado emitido por propietario después de verificar identidad presencialmente; QR contiene el enlace o identificador opaco, nunca teléfono en claro. Rotar token invalida anterior. El navegador conserva la tarjeta en una cookie HttpOnly. |
| LOY-22 | P | Cada QR de sello o atención tiene un código alternativo de 6 dígitos, de un solo uso, que vence con el QR, solo funciona con la tarjeta de su cliente y se bloquea tras 5 intentos fallidos. |
| LOY-21 | P | Ajustes y anulaciones no se implementan como edición directa del contador. POC sin reversión automática tras emitir/canjear recompensa; soporte manual auditado, política comercial pendiente. |

## IA
| ID | Estado | Regla |
|---|---|---|
| AI-01 | C | Responde dudas del negocio. |
| AI-02 | C | Consulta disponibilidad real. |
| AI-03 | C | Reserva dentro del chat. |
| AI-04 | P | Herramientas permitidas: get_business_information, get_services, get_resources, get_availability, create_appointment. |
| AI-05 | P | Antes de reservar, confirmar servicio, recurso, fecha, hora, precio y datos de contacto; backend exige evidencia de confirmación de la UI y clave de idempotencia. |
| AI-06 | P | La IA no recibe credenciales, tokens privados ni acceso SQL; no modifica ni consulta datos de otros clientes. La UI muestra el enlace privado directamente, no en el contexto del modelo. |
| AI-07 | P | Cuota por negocio, límite de turnos/tokens, rate limit, validación de herramientas, timeout y fallback al calendario. |

## Seguridad operativa
Los teléfonos no autentican. No mostrar datos existentes ni entregar enlaces de lealtad por introducir un teléfono. Un nuevo enlace de cita otorga acceso solo a esa cita. Ante pérdida de enlace, dueño verifica identidad fuera del sistema y revoca/reemite; no exponer existencia de registros públicamente. Usar demo con datos ficticios; para producción revisar suplantación en citas, privacidad, aviso, retención y recuperación del propietario. No almacenar tokens en claro en DB ni logs; usar hash, alta entropía, expiración/revocación y páginas no indexables sin analítica de terceros.
