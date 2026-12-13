# Prompt — Módulo I: Reglas de despacho aprendidas

> Pega primero `docs/prompts/_comun.md` y luego esto. Rama: `modulo-i`. Archivo: `modulos/i-reglas.js` (`id: 'I'`, `modulo: 'reglas'`, prefijo `REGLA_`).

**Problema:** cada vendedor despacha con reglas fijas o por intuición. Su propio historial dice qué combinaciones terminan en devolución, novedad o pérdida, pero nadie lo lee.

**Qué construir** (en la pestaña Reglas, dentro de `[data-modulo="I"]`):

1. **Resultado de cada pedido cerrado** (`ctx.pedidos` con `current.is_final` o en `devolucion` / `perdido`):
   - **éxito** = `entregado`
   - **fracaso** = `devolucion`, `perdido`, o pasó por `novedad` antes de terminar (marca aparte "tuvo novedad")
2. **Atributos explicables:** transportadora, departamento, ciudad, banda de valor (< $100.000, $100.000–$199.999, ≥ $200.000), método de pago, y "pasó por oficina" (sí / no).
3. **Minería de reglas simple y explicable.** Para cada atributo solo, y para cada par de atributos:
   - Calcula soporte (número de pedidos), tasa de fracaso y lift = tasa ÷ tasa global.
   - Una regla es **válida** con soporte ≥ 5 y lift ≥ 1,5 (de riesgo) o ≤ 0,5 (segura). Ordénalas por (tasa − global) × soporte.
   - Cada regla se escribe en español: "Interrapidísimo + Atlántico: 3 de 4 pedidos terminaron mal (75 %, el promedio es 20 %)".
4. **Aplicación hoy.** Lista los pedidos activos (`pre_despacho`, `en_ruta`) que cumplen alguna regla de riesgo, con una acción sugerida según la regla:
   - pedir anticipo
   - confirmar por WhatsApp antes del despacho
   - cambiar de transportadora, sugiriendo la de menor tasa de fracaso en ese mismo departamento, si tiene soporte
5. **Marcas en vivo (`marcas()`):** `REGLA_RIESGO_HISTORICO` (severidad 2) en pedidos activos que cumplen una regla de riesgo, con `detail: {regla, tasa, global, soporte}`.
6. **Honestidad con los datos.** El escenario simulado tiene pocos pedidos cerrados. Si no hay reglas válidas, la sección lo dice ("se necesitan al menos 5 pedidos por combinación; hoy hay N") y muestra las combinaciones más cercanas a ser válidas, marcadas como "preliminar". Nunca baja el umbral en silencio.
7. **Opcional:** botón "Explicar con Claude", solo si existe la capacidad `sample` (`window.claude.use('sample')`). Si no existe, el botón no aparece. Este módulo no declara capacidades; si te hace falta, anótalo en "Pedidos al núcleo".

**Criterios de aceptación:**
- La sección se dibuja sin errores con el escenario y explica con claridad la falta de datos.
- `npm test` y `npm run test:modulos -- I` pasan.
- No escribe en la base de datos sin un clic del usuario.
