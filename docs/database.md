# Base de datos — diseño lógico v0.1

Motor: Cloudflare D1 (SQLite). Diagrama completo: [schema.dbml](schema.dbml), para importar en dbdiagram.io. El esquema ejecutable está en [las migraciones SQL versionadas](../packages/database/migrations/). Wrangler aplica estos archivos en orden. Drizzle sigue siendo el cliente del Worker. Tablas de identidad/sesión del proveedor de autenticación se agregarán con su esquema oficial; `owners` es el vínculo de dominio. No usar PostgreSQL enums, arrays ni tipos nativos ajenos a SQLite.

## Bloques
- Negocio: businesses, business_settings, business_modules, owners, customers.
- Agenda: services, resources, resource_services, business_schedules, resource_schedule_days, resource_schedules, schedule_blocks, appointments, appointment_events.
- Lealtad: visits, loyalty_programs, loyalty_program_versions, loyalty_program_services, loyalty_cycles, loyalty_transactions, loyalty_rewards.
- Acceso e IA: customer_access_tokens, appointment_access_tokens, assistant_settings, assistant_usage.

`resource_schedule_days` distingue ausencia de override (heredar horario) de día explícitamente cerrado (override sin intervalos). `loyalty_program_versions` y `loyalty_cycles` preservan reglas de los ciclos abiertos. Un programa lógico por negocio; versión vigente = última versión publicada. `loyalty_transactions` es el registro inmutable de sellos (un sello por visita elegible); canjes se reflejan en `loyalty_rewards.redeemed_at`. Ajustes/reversos quedan fuera del POC. El progreso se deriva contando transacciones; no duplicar contador.

## Convenciones y restricciones adicionales para migraciones
- IDs text UUID/ULID, timestamps enteros UTC epoch ms; horarios semanales como minutos del día local (0..1440, inicio menor que fin). Booleanos integer 0/1. Dinero en unidad menor, duración en minutos. `CHECK` positivo para duración/intervalo/umbral, precio no negativo, anticipaciones válidas, estados válidos. Evitar solapamientos de intervalos de horario semanal.
- Todas las FK de dominio apuntan a padre del mismo negocio, con claves compuestas donde corresponde. Sin borrado en cascada de historial de operaciones. Normalizar teléfono con librería adecuada. Los nombres existentes no deben sobrescribirse desde una reserva pública.
- Índices parciales únicos: un ciclo `open` por (business_id, customer_id); un token activo no revocado por cita/tarjeta (rotar expirados explícitamente); índices de citas activas por recurso y cliente si las consultas lo justifican.
- `appointments` solo confirmado bloquea disponibilidad futura; los estados terminales no permiten cambios públicos. Guardar evento de reprogramación con fechas antiguas/nuevas y actor; no almacenar PII innecesaria.
- `visits` con cita debe coincidir con su cliente y servicio, y solo existir cuando está completada; FK de tenant no basta, agregar trigger/guarda. Una visita manual siempre lleva servicio. Una transacción debe corresponder al mismo cliente de su visita y ciclo, con servicio elegible para versión del ciclo; agregar guardas. `loyalty_rewards` solo puede existir para ciclo completado; vencimiento desde emisión; canje idempotente y condicional.
- Política de horario, desactivación de módulos/recursos y cambios de elegibilidad se ejecuta en servidor con guardas atómicas; `schedule_version` incrementa con cambios que afecten disponibilidad. Si configuración cambia entre lectura y escritura, recalcular/reintentar.

## Exclusión atómica de citas (patrón de migración propuesto)
```sql
CREATE TRIGGER appointments_no_overlap_insert
BEFORE INSERT ON appointments
WHEN NEW.status = 'confirmed'
BEGIN
  SELECT RAISE(ABORT, 'appointment_overlap')
  WHERE EXISTS (
    SELECT 1 FROM appointments a
    WHERE a.business_id = NEW.business_id
      AND a.status = 'confirmed'
      AND (a.resource_id = NEW.resource_id OR a.customer_id = NEW.customer_id)
      AND a.start_at < NEW.end_at AND a.end_at > NEW.start_at
  );
END;
```
Crear trigger equivalente BEFORE UPDATE (excluir `a.id = NEW.id`), preferir índices adecuados. Añadir CHECK start_at < end_at y consistencia con snapshot de duración. Este fragmento es ilustrativo; no sustituye validación de horarios, módulos, compatibilidad y reglas ni pruebas de concurrencia en D1. Si se usa batch, un fallo debe revertir alta, tokens y eventos. Reservar con idempotencia; reprogramación atómica conserva cita original si falla. Leer desde fuente consistente para operaciones críticas.

## Ciclo de lealtad (pseudoflujo)
1. Validar visita única (cita completada o manual) y cliente del tenant.
2. Si existe ciclo abierto, usar versión fijada; si no, comprobar elegibilidad con última versión publicada y abrir ciclo al primer sello.
3. Insertar transacción solo si servicio participa. Contar sellos; al llegar a umbral cerrar ciclo y emitir una recompensa con snapshot y vencimiento.
4. Próxima visita elegible inicia ciclo con reglas vigentes; las recompensas previas siguen disponibles hasta vencimiento/canje. No cambiar versiones existentes.
5. Completar visita, transacción y emisión dentro de una unidad atómica usando SQL condicional/triggers y D1 batch. Canjear mediante update con `redeemed_at IS NULL` y comprobación de vencimiento; verificar filas afectadas. No se permite añadir un sello manual desde la web pública.

## Pruebas obligatorias
- Dos solicitudes concurrentes para mismo recurso o cliente; citas consecutivas permitidas; reprogramación fallida conserva original.
- Aislamiento entre negocios, incluidos tokens, referencias y panel.
- Horarios heredados, override cerrado, pausa, bloqueo y duración que cruza cierre; timezone local y UTC.
- Idempotencia de alta de cita y visita; dos canjes concurrentes, vencimiento, cambios de programa durante ciclo, recompensa anterior intacta.
- Cambios operativos reflejados en la web sin build; desactivación de módulos bloquea rutas.
- Login/recuperación, tokens revocados, no revelar cliente por teléfono y ausencia de PII en logs; prueba de CPU y límites del proveedor.

## Pendiente antes de producción
Validar las migraciones y la concurrencia en una D1 remota autorizada, configurar biblioteca de auth y tablas generadas, recuperación del propietario, estrategia de prevención de suplantación por teléfono, política de bajas/anulaciones, backups y protección de datos. El diagrama no representa índices parciales, todas las restricciones CHECK ni triggers completos. No está certificado como esquema listo para producción.
