# Arquitectura — propuesta técnica v0.1

## Decisión principal
Monolito modular TypeScript: Astro (HTML estático), React (islas interactivas y panel), Tailwind, Hono, Zod, Drizzle, Cloudflare Workers + Static Assets y D1. Un Worker compartido y una D1 para el POC. pnpm workspaces y GitHub Actions. OpenAI API solo cuando se activa IA. No VPS, Redis, Docker, R2 ni servicios separados inicialmente.

```mermaid
flowchart TD
  U[Visitante / Propietario] --> W[Cloudflare Worker + Static Assets]
  W --> S[Astro HTML + React]
  W --> A[Hono /api]
  A --> D[(D1)]
  A --> I[OpenAI API]
```

## Rutas, sitios y despliegue
- POC: una URL `workers.dev` con páginas estáticas por slug (`/b/classic-barber/`, etc.). Tres slugs demo con datos separados. `getStaticPaths` genera rutas desde un manifiesto de configuración versionado. Un build para todos los demos.
- Panel `/admin/`, tarjeta `/loyalty/` y gestión `/appointment/`: shells estáticos, API autenticada para datos. No incrustar información privada en HTML ni confiar en ocultar controles.
- `/api/public/:slug/...`, `/api/owner/...`, `/api/customer/...`, `/api/auth/...`. Mismo origen en POC, sin CORS general. Worker-first para `/api/*`; assets-first para el resto. 404 real, no fallback SPA global.
- Identidad visual, textos de marketing, imágenes y plantillas en configuración versionada; catálogo/precios y horarios consultan endpoint público de D1 para reflejar cambios sin rebuild. No duplicar precios activos en archivos estáticos. Cache corto opcional solo para datos públicos no sensibles, invalidación al editar; disponibilidad y datos privados sin cache. HTML estático contiene texto comercial indexable; si luego se exige SEO de precios, evaluar prerender actualizado o SSR selectivo.
- Dominio propio por cliente se pospone: se requerirá resolución hostname→tenant y routing al micrositio correspondiente, validación de host, SSL y estrategia de autenticación/cookies. No prometer despliegue de dominios sin esa fase.

## Estructura
```
apps/web/src/{components,layouts,templates,themes,pages}
apps/api/src/modules/{businesses,auth,customers,services,resources,bookings,loyalty,assistant}
packages/shared/src/        # tipos y esquemas Zod
packages/database/src/      # Drizzle
packages/database/migrations/
docs/
AGENTS.md
```
Cada módulo puede tener route, service, repository solo cuando haga falta. No interfaces abstractas por defecto. Código y nombres técnicos en inglés; documentación en español. La web consume contratos, no importa el acceso a D1.

## Multi-tenancy
`business_id` en tablas operativas y referencias compuestas para impedir cruces. Resolver tenant desde slug público validado, desde la sesión del propietario para rutas privadas, o desde el token opaco del cliente. El cuerpo de petición nunca concede acceso a otro tenant. Un solo propietario por negocio para POC. Índices tenant-first. Desactivar módulos desde configuración; servidor devuelve error de módulo inactivo. No hay facturación multi-tenant aún.

## Autenticación
Correo/contraseña para propietario. Candidato Better Auth con D1, registro público deshabilitado y alta manual. Verificar versión estable, migraciones y costo de CPU del hash en workerd antes de adoptar. No diseñar algoritmo de contraseñas propio ni reducir factor de seguridad para encajar en free tier. Si requiere plan pagado, presupuestarlo. Tablas internas de auth se generan con la herramienta elegida; `owners.auth_user_id` enlaza la identidad autenticada con el negocio. Sesiones en cookie HttpOnly, Secure en producción, SameSite, protección CSRF/origin, rate limit y revocación. Recuperación por correo verificado requiere proveedor de email (pendiente); antes del piloto real debe existir recuperación segura. Secretos solo en bindings/secret store, no frontend.

Clientes: enlaces de capacidad aleatorios de al menos 128 bits (preferir 256), hash SHA-256 en DB; tokens distintos para cita y lealtad. Transmitir token en fragmento de URL y canjearlo desde JS mediante POST, o alternativa equivalente revisada; no registrar cuerpo sensible. La tarjeta de lealtad se guarda después en una cookie HttpOnly de primera parte (`__Host-loyalty_card` en HTTPS, `SameSite=Lax`, 400 días), porque Safari borra el localStorage tras 7 días sin visitas. Las rutas de cliente exigen el mismo `Origin`. Cada QR de sello o atención lleva un código de 6 dígitos alternativo, válido solo con la tarjeta de su cliente y con 5 intentos fallidos. Mostrar QR/enlace de lealtad únicamente al cliente tras emisión verificada por dueño. No usar teléfono como contraseña. `Cache-Control: no-store`, `Referrer-Policy: no-referrer`, noindex; no analytics externos en páginas privadas.

