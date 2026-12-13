# PRD — Torre de control de entregas

> Hackathon Dropi 2026 · Dueño: Michael Sanabria · Versión 1.0 (13-dic-2026)
> Artifact: https://claude.ai/artifact/UApJ83sZ7X1n31D6GmRt8B

## 1. Resumen
Una torre de control que **defiende el pedido después del despacho**. Lee los pedidos con el MCP de Dropi, traduce los 207 estados de las transportadoras a 9 estados base, guarda la línea de tiempo de cada pedido y marca los que están estancados o en riesgo, con la plata en juego. Cada módulo convierte esas marcas en una acción concreta:
- reclamarle a la transportadora
- recordarle al cliente que recoja su pedido
- avisarle que llega mañana
- aplicar una regla de despacho aprendida

Vive dentro de Claude (artifact + base de datos + tarea programada), así que cualquier usuario de Dropi lo usa sin programar.

## 2. Problema
| # | Dolor | Evidencia |
|---|---|---|
| 1 | La ventana para salvar una novedad es corta y nadie la ve a tiempo | Plazo de días; a 300–800 pedidos/día se resuelve a mano, uno por uno |
| 2 | Novedades falsas del mensajero ("ausente", "cerrado") | Queja recurrente de los que venden mucho; hoy no se mide ni se prueba |
| 3 | Pedidos congelados que nadie nota | Estados SIN MOVIMIENTOS, STAND BY, REZAGO, EN INVESTIGACIÓN |
| 4 | Pedidos que llegan a oficina y vuelven | PARA RECLAMAR EN OFICINA, EN PUNTO DROOP: "llegó" y aun así se pierde |
| 5 | Cada transportadora habla su idioma | 207 estados; mismo hecho con varios nombres (ENTREGADA, ENTREGA EXITOSA, DESPACHO EFECTIVO) |
| 6 | No hay historia | El MCP solo da el estado actual; no se sabe cuánto lleva cada pedido en cada estado |

**Por qué ahora:** en los lives de la hackathon, las soluciones de los líderes (Dewer: stock y precio; Fer: transportadora, direcciones y panel) se concentran antes del despacho o en paneles horizontales. Nadie cubre la profundidad después del despacho.

## 3. Usuarios
- **Operador logístico / dueño de tienda** (10–800 pedidos/día, contraentrega, Colombia). Abre la torre 2 o 3 veces al día y necesita saber qué atender primero y qué decir.
- **Equipo de soporte** de tiendas grandes: trabaja la cola de novedades y oficina.
- **Jurado de la hackathon:** necesita ver el impacto en pedidos entregados en menos de 60 segundos.

## 4. Objetivos y métricas
| Objetivo | Métrica | Meta del demo |
|---|---|---|
| Ver el riesgo en pesos | Plata en riesgo visible al abrir | Sí, en la pestaña Hoy |
| Ordenar el trabajo | Pedidos en riesgo ordenados por severidad y valor | Top 5 en Hoy |
| Un solo idioma | Estados de `list_statuses` con equivalencia | 100% (o en `sin_clasificar` con sugerencia) |
| Medir contra lo normal | Pedidos con comparación contra el p90 de su ruta | Todos los activos con tiempo normal o valor por defecto |
| Más pedidos entregados | Novedades y oficina rescatadas; estancados detectados antes | Medible en modo real; en el demo se muestra con el guion |

## 5. Alcance
**Entra (v1):**
- **A. Núcleo:** normalización, línea de tiempo, tiempos normales por ruta, 8 marcas, 6 pestañas, detalle del pedido, panel de sincronización y equivalencias, modo demo, modos simulado y real, tarea programada cada 12 h.
- **B. Auditor de novedades:** patrones anómalos por transportadora y ciudad, "verificar visita" y reclamo con evidencia.
- **F. Rescate en oficina:** plan de 3 recordatorios, mensajes para copiar, registro de envío y tasa de rescate.
- **H. Predicción de llegada:** fecha probable y "a más tardar", agrupación por día, aviso el día anterior, precisión del modelo.
- **I. Reglas aprendidas:** reglas explicables (soporte ≥ 5, lift ≥ 1,5) aplicadas a pedidos pendientes, con honestidad sobre la falta de datos.

