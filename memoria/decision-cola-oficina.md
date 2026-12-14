# La pestaña En oficina es una cola, no una lista

- La tabla del núcleo ya lista los pedidos en oficina. El módulo F no los repite: muestra **solo los que
  tienen un aviso por mandar**; los demás salen en una línea al pie.
- **Un solo mensaje por pedido**: el del momento más avanzado que siga pendiente. Antes se dibujaban los 3
  momentos con su mensaje completo: 60 bloques de texto y 120 botones en pantalla con 20 pedidos.
- El mensaje no se esconde detrás del botón de copiar: va en un `<details><summary>Mensaje</summary>` como
  en el módulo I, y la fila más urgente viene abierta.
- **Regla de "saltado"**: si ya salió un aviso posterior, los anteriores no quedan "atrasados" sino
  "saltados" — ese mensaje los reemplaza. Con los 20 pedidos demo que había al decidirlo bajaba los atrasados de 10 a 8
  y sacaba de la cola a un pedido que ya había recibido el de mitad. Solo afecta la vista: `marcas()` no recibe los envíos.
- Los mensajes van personalizados con el primer nombre del comprador (por `enmascara`) y el producto,
  además de la guía, el pago contraentrega y la fecha límite que ya traían.
- Columnas: Custodia · Pedido (#id, transportadora, guía, estado original) · Comprador · Plan de avisos
  (tres fichas de color con la fecha en el `title`) · Qué toca ahora · Valor.