## API mínima
| Ruta (relativa a /api) | Acceso |
|---|---|
| GET /public/:slug/catalog | Público: configuración comercial activa |
| GET /public/:slug/availability | Público: servicio, fecha, recurso opcional |
| POST /public/:slug/appointments | Público: alta con idempotencia |
| POST /customer/appointment/access | Token de cita, acceso limitado |
| POST /customer/appointment/cancel | Token de cita |
| POST /customer/appointment/reschedule | Token de cita |
| POST /customer/loyalty/access | Token de tarjeta |
| GET /owner/appointments | Sesión propietario |
| POST /owner/appointments | Sesión propietario |
| POST /owner/appointments/:id/complete | Sesión propietario |
| PATCH /owner/appointments/:id | Sesión propietario |
| GET/POST/PATCH /owner/services y /owner/resources | Sesión propietario |
| GET/PUT /owner/schedules | Sesión propietario |
| POST /owner/visits | Sesión propietario |
| PUT /owner/loyalty/program | Sesión propietario |
| POST /owner/loyalty/rewards/:id/redeem | Sesión propietario |
| POST /owner/customers/:id/loyalty-access | Sesión propietario |
| POST /public/:slug/assistant | Público, cuota y rate limit |

## Protección de rutas públicas
La alta pública de citas verifica un token de Cloudflare Turnstile en el servidor; el reintento idempotente de la misma reserva no lo exige. El binding `PUBLIC_LIMITER` limita a 30 escrituras por minuto por IP en `/api/public/*` y `/api/customer/*`. El límite de Cloudflare se cuenta por ubicación: es una barrera contra abuso, no un contador exacto. Despliegue: [deploy.md](deploy.md).

## Consistencia y concurrencia
- D1 batch ejecuta sentencias atómicamente. No usar transacciones interactivas de Drizzle como si D1 fuera PostgreSQL.
- Propuesta: triggers SQLite BEFORE INSERT/UPDATE de citas confirmadas para impedir overlaps de recurso o cliente; validar `existing.start < new.end AND existing.end > new.start` y excluir ID propio en updates. Índices parciales/compuestos e idempotencia. Revalidar reglas de horario y módulo dentro de escritura con guardas/versionado de configuración (incrementar versión al editar). Usar batch para cambios relacionados; si falla, devolver 409 y consultar disponibilidad nueva. Pruebas contra D1 real obligatorias.
- Lealtad: visita, sello, cierre de ciclo y recompensa en una operación atómica. Implementar con SQL condicional/triggers y batch; índices únicos por visita/ciclo, comprobación de fila/versiones afectadas, canje condicional. No hacer read-modify-write sin guardas.
- Configuración de horarios: bloquear cambios que invaliden citas existentes mediante escritura protegida; propietario debe resolver citas afectadas primero.
- Idempotencia de alta: misma clave y payload devuelve la misma cita (no crea otra); token de acceso no se persiste en claro. Diseñar protocolo de recuperación de respuesta perdida sin exponer enlaces (p. ej., token generado en cliente de alta entropía, hash almacenado servidor, clave ligada a token/payload; sin permitir lectura con clave sola). Probar pérdida de respuesta.

## IA
Prompt por tenant con catálogo y datos públicos. Tools validadas por Zod llaman a los mismos servicios del calendario. La confirmación explícita proviene de UI, no de texto inventado por el modelo; servidor valida datos y emite una confirmación de corta vida ligada a payload/tenant. Modelo no recibe enlace secreto. No persistir chats completos en POC; contexto limitado, evitar enviar teléfono al proveedor cuando no sea necesario (UI captura datos y backend los aplica a tool). Cuota antes de llamada, límites de salida y turnos, protección contra bots, fallback a calendario. Medir consumo y establecer presupuesto; los límites de proveedor no sustituyen un límite de aplicación.

## Costos y operación
Static Assets sin invocar Worker no consumen cuota de requests dinámicos; los endpoints sí. D1 free ofrece 5 M filas leídas y 100 k escritas por día; límites y CPU son compartidos. POC aspiracional USD 0 sin IA y USD 5 presupuesto inicial de IA, no garantía ni cotización. Puede requerir plan pagado para autenticación, correo o carga; dominios externos y tiempo de desarrollo fuera. Monitorear solicitudes, CPU, filas, errores, cuota IA y tamaños de imágenes. Separar local, demo y producción; no datos reales en demo. Migraciones revisadas, backups y ensayo de restauración antes del piloto.

## Referencias oficiales consultadas (2026-12-03)
- https://developers.cloudflare.com/workers/static-assets/
- https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/
- https://developers.cloudflare.com/d1/worker-api/d1-database/
- https://developers.cloudflare.com/d1/sql-api/sql-statements/
- https://developers.cloudflare.com/d1/platform/pricing/
- https://docs.astro.build/en/guides/integrations-guide/cloudflare/
- https://better-auth.com/docs/authentication/email-password
- https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html
- https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html
