# Desarrollo local

Desde la carpeta que contiene `AGENTS.md`, con Node.js 24 LTS y Corepack:

```powershell
corepack pnpm install --frozen-lockfile
corepack pnpm check
corepack pnpm db:check
corepack pnpm dev
```

Abrir http://127.0.0.1:8787/ para ver la portada de BOXERS. El acceso del propietario está en http://127.0.0.1:8787/admin/. El comando dev compila Astro y arranca el Worker con los archivos estáticos. En otra terminal, ejecutar `Invoke-RestMethod http://127.0.0.1:8787/api/health`. Devuelve HTTP 200 y `{"ok":true}` si D1 responde a SELECT 1, o HTTP 503 si falla la consulta.

Para recarga automática de la web, mantener el Worker activo y ejecutar `corepack pnpm dev:web` en otra terminal. Abrir la URL que indica Astro. El proxy local dirige /api al puerto 8787. Para actualizar los archivos que sirve directamente Wrangler, ejecutar `corepack pnpm build`.

Wrangler emula D1 en el equipo. El UUID de desarrollo identifica el binding local DB. El estado se guarda en apps/api/.wrangler. El desarrollo local funciona sin cuenta ni claves.

## Preparar la base de datos

Desde la raíz del monorepo, ejecutar en orden:

```powershell
corepack pnpm db:migrate
corepack pnpm db:seed
corepack pnpm db:test
```

Wrangler registra las migraciones aplicadas. El seed es opcional y repetible con los datos de demostración. Las pruebas usan una instancia temporal independiente de la base de desarrollo.

Los tres slugs son `classic-barber`, `classic-barber-ia` y `classic-barber-plus`. Cada uno tiene cuatro servicios, tres recursos y horario ficticio de lunes a sábado de 10:00 a 20:00. La configuración usa MXN y America/Mexico_City. Las banderas de módulos representan las combinaciones previstas para las demos. La última también tiene un programa de cinco cortes con recompensa válida por 90 días.
## Bloque 1 · Catálogo público

Después de aplicar las migraciones, ejecutar `corepack pnpm db:seed` para registrar BOXERS en D1 local. Abrir `/b/boxers-zona-real/`. Al cargar la página, la web consulta `/api/public/boxers-zona-real/catalog`. Solo se muestran servicios activos y horarios semanales del negocio activo. Los cambios en D1 aparecen al recargar la página. El seed deja el catálogo y los horarios de BOXERS vacíos hasta que la sucursal confirme sus datos. Para consultar un ejemplo con datos ficticios, usar `/api/public/classic-barber/catalog`.

El panel del propietario permite editar horarios y servicios. Los próximos bloques del POC son las citas y la lealtad.


## Bloque 2 · Acceso privado y agenda

Aplicar las migraciones y el seed antes del alta. Desde la raíz, en PowerShell:

```powershell
corepack pnpm db:migrate
corepack pnpm db:seed
$ownerEmail = Read-Host 'Correo del propietario'
$credential = Get-Credential -UserName $ownerEmail -Message 'Elige la contraseña local'
try {
  $env:OWNER_PASSWORD = $credential.GetNetworkCredential().Password
  node apps/api/scripts/owner.mjs boxers-zona-real $ownerEmail
} finally {
  Remove-Item Env:OWNER_PASSWORD -ErrorAction SilentlyContinue
  $credential = $null
}
corepack pnpm dev
```

Abrir http://127.0.0.1:8787/admin/ usando el origen indicado. El alta local crea el secreto de Better Auth en `apps/api/.dev.vars` y guarda el hash de la contraseña. Conserva ese archivo entre arranques. Hay un propietario por negocio y el alta repetida se rechaza. El alta local acepta contraseñas de 1 a 128 caracteres con letras A-Z, números y los símbolos ! @ # . _ -. Ejecuta el comando desde la raíz que contiene package.json, o usa la ruta absoluta al script. Para inicializar solo el secreto se puede ejecutar `node apps/api/scripts/owner.mjs --init`. El panel exige sesión para leer y escribir datos. La recuperación por correo queda pendiente antes de un piloto con usuarios reales.

En el panel, guardar la capacidad del negocio, agregar los barberos y definir el horario general por día. Para cada barbero se puede heredar ese horario, cerrar el día o definir intervalos con pausas. El horario efectivo está limitado por la apertura del negocio. BOXERS empieza con capacidad de una cita a la vez; las demos existentes conservan su capacidad por recurso. El modo individual permite simultaneidad entre barberos distintos. Un cambio que invalida citas confirmadas devuelve conflicto. El calendario público de reservas se implementará en su bloque.

Para verificar las restricciones de capacidad y los flujos del propietario con bases temporales:

```powershell
corepack pnpm build
corepack pnpm db:test
node apps/api/test/owner.mjs
```

### Capacidad por cantidad de barberos

En Administración de agenda, elige **Por cantidad de barberos en turno**, indica cuántos trabajan simultáneamente y guarda. Configura únicamente los días y las horas de apertura del negocio. Por ejemplo, con tres barberos caben tres citas simultáneas de clientes distintos. El número es fijo para todo el horario semanal. Los horarios individuales quedan guardados para volver al modo por barbero.

