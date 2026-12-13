/* Módulo F — Rescate en oficina (esqueleto). Contrato: CONTRATO_MODULOS.md */
(function () {
  'use strict';
  window.TorreModulos.registrar({
    id: 'F',
    modulo: 'f-oficina'.split('-')[1],
    version: '0.0.0',
    motivos: {},
    // marcas(entrada) -> [{order_id, flag, reason_code, severity, detail}] calculadas en vivo
    marcas: function () { return []; },
    montar: function (seccion, ctx) {
      seccion.innerHTML = '<b>Rescate en oficina</b> — módulo conectado, pendiente de construir.';
    },
    actualizar: function (seccion, ctx) {}
  });
})();
