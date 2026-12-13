/* Módulo I — Reglas de despacho aprendidas. Contrato: docs/CONTRATO_MODULOS.md
 * Lee el historial de pedidos cerrados, busca combinaciones de 1 o 2 atributos que terminan mal
 * (o bien) mucho más que el promedio y las aplica a los pedidos que aún no se entregan.
 * Todo se calcula en vivo; el módulo no escribe en la base de datos.
 */
(function () {
  'use strict';

  var MIN_SOPORTE = 5;      // pedidos cerrados mínimos por combinación
  var LIFT_RIESGO = 1.5;    // tasa ≥ 1,5 × promedio
  var LIFT_SEGURA = 0.5;    // tasa ≤ 0,5 × promedio
  var MIN_PRELIM = 2;       // por debajo de esto ni siquiera se muestra como preliminar
  var APLICA_A = ['pre_despacho', 'en_ruta'];

  // ------------------------------------------------------------------ atributos
  function banda(total) {
    if (total === null || total === undefined || total === '' || isNaN(Number(total))) return null;
    var t = Number(total);
    return t < 100000 ? 'b1' : t < 200000 ? 'b2' : 'b3';
  }
  var BANDAS = { b1: 'menos de $100.000', b2: '$100.000 a $199.999', b3: '$200.000 o más' };
  function estados(o) { return (o.timeline || []).map(function (e) { return e.base_state; }); }
  function pasoPor(o, estado) { return estados(o).indexOf(estado) >= 0; }

  // "oficina" solo se sabe cuando el pedido terminó: en un pedido activo queda como desconocido,
  // para que una regla con "pasó por oficina" no se aplique a pedidos que aún no llegan.
  var ATRIBUTOS = [
    { k: 'carrier', nombre: 'Transportadora', val: function (o) { return o.carrier || null; }, txt: function (v) { return v; } },
    { k: 'depto', nombre: 'Departamento', val: function (o) { return o.dest_department || null; }, txt: function (v) { return v; } },
    { k: 'ciudad', nombre: 'Ciudad', val: function (o) { return o.dest_city ? (o.dest_department || '') + '|' + o.dest_city : null; }, txt: function (v) { return v.split('|').slice(1).join('|'); } },
    { k: 'valor', nombre: 'Valor', val: function (o) { return banda(o.total); }, txt: function (v) { return BANDAS[v] || v; } },
    { k: 'pago', nombre: 'Pago', val: function (o) { return o.payment_method || null; }, txt: function (v) { return 'pago ' + String(v).toLowerCase(); } },
    { k: 'oficina', nombre: 'Pasó por oficina', val: function (o, cerrado) { return cerrado ? (pasoPor(o, 'en_oficina') ? 'si' : 'no') : null; }, txt: function (v) { return v === 'si' ? 'pasó por oficina' : 'sin paso por oficina'; } }
  ];
  var POR_K = {};
  ATRIBUTOS.forEach(function (a) { POR_K[a.k] = a; });
  // La ciudad ya implica el departamento: ese par no agrega nada.
  var PARES_INUTILES = { 'depto|ciudad': true };

  function atributosDe(o, cerrado) {
    var out = {};
    ATRIBUTOS.forEach(function (a) { var v = a.val(o, cerrado); if (v !== null && v !== undefined && v !== '') out[a.k] = String(v); });
    return out;
  }

  // ------------------------------------------------------------------ resultado
  function cerrado(o) {
    var c = o.current || {};
    return !!c.is_final || c.base_state === 'devolucion' || c.base_state === 'perdido';
  }
  // éxito = entregado sin novedad; fracaso = devolución, perdido o pasó por novedad antes de terminar.
  // Otros finales (anulado) no cuentan: no llegaron a probar la ruta.
  function resultado(o) {
    if (!cerrado(o)) return null;
    var b = o.current.base_state;
    var tuvoNovedad = pasoPor(o, 'novedad');
    if (b === 'entregado') return { fracaso: tuvoNovedad, tuvoNovedad: tuvoNovedad, final: b };
    if (b === 'devolucion' || b === 'perdido') return { fracaso: true, tuvoNovedad: tuvoNovedad, final: b };
    return null;
  }

  // ------------------------------------------------------------------ minería
  function claveDe(claves) { return claves.map(function (c) { return c.k + '=' + c.v; }).join('&'); }
  function combinaciones(attrs) {
    var ks = ATRIBUTOS.map(function (a) { return a.k; }).filter(function (k) { return attrs[k] !== undefined; });
    var out = [];
    ks.forEach(function (k, i) {
      out.push([{ k: k, v: attrs[k] }]);
      for (var j = i + 1; j < ks.length; j++) {
        if (PARES_INUTILES[k + '|' + ks[j]]) continue;
        out.push([{ k: k, v: attrs[k] }, { k: ks[j], v: attrs[ks[j]] }]);
      }
    });
    return out;
  }
  function textoClaves(claves) { return claves.map(function (c) { return POR_K[c.k].txt(c.v); }).join(' + '); }
  function pct(x) { return Math.round(x * 100) + ' %'; }
  function textoRegla(r, global) {
    return textoClaves(r.claves) + ': ' + r.fracasos + ' de ' + r.soporte + ' pedido' + (r.soporte === 1 ? '' : 's') +
      ' terminaron mal (' + pct(r.tasa) + ', el promedio es ' + pct(global) + ')';
  }

  function mina(lista) {
    var cerrados = [], anulados = 0, parciales = 0;
    (lista || []).forEach(function (o) {
      if (!o || !o.current) return;
      var r = resultado(o);
      if (!r) { if (cerrado(o)) anulados++; return; }
      if (o.timeline_partial) parciales++;
      cerrados.push({ id: String(o.order_id), r: r, attrs: atributosDe(o, true) });
    });
    var n = cerrados.length;
    var fr = cerrados.filter(function (c) { return c.r.fracaso; }).length;
    var global = n ? fr / n : null;
    var combos = {};
    cerrados.forEach(function (c) {
      combinaciones(c.attrs).forEach(function (claves) {
        var k = claveDe(claves);
        var x = combos[k] || (combos[k] = { clave: k, claves: claves, ids: [], soporte: 0, fracasos: 0, novedades: 0 });
        x.ids.push(c.id); x.soporte++;
        if (c.r.fracaso) x.fracasos++;
        if (c.r.tuvoNovedad) x.novedades++;
      });
    });
    var todas = Object.keys(combos).map(function (k) {
      var x = combos[k];
      x.tasa = x.fracasos / x.soporte;
      x.lift = global ? x.tasa / global : null;
      x.puntaje = global === null ? 0 : (x.tasa - global) * x.soporte;
      x.tipo = x.lift === null ? null : x.lift >= LIFT_RIESGO ? 'riesgo' : x.lift <= LIFT_SEGURA ? 'segura' : null;
      x.valida = x.soporte >= MIN_SOPORTE && x.tipo !== null;
      x.texto = global === null ? '' : textoRegla(x, global);
      return x;
    });
    // Si un par cubre exactamente los mismos pedidos que una regla más simple, se queda la simple.
    todas.sort(function (a, b) { return a.claves.length - b.claves.length || b.soporte - a.soporte; });
    var vistas = {};
    var unicas = todas.filter(function (x) {
      var firma = x.ids.slice().sort().join(',');
      if (vistas[firma]) return false;
      vistas[firma] = true; return true;
    });
    var validas = unicas.filter(function (x) { return x.valida; });
    var riesgo = validas.filter(function (x) { return x.tipo === 'riesgo'; }).sort(function (a, b) { return b.puntaje - a.puntaje; });
    var seguras = validas.filter(function (x) { return x.tipo === 'segura'; }).sort(function (a, b) { return a.puntaje - b.puntaje; });
    var preliminares = unicas.filter(function (x) {
      return !x.valida && x.soporte >= MIN_PRELIM && x.soporte < MIN_SOPORTE && x.tipo === 'riesgo';
    }).sort(function (a, b) { return b.soporte - a.soporte || b.puntaje - a.puntaje; }).slice(0, 5);
    var maxSoporte = unicas.reduce(function (m, x) { return Math.max(m, x.claves.length === 2 ? x.soporte : 0); }, 0);
    return { n: n, fracasos: fr, global: global, anulados: anulados, parciales: parciales, combos: combos,
      riesgo: riesgo, seguras: seguras, preliminares: preliminares, maxSoporte: maxSoporte };
  }

  function cumple(attrs, regla) {
    return regla.claves.every(function (c) { return attrs[c.k] === c.v; });
  }
  function activoAplicable(o) {
    return o && o.current && !o.historico && !o.current.is_final && APLICA_A.indexOf(o.current.base_state) >= 0;
  }
  // Para cada pedido activo, la regla de riesgo de mayor puntaje que cumple (si hay).
  function aplica(lista, m) {
    var out = [];
    if (!m.riesgo.length) return out;
    (lista || []).forEach(function (o) {
      if (!activoAplicable(o)) return;
      var attrs = atributosDe(o, false);
      var reglas = m.riesgo.filter(function (r) { return cumple(attrs, r); });
      if (reglas.length) out.push({ o: o, attrs: attrs, reglas: reglas, regla: reglas[0] });
    });
    return out;
  }

  // ------------------------------------------------------------------ marcas en vivo
  function marcas(entrada) {
    var lista = (entrada && entrada.lista) || [];
    var m = mina(lista);
    return aplica(lista, m).map(function (a) {
      return {
        order_id: a.o.order_id, flag: 'en_riesgo', reason_code: 'REGLA_RIESGO_HISTORICO', severity: 2,
        detail: { regla: a.regla.texto, tasa: Math.round(a.regla.tasa * 1000) / 1000, global: Math.round(m.global * 1000) / 1000, soporte: a.regla.soporte }
      };
    });
  }

  window.TorreModulos.registrar({
    id: 'I',
    modulo: 'reglas',
    version: '0.1.0',
    motivos: { REGLA_RIESGO_HISTORICO: 'Cumple una regla de riesgo de tu historial' },
    marcas: marcas,
    montar: function (seccion) {
      seccion.innerHTML = '<b>Reglas de despacho</b> — calculando…';
    },
    actualizar: function () {},
    _interno: { mina: mina, aplica: aplica, resultado: resultado, atributosDe: atributosDe }
  });
})();
