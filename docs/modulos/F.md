# Módulo F — Rescate en oficina

Archivo: `modulos/f-oficina.js` · `id: 'F'` · `modulo: 'oficina'` · colección `mod_oficina`.

## Plan de recordatorios
Desde `current.entered_at` y `cfg.custodia_oficina_dias` (5 días, supuesto sin confirmar):

| Momento | Cuándo | "Atrasado" desde | Tono |
|---|---|---|---|
| Llegada | al entrar a oficina | la mitad de la custodia | informativo |
| Mitad | entrada + custodia / 2 | 24 h antes de vencer | recordatorio |
| Último aviso | 24 h antes de vencer | el vencimiento | urgente |

Estados por momento: `pendiente` (aún no llega), `toca ahora` (llegó y sigue a tiempo), `atrasado` (pasó su ventana sin registro), `enviado`.
Un momento se considera atrasado cuando llega el siguiente: así un pedido de 1 día en oficina está "al día" aunque el aviso de llegada esté por enviar.

## Marcas en vivo
- `OFICINA_RECORDATORIO_PENDIENTE` (2, `en_riesgo`): algún momento está atrasado. Solo usa los tiempos (`marcas()` no lee la base), así que sigue activa aunque se haya registrado el envío; la interfaz muestra el envío.
- `OFICINA_ULTIMO_DIA` (3, `en_riesgo`): quedan menos de 24 h de custodia (incluye custodia vencida, con `detail.vencida`).

## Registro
"Marcar como enviado" guarda `mod_oficina/<order_id>` = `{order_id, llegada_at, mitad_at, ultimo_at}` solo con clic, base y permiso. Sin base, en memoria de la sesión.

## Resultados
Pedidos de `ctx.pedidos` cuya línea de tiempo pasó por `en_oficina` y hoy están `entregado` (rescatado) o `devolucion`. Se calcula en vivo; no se guarda. Con menos de 5 casos dice "pocos datos" y muestra los conteos, sin porcentaje.
