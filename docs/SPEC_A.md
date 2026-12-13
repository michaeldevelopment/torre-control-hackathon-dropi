# SPEC A (v2): Torre de control de entregas, todo dentro de Claude

> Reemplaza a `SPEC_A_torre_control.md` (Prisma/Next.js). Arquitectura nueva: **artifact existente + base de datos del artifact + tarea programada de Claude cada 2 horas**. Sin servidor propio.
>
> Artifact a modificar (no se reconstruye): https://claude.ai/artifact/UApJ83sZ7X1n31D6GmRt8B, titulado "Torre de control de entregas", con los archivos `index.html` y `mock-dropi.json`.
>
> Alcance de esta fase: **solo el núcleo A**. B, F, H e I quedan como espacios reservados en la interfaz, con el contrato de datos listo para que se conecten después.

## 0. Estado de la implementación (13-dic-2026)

Construido y publicado en el artifact. Diferencias con el diseño original, decididas durante la construcción:

- **Lo calculado se calcula en vivo en la página.** La base de datos guarda solo los hechos: pedidos y su línea de tiempo, configuración, ejecuciones, estados sin clasificar y correcciones. La página calcula en cada carga, con `engine.js`, los tiempos normales por ruta y las marcas del núcleo. Las colecciones `flags` (module `core`) y `baselines` quedan como copia para los módulos, y "Sincronizar ahora" las escribe.
- **Tiempos normales en un solo documento:** `baselines/indice` = `{items: {nivel__clave__estado: {...}}, computed_at}`, en lugar de un documento por ruta.
- **Motor compartido:** `engine.js` es un archivo del artifact. Lo usan la página y la tarea programada (con `node`).
- **La tarea programada solo registra hechos:** cambios de estado (modo simulado: el paso del guion; modo real: `list_orders`), pedidos nuevos, estados desconocidos con sugerencia, y `runs/ultimo` + `runs/historial`. No recalcula marcas; la página lo hace.
- **Archivos del artifact:** `index.html`, `engine.js`, `status-mapping.json`, `mock-escenario.json`. Se retiró `mock-dropi.json`.
- **Capacidades:** `mcp` (Dropi), `db` (regla de raíz `read: view`, `write: admin`) y `user`.
- **Escenario:** 15 pedidos activos + 20 históricos entregados + 4 pasos. El paso 1 de la tarea cambia `#93232004` a `ENVÍO ADMITIDO` (Interrapidísimo no tiene "EN TRANSITO").
- **Tarea programada:** "Torre de control Dropi: sincronización", cada 2 horas en el minuto 2.

---

## 1. Qué tiene que lograr A

1. **Normalizar:** convertir el estado de transportadora de cada pedido en un estado base, sin perder nunca el original.
2. **Línea de tiempo:** cada 2 horas, una tarea programada consulta los estados y guarda cada cambio en la base de datos del artifact.
3. **Tiempos normales por ruta:** calcular cuánto dura normalmente cada estado por ruta, con valores por defecto mientras no haya datos suficientes.
4. **Marcas:** `estancado` y `en_riesgo`, con su motivo.
5. **Interfaz con pestañas:** Hoy · Novedades · En oficina · En ruta · Todos los pedidos · Reglas, más el detalle de cada pedido con su línea de tiempo.
6. **Dos modos:** `simulado` (15 pedidos simulados que cambian con un guion) y `real` (MCP de Dropi).
7. **Contrato para módulos:** B, F, H e I leen los pedidos y escriben solo sus propias marcas.

---

## 2. Arquitectura

```
┌──────────────────────────────┐        cada 2 h         ┌──────────────────────────┐
│ Tarea programada de Claude   │ ──────────────────────▶ │ Base de datos del artifact│
│  modo real: MCP Dropi        │   db_write (orders,     │  (capacidad db)           │
│  modo simulado: guion        │   flags, baselines...)  └────────────┬─────────────┘
└──────────────────────────────┘                                      │ onSnapshot / get
                                                                      ▼
                                                      ┌──────────────────────────────┐
                                                      │ Artifact (index.html)        │
                                                      │  pestañas + detalle + panel  │
                                                      │  botón "Sincronizar ahora"   │
                                                      │  (usa mcp en el navegador)   │
                                                      └──────────────────────────────┘
```

