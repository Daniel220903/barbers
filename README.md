# Micrositios comerciales — POC

Base local de una plataforma de micrositios comerciales para pequeños negocios. Astro sirve la página de estado y una isla React consulta la API de Hono. El Worker comprueba su conexión con D1 mediante Drizzle.

## Documentación
- [Producto](docs/product.md)
- [Reglas de negocio](docs/business-rules.md)
- [Arquitectura](docs/architecture.md)
- [Base de datos](docs/database.md)
- [Diagrama DBML](docs/schema.dbml)
- [Instrucciones de IA](AGENTS.md)
- [Inicialización y plan de trabajo](docs/setup.md)
- [Despliegue en producción](docs/deploy.md)

## Ejecución local

Consulta la [guía de desarrollo](docs/setup.md) para instalar dependencias, arrancar el proyecto y comprobar D1. Las migraciones y los datos ficticios de tres negocios están disponibles en `packages/database`.

[Diseño reutilizable para barberías](docs/barberia/README.md)
