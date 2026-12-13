# Módulo I — Reglas de despacho aprendidas

Archivo: `modulos/i-reglas.js` · `id: 'I'` · `modulo: 'reglas'` · prefijo `REGLA_` · pestaña Reglas.

## Qué calcula (todo en vivo, nada se guarda)
- **Pedido cerrado:** `current.is_final` o estado base `devolucion` / `perdido`. Los anulados no cuentan.
- **Resultado:** éxito = `entregado` sin novedad. Fracaso = `devolucion`, `perdido` o pasó por `novedad` (se cuenta aparte como "tuvo novedad").
- **Atributos:** transportadora, departamento, ciudad (con su departamento), banda de valor (< $100.000, $100.000–$199.999, ≥ $200.000), método de pago y "pasó por oficina".
- **Combinaciones:** cada atributo solo y cada par (menos departamento + ciudad, que es redundante). Si un par cubre exactamente los mismos pedidos que una regla más simple, se deja la simple.
- **Regla válida:** soporte ≥ 5 y lift ≥ 1,5 (riesgo) o ≤ 0,5 (segura). Orden por (tasa − promedio) × soporte.
- **Preliminares:** combinaciones de riesgo con 2 a 4 pedidos. Se muestran marcadas "preliminar" y no marcan pedidos.

## Aplicación hoy
- Pedidos activos en `pre_despacho` o `en_ruta` que cumplen una regla de riesgo; se usa la de mayor puntaje.
- "Pasó por oficina" se considera desconocido en un pedido activo, así que esas reglas no se le aplican.
- Acción sugerida:
  - Pre-despacho y la regla incluye transportadora → cambiar a la de menor tasa en el mismo departamento, si tiene ≥ 5 pedidos cerrados ahí y menor tasa.
  - Pre-despacho y la regla incluye valor o pago → pedir anticipo.
  - Pre-despacho, otros casos → confirmar por WhatsApp antes del despacho.
  - En ruta → ya salió: confirmar por WhatsApp que el comprador va a estar para recibirlo.
- Marca en vivo `REGLA_RIESGO_HISTORICO` (severidad 2, `en_riesgo`) con `detail: {regla, tasa, global, soporte}`.

## Con el escenario simulado (cifras calculadas, no estimadas)
- Al cargar: 23 pedidos cerrados, 2 terminaron mal (8,7 %). 3 reglas de riesgo, 6 seguras, 4 preliminares. 3 pedidos marcados.
- Después del paso 1 del guion: 24 cerrados, 2 fracasos (8,3 %).
- Cada regla de riesgo se apoya en **un solo** pedido que terminó mal; la pantalla lo dice en cada una.

## Explicar con Claude
Solo aparece si `window.claude.use('sample')` devuelve la función. Se llama al hacer clic, con las reglas en texto (sin datos personales). La respuesta va por `textContent`.
