# Contrato de módulos (B, F, H, I)

Cada módulo es **un solo archivo** en `modulos/` que se registra en la página. Un módulo **no edita** `index.html`, `engine.js`, `status-mapping.json`, `mock-escenario.json`, los demás módulos ni este contrato. Si necesita algo del núcleo, lo pide en su PR y no lo implementa.

| Módulo | Archivo | `id` | `modulo` (valor en flags) | Pestaña |
|---|---|---|---|---|
| B: Auditor de novedades | `modulos/b-auditor.js` | `B` | `auditor` | Novedades |
| F: Rescate en oficina | `modulos/f-oficina.js` | `F` | `oficina` | En oficina |
| H: Predicción de llegada | `modulos/h-eta.js` | `H` | `eta` | En ruta |
| I: Reglas de despacho | `modulos/i-reglas.js` | `I` | `reglas` | Reglas |

## 1. Registro

```js
(function () {
  'use strict';
  window.TorreModulos.registrar({
    id: 'B',                 // letra del módulo
    modulo: 'auditor',       // nombre que va en flags.module
    version: '1.0.0',
    motivos: {               // etiquetas de tus reason_code (aparecen en las marcas de toda la página)
      AUDITOR_PATRON_SOSPECHOSO: 'Patrón de novedad sospechoso',
      // o, si quieres fijar el color del badge: { texto: '…', severidad: 'alta' | 'media' | 'baja' }
      AUDITOR_VISITA_NEGADA: { texto: 'El comprador niega la visita', severidad: 'alta' }
    },
    marcas(entrada) { return []; },   // opcional, ver sección 3
    montar(seccion, ctx) { },         // una vez, la primera vez que la página dibuja
    actualizar(seccion, ctx) { }      // en cada redibujado (cambios en la base, filtros, sincronización)
  });
})();
```

- El archivo se carga **después** de `engine.js` y **antes** del script principal, así que `window.TorreEngine` ya existe y el DOM todavía no está completo. No toques el DOM al cargar; espera a `montar`.
- `seccion` es el elemento `<section class="modulo" data-modulo="X">` de tu pestaña. **Solo dibujas dentro de él.**
- Si `montar` o `actualizar` lanzan un error, la página muestra el error dentro de tu sección y sigue funcionando.

## 2. `ctx` (lo que recibe `montar` y `actualizar`)

| Campo | Qué es |
|---|---|
| `ctx.pedidos` | Todos los pedidos (incluye históricos) **ya recalculados**: cada uno trae `current` (`raw_status`, `base_state`, `subtype`, `is_final`, `entered_at`, `hours_in_state`), `_marcas` (activas: núcleo + módulos), `_riesgo`, `_sev` y `_base` (tiempos normales de su estado: `p50_horas`, `p90_horas`, `level`, `muestras`) |
| `ctx.activos` | `ctx.pedidos` sin los históricos |
| `ctx.cfg` | `config/main` completo (plazos, umbrales, modo, paso de simulación) |
| `ctx.engine` | `window.TorreEngine`: `tramos`, `horas`, `calculaBaselines`, `baselinePara`, `norm`, `safeId`, `crearMapper`... |
| `ctx.db` | Base de datos del artifact, o `null` si la vista no tiene base (modo local, pruebas) |
| `ctx.origen` | `'db'`, `'local'` o `'cargando'` |
| `ctx.puedeEditar` | `false` si quien mira no puede escribir |
| `ctx.demo` | `true` si el modo demo está activo: **todo dato personal pasa por `ctx.util.enmascara`** |
| `ctx.ahora` | ISO de este redibujado |
| `ctx.util` | `esc`, `plata`, `fmtH`, `fecha`, `enmascara(tipo, valor)` (`'nombre'`, `'tel'`, `'dir'`), `pillBase(base)`, `htmlMarcas(marcas, pedido)`, `BASES`, `MOTIVOS` |
| `ctx.abrirPedido(orderId)` | Abre el panel de detalle del pedido, con su línea de tiempo |
| `ctx.escribeMarca(modulo, marca)` | Guarda una marca en `flags/<pedido>__<modulo>__<reason_code>`. Devuelve `false` sin base o sin permiso |

## 3. Marcas

Hay dos formas, y se pueden combinar:

