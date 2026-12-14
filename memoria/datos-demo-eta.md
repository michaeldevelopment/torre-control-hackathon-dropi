# Datos demo En ruta (ETA)

- 4 pedidos ficticios en ruta, `93990021`–`93990024`, con `demo_eta: true`. Dos llegan hoy y dos mañana, para que
  el módulo H tenga los grupos "Llegan hoy" y "Llegan mañana" con algo adentro en la demo.
- Solo los de mañana traen marca (`ETA_LLEGA_MANANA`), mensaje para copiar y botón "Marcar como avisado": así
  está hecho el módulo. `93990023` es contraentrega y `93990024` está pagado, para ver las dos versiones del texto.
- Rutas elegidas por tener historial suficiente en los 20 pedidos históricos: Envia|Cundinamarca|Bogota D.C.
  (p50 49,5 h), Coordinadora|Valle del Cauca|Cali (56,8 h), Interrapidisimo|Santander|Bucaramanga (55,6 h) y
  Envia|Antioquia|Medellin (48,4 h). Si cambian los históricos, cambian los p50 y el generador recalcula solo.
- Generador: `node data/demo/gen_demo_eta.js`. Está en JS, no en Python como [datos-demo-oficina](datos-demo-oficina.md),
  porque necesita `engine.js` para los tiempos normales; duplicar ese cálculo en Python era peor.
  Falla si un estado crudo no mapea a `en_ruta`, si el p50 de la ruta no alcanza para la hora pedida o si el
  pedido quedaría atrasado (lleva más que el p90).
- El escenario simulado ya traía un pedido que llega hoy, así que la página muestra 3 en "Llegan hoy" y 2 en
  "Llegan mañana".
- Las fechas se calculan al correr el script: hay que correrlo otra vez y recargar antes de la demo.
