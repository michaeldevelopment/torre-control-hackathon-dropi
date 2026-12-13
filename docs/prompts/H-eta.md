# Prompt — Módulo H: Predicción de llegada y aviso al cliente

> Pega primero `docs/prompts/_comun.md` y luego esto. Rama: `modulo-h`. Archivo: `modulos/h-eta.js` (`id: 'H'`, `modulo: 'eta'`, prefijo `ETA_`).

**Problema:** las dos causas más comunes de novedad son "cliente ausente" y "no tenía el dinero". Si el cliente supiera el día antes que su pedido llega mañana, ambas bajan.

**Qué construir** (en la pestaña En ruta, dentro de `[data-modulo="H"]`):

1. **Fecha estimada de entrega (ETA)** para cada pedido `en_ruta` y `pre_despacho`:
   - Desde la línea de tiempo y los tiempos normales (`entrada.baselines` / `engine.baselinePara`), suma el tiempo que le falta en su estado actual (p50 del estado menos las horas que lleva, mínimo 0). Si está en pre-despacho, súmale además el p50 de `en_ruta`.
   - Da un rango: **probable** (con p50) y **a más tardar** (con p90).
   - Indica el nivel de los tiempos normales usados (ruta, transportadora o defecto) y cuántos casos los respaldan.
2. **Agrupación por día:** "Llegan hoy", "Llegan mañana", "En 2 o más días" y "Atrasados" (ya superaron la fecha "a más tardar"). Cada grupo es una lista con valor, ciudad, transportadora y fecha estimada, y un botón que llama `ctx.abrirPedido`.
3. **Aviso previo al cliente.** En "Llegan mañana", un mensaje para copiar: "Hola, tu pedido de <producto> llega mañana con <carrier>. Ten listos $<valor> y a alguien que reciba…". Usa `payment_method` para decidir si menciona el pago.
   - Con base de datos, "Marcar como avisado" guarda en `mod_eta/<order_id>` `{avisado_at, eta_probable}`.
4. **Marcas en vivo (`marcas()`):**
   - `ETA_LLEGA_MANANA` (severidad 1): recordatorio para avisar al cliente.
   - `ETA_ATRASADO` (severidad 2): superó la fecha "a más tardar", con `detail: {eta_p90, horas_de_atraso}`.
5. **Precisión.** Con los pedidos ya entregados de `ctx.pedidos` (incluidos los históricos), compara la ETA que habría dado el modelo al salir de pre-despacho con la entrega real. Muestra el error medio en horas y el porcentaje que llegó antes de la fecha "a más tardar". Si hay menos de 5 casos, muestra "pocos datos".

**Criterios de aceptación:**
- En el escenario, el #93233590 (Coordinadora, Cali, 5,8 días en ruta) sale como atrasado y el #93231882 (en reparto) llega hoy o mañana.
- `npm test` y `npm run test:modulos -- H` pasan.
- No escribe en la base de datos sin un clic del usuario.
