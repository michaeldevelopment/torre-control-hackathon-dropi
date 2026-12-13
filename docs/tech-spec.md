# Tech spec — Torre de control de entregas

> Versión 1.0 (13-dic-2026). Detalle fino del núcleo: `docs/SPEC_A.md`. Contrato de módulos: `docs/CONTRATO_MODULOS.md`.

## 1. Arquitectura
```
┌───────────────────────────────┐   cada 12 h (7:41 / 19:41 COT)   ┌──────────────────────────────┐
│ Tarea programada de Claude    │ ───────────────────────────────▶ │ Base de datos del artifact   │
│  modo real: MCP Dropi         │   db_write: orders, unmapped,    │  (capacidad db)              │
│  modo simulado: guion         │   runs, config                   └──────────────┬───────────────┘
│  normaliza con engine.js      │                                                 │ onSnapshot
└───────────────────────────────┘                                                 ▼
                                               ┌──────────────────────────────────────────────────┐
                                               │ Artifact: index.html + engine.js + modulos/*.js  │
                                               │  calcula en vivo: tiempos normales y marcas      │
                                               │  "Sincronizar ahora" (mcp en el navegador)       │
                                               └──────────────────────────────────────────────────┘
```
- Sin servidor propio. Capacidades del artifact: `mcp` (Dropi), `db`, `user`.
- **Hechos** en la base; **derivados** en la página. El motor (`engine.js`) es el mismo en la página y en la tarea.
- Si `claude.use('db')` no responde en 12 s o devuelve `null`, la página entra en modo local con el escenario en memoria.

## 2. Archivos
| Archivo | Rol |
|---|---|
| `index.html` | Interfaz, suscripciones a la base, registro de módulos, detalle, panel |
| `engine.js` | UMD (navegador y Node). Normalización, tramos, línea de tiempo, tiempos normales, marcas, `sincroniza()` y CLI |
| `status-mapping.json` | 206 llaves `carrier + norm_key` → `base_state`, `subtype`, `is_final`, `confidence`, `note` |
| `mock-escenario.json` | `pedidos[15]`, `historicos[20]`, `pasos[4]`, `unmapped_sugerencias` |
| `modulos/*.js` | B, F, H, I según el contrato |
| `tests/smoke.js`, `tests/modulos.js` | Pruebas en jsdom y contrato de módulos |

## 3. Motor (`engine.js`)
| Función | Qué hace |
|---|---|
| `norm(s)` | NFD sin tildes, MAYÚSCULAS, espacios colapsados |
| `safeId(s)` | Id seguro para rutas de la base (`[A-Za-z0-9_\-.~:@+]`) |
| `crearMapper(mapping, overrides)` | `(carrier, raw) →` equivalencia. Busca primero `carrier + clave`, luego `'' + clave` (genérico). Si no encuentra, `sin_clasificar` con `desconocido: true` |
| `tramos(timeline)` | Junta entradas seguidas con el mismo `base_state` en tramos `{base_state, inicio, fin, ultimo}` |
| `aplicaObservacion(doc, obs, mapear, ahora, fuente)` | Crea el pedido o agrega una entrada si cambió `raw_status` o `carrier`. Tope de 40 entradas |
| `recalculaActual(doc, mapear, ahora)` | `current = {raw_status, base_state, subtype, is_final, entered_at (inicio del tramo actual), hours_in_state}` |
| `calculaBaselines(ordenes, cfg)` | p50/p90 por `route`, `carrier_dept`, `carrier` y `global`. Solo tramos cerrados de pedidos sin `timeline_partial` |
| `baselinePara(indice, orden, estado, cfg)` | Baja de nivel hasta encontrar ≥ `min_muestras_baseline` muestras; si no, usa el valor por defecto de config |
| `calculaMarcas(ordenes, indice, cfg, ahora)` | Las 8 marcas del núcleo sobre pedidos activos (incluye `perdido` no final) |
| `observacionesDesdeApi(items)` | Campos de `list_orders` → observaciones, por nombres candidatos |
| `sincroniza(entrada)` | Semilla, paso del guion o API → escrituras (`orders`, `baselines/indice`, `flags`, `unmapped`, `runs`, `config`) |
| CLI | `node engine.js entrada.json` imprime el resultado de `sincroniza` |