- **Capacidades del artifact:** `db`, `user` y `mcp` (esta última ya existe). El orden importa: primero se declaran las capacidades y después se publica el código que las usa.
- **Quién escribe en la base de datos:**
  - la tarea programada, con la herramienta `db_write` de artifacts
  - opcionalmente, la propia página cuando el dueño pulsa "Sincronizar ahora"

  Ambos caminos usan **la misma lógica de normalización y cálculo**, documentada en la sección 6.
- **Permisos de la base de datos:** cualquiera con acceso a la página puede leer; solo el dueño o los editores pueden escribir.
  ```js
  db: { rules: [ { path: "", read: "view", write: "admin" } ] }
  ```
  Si la regla de raíz no es válida, se pone una regla por colección con `read:"view", write:"admin"`.

---

## 3. Modos

| Modo | Fuente de datos | Para qué |
|---|---|---|
| `simulado` | `mock-escenario.json` (archivo nuevo del artifact): 15 pedidos con historial y un guion de pasos | El demo de la Hackatón |
| `real` | MCP de Dropi (`list_orders`, `list_statuses`, `get_customer_fingerprint_profile`) | Una cuenta real |

- El modo activo se guarda en la base de datos, en `config/main.modo`. La tarea programada lo lee al arrancar.
- **Modo simulado:** en cada ejecución, la tarea aplica el siguiente paso del guion (`config/main.paso_simulacion` + 1). Cuando se acaban los pasos, ya no cambia nada y registra "sin cambios". Así el demo muestra cambios de estado reales entre ejecuciones.
- La franja amarilla actual del artifact ("Datos simulados — no son pedidos reales") **se mantiene** en modo simulado.

---

## 4. Normalización

### 4.1 Estados base

| `base_state` | Quién actúa | Pestaña |
|---|---|---|
| `pre_despacho` | Tú o la bodega | Todos |
| `en_ruta` | Transportadora | En ruta |
| `en_oficina` | Cliente (recoger) | En oficina |
| `novedad` | Tú (resolver) | Novedades |
| `entregado` | Nadie (final) | Todos |
| `devolucion` | Bodega o proveedor | Todos |
| `perdido` | Tú (reclamar) | Todos + alerta en Hoy |
| `anulado` | Nadie (final) | Todos |
| `sin_clasificar` | Revisión manual | Todos + alerta en el panel |

### 4.2 Tabla de equivalencias
- Archivo nuevo del artifact: **`status-mapping.json`**, que se entrega listo (206 llaves normalizadas, que cubren los 207 estados de `list_statuses`).
- `normalize(s)` = NFD sin tildes → MAYÚSCULAS → espacios colapsados → trim.
- Orden de búsqueda:
  1. `mapping_overrides/{carrier}__{norm_key}` en la base de datos (correcciones manuales)
  2. `status-mapping.json` con (`carrier`, `norm_key`)
  3. `status-mapping.json` con (`''`, `norm_key`), el estado genérico de Dropi
  4. si no hay coincidencia, `sin_clasificar`
- Cada entrada trae `subtype`, `is_final`, `confidence` y `note`.
- **Se elimina** el diccionario fijo `NOVEDADES` / `TERMINALES` de `index.html`: todo sale de la tabla de equivalencias. La causa que muestra la pestaña Novedades sale del `subtype`:

| `subtype` | Causa mostrada |
|---|---|
| `cliente` | Ausente / cliente |
| `direccion_zona` | Sin cobertura / zona |
| `externo` | Externa (orden público, clima, vías) |
| `incidencia` | Incidencia |
| `generica` | Sin causa reportada |

