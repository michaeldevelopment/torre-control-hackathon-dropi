# CLAUDE.md — Torre de control de entregas (Hackathon Dropi 2026)

Torre de control de pedidos después del despacho sobre el MCP de Dropi: normaliza los 207 estados,
guarda la línea de tiempo, marca estancados y en riesgo, y suma los módulos B (auditor de novedades),
F (rescate en oficina), H (predicción de llegada) e I (reglas aprendidas).
Entrega: lunes 14-dic a las 12:00 (hora de Colombia).

## Lee primero
- Negocio, alcance, lo que NO hacemos y vocabulario: [CONTEXTO.md](CONTEXTO.md)
- Índice de decisiones y datos: [memoria/MEMORY.md](memoria/MEMORY.md)
- Producto: [docs/PRD.md](docs/PRD.md) · Técnica: [docs/tech-spec.md](docs/tech-spec.md)
- Si vas a construir un módulo: [docs/CONTRATO_MODULOS.md](docs/CONTRATO_MODULOS.md) y tu prompt en `docs/prompts/`
- Antes de tocar datos reales, revisa [memoria/pendientes-validar.md](memoria/pendientes-validar.md)

## Reglas duras
- El MCP de Dropi se usa **solo en lectura**. `create_order` no se llama nunca en este proyecto.
- No hay endpoint para modificar pedidos: la torre recomienda y el humano ejecuta en Dropi.
- Datos de compradores (nombre, teléfono, dirección): nunca se commitean datos reales ni se imprimen completos en logs.
  El escenario simulado usa datos inventados. En la página, todo dato personal pasa por el modo demo (`enmascara`).
- El estado original de la transportadora siempre se guarda y se muestra; lo normalizado es una capa encima.
- Lo derivado (tiempos normales, marcas del núcleo) se calcula en vivo; la base de datos guarda solo hechos.
- La página no escribe en la base de datos al cargar: solo por acción del usuario o por la tarea programada.
- Todo valor externo va escapado (`esc()` o `textContent`).
- Sin cifras inventadas: con pocos datos se dice "pocos datos" y se muestra el número de casos.
- Las etiquetas de la huella se muestran tal cual; no se ramifica la lógica sobre su texto.
- No se duplica a Chatea Pro (WhatsApp y voz); ver [memoria/chatea.md](memoria/chatea.md).

## Regla de alcance
Cualquier complejidad que no aumente los pedidos entregados ni haga más clara la demo, se queda fuera.
Detalle en [memoria/decision-alcance.md](memoria/decision-alcance.md).

## Arquitectura
Artifact de claude.ai + su base de datos + tarea programada de Claude cada 12 h. Sin servidor propio.
`engine.js` es el motor compartido (página y tarea). Módulos: un archivo cada uno en `modulos/`.
Ver [memoria/decision-arquitectura.md](memoria/decision-arquitectura.md) y [memoria/artifact.md](memoria/artifact.md).

## Archivos y quién los edita
- Núcleo A: `index.html`, `engine.js`, `status-mapping.json`, `mock-escenario.json`, `tests/`.
- Módulos: `modulos/b-auditor.js`, `f-oficina.js`, `h-eta.js`, `i-reglas.js`. **Cada agente toca solo el suyo.**
- Contrato y prompts (`docs/CONTRATO_MODULOS.md`, `docs/prompts/`): solo Michael.
- Publicar en el artifact: herramienta Artifact con el `url` de [memoria/artifact.md](memoria/artifact.md); leer la versión viva primero.

## Comandos
```bash
npm install
npm test                    # página completa en jsdom, modo local con el escenario simulado
npm run test:modulos        # contrato de los 4 módulos (npm run test:modulos -- B para uno)
node tests/smoke.js --html  # deja la página dibujada en tests/salida.html
```

## Cómo trabajar
- Idioma: español de Colombia. Respuestas breves y directas.
- Cada decisión nueva → un archivo nuevo en `memoria/` + una línea en `memoria/MEMORY.md`.
- Este archivo se mantiene en menos de 100 líneas y no copia el contenido de la memoria.
- Antes de dar algo por terminado, correr las pruebas y verificar las cifras con el cálculo, no estimándolas.
