# Decisión: las marcas se pintan por severidad, no por tipo

Fecha: 2026-12-13

## Qué se decidió
El badge de una marca ya no se colorea por `flag` (`en_riesgo` / `estancado`), sino por **severidad**:

- **alta (rojo)** — actuar hoy: `ETA_ATRASADO`, `OFICINA_ULTIMO_DIA`, `OFICINA_POR_VENCER`,
  `PLAZO_NOVEDAD_POR_VENCER`, `NOVEDAD_SIN_GESTION`, `ESTANCADO_ALTO_VALOR`, `RECLAMO_POSIBLE`,
  `AUDITOR_PATRON_SOSPECHOSO`, `AUDITOR_VISITA_NEGADA`.
- **media (ámbar)** — vigilar: `TIEMPO_SOBRE_P90`, `ESTADO_SIN_MOVIMIENTO`, `REGLA_RIESGO_HISTORICO`,
  `OFICINA_RECORDATORIO_PENDIENTE`, `SIN_CLASIFICAR`.
- **baja (gris)** — informativo: `ETA_LLEGA_MANANA` y cualquier código desconocido.

El mapa vive en un solo objeto (`SEVERIDAD` en `index.html`). Prioridad: `marca.severidad` →
`motivos` en forma objeto o mapa `severidad` del módulo → mapa central → `baja`.
Los badges de cada fila van ordenados de mayor a menor severidad.

## Por qué
El color tenía que decir "qué hago", no "de dónde salió la marca". Un badge ámbar y uno rojo
en la misma fila ordenan el trabajo del día sin leer el texto.

## Tooltip
Cada badge muestra "Por qué:" (dato concreto sacado de `detail` o del pedido) y "Qué hacer:"
(diccionario por `reason_code`). Es un tooltip propio en `#tip`, posicionado con `position:fixed`
desde JS: el atributo `title` no es accesible y `.tablewrap` (overflow) recortaba uno absoluto.
Si a la marca le falta un dato, el tooltip escribe solo lo que hay — nunca `undefined` ni `NaN`;
`tests/smoke.js` lo verifica sobre todas las marcas del escenario.