1. **En vivo (preferida):** `marcas(entrada)` devuelve un arreglo. La página la llama en cada redibujado y mezcla las marcas con las del núcleo.
   - `entrada = { lista, baselines, cfg, engine, ahora }`. `lista` son los pedidos recalculados **sin** `_marcas` (evita depender de otras marcas).
   - Cada marca tiene la forma `{ order_id, flag: 'en_riesgo' | 'estancado' | '<otro>', reason_code, severity: 1-3, detail: {} }`. El campo `module` lo pone la página.
   - `severidad` (opcional, `'alta' | 'media' | 'baja'`) define el color del badge: rojo = actuar hoy, ámbar = vigilar, gris = informativo. Si no la mandas, la página la saca del mapa central por `reason_code`. También se puede declarar por código en `motivos` (forma objeto) o en un mapa `severidad` del módulo; la de la marca manda.
   - Lo que pongas en `detail` es lo que el tooltip del badge muestra en "Por qué": manda datos concretos (horas, valor, tasas, plazos), no texto de relleno.
   - Tiene que ser una función pura y rápida: sin red, sin base de datos, sin DOM.
2. **Guardadas:** usa `ctx.escribeMarca(...)` cuando la marca depende de una acción del usuario (por ejemplo, "recordatorio enviado"). Desactívala escribiendo la misma ruta con `active: false`.

Prefijo obligatorio en los `reason_code`: `AUDITOR_`, `OFICINA_`, `ETA_`, `REGLA_`.

## 4. Datos propios del módulo

Si guardas estado (por ejemplo, "recordatorios enviados"), usa **solo** tu colección:

| Módulo | Colección |
|---|---|
| B | `mod_auditor` |
| F | `mod_oficina` |
| H | `mod_eta` |
| I | `mod_reglas` |

- Un documento por pedido o por entidad. Nunca un log que crezca sin tope.
- Escribe solo en respuesta a un clic y solo si `ctx.db && ctx.puedeEditar`. Nunca escribas al cargar ni dentro de `actualizar` sin una acción del usuario.
- Para leer tu colección, suscríbete **una sola vez** en `montar` (`ctx.db.collection('mod_x').onSnapshot(...)`) y redibuja tu sección cuando cambie.
- Sin base de datos (`ctx.db === null`), el módulo tiene que funcionar igual, con el estado en memoria.

## 5. Reglas de interfaz

- Usa las variables CSS de la página (`--surface`, `--ink`, `--muted`, `--line`, `--accent`, `--crit`, `--warn`, `--ok`, fuentes `--display`, `--body` y `--mono`) y sus clases (`pill`, `marca`, `tag`, `mini`, `toggle`, `copy`, `msgbox`, `tablewrap`, `vacio`, `sub2`, `estado`, `valor`, `num`). Si necesitas estilos propios, inserta un `<style>` dentro de tu sección, con selectores que empiecen por `[data-modulo="X"]`.
- **Seguridad:** todo valor que viene de los datos pasa por `ctx.util.esc()` o se asigna con `textContent`. Nunca concatenes datos crudos en HTML.
- **Respeta el modo demo:** nombres, teléfonos y direcciones van con `ctx.util.enmascara`.
- **Funciona en móvil:** las tablas usan la misma estructura `table > tbody > tr > td[data-label]` que el resto de la página.
- Los botones que llevan a un pedido llaman `ctx.abrirPedido(id)`.
- Los textos para copiar (mensajes al cliente o a la transportadora) usan el patrón de la página: `.msgbox` con un `<p>` y un `button.copy`.
- **Idioma:** español de Colombia, en tono profesional y directo.

## 6. Pruebas

- `npm test` corre la prueba de humo: carga la página con los 4 módulos en modo local y con el escenario simulado. Tiene que pasar.
- `npm run test:modulos` valida que cada módulo se registre bien y que `marcas()` devuelva marcas válidas sobre el escenario.
- Para ver la página dibujada: `node tests/smoke.js --html` y abre `tests/salida.html`.

## 7. Datos disponibles hoy

- El escenario simulado (`mock-escenario.json`) trae 15 pedidos activos, 20 históricos entregados y 4 pasos de guion. Sus fechas son relativas al 13 de diciembre de 2026.
- Con tan pocos datos, todo cálculo estadístico necesita un **mínimo de muestras** y un texto honesto ("pocos datos: N casos"). Nunca inventes cifras.
- En modo real los pedidos vienen del MCP de Dropi. Puede faltar `huella`, `customer_phone` o el historial (`timeline_partial: true`), y el módulo tiene que tolerarlo.
