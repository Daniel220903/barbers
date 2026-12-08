# Instrucciones para asistentes de desarrollo

## Objetivo
Construir micrositios comerciales modulares para pequeños negocios. Primera demo barbería; no crear un CRM ni acoplar la lógica a barberías. Priorizar sencillez, costo y experiencia móvil.

## Fuente de verdad
Leer `docs/product.md`, `docs/business-rules.md`, `docs/architecture.md`, `docs/database.md` y `docs/schema.dbml` según la tarea. Reglas C confirmadas prevalecen sobre propuestas P. Si hay contradicción, explicarla y pedir decisión únicamente si afecta negocio, seguridad, costo o arquitectura. Decisiones menores de UX se pueden tomar y documentar.

## Convenciones
- Documentación y comunicación en español; código, identificadores y nombres de archivos técnicos en inglés.
- TypeScript estricto. Validar entradas de API con Zod, validar permisos y tenant en servidor. No duplicar lógica del calendario para IA.
- No introducir frameworks, capas, patrones, servicios, agentes ni carpetas sin necesidad demostrable. Mantener dependencias mínimas y lockfile.
- No exponer claves, contraseñas, tokens, teléfonos ni datos sensibles en repositorio, logs, prompts o HTML público. No almacenar contraseñas en claro; usar biblioteca de auth revisada.
- D1: cambios de datos relacionados atómicos; evitar transacciones interactivas incompatibles. Migraciones revisadas y versionadas; no aplicar remotamente sin autorización.
- No alterar reglas comerciales confirmadas ni incorporar pagos, CRM, WhatsApp API, inventario o multi-sucursal sin decisión explícita.

## Flujo ligero
1. Leer contexto relevante y verificar estado real del repositorio.
2. Proponer plan breve para tareas no triviales; explicitar supuestos y riesgos.
3. Implementar cambio acotado y reutilizable.
4. Ejecutar validaciones pertinentes y pruebas de reglas críticas; no afirmar éxito si no se ejecutaron.
5. Revisar contra requisitos, actualizar documentación solo si cambió el comportamiento y resumir cambios, pendientes y pruebas.

## Criterios de terminado
Funcionalidad usable en móvil, estados de carga/error/vacío, validación cliente y servidor, autorización por tenant, manejo de concurrencia/idempotencia si aplica, pruebas relevantes, sin secretos, documentación consistente. IA nunca declara reservación exitosa hasta respuesta real del backend. No desplegar ni contratar servicios sin autorización.
