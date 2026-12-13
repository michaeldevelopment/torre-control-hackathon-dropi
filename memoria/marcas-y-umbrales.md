# Marcas y umbrales del núcleo

| reason_code | Regla | Severidad |
|---|---|---|
| TIEMPO_SOBRE_P90 | horas en el estado > p90 de su ruta (respaldo: transportadora+depto → transportadora → global → defecto) | 2 |
| ESTADO_SIN_MOVIMIENTO | SIN MOVIMIENTOS, STAND BY o REZAGO | 2 |
| NOVEDAD_SIN_GESTION | más de 12 h en novedad | 3 |
| PLAZO_NOVEDAD_POR_VENCER | quedan ≤ 24 h del plazo de novedad | 3 |
| OFICINA_POR_VENCER | quedan ≤ 2 días de custodia | 3 |
| ESTANCADO_ALTO_VALOR | estancado y valor ≥ percentil 75 de los activos | 2 |
| RECLAMO_POSIBLE | perdido y no final | 2 |
| SIN_CLASIFICAR | estado sin equivalencia por más de 24 h | 1 |

- **Supuestos, sin confirmar con Dropi:** plazo de novedad = 120 h (5 días) y custodia en oficina = 5 días. Están en `config/main` y la página lo avisa.
- Mínimo de 5 muestras para usar un tiempo normal de un nivel.
