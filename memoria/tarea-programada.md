# Tarea programada

- Nombre: "Torre de control Dropi: sincronización" (id `trig_014hSV2Hw2Dvr836sVCXsdKd`).
- Horario: 7:41 a. m. y 7:41 p. m., hora Colombia (cada 12 h). Primero era cada 2 h; Michael lo cambió.
- Modo simulado: aplica el siguiente paso del guion. Modo real: `list_orders` de 89 días y agrega los cambios.
- Solo registra hechos (línea de tiempo, pedidos nuevos, estados desconocidos con sugerencia, `runs`). No recalcula marcas.
- **Riesgo:** se creó sin el conector de artifacts en su lista. Si no encuentra `db_write`, falla. Respaldo: botón "Sincronizar ahora".
