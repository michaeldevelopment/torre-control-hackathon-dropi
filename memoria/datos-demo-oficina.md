# Datos demo En oficina

- 4 pedidos ficticios en `en_oficina` + 3 registros `mod_oficina`, para que la pestaña "En oficina" tenga un caso
  de cada etapa en la demo. Están en `data/demo/`, aparte del escenario simulado, y no se cargan solos.
- Uno por caso, con sus horas en oficina: `93990003` (9 h, falta el aviso de llegada), `93990010` (70 h, toca el
  de mitad), `93990011` (79 h, al día) y `93990020` (140 h, custodia vencida y último aviso atrasado).
- Empezaron siendo 20 (2 a 140 h); se bajaron a 4 el 13-dic-2026 porque la pestaña quedaba ilegible. El pedido
  `93189336` del escenario simulado también está en oficina, así que la pestaña muestra 5.
- Fechas relativas: `python data/demo/gen_demo_oficina.py` las reancla a la hora de Bogotá (lista `HORAS`, en orden
  de id). Es idempotente y los JSON son su propia fuente de datos (solo mueve fechas), así que no se pueden borrar
  los archivos y regenerarlos.
- Se cargan y se borran con `ArtifactData action: batch`; `borrar_demo_oficina.json` trae las 7 ops de borrado.
  Las escrituras sobre documentos que ya existen necesitan `if_version`.
- Datos de comprador inventados (Marcela Ospina, Sebastián Arango, Carolina Mejía, Tatiana Bedoya),
  teléfonos 32xxxxxxxx y "Dirección simulada N". Todos con `demo_oficina: true`.
- Estados crudos: RECIBIDO PUNTO DE VENTA (Veloces), EN PUNTO DROOP (Coordinadora) y PARA RECLAMAR EN OFICINA
  (Interrapidisimo). El script valida el mapeo contra `status-mapping.json`.
