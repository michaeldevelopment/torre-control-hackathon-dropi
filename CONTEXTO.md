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
