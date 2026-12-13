# Normalización de estados

- `list_statuses` trae 207 estados en Colombia: genéricos de Dropi + propios de Envía, Coordinadora, Interrapidísimo, Domina, TCC, Servientrega, Veloces y Suppli.
- Criterio de agrupación: **qué acción exige y quién la tiene que hacer**; segundo criterio, si es final.
- Los 9 estados base: pre_despacho, en_ruta, en_oficina, novedad, entregado, devolucion, perdido, anulado, sin_clasificar.
- El estado original **siempre** se guarda y se muestra. Lo normalizado es una capa para decidir y medir.
- Tabla: `status-mapping.json` (206 llaves normalizadas; DISTRIBUCIÓN y DISTRIBUCION colapsan en una). Incluye alias de estados con codificación rota (ENVO ADMITIDO…).
- "En oficina" es distinto de "estancado": exige que el cliente actúe y tiene cuenta regresiva.
- Estancado y en riesgo **no** son estados: son marcas calculadas que se suman a cualquier estado base.
- Ambiguos marcados `confianza baja` para revisar con pedidos reales: RECHAZADO, EN BODEGA DROPI, RECIBIDO POR DROPI, BOOMERANG de TCC, LLEGO A OFICINA DE DESTINO.
- Un estado desconocido queda `sin_clasificar`; Claude propone una equivalencia y el humano la aprueba. Nunca se aplica sola.
