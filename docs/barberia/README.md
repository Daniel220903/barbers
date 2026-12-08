# Diseño de micrositios para barberías

Esta guía define una página pública reutilizable. BOXERS Zona Real es la primera aplicación visual. Cada establecimiento configura su identidad, contenido y módulos sobre la misma estructura. Las variantes y decisiones compartidas se documentan aquí.

## Concepto de página completa

![Concepto de página completa con el tema oscuro de BOXERS](referencias/boxers-pagina-completa.png)

La portada ya tiene una identidad definida. En la implementación actual, los servicios aparecen como lista de texto, el horario comparte el mismo bloque y la reserva queda al final de ese conjunto. El concepto da a cada tarea su propio espacio y repite la tipografía, las líneas finas y el ritmo visual de la portada.

| Sección | Diseño base |
|---|---|
| Portada | Nombre, sucursal y una acción principal. Si hay reserva disponible, lleva directamente al formulario. En caso contrario, lleva a la ubicación o al catálogo disponible. |
| Servicios | Carta con filas y columnas alineadas para servicio, duración y precio. Los datos vienen de D1. En móvil, duración y precio acompañan el nombre en una segunda línea. |
| Galería | Una franja corta de imágenes autorizadas entre la carta y la reserva. Se omite cuando no hay material. |
| Reserva | Bloque de alto contraste con un título y una sola acción principal. El formulario revela los turnos después de elegir servicio y fecha, y solicita los datos de contacto después de elegir hora. |
| Horarios y ubicación | Dos columnas en escritorio y una en móvil. Dirección completa, horario y enlace para llegar. |
| Lealtad | Bloque opcional que describe el programa y cómo usar el enlace privado entregado por el negocio. El acceso a la tarjeta requiere ese enlace. |
| Pie | Nombre, sucursal y enlaces de utilidad. |

Los servicios, precios, horarios y fotografías de la lámina son ilustrativos. El enlace de lealtad representa el punto de información del programa. La tarjeta sigue vinculada a su enlace privado.

## Extensiones por establecimiento

- **Base compartida.** Estructura, componentes, comportamiento de reserva, estados vacíos y acceso a lealtad.
- **Identidad del establecimiento.** Nombre, tipografía, colores, imágenes, textos, dirección y módulos habilitados.
- **Operación.** Catálogo, horarios, agenda y recompensas se administran con los flujos existentes.
- **BOXERS Zona Real.** Fondo carbón, texto crema, acentos burdeos y fotografía cálida. La reserva sobre fondo crema aporta contraste entre bloques. [Bocetos y decisiones previas](referencias/boxers-design.md)

## Implementación actual

La plantilla usa la identidad y las imágenes configuradas en el manifiesto de sitios. BOXERS conserva el tema oscuro. La página muestra la carta, la reserva, los horarios y la ubicación en secciones independientes. La galería aparece cuando hay fotos configuradas y el bloque de lealtad cuando el programa está activo. El diseño usa los datos de D1 para precios, horarios y disponibilidad.
