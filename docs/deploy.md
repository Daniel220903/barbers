# Despliegue en producción

**Estado:** preparado, no ejecutado. Destino: `https://citas.lortss.com/b/<slug>/`. Requiere autorización antes de crear recursos o aplicar migraciones remotas ([AGENTS.md](../AGENTS.md)).

Un solo Worker sirve las páginas y la API para todos los negocios, con una sola D1. La configuración está en `env.production` de [wrangler.jsonc](../apps/api/wrangler.jsonc). Los comandos se ejecutan desde la raíz del monorepo en PowerShell.

## Requisitos

- Acceso a la cuenta de Cloudflare donde está la zona `lortss.com`.
- **Plan de Workers.** Se empieza con el gratuito. Limita cada petición a 10 ms de CPU, y verificar una contraseña con Better Auth tarda unos 50 ms, así que el inicio de sesión del dueño puede fallar con el error 1102. El resto de las rutas son ligeras. Si el inicio de sesión falla, contratar Workers Paid (5 USD al mes) desde el panel; no hace falta volver a publicar. No se reduce la seguridad del hash para caber en ese límite.
- El slug `citas` está reservado en el CRM para que ninguna empresa use `citas.lortss.com`.

## Primera vez

1. Iniciar sesión en Cloudflare:
   ```powershell
   corepack pnpm --filter @micrositios/api exec wrangler login
   ```
2. Crear la base de datos y copiar su `database_id` en `env.production.d1_databases` de `wrangler.jsonc`:
   ```powershell
   corepack pnpm --filter @micrositios/api exec wrangler d1 create micrositios
   ```
3. En el panel de Cloudflare, crear un widget de **Turnstile** para el hostname `citas.lortss.com`, en modo *Managed*. Copiar la clave de sitio en `env.production.vars.TURNSTILE_SITE_KEY`.
4. Cargar los secretos. Wrangler pide cada valor sin mostrarlo. Para `BETTER_AUTH_SECRET`, usar un valor aleatorio largo, distinto del local:
   ```powershell
   corepack pnpm --filter @micrositios/api exec wrangler secret put BETTER_AUTH_SECRET --env production
   ```
   ```powershell
   corepack pnpm --filter @micrositios/api exec wrangler secret put TURNSTILE_SECRET_KEY --env production
   ```
   Si Wrangler pide crear el Worker antes de cargar el secreto, aceptar.
5. Aplicar las migraciones y dar de alta a BOXERS:
   ```powershell
   corepack pnpm db:migrate:prod
   ```
   ```powershell
   corepack pnpm db:provision:prod
   ```
6. Publicar. Wrangler crea el registro DNS de `citas.lortss.com` y su certificado; el registro explícito tiene prioridad sobre el comodín `*.lortss.com` del CRM:
   ```powershell
   corepack pnpm run deploy:prod
   ```
7. Crear al dueño en producción. La contraseña debe tener al menos 8 caracteres:
   ```powershell
   $ownerEmail = Read-Host 'Correo del propietario'
   $credential = Get-Credential -UserName $ownerEmail -Message 'Contraseña de producción'
   try {
     $env:OWNER_PASSWORD = $credential.GetNetworkCredential().Password
     node apps/api/scripts/owner.mjs boxers-zona-real $ownerEmail --remote
   } finally {
     Remove-Item Env:OWNER_PASSWORD -ErrorAction SilentlyContinue
     $credential = $null
   }
   ```
   El script comprueba que el negocio exista, que no tenga dueño y que el correo esté libre antes de escribir.

## Comprobaciones después de publicar

- `https://citas.lortss.com/api/health` responde `{"ok":true}`.
- `https://citas.lortss.com/b/boxers-zona-real/` carga y la reserva muestra la verificación de Turnstile.
- El dueño inicia sesión en `https://citas.lortss.com/admin/`. Si falla con el error 1102, contratar Workers Paid.
- Un QR de atención escaneado desde un celular registra la visita, y el código de 6 dígitos funciona como alternativa.
- La tarjeta sigue abierta al volver días después sin el enlace.

## Actualizaciones

Para publicar cambios de código o de landing:

```powershell
corepack pnpm run deploy:prod
```

Si hay migraciones nuevas, aplicarlas antes con `corepack pnpm db:migrate:prod`. Agregar un negocio requiere su entrada en `apps/web/src/data/sites.ts`, su alta en D1 con un archivo como [boxers-zona-real.sql](../packages/database/production/boxers-zona-real.sql), un despliegue y la creación de su dueño.

## Pendientes

- Recuperación de contraseña del dueño por correo.
- Copias de seguridad de D1 y ensayo de restauración. D1 conserva historial con Time Travel: 7 días en el plan gratuito y 30 en el de pago.
- Permiso de BOXERS para publicar su nombre, dirección e imagen.
