# Reglas comunes para los 4 agentes (van al inicio de cada prompt)

Estás construyendo **un módulo** de la Torre de control de entregas (Hackatón Dropi 2026). Lee primero `CLAUDE.md`, `CONTEXTO.md`, `docs/PRD.md`, `docs/tech-spec.md`, `docs/CONTRATO_MODULOS.md` y `memoria/MEMORY.md` (abre los archivos que apliquen a tu módulo).

**Alcance estricto:**
- Solo puedes crear o editar tu archivo de módulo y, si lo necesitas, `docs/modulos/<tu-letra>.md`.
- No toques `index.html`, `engine.js`, `status-mapping.json`, `mock-escenario.json`, `tests/`, el contrato ni los módulos de otros. Si necesitas un cambio en alguno, descríbelo en la sección "Pedidos al núcleo" de tu PR.

**Cómo trabajar:**
1. `npm install`. Luego `npm test` y `npm run test:modulos -- <LETRA>`: ambos deben pasar antes de empezar y al terminar.
2. Haz un commit por paso, con mensajes claros.
3. Mira tu módulo dibujado con `node tests/smoke.js --html` (abre `tests/salida.html`, que no se sube al repo).
4. Todo cálculo con pocos datos lleva un mínimo de muestras y lo dice en pantalla. Nunca inventes cifras.
5. El módulo funciona igual con base de datos (`ctx.db`) y sin ella (`ctx.db === null`).
6. Los datos personales pasan por `ctx.util.enmascara`; todo valor externo, por `ctx.util.esc` o `textContent`.
7. Al terminar, abre un PR hacia `main` con: qué hace el módulo, capturas o la descripción de lo que se ve, resultados de las pruebas, limitaciones honestas y "Pedidos al núcleo" (o "ninguno").