- **Corrección obligatoria:** `RECLAME EN OFICINA` y `PARA RECLAMAR EN OFICINA` pasan a `en_oficina`. Hoy están como "ausente".

### 4.3 Estados desconocidos
- Se guardan en `unmapped/{carrier}__{norm_key}` con `{carrier, raw_status, first_seen, occurrences, sugerencia}`.
- En la tarea programada, Claude escribe la `sugerencia` (`base_state`, `subtype`, justificación). **Nunca se aplica sola.** El pedido sigue como `sin_clasificar` hasta que el dueño la aprueba en el panel, y al aprobarla se crea el `mapping_override`.

---

## 5. Modelo de datos (colecciones de la base de datos)

> Un documento por pedido. Su línea de tiempo vive dentro del mismo documento, con un tope de 40 entradas (un pedido rara vez tiene más de 15 cambios).

### `config/main`
```json
{
  "modo": "simulado",
  "paso_simulacion": 0,
  "plazo_novedad_horas": 120,
  "custodia_oficina_dias": 5,
  "novedad_sin_gestion_horas": 12,
  "oficina_alerta_dias_restantes": 2,
  "p90_defecto_horas": { "pre_despacho": 24, "en_ruta": 96, "en_oficina": 72, "novedad": 24 },
  "min_muestras_baseline": 5,
  "mapping_version": 1
}
```
> `plazo_novedad_horas` y `custodia_oficina_dias` son **supuestos**, no confirmados con Dropi. La interfaz lo dice en un aviso.

### `orders/{orderId}`
```json
{
  "order_id": "93211042",
  "fuente": "simulado",
  "carrier": "Envia",
  "tracking_code": "240019930771",
  "dest_city": "Bogota D.C.",
  "dest_department": "Cundinamarca",
  "route_key": "Envia|Cundinamarca|Bogota D.C.",
  "total": 219800,
  "payment_method": "CON RECAUDO",
  "customer_name": "Comprador Dos",
  "customer_phone": "3012347390",
  "address": "Carrera 7 #45-12",
  "product_summary": "Maleta Manos Libre x2",
  "created_at": "2026-12-02T09:03:00-05:00",
  "current": {
    "raw_status": "NOVEDAD",
    "base_state": "novedad",
    "subtype": "generica",
    "is_final": false,
    "entered_at": "2026-12-07T11:20:00-05:00",
    "hours_in_state": 30.5
  },
  "timeline": [
    { "at": "2026-12-02T09:03:00-05:00", "raw_status": "PENDIENTE", "base_state": "pre_despacho", "source": "simulado" },
    { "at": "2026-12-03T10:00:00-05:00", "raw_status": "DESPACHADA", "base_state": "en_ruta", "source": "simulado" },
    { "at": "2026-12-07T11:20:00-05:00", "raw_status": "NOVEDAD", "base_state": "novedad", "source": "simulado" }
  ],
  "timeline_partial": false,
  "huella": { "return_probability": 88, "delivery_probability": 5, "risk_label": "Critica", "buyer_type": "Frecuente" },
  "last_seen_at": "2026-12-13T02:00:00-05:00",
  "updated_at": "2026-12-13T02:00:00-05:00"
}
```
- `timeline_partial = true` cuando el pedido entró sin historial (primera vez en modo real). La interfaz lo indica ("historial desde dd/mm") y ese pedido no alimenta los tiempos normales hasta tener 2 entradas observadas.
- `entered_at` sale de la línea de tiempo, **nunca de `created_at`**. Esto corrige el error actual.

### `flags/{orderId}__{module}__{reason_code}`
```json
{ "order_id": "93211042", "module": "core", "flag": "en_riesgo", "reason_code": "NOVEDAD_SIN_GESTION",
  "severity": 3, "detail": { "horas": 30.5 }, "active": true, "computed_at": "..." }
```
- **Es la única colección donde escriben los módulos B, F, H e I**, siempre con su propio valor de `module`.