## 4. Modelo de datos (base del artifact)
| Ruta | Contenido |
|---|---|
| `config/main` | `modo`, `paso_simulacion`, `plazo_novedad_horas` (120), `custodia_oficina_dias` (5), `novedad_sin_gestion_horas` (12), `oficina_alerta_dias_restantes` (2), `p90_defecto_horas`, `min_muestras_baseline` (5), `mapping_version` |
| `orders/<id>` | `order_id`, `carrier`, `tracking_code`, `dest_city`, `dest_department`, `route_key`, `total`, `payment_method`, `customer_name`, `customer_phone`, `address`, `product_summary`, `created_at`, `huella?`, `historico?`, `timeline[] {at, raw_status, base_state}`, `timeline_partial?`, `updated_at?` |
| `flags/<id>__<modulo>__<code>` | Copia de las marcas del núcleo (las escribe "Sincronizar ahora") y marcas guardadas de los módulos |
| `baselines/indice` | `{items: {nivel__clave__estado: {p50_horas, p90_horas, muestras}}, computed_at}` |
| `unmapped/<CARRIER>__<ESTADO>` | `carrier`, `raw_status`, `norm_key`, `first_seen`, `estado` (pendiente / aprobado), `sugerencia` |
| `mapping_overrides/<id>` | Equivalencia aprobada por el humano |
| `runs/ultimo`, `runs/historial` | Resumen de cada ejecución (historial: máximo 20) |
| `mod_auditor`, `mod_oficina`, `mod_eta`, `mod_reglas` | Estado propio de cada módulo |

Reglas de la base: `[{path: "", read: "view", write: "admin"}]`.

## 5. Flujos
**Sincronizar ahora (página)**
1. Si la base está vacía, carga la semilla del escenario.
2. Si no:
   - en modo simulado aplica `pasos[paso_simulacion]`
   - en modo real pagina `list_orders` (89 días, 100 por página, máximo 20) y completa la huella de las novedades (máximo 20)
3. `sincroniza()` → escrituras secuenciales `set` → las suscripciones redibujan la página.

**Tarea programada (cada 12 h)**
1. `db_get config/main`.
2. `read_file`: `engine.js`, `status-mapping.json`, `mock-escenario.json`.
3. Normaliza con `node -e` y `crearMapper`.
4. **Simulado:** por cada cambio del paso, `db_get` del pedido → agrega la entrada → `db_write update` con `ifVersion` → sube `paso_simulacion`.
5. **Real:** `list_orders` → crea los pedidos nuevos (`timeline_partial`) o agrega los cambios.
6. `unmapped` con su sugerencia → `runs/ultimo` + `runs/historial`.

**Aprobar equivalencia (panel)**
- Se escribe `mapping_overrides/<id>` y se marca `unmapped/<id>.estado = aprobado`.
- El mapper se rehace y los pedidos se reclasifican en vivo.

## 6. Interfaz
- **Pestañas por acción, con ruta en el hash:** `#hoy`, `#novedades`, `#en-oficina`, `#en-ruta`, `#pedidos`, `#reglas`. Cada una filtra por `base_state`.
- **Detalle:** panel lateral (en móvil, pantalla completa) con la línea de tiempo invertida, la duración de cada estado y la comparación contra p50/p90.
- **Modo demo:** se guarda en `localStorage` y enmascara nombre, teléfono y dirección.
- **Estilo:** variables CSS con tema claro y oscuro; Archivo, Source Sans 3 e IBM Plex Mono.

## 7. Módulos (enganche)
- `window.TorreModulos.registrar({id, modulo, version, motivos, marcas(entrada), montar(seccion, ctx), actualizar(seccion, ctx)})`.
- Los archivos se cargan después de `engine.js` y antes del script principal.
- `marcas()` se mezcla en vivo con las del núcleo.
- Si un módulo falla, el error se muestra solo dentro de su sección.

## 8. Pruebas
- `npm test`: carga la página en jsdom en modo local. Verifica encabezado, 6 pestañas, filas en novedades, oficina y ruta, los 4 módulos montados, el detalle con línea de tiempo, el paso 1 de la sincronización y que no haya errores de JavaScript.
- `npm run test:modulos`: verifica que cada módulo se registre con su `id`, `modulo` y prefijo, y que `marcas()` devuelva marcas válidas sobre el escenario.

## 9. Límites conocidos
- Campos de `list_orders` sin observar en una cuenta real (estado específico de la transportadora, `updated_at`).
- La base del artifact tiene topes (25.000 documentos, 256 KiB por documento): suficiente para el demo y para cuentas medianas.
- La tarea programada consume tokens por cada pedido que cambia. Para cuentas grandes en modo real conviene un backend (fuera del alcance).
- La página escribe con `set` secuencial; no hay transacciones (última escritura gana).
