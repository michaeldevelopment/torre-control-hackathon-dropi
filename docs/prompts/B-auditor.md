# Prompt — Módulo B: Auditor de novedades

> Pega primero `docs/prompts/_comun.md` y luego esto. Rama: `modulo-b`. Archivo: `modulos/b-auditor.js` (`id: 'B'`, `modulo: 'auditor'`, prefijo `AUDITOR_`).

**Problema:** el mensajero reporta novedades ("cliente ausente", "dirección errada", "cerrado") que a veces no ocurrieron. El vendedor no tiene cómo ver patrones ni pruebas para reclamarle a la transportadora.

**Qué construir** (en la pestaña Novedades, dentro de `[data-modulo="B"]`):

1. **Patrones por combinación.** Agrupa las novedades de `ctx.pedidos` (activas, más las que hay en la línea de tiempo de cualquier pedido, usando `engine.tramos`) por `carrier`, por `carrier + dest_city` y por `subtype` (cliente, direccion_zona, externo, incidencia, generica).
   - Para cada grupo calcula: número de novedades, tasa de novedad = pedidos del grupo con al menos una novedad ÷ pedidos del grupo, y peso del subtipo `cliente`.
   - Marca como **anómalo** el grupo con tasa ≥ 2× la tasa global **y** al menos 3 pedidos. Debajo de ese mínimo muestra "pocos datos".
2. **Tabla de patrones:** combinación, pedidos, novedades, tasa frente al promedio (barra), subtipo dominante y estado (anómalo / normal / pocos datos).
3. **Evidencia por pedido.** En cada novedad de tipo `cliente` (ausente, intento de entrega, cerrado o no hay quien reciba), un botón **"Verificar visita"** que despliega:
   - un mensaje para copiar y enviar al comprador por WhatsApp ("¿Te visitó hoy el mensajero de <carrier>?…")
   - el **reclamo listo para copiar** a la transportadora: guía, fecha y hora de la novedad (desde la línea de tiempo), estado reportado, historial de novedades del mismo comprador si existe, y la tasa de la combinación transportadora + ciudad frente al promedio
   - Con base de datos, guarda la respuesta del comprador ("sí me visitaron" / "no me visitaron" / "sin respuesta") en `mod_auditor/<order_id>`. Si responde "no me visitaron", el pedido gana la marca guardada `AUDITOR_VISITA_NEGADA` (severidad 3) con `ctx.escribeMarca`.
4. **Marcas en vivo (`marcas()`):** `AUDITOR_PATRON_SOSPECHOSO` (severidad 2) en cada novedad activa de subtipo `cliente` que pertenezca a una combinación anómala, con `detail: {combinacion, tasa, promedio}`.
5. **Resumen arriba de la sección**, en una línea: "N combinaciones anómalas · M novedades activas con patrón sospechoso · K visitas negadas".

**Criterios de aceptación:**
- Con el escenario simulado, la sección se dibuja sin errores. Si no hay combinaciones anómalas por falta de datos, lo dice con claridad y muestra igual la tabla de patrones.
- `npm test` y `npm run test:modulos -- B` pasan.
- No escribe en la base de datos sin un clic del usuario.