### `baselines/{route_key}__{base_state}`
```json
{ "route_key": "Envia|Cundinamarca|Bogota D.C.", "level": "route", "base_state": "en_ruta",
  "p50_horas": 40, "p90_horas": 70, "muestras": 6, "computed_at": "..." }
```

### `mapping_overrides/{carrier}__{norm_key}` y `unmapped/{carrier}__{norm_key}`
Ver la sección 4.

### `runs/ultimo` y `runs/historial`
- `runs/ultimo`: `{at, modo, paso, pedidos_leidos, cambios, nuevos, marcas_activas, errores[]}`.
- `runs/historial`: arreglo con las últimas 20 ejecuciones, cada una en formato resumido.

---

## 6. Lógica de sincronización (igual para la tarea y para "Sincronizar ahora")

1. Leer `config/main`.
2. **Obtener los pedidos:**
   - **Modo real:** `list_orders` de los últimos 89 días, de 100 en 100 (máximo 20 páginas). Quedarse con los pedidos que no estén en estado final, más los que ya estaban en la base de datos sin estado final, para registrar cuando pasan a uno final.
   - **Modo simulado:** aplicar `mock-escenario.json → pasos[paso_simulacion]` y luego subir `paso_simulacion` en 1.
3. **Por cada pedido:**
   - Normalizar el estado (sección 4).
   - Si el pedido no existe en la base de datos: crearlo. En modo real, con `timeline_partial = true` y una sola entrada; en modo simulado, con el historial completo del escenario.
   - Si `raw_status` o `carrier` cambiaron: agregar una entrada a `timeline` con `at` igual a la hora de la ejecución (o `updated_at` de Dropi si viene y es más reciente que la última entrada), y actualizar `current`.
   - Si no cambiaron: actualizar solo `last_seen_at` y `current.hours_in_state`.
4. **Huella del comprador:** solo para los pedidos en `novedad` que no la tengan, con un máximo de 60 por ejecución (como hoy).
5. **Tiempos normales por ruta:** tomar los estados ya cerrados (una entrada seguida de otra) de pedidos con `timeline_partial = false`, y calcular p50 y p90 por (`route_key`, `base_state`). Si no hay `min_muestras_baseline` muestras, bajar de nivel en este orden: `carrier|department` → `carrier` → `global` → valor por defecto de `config`.
6. **Marcas de A (`module = "core"`):**

| `flag` | `reason_code` | Regla | Severidad |
|---|---|---|---|
| estancado | `TIEMPO_SOBRE_P90` | `hours_in_state` > p90 de su nivel de tiempos normales | 2 |
| estancado | `ESTADO_SIN_MOVIMIENTO` | `subtype = sin_movimiento` (SIN MOVIMIENTOS, STAND BY, REZAGO) | 2 |
| en_riesgo | `NOVEDAD_SIN_GESTION` | `novedad` con más de `novedad_sin_gestion_horas` | 3 |
| en_riesgo | `PLAZO_NOVEDAD_POR_VENCER` | horas restantes del plazo de novedad ≤ 24 | 3 |
| en_riesgo | `OFICINA_POR_VENCER` | `en_oficina` y días restantes de custodia ≤ `oficina_alerta_dias_restantes` | 3 |
| en_riesgo | `ESTANCADO_ALTO_VALOR` | estancado y `total` ≥ percentil 75 de los pedidos activos | 2 |
| en_riesgo | `RECLAMO_POSIBLE` | `perdido` y no final | 2 |
| en_riesgo | `SIN_CLASIFICAR` | `sin_clasificar` por más de 24 h | 1 |

   - Las marcas cuya condición desaparece pasan a `active: false`; no se borran.
   - **Plata en riesgo** = suma de `total` de los pedidos con al menos una marca `en_riesgo` activa.
