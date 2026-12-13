# Repositorio

- Raíz: archivos del artifact + `CLAUDE.md`, `CONTEXTO.md`, `memoria/`, `docs/`, `tests/`, `data/`.
- Pruebas: `npm test` (página completa en jsdom, modo local) y `npm run test:modulos` (contrato de cada módulo).
- Paralelo: una rama por módulo (`modulo-b`, `modulo-f`, `modulo-h`, `modulo-i`); cada agente toca solo su archivo.
- En la nube (claude.ai/code) siguen corriendo aunque se apague el PC; en local con worktrees, no.
- Publicar: después de fusionar en `main`, desde un chat de claude.ai con las herramientas de artifacts.
