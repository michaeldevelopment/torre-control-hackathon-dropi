# Torre de control de entregas — Hackatón Dropi 2026

Defiende el pedido **después del despacho**, que es donde se pierde la plata. Con el MCP de Dropi y Claude:

- **Normaliza** los 207 estados de 8+ transportadoras en un solo idioma: pre-despacho, en ruta, en oficina, novedad, entregado, devolución, perdido, anulado. Siempre muestra el estado original.
- **Guarda la línea de tiempo** de cada pedido, porque el MCP solo da el estado actual. Con ella sabe cuánto lleva cada pedido en cada estado.
- **Compara contra lo normal de cada ruta** y marca los pedidos **estancados** o **en riesgo**, con la plata en juego.
- **Módulos:**
  - B: auditor de novedades del mensajero
  - F: rescate de pedidos en oficina
  - H: predicción de llegada y aviso al cliente
  - I: reglas de despacho aprendidas del historial

Artifact: https://claude.ai/artifact/UApJ83sZ7X1n31D6GmRt8B

## Arquitectura (todo dentro de Claude)
```
Tarea programada de Claude (cada 12 h) ──▶ base de datos del artifact ◀── página (index.html + engine.js + módulos)
   modo real: MCP de Dropi                   pedidos + línea de tiempo        calcula en vivo tiempos normales y marcas
   modo simulado: guion de 4 pasos                                            "Sincronizar ahora" corre el mismo motor
```

## Documentación
- `CLAUDE.md` · `CONTEXTO.md` · `memoria/MEMORY.md`
- `docs/PRD.md` · `docs/tech-spec.md` · `docs/SPEC_A.md` · `docs/CONTRATO_MODULOS.md` · `docs/prompts/`

## Desarrollo
```bash
npm install
npm test
npm run test:modulos
```
Los módulos se construyen en paralelo, uno por rama. Ver `docs/CONTRATO_MODULOS.md` y `docs/prompts/`.

## Estado
- [x] Núcleo A: normalización, línea de tiempo, tiempos normales, marcas, 6 pestañas, detalle, panel, modo demo
- [ ] B: auditor de novedades
- [ ] F: rescate en oficina
- [ ] H: predicción de llegada
- [ ] I: reglas aprendidas

Datos: el escenario es simulado (nombres, teléfonos y guías inventados). Los plazos de novedad (5 días) y de custodia en oficina (5 días) son supuestos, sin confirmar con Dropi.