7. **Escribir** con `db_write`: un documento por pedido que cambió, y luego las marcas, los tiempos normales y `runs/ultimo`. **Un solo escrito a la vez por documento, y solo si cambió algo.**
8. **Estados desconocidos:** registrar en `unmapped` y escribir la sugerencia (solo en la tarea, donde Claude razona).

---

## 7. Interfaz (modificar `index.html`)

**Se conserva** el estilo visual actual: variables CSS, tipografías Archivo, Source Sans 3 e IBM Plex Mono, modo oscuro, diseño para móvil y franja de modo simulado.

### Barra de pestañas (debajo del encabezado)
`Hoy · Novedades · En oficina · En ruta · Todos los pedidos · Reglas`. Cada pestaña muestra su conteo, que también aparece en la URL (`#novedades`).

| Pestaña | Contenido en esta fase (A) | Espacio para módulo |
|---|---|---|
| **Hoy** | Encabezado actual ("Revisé N pedidos…"). Tarjetas por estado base con conteo y plata en riesgo. Las 5 acciones más urgentes (marcas `en_riesgo` ordenadas por severidad y luego por valor). Alerta de perdidos y de estados sin clasificar. "Última sincronización: hace X · próxima: ~Y". | — |
| **Novedades** | La tabla actual, adaptada: causa desde `subtype`, plazo calculado con `entered_at` y `plazo_novedad_horas`, comprador desde `huella`. Se mantienen la acción sugerida y el mensaje para copiar. | `<section data-modulo="B">` vacía, rotulada "Auditor de novedades — próximamente" |
| **En oficina** | Lista: días en oficina, días restantes de custodia, valor, ciudad, transportadora, teléfono. | `data-modulo="F"` |
| **En ruta** | Lista: horas en estado frente al p90 de la ruta (barra), marca de estancado, transportadora, ruta. | `data-modulo="H"` |
| **Todos los pedidos** | Tabla completa con filtros por estado base, transportadora, ciudad y marca. Columnas: pedido, estado base (píldora), estado original (debajo, monoespaciado), horas en estado, marcas, valor. | — |
| **Reglas** | Solo el espacio reservado. | `data-modulo="I"` |

### Detalle del pedido (clic en cualquier fila de cualquier pestaña)
Un panel lateral en escritorio, que en móvil ocupa la pantalla completa. Muestra:
- datos del pedido (modo demo: datos personales enmascarados)
- **línea de tiempo vertical:** cada entrada con fecha y hora, estado original, estado base y duración, y en el estado actual la comparación "lo normal en esta ruta: p50 X h / p90 Y h"
- marcas activas con su motivo y módulo
- aviso "historial parcial desde dd/mm" si `timeline_partial`

### Panel "Conexiones y diagnóstico" (se mantiene plegado)
- Selector de modo `simulado` / `real` (solo el dueño lo puede cambiar; escribe en `config/main`).
- Botón **"Sincronizar ahora"**: corre la lógica de la sección 6 en el navegador con `mcp` (modo real) o con el guion (modo simulado).
- **Estado de la sincronización:** `runs/ultimo` y el historial.
- **Tabla de equivalencias:** buscador, columnas `carrier | estado original | base | subtipo | confianza`, con resaltado de las de confianza `baja`.
- **Estados sin clasificar**, con la sugerencia de Claude y los botones Aprobar / Corregir.
- **Modo demo:** un interruptor que enmascara nombres, teléfonos y direcciones (por ejemplo `300•••6648`).
- Se mantiene el diagnóstico actual.

### Reglas técnicas del artifact
- **Seguridad:** los valores de la base de datos o del MCP nunca se insertan como HTML. Usar `textContent` o la función `esc()` que ya existe.
- **Carga:** `claude.use("db")` puede resolver tarde o en `null`. La página primero muestra "Cargando…", con un temporizador de 10 segundos; si la base de datos no está disponible, cae a lectura directa de `mock-escenario.json` y avisa.
- **Base vacía:** no crear datos semilla al cargar la página. Si `orders` está vacía, mostrar el estado vacío con el botón "Sincronizar ahora".
- **Suscripciones:** una sola suscripción `onSnapshot` por colección (`orders`, `flags`, `runs`), nunca dentro del render.

