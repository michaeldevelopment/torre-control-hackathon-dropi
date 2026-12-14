# Escala tipográfica

Fecha: 2026-12-13

## Qué se decidió
Ningún `font-size` en píxeles sueltos. Todos los tamaños salen de 7 variables definidas en
`:root` de `index.html`, y los módulos las usan igual porque son globales:

| Token | Tamaño | Para qué |
|---|---|---|
| `--fs-display` | 32px | cifras grandes: KPI de Hoy, conteo por estado |
| `--fs-h1` | 27px | título de la página |
| `--fs-h2` | 23px | título de sección y de módulo, título del detalle, cifra destacada de una fila (fecha de llegada, resumen de reglas, precisión) |
| `--fs-h3` | 19px | subtítulos dentro de una sección (`h3.sub`, h3 de los paneles y de los módulos) |
| `--fs-body` | 16px | párrafos, celdas, campos de formulario, pestañas |
| `--fs-small` | 14px | texto de apoyo: ayudas, notas, pie, botones, segundas líneas legibles |
| `--fs-micro` | 12.5px | mono y etiquetas: badges de marcas, pills, encabezados de tabla, guías, `.sub2` |

En pantallas de 640px o menos baja la escala completa (`--fs-h1:23 · h2:20 · h3:18 · display:27`),
no un título suelto, para que la jerarquía se mantenga en móvil.

## Por qué
Antes cada regla traía su propio número (10.5, 11, 12.5, 13.5, 16.5, 17.5, 18.5…) y había títulos
de módulo en 16px debajo de subtítulos en 17.5px: la jerarquía no se leía. Con la escala, el orden
display > h1 > h2 > h3 > body > small > micro se cumple en toda la página y cambiar un nivel es
cambiar una línea.

## Cómo se sostiene
- `.modulo>b:first-child` lleva el título de cada módulo a `--fs-h2` (antes heredaba el cuerpo).
- `tests/smoke.js` falla si vuelve a aparecer un `font-size` en px en `index.html` o en los módulos.
