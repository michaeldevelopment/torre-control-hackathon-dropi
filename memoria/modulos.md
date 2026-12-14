# Módulos

| Módulo | Archivo | Pestaña | Prefijo | Qué hace |
|---|---|---|---|---|
| B | `modulos/b-auditor.js` | Novedades | AUDITOR_ | patrones anómalos por transportadora y ciudad, verificar visita, reclamo con evidencia |
| F | `modulos/f-oficina.js` | En oficina | OFICINA_ | cola de avisos: por pedido, solo el recordatorio que toca mandar (llegada, mitad o último), con mensaje personalizado; más la tasa de rescate. Ver [decision-cola-oficina](decision-cola-oficina.md) |
| H | `modulos/h-eta.js` | En ruta | ETA_ | fecha probable y "a más tardar", agrupación por día, aviso el día anterior |
| I | `modulos/i-reglas.js` | Reglas | REGLA_ | reglas con soporte ≥ 5 y lift ≥ 1,5, aplicadas a pedidos pendientes |

- Hoy los 4 están publicados como esqueletos conectados. Se construyen en paralelo (ver [repositorio](repositorio.md)).
- Contrato completo: `docs/CONTRATO_MODULOS.md`. Prompts: `docs/prompts/`.
