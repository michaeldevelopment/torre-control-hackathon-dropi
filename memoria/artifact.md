# Artifact

- URL: https://claude.ai/artifact/UApJ83sZ7X1n31D6GmRt8B · slug `dc05959e-a084-44ba-92a3-8a8978621bec`.
- Archivos: `index.html`, `engine.js`, `status-mapping.json`, `mock-escenario.json`, `modulos/*.js`.
- Capacidades: `mcp` (Dropi: list_statuses, list_orders, get_customer_fingerprint_profile), `db` (leer: view; escribir: admin), `user`.
- Colecciones: `orders`, `flags`, `baselines` (doc `indice`), `unmapped`, `mapping_overrides`, `config/main`, `runs/ultimo`, `runs/historial`, y `mod_auditor`, `mod_oficina`, `mod_eta`, `mod_reglas` para los módulos.
- Pestañas: Hoy · Novedades · En oficina · En ruta · Todos los pedidos · Reglas, más el detalle de cada pedido con su línea de tiempo.
- Si la base de datos no responde, la página cae a modo local con el escenario en memoria.
- Publicar se hace desde claude.ai con las herramientas de artifacts, no desde Claude Code.
