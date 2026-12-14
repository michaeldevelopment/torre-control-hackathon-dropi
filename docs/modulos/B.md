# Módulo B — Auditor de novedades

Archivo: `modulos/b-auditor.js` · `id: 'B'` · `modulo: 'auditor'` · colección `mod_auditor` · pestaña Novedades.

## Qué calcula
- **Novedad** = un tramo con estado base `novedad` en la línea de tiempo (`engine.tramos`), activo o pasado.
  Su subtipo es `cliente` si alguna entrada del tramo lo es; si no, el de su última entrada (el tramo en curso usa `current.subtype`).
- **Promedio de la cuenta** = pedidos con al menos una novedad ÷ todos los pedidos (activos + históricos).
- **Grupos:** transportadora, transportadora + ciudad y subtipo. Por grupo: pedidos, novedades, tasa
  (pedidos con novedad ÷ pedidos del grupo), subtipo dominante y peso del subtipo `cliente`.
- **Anómalo:** tasa ≥ 2× el promedio **y** al menos 3 pedidos. Con menos de 3: "pocos datos".
- Los subtipos se muestran como referencia (participación sobre todos los pedidos): su tasa nunca supera
  el promedio global, así que no se evalúan como anómalos.

## Marcas
| reason_code | Tipo | Regla | Severidad |
|---|---|---|---|
| `AUDITOR_PATRON_SOSPECHOSO` | en vivo (`marcas()`) | novedad activa de subtipo `cliente` en una transportadora o transportadora + ciudad anómala. `detail: {combinacion, tasa, promedio}` (prefiere la combinación más específica) | 2 |
| `AUDITOR_VISITA_NEGADA` | guardada (`ctx.escribeMarca`) | el usuario registra que el comprador respondió "no me visitaron". Se desactiva (`active: false`) si cambia la respuesta | 3 |

## Verificar visita
Pedidos activos cuya última novedad es de cliente (en curso o anterior). El panel trae:
1. Mensaje para el comprador (WhatsApp, para copiar; no se envía nada desde la torre).
2. Respuesta del comprador: sí / no / sin respuesta → `mod_auditor/<order_id>` `{order_id, respuesta, at, novedad_at, raw_status, carrier}`.
   Sin base de datos queda en memoria y no crea la marca guardada.
3. Reclamo para la transportadora: guía, fecha y estado de la novedad, respuesta del comprador si la negó,
   historial de novedades del mismo comprador (mismo teléfono, otras novedades del pedido) y tasa de
   transportadora + ciudad frente al promedio, o "pocos datos" con el número de pedidos.

El reclamo y el mensaje no llevan nombre, teléfono ni dirección del comprador. El teléfono solo se usa para cruzar el historial.

## Con el escenario simulado (35 pedidos, 5 con novedad, promedio 14 %)
- Domina: 2 de 4 pedidos (50 %, 3,5×) → anómalo. Ninguna de sus novedades es de cliente, así que no hay marca en vivo.
- El único caso de cliente es #93204655 (Interrapidisimo · Soledad, 1 pedido → pocos datos).