---

## 8. Escenario simulado (`mock-escenario.json`)

15 pedidos, uno por caso. Todos los nombres, teléfonos y direcciones son inventados. Se pueden reutilizar los 12 pedidos actuales de `mock-dropi.json` y agregar 3, corrigiendo `RECLAME EN OFICINA`.

| # | Transportadora | Estado actual | Base | Caso que demuestra |
|---|---|---|---|---|
| 1 | Envía | NOVEDAD | novedad / generica | Alto valor, comprador con 88% de devolución, más de 24 h en novedad → `NOVEDAD_SIN_GESTION` |
| 2 | Interrapidísimo | PARA NUEVO INTENTO ENTREGA | novedad / cliente | Novedad reciente (4 h), comprador confiable |
| 3 | Domina | NO SE CUBRE LA ZONA | novedad / direccion_zona | Zona sin cobertura |
| 4 | Coordinadora | CERRADO POR INCIDENCIA, VER CAUSA | novedad / incidencia | Plazo por vencer (le quedan menos de 24 h) |
| 5 | Domina | PROBLEMAS DE ORDEN PUBLICO | novedad / externo | Causa externa |
| 6 | Interrapidísimo | RECLAME EN OFICINA | en_oficina | 4 días en oficina → `OFICINA_POR_VENCER` |
| 7 | Coordinadora | EN PUNTO DROOP | en_oficina | 1 día en oficina, sin riesgo |
| 8 | Envía | EN REPARTO | en_ruta | Normal |
| 9 | Envía | SIN MOVIMIENTOS | en_ruta / sin_movimiento | `ESTADO_SIN_MOVIMIENTO` |
| 10 | Coordinadora | EN TRANSPORTE | en_ruta | 130 h, por encima del p90 → `TIEMPO_SOBRE_P90` + `ESTANCADO_ALTO_VALOR` |
| 11 | Interrapidísimo | GUIA_GENERADA (genérico) | pre_despacho | Recién creado |
| 12 | Interrapidísimo | ENTREGA EXITOSA | entregado | Historial completo, de punta a punta |
| 13 | Envía | DEVOLUCION | devolucion | Pedido devuelto |
| 14 | Interrapidísimo | EN INVESTIGACIÓN | perdido / investigacion | `RECLAMO_POSIBLE` |
| 15 | Veloces | EN VALIDACION DE RUTA (inventado) | sin_clasificar | Flujo de estado desconocido con sugerencia de Claude |

- **Historial:** cada pedido trae su línea de tiempo previa completa, con fechas realistas del 1 al 12 de diciembre de 2026.
- **Tiempos normales:** para que el cálculo por ruta funcione en el demo, el escenario incluye además **20 pedidos históricos ya entregados** (`historicos[]`), con línea de tiempo completa y en las mismas rutas. No aparecen como activos; solo alimentan los tiempos normales.
- **Guion `pasos[]`** (uno por ejecución):
  1. #8 pasa a ENTREGADA. #2 pasa a EN DISTRIBUCIÓN URBANA (novedad resuelta). #11 pasa a EN TRANSITO.
  2. #1 pasa a NOVEDAD SOLUCIONADA. #7 pasa a ENTREGADA. #9 sigue igual, y su estancamiento aumenta.
  3. #6 pasa a DEVOLUCIÓN POR CONFIRMACIÓN DEL CLIENTE, porque el plazo de oficina se venció. #4 pasa a DEVOLUCION. #14 pasa a INDEMNIZADA POR DROPI.
  4. Sin cambios, para demostrar una ejecución que no modifica nada.

---

## 9. Tarea programada (crear después de publicar)

