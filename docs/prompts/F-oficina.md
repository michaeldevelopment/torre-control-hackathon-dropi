# Prompt — Módulo F: Rescate en oficina

> Pega primero `docs/prompts/_comun.md` y luego esto. Rama: `modulo-f`. Archivo: `modulos/f-oficina.js` (`id: 'F'`, `modulo: 'oficina'`, prefijo `OFICINA_`).

**Problema:** cuando el pedido llega a una oficina o punto de la transportadora (`base_state = en_oficina`), el cliente tiene unos días para recogerlo. Si no lo recoge, vuelve como devolución: el pedido "llegó" y aun así se pierde la venta.

**Qué construir** (en la pestaña En oficina, dentro de `[data-modulo="F"]`):

1. **Plan de recordatorios por pedido** en oficina, con 3 momentos calculados desde `current.entered_at` y `cfg.custodia_oficina_dias`:
   - **Llegada:** apenas entra a oficina.
   - **Mitad:** a la mitad de la custodia.
   - **Último aviso:** 24 h antes de vencer.

   Muestra para cada pedido una línea de tiempo horizontal con los 3 momentos (hecho, pendiente o atrasado), los días restantes y el valor en juego.
2. **Mensajes para copiar** (patrón `.msgbox` + `button.copy`), uno por momento, con tono distinto: informativo, recordatorio, urgente.
   - Incluyen la transportadora, la guía, el valor a pagar si `payment_method` es contraentrega ("con recaudo") y qué llevar (cédula y número de guía).
   - Si no hay dirección de la oficina en los datos, el mensaje lo dice ("la oficina de <carrier> en <ciudad>") y no la inventa.
3. **Registro de envío.** Botón "Marcar como enviado" en cada momento. Con base de datos, guarda en `mod_oficina/<order_id>` `{llegada_at, mitad_at, ultimo_at}`. Sin base, en memoria.
4. **Marcas en vivo (`marcas()`):**
   - `OFICINA_RECORDATORIO_PENDIENTE` (severidad 2): ya pasó un momento y no hay registro de envío. Como `marcas()` es pura y no lee la base, calcúlala solo con los tiempos; el estado de "enviado" se refleja en la interfaz.
   - `OFICINA_ULTIMO_DIA` (severidad 3): le quedan menos de 24 h de custodia.
5. **Resumen** arriba: "N pedidos en oficina · $X en juego · M recordatorios atrasados".
6. **Resultados.** Cuenta en `mod_oficina` cuántos pedidos que estuvieron en oficina terminaron `entregado` y cuántos `devolucion` (usando la línea de tiempo de `ctx.pedidos`). Muestra la tasa de rescate, con el texto "pocos datos" si hay menos de 5 casos.

**Criterios de aceptación:**
- En el escenario, el pedido #93189336 (4 días en oficina) aparece con el último aviso urgente y el #93176452 (1 día) con el plan al día.
- `npm test` y `npm run test:modulos -- F` pasan.
- No escribe en la base de datos sin un clic del usuario.