D1 aplica el cupo a todas las citas confirmadas del negocio, incluidas las anteriores al cambio. Una cita termina de ocupar lugar justo a su hora de fin. Para la futura reserva pública en este modo, la API deberá usar el recurso compartido interno `pool:<business_id>`, el horario general y el servicio activo del negocio. Para volver a la agenda individual hay que resolver primero las citas futuras asignadas al equipo sin barbero específico.

## Catálogo administrable

Aplicar las migraciones locales y acceder a `/admin/` con la cuenta del propietario. En **Catálogo de servicios**, elegir **Agregar servicio**, introducir nombre, precio en la moneda del negocio y duración en minutos. Al guardar con **Visible en el micrositio** marcado, el servicio aparece al recargar la página pública.

**Editar** permite cambiar esos datos, desactivar el servicio o volver a publicarlo. Las citas existentes conservan sus datos originales. Para desactivar un servicio con citas confirmadas pendientes, primero hay que resolverlas. Si otro administrador o pestaña guardó una versión más reciente, el panel pide revisar la versión actual.


## Reserva pública

La reserva pública exige la verificación anti-bots de Cloudflare Turnstile. En local se usan las claves públicas de prueba de `wrangler.jsonc`, que siempre aprueban; la verificación del servidor necesita conexión a internet. Las escrituras de `/api/public/*` y `/api/customer/*` tienen un límite de 30 por minuto por IP.

Aplicar las migraciones con `corepack pnpm db:migrate` y cargar el seed con `corepack pnpm db:seed`. Desde `/admin/`, publicar un servicio y definir el horario general de BOXERS. En la agenda por barbero, agregar los barberos que atenderán. El formulario del [micrositio de BOXERS](http://127.0.0.1:8787/b/boxers-zona-real/) aparece cuando hay al menos un servicio publicado.

El cliente elige servicio, fecha y hora, e introduce nombre y teléfono. En el modo individual puede seleccionar un barbero o aceptar cualquiera disponible. Los modos de capacidad compartida usan el horario general. Tras confirmar, el cliente puede guardar su enlace privado para consultar, cancelar o reprogramar dentro del plazo del negocio. El enlace permite gestionar esa cita y debe mantenerse privado.

Las pruebas de integración se ejecutan con `node apps/api/test/owner.mjs` después de compilar la web.

## Agenda operativa del propietario

Aplicar `corepack pnpm db:migrate` y abrir **Agenda diaria** en `/admin/`. Seleccionar la fecha para consultar citas y bloqueos. La cita manual usa la disponibilidad del negocio y permite reservar sin la antelación mínima o máxima del formulario público. Para una pausa recurrente, entra en Configuración → Horarios semanales, elige el día y pulsa Agregar descanso. Guarda la apertura, el cierre y la pausa. Los bloqueos puntuales que ya existan se pueden retirar desde la agenda.

Para cancelar desde el panel se requiere un motivo. Desde el inicio de la cita, el propietario puede registrar una inasistencia o completar el servicio. Completar genera una sola visita en D1 dentro de la misma operación. La emisión de sellos se incorpora en el bloque de lealtad.

## Lealtad y QR de un solo uso

Aplicar las migraciones locales. En **Lealtad**, configurar los servicios, la meta y la recompensa. Usar el flujo de atención para nuevas visitas. Las visitas ya registradas conservan su QR de sello.

El dueño verifica presencialmente la identidad del cliente y entrega la tarjeta privada cuando haga falta. Al abrir ese enlace, la API guarda la tarjeta en una cookie HttpOnly de 400 días y la retira de la barra de direcciones; el navegador recuerda una tarjeta a la vez. El QR de sello es distinto, dura 15 minutos y se canjea al confirmar desde la tarjeta vinculada a la visita. Si se vuelve a emitir antes de reclamarlo, el anterior deja de funcionar. El dueño registra el canje de recompensas disponibles desde el panel.




## Atención mediante QR

En Lealtad, **Generar QR de atención** reúne los flujos de cita y visita espontánea. Verifica presencialmente el teléfono y elige el servicio. Si es la primera visita, entrega también el enlace privado de la tarjeta. El cliente abre la tarjeta y luego confirma la atención desde el QR. El QR dura 15 minutos y solo funciona con la tarjeta del cliente verificado. Junto al QR aparece un código de 6 dígitos: si el cliente no puede escanear, lo escribe en su tarjeta. El código solo sirve para ese cliente y se bloquea tras 5 intentos fallidos; el QR sigue funcionando.

Si hay una única cita del día para ese cliente y servicio que ya comenzó, la confirmación completa la cita y registra su visita. Sin una cita correspondiente, se registra la visita espontánea. Si hay varias citas posibles, el propietario confirma la correcta en Agenda. La visita otorga un sello cuando el servicio participa. Las citas del día anterior que siguen confirmadas aparecen como **Sin confirmar atención** para revisión del propietario.

