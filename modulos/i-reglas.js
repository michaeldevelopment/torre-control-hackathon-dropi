/* Módulo I — Reglas de despacho (esqueleto). Contrato: CONTRATO_MODULOS.md */
(function () {
  'use strict';
  window.TorreModulos.registrar({
    id: 'I',
    modulo: 'i-reglas'.split('-')[1],
    version: '0.0.0',
    motivos: {},
    // marcas(entrada) -> [{order_id, flag, reason_code, severity, detail}] calculadas en vivo
    marcas: function () { return []; },
    montar: function (seccion, ctx) {
      seccion.innerHTML = '<b>Reglas de despacho</b> — módulo conectado, pendiente de construir.';
    },
    actualizar: function (seccion, ctx) {}
  });
})();
