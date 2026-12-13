# Escenario simulado

- 15 pedidos activos, uno por caso: novedad genérica de alto valor, novedad de cliente, zona sin cobertura, incidencia por vencer, causa externa, 2 en oficina (4 días y 1 día), en reparto, sin movimientos, estancado de alto valor, pre-despacho, entregado, devolución, en investigación y un estado inventado para probar `sin_clasificar`.
- 20 históricos entregados en las rutas de los activos, para calcular tiempos normales.
- Guion: paso 1 (3 cambios), paso 2 (2), paso 3 (3: oficina vencida, devolución, indemnización), paso 4 (sin cambios).
- Fechas relativas al 13-dic-2026. Generador: `data/gen_escenario.py`. Nombres, teléfonos y guías inventados.
- Estado inicial: 6 pedidos en riesgo por $1.299.200.
