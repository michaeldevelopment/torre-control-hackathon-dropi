# Decisión: arquitectura

- Todo dentro de Claude: **artifact** (interfaz), su **base de datos** (capacidad `db`) y una **tarea programada** de Claude. Sin servidor propio.
- La base guarda solo hechos: pedidos y su línea de tiempo, configuración, ejecuciones, estados sin clasificar y correcciones.
- Lo derivado se calcula en vivo en la página con `engine.js`: tiempos normales por ruta y marcas del núcleo. Así nunca queda desactualizado.
- El mismo `engine.js` lo usan la página ("Sincronizar ahora") y la tarea programada (con `node`).
- Los módulos B, F, H e I son un archivo cada uno en `modulos/`, enganchados con `TorreModulos.registrar`. Ver `docs/CONTRATO_MODULOS.md`.
- Descartado: backend en Node/Prisma/Next.js (era la primera versión del spec de A).
