# Módulo H — Predicción de llegada y aviso al cliente

Archivo: `modulos/h-eta.js` · `id: 'H'` · `modulo: 'eta'` · colección `mod_eta` · pestaña En ruta.

## Cálculo
- Aplica a pedidos activos en `pre_despacho` y `en_ruta`.
- **Probable** = ahora + máx(0, p50 del estado − horas que lleva) (+ p50 de `en_ruta` si está en pre-despacho).
- **A más tardar** = lo mismo con p90.
- Los tiempos normales salen de `engine.baselinePara` (ruta → transp.+depto → transportadora → global → defecto).
  Si el nivel es `defecto` no hay p50: el probable usa el p90 y la fila dice "sin tiempo típico".
- **Atrasado**: la fecha de entrada al estado + p90 acumulado ya pasó. Se compara sin el piso de 0.
- Días en hora de Colombia (UTC−5): hoy, mañana, 2 o más días.

## Marcas en vivo
- `ETA_LLEGA_MANANA` · flag `aviso` · severidad 1 · `detail: {eta_p50, eta_p90}`. No usa `en_riesgo` para no inflar la cifra de plata en riesgo del encabezado.
- `ETA_ATRASADO` · flag `estancado` · severidad 2 · `detail: {eta_p90, horas_de_atraso}`.

## Precisión
Para cada pedido entregado con historial completo: ETA que habría dado el modelo al salir de pre-despacho
(p50 y p90 de `en_ruta`), con los tiempos normales calculados **sin ese pedido** (deja uno fuera).
Muestra el error medio en horas y el % que llegó antes de "a más tardar". Con menos de 5 casos: "pocos datos".

## Aviso al cliente
- Solo en "Llegan mañana". Si `payment_method` indica recaudo (contra entrega), el mensaje pide tener listo el valor.
- No incluye nombre, teléfono ni dirección del comprador.
- "Marcar como avisado" escribe `mod_eta/<order_id>` `{order_id, avisado_at, eta_probable}` solo con clic y con `ctx.db && ctx.puedeEditar`.
  Sin base, queda en memoria. La suscripción a `mod_eta` se abre una vez en `montar`.