**No entra:**
- Modificar o crear pedidos en Dropi.
- Hablar con clientes, por WhatsApp o por voz (Chatea Pro lo hace).
- Elegir transportadora antes del despacho o validar direcciones (Fer).
- Stock y precios de proveedores (Dewer).
- Meta Ads.
- Un backend o una app propia.

**Visión (después de la hackathon):** recuperador de plata (indemnizaciones), reroute preventivo por rutas degradadas, redirección de entregas fallidas, torre logística colaborativa para los otros países.

## 6. Requisitos funcionales
**Núcleo A**
- RF-A1. Normalizar cada estado original a un estado base con `status-mapping.json` y las correcciones aprobadas. El original siempre visible.
- RF-A2. Estados desconocidos → `sin_clasificar`, con sugerencia de Claude y aprobación humana. Nunca automática.
- RF-A3. Línea de tiempo por pedido, con una entrada por cambio; `entered_at` desde la línea de tiempo.
- RF-A4. Tiempos normales p50/p90 por ruta, con respaldo de niveles y mínimo de 5 muestras.
- RF-A5. Marcas del núcleo calculadas en vivo (ver `memoria/marcas-y-umbrales.md`).
- RF-A6. **Pestañas:**
  - Hoy: plata en riesgo, estados y top 5
  - Novedades
  - En oficina
  - En ruta
  - Todos los pedidos (con filtros)
  - Reglas
- RF-A7. **Detalle del pedido:** datos, comparación contra lo normal, marcas y línea de tiempo vertical.
- RF-A8. **Panel:** modo simulado o real, "Sincronizar ahora", historial de ejecuciones, estados sin clasificar, tabla de equivalencias con buscador, modo demo y diagnóstico.
- RF-A9. **Tarea programada cada 12 h:** registra cambios de estado, pedidos nuevos, estados desconocidos y el resumen de la ejecución.

**Módulos:** ver criterios de aceptación en `docs/prompts/B-auditor.md`, `F-oficina.md`, `H-eta.md` e `I-reglas.md`.

## 7. Requisitos no funcionales
- **Privacidad:** datos personales enmascarables (modo demo); nada de datos reales en el repositorio; logs sin datos personales.
- **Seguridad:** solo lectura sobre Dropi; valores externos escapados; reglas de la base de datos: leer `view`, escribir `admin`.
- **Honestidad:** con pocos datos se dice "pocos datos" y se muestra N. Los plazos supuestos se señalan como tales.
- **Resiliencia:** si la base de datos no responde, la página funciona con el escenario en memoria. Un módulo que falla no tumba la página.
- **Móvil y modo oscuro:** todas las tablas son legibles a 360 px.

## 8. Demo y video (60 s)
1. Hoy: "6 pedidos en riesgo por $1.299.200".
2. Clic en el estancado de alto valor: "lleva 5,8 días en ruta; lo normal en esta ruta es 3,4". Se ve la línea de tiempo.
3. Novedades / Oficina: el pedido por vencer, con su acción y el mensaje listo.
4. "Sincronizar ahora": cambia el estado, la línea de tiempo crece y la plata en riesgo se actualiza.
5. Cierre: "207 estados, un solo idioma, después del despacho, dentro de Claude".

## 9. Riesgos
| Riesgo | Mitigación |
|---|---|
| `list_orders` no trae el estado de la transportadora o `updated_at` | El diagnóstico lo detecta; el demo usa el escenario simulado |
| Plazos de Dropi distintos a los supuestos | Configurables en `config/main`; la página avisa que son supuestos |
| La tarea programada no accede a la base de datos | Botón "Sincronizar ahora" con el mismo motor |
| Los módulos no están a tiempo | Orden H → F → B → I; el núcleo solo ya es demostrable |
| Propiedad intelectual cedida a Dropi | Decisión consciente de Michael; revisar los términos |

## 10. Supuestos y preguntas abiertas
Ver `memoria/pendientes-validar.md`.
