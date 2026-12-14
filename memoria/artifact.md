# Artifact

- URL: https://claude.ai/artifact/UApJ83sZ7X1n31D6GmRt8B · slug `dc05959e-a084-44ba-92a3-8a8978621bec`.
- Archivos: `index.html`, `engine.js`, `status-mapping.json`, `mock-escenario.json`, `modulos/*.js`.
- Capacidades: `mcp` (Dropi: list_statuses, list_orders, get_customer_fingerprint_profile), `db` (leer: view; escribir: admin), `user`.
- Colecciones: `orders`, `flags`, `baselines` (doc `indice`), `unmapped`, `mapping_overrides`, `config/main`, `runs/ultimo`, `runs/historial`, y `mod_auditor`, `mod_oficina`, `mod_eta`, `mod_reglas` para los módulos.
- Pestañas: Hoy · Novedades · En oficina · En ruta · Todos los pedidos · Reglas, más el detalle de cada pedido con su línea de tiempo.
- Si la base de datos no responde, la página cae a modo local con el escenario en memoria.
- Publicar: desde Claude Code con la herramienta Artifact (`action: publish`, `url` del artifact, `index.html` como `file_path` y los otros 7 archivos en `files`). Antes de publicar hay que leer la versión viva (`action: read`) o el servidor rechaza la publicación. Las capacidades se mantienen solas si no se mandan.
