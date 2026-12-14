# CONTEXTO — Torre de control de entregas

## Qué es
Una torre de control de pedidos **después del despacho**, para tiendas que venden con Dropi.
Lee los pedidos con el MCP de Dropi, traduce los 207 estados de las transportadoras a un solo idioma,
guarda la línea de tiempo de cada pedido y marca los que están estancados o en riesgo, con la plata en juego.
El humano no busca problemas: la torre se los pone en una cola ordenada, con la acción y el mensaje listos.

> "Fer y Dewer optimizan antes del despacho. Esto defiende el pedido después, que es donde se pierde la plata,
> y lo hace con todas las transportadoras en un mismo idioma."

## Para quién
- Primario: dropshippers en Colombia que venden contraentrega (COD) con Dropi y operan entre 10 y 800 pedidos al día.
- Secundario: cualquier usuario de Dropi en LATAM. Funciona sin programar: es un artifact de claude.ai.
- Demo: escenario simulado de 15 pedidos (permitido en la hackathon según Michael). El modo real lee la cuenta de Dropi.

## Problema que resuelve
1. La ventana para salvar un pedido en novedad es corta y nadie la ve; a 300+ pedidos al día se resuelve a mano.
2. El mensajero reporta novedades que no ocurrieron, y no hay forma de medirlo ni de probarlo.
3. Hay pedidos congelados (sin movimiento, rezago, en investigación) que nadie nota.
4. Pedidos que llegan a oficina y vuelven porque el cliente no los recoge a tiempo.
5. Cada transportadora usa su propio vocabulario: no hay una sola vista de qué está en riesgo.
6. El MCP solo da el estado actual: sin historia no se sabe cuánto lleva cada pedido en cada estado.

## Cómo lo resuelve (módulos)
- **A. Núcleo:** normalización de estados, línea de tiempo, tiempos normales por ruta, marcas, 6 pestañas y detalle de cada pedido.
- **B. Auditor de novedades:** patrones anómalos por transportadora y ciudad, y reclamo con evidencia.
- **F. Rescate en oficina:** cuenta regresiva de la custodia y recordatorios escalonados al cliente.
- **H. Predicción de llegada:** fecha estimada de entrega y aviso al cliente el día anterior.
- **I. Reglas aprendidas:** reglas explicables sacadas del historial, aplicadas a los pedidos pendientes.

Arquitectura: artifact + su base de datos + tarea programada de Claude. Sin servidor propio.

## Qué NO va a hacer
- No modifica pedidos en Dropi (el MCP no lo permite): recomienda y el humano ejecuta.
- No crea pedidos (`create_order`).
- No elige transportadora antes del despacho ni valida direcciones con mapas (eso ya lo mostró Fer).
- No gestiona stock ni precios de proveedores (eso ya lo mostró Dewer).
- No llama ni chatea con clientes: Chatea Pro ya tiene agentes de WhatsApp y de voz. La torre decide qué decir y a quién.
- No es un backend propio ni una app con login.

## Datos demo En oficina
4 pedidos ficticios en estado `en_oficina` (`93990003`, `93990010`, `93990011` y `93990020`: 9, 70, 79 y 140 h
en oficina) con 3 registros de recordatorios del módulo F, para que la pestaña "En oficina" tenga casos de las
tres etapas del plan sin llenarse. Con el pedido del escenario simulado que también está en oficina, la pestaña
muestra 5. Viven en `data/demo/`, no en el escenario, y todos llevan `demo_oficina: true` para distinguirlos y borrarlos.

- Regenerar las fechas (se desactualizan solos): `python data/demo/gen_demo_oficina.py`. Reancla cada línea de
  tiempo a la hora actual de Bogotá, valida que cada estado crudo exista en `status-mapping.json` y que el último
  mapee a `en_oficina`, y reescribe `borrar_demo_oficina.json`.
- Cargarlos en la base del artifact: `ArtifactData` con `action: batch` y las ops de `data/demo/ofi_orders.json`
  (4) y `data/demo/ofi_mods.json` (3); el `path` de cada op se parte en `collection` + `doc_id`
  (`orders/93990001` → `orders` + `93990001`). Un archivo por llamada: el límite son 50 escrituras.
- Borrarlos: las 7 ops de `data/demo/borrar_demo_oficina.json`, de la misma forma.

## Datos demo En ruta (ETA)
4 pedidos ficticios en ruta (`93990021`–`93990024`, con `demo_eta: true`) para que la pestaña "En ruta" tenga
casos del módulo H: 2 que llegan hoy y 2 que llegan mañana, estos últimos con la marca `ETA_LLEGA_MANANA` y el
mensaje de aviso para copiar. Uno es contraentrega y el otro pagado, para ver las dos versiones del mensaje.

- Regenerarlos: `node data/demo/gen_demo_eta.js`. La ETA es el p50 del tramo en ruta menos lo que el pedido lleva
  en el estado, así que el script fija la hora de llegada y despeja desde cuándo lleva en ruta. Usa `engine.js`
  y los mismos pedidos de la página para sacar el p50, valida que cada estado crudo mapee a `en_ruta` y que el
  pedido caiga en el grupo pedido. Por eso este generador es JS y el de oficina es Python.
- Cargarlos y borrarlos: igual que los de oficina, con las ops de `data/demo/eta_orders.json` (4) y
  `data/demo/borrar_demo_eta.json` (4).

## Vocabulario del cliente
| Término | Significado |
|---|---|
| Novedad | Incidencia de la transportadora en la entrega; tiene un plazo para resolverse |
| Estado original | El estado tal como lo reporta la transportadora (Envía, Interrapidísimo, Coordinadora…) |
| Estado base | Uno de los 9 estados normalizados de la torre (pre-despacho, en ruta, en oficina, novedad, entregado, devolución, perdido, anulado, sin clasificar) |
| Línea de tiempo | La historia de cambios de estado de un pedido, armada con consultas periódicas |
| Tiempo normal (p50/p90) | Cuánto dura un estado en esa ruta: la mitad de los pedidos y 9 de cada 10 |
| Estancado | Pedido que lleva en su estado más tiempo de lo normal para su ruta |
| En riesgo | Pedido con una marca que puede costar la venta (plazo por vencer, custodia por vencer, posible pérdida…) |
| Plata en riesgo | Suma del valor de los pedidos con marcas de riesgo |
| Custodia | Días que la oficina guarda un pedido antes de devolverlo |
| Guía | Número de envío de la transportadora |
| Contraentrega / con recaudo | El comprador paga al recibir |
| Huella | Perfil de riesgo del comprador según su teléfono, con historial en toda la red Dropi |
| Chatea Pro | Herramienta de WhatsApp con IA (y agentes de voz) que usan muchas tiendas de Dropi |
