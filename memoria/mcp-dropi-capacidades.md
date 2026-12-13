# Capacidades del MCP de Dropi

- Lectura: `list_orders`, `get_order`, `get_customer_fingerprint_profile`, `list_statuses`, `list_products`, `list_carriers`, `list_categories`, `list_departments`, `search_cities`, `quote_shipping`.
- Escritura: `create_order` (crea un despacho real). **No hay endpoint para modificar pedidos ni resolver novedades.**
- `list_orders`: máximo 90 días por llamada, 100 por página; `status` solo filtra estados genéricos.
- `get_order`: estado, cliente, ítems, total, método de pago, fechas y guía. **No trae historial de estados.**
- La huella llega como texto "clave: valor" por línea; escala 0-100; ambas en 0 = sin datos; "no se encontró" = sin registro.
- La integración oficial para la hackathon es con Claude.
