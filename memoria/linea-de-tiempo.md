# Línea de tiempo

- El MCP de Dropi solo devuelve el estado **actual** de un pedido. Sin guardar consultas periódicas no se sabe cuánto lleva en cada estado.
- Cada sincronización compara el estado con el último guardado; si cambió, agrega una entrada `{at, raw_status, base_state}`.
- `entered_at` sale de la línea de tiempo, nunca de `created_at` (error que tenía el primer artifact).
- Pedidos vistos por primera vez en modo real: `timeline_partial = true`. No alimentan los tiempos normales hasta tener 2 entradas observadas.
- Costo: `list_orders` trae 100 pedidos por llamada; 200 pedidos activos ≈ 2 llamadas por sincronización.
- Máximo 40 entradas por pedido.