- **Nombre:** "Torre de control Dropi: sincronización"
- **Frecuencia:** cada 2 horas.
- **Requisitos:** el conector de Dropi y las herramientas de artifacts (`db_get`, `db_list`, `db_query`, `db_write`, `read_file`).
- **Prompt de la tarea:**

```
Eres la sincronización de la Torre de control de entregas. Artifact: https://claude.ai/artifact/UApJ83sZ7X1n31D6GmRt8B
1. Lee config/main con db_get. Lee el archivo status-mapping.json del artifact con read_file (y mock-escenario.json si el modo es simulado).
2. Ejecuta exactamente la lógica de la sección 6 del SPEC (copiada abajo): obtener pedidos según el modo, normalizar, actualizar línea de tiempo, calcular tiempos normales y marcas, escribir con db_write solo lo que cambió.
3. Para estados sin equivalencia: regístralos en unmapped con tu sugerencia de base_state y subtype y una justificación de una línea. No la apliques.
4. Escribe runs/ultimo con el resumen. Si algo falla, regístralo en runs/ultimo.errores y termina sin dejar datos a medias.
5. No uses create_order ni ninguna escritura sobre Dropi. No imprimas datos personales en tu respuesta final: solo los conteos.
[pegar aquí la sección 6 completa]
```

---

## 10. Contrato para los módulos B, F, H e I

- **Lectura:** colecciones `orders`, `flags`, `baselines` y `config`.
- **Escritura:** solo `flags/{orderId}__{module}__{reason_code}`, con `module` ∈ {`auditor`, `oficina`, `eta`, `reglas`}.
- **Interfaz:** cada módulo monta su contenido solo dentro de su `<section data-modulo="X">`. No toca otras partes de la página.
- **Forma de las marcas:** ver la sección 5. La severidad va de 1 a 3, y `detail` lleva un objeto con datos libres para el detalle.
- **Cambios al contrato:** cualquier cambio a esta sección requiere la aprobación de Michael.

---

## 11. Pruebas y definición de terminado

- [ ] Las capacidades `db` y `user` están declaradas antes de publicar el código que las usa, y `mcp` se mantiene.
- [ ] `status-mapping.json` y `mock-escenario.json` están publicados en el artifact.
- [ ] La base de datos tiene los datos iniciales cargados con `db_write` después de publicar (nunca desde la página): `config/main` y los 15 pedidos más los 20 históricos con su línea de tiempo.
- [ ] Las 6 pestañas funcionan con sus conteos, y el detalle con la línea de tiempo funciona desde cualquier fila.
- [ ] Cada uno de los 15 casos aparece en la pestaña correcta con las marcas esperadas (sección 8).
- [ ] "Sincronizar ahora" en modo simulado aplica el paso 1 y la interfaz se actualiza sola por `onSnapshot`.
- [ ] La tarea programada está creada. Una ejecución manual aplica el siguiente paso y escribe `runs/ultimo`.
- [ ] El estado inventado del pedido #15 aparece en "sin clasificar" con su sugerencia; al aprobarlo se crea el override.
- [ ] El modo demo enmascara los datos personales.
- [ ] Se ve bien en móvil y en modo oscuro.
- [ ] No hay errores en la consola.

## 12. Pendientes conocidos y riesgos

- **Campos de `list_orders`:** en el mock son inferidos, no observados. En particular, falta confirmar si `status` trae el estado específico de la transportadora y si viene `updated_at`. Se confirma la primera vez que se use el modo real; el diagnóstico actual del artifact ya detecta el campo del estado.
- **Plazos supuestos:** `plazo_novedad_horas` (120) y `custodia_oficina_dias` (5) no están confirmados con Dropi.
- **Tarea programada:** hay que verificar que tenga acceso al conector de Dropi y a `db_write` del artifact. Si no lo tiene, el respaldo es "Sincronizar ahora" desde la página.
- **Tamaño de la base de datos:** los documentos tienen un tope de tamaño; por eso la línea de tiempo se limita a 40 entradas y el historial de ejecuciones a 20.
