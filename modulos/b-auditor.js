/* Módulo B — Auditor de novedades. Contrato: docs/CONTRATO_MODULOS.md
 * Patrones de novedad por transportadora, transportadora + ciudad y subtipo; evidencia para
 * verificar la visita con el comprador y reclamo listo para copiar a la transportadora.
 */
(function () {
  'use strict';

  var MIN_PEDIDOS = 3;      // mínimo de pedidos por grupo para evaluar si es anómalo
  var FACTOR = 2;           // tasa del grupo ≥ FACTOR × tasa global

  function txt(v) { return v == null ? '' : String(v); }
  function clave(s) { return txt(s).trim().toLowerCase(); }

  // Novedades de un pedido: un tramo con estado base "novedad" es una novedad.
  // El subtipo del tramo es "cliente" si alguna entrada del tramo lo es (es lo que audita
  // este módulo); si no, el de su última entrada. El tramo en curso usa el subtipo actual.
  function novedadesDe(o, engine) {
    var tl = o.timeline || [];
    var tr = engine.tramos(tl);
    var out = [];
    tr.forEach(function (t, i) {
      if (t.base_state !== 'novedad') return;
      var ini = Date.parse(t.inicio), fin = t.fin ? Date.parse(t.fin) : Infinity;
      var entradas = tl.filter(function (e) {
        var a = Date.parse(e.at);
        return e.base_state === 'novedad' && a >= ini && a < fin;
      });
      if (!entradas.length) entradas = [t.ultimo];
      var enCurso = i === tr.length - 1 && o.current && o.current.base_state === 'novedad';
      var cli = entradas.filter(function (e) { return e.subtype === 'cliente'; });
      var sub = cli.length ? 'cliente' : (enCurso && o.current.subtype) || t.ultimo.subtype || 'generica';
      var ref = cli.length ? cli[cli.length - 1] : entradas[0];
      out.push({ inicio: t.inicio, at: ref.at, raw_status: ref.raw_status, subtype: sub, activa: enCurso });
    });
    return out;
  }

  // Agrupa y calcula tasas. Sin red, sin base de datos, sin DOM: la usan marcas() y la vista.
  function analiza(lista, engine) {
    var pedidos = (lista || []).map(function (o) { return { o: o, nov: novedadesDe(o, engine) }; });
    var total = pedidos.length;
    var conNov = pedidos.filter(function (p) { return p.nov.length; }).length;
    var global = total ? conNov / total : 0;
    var grupos = {};
    function g(dim, k, etiqueta) {
      var id = dim + '|' + k;
      return grupos[id] || (grupos[id] = { id: id, dim: dim, etiqueta: etiqueta, pedidos: 0, conNov: 0, novedades: 0, subtipos: {} });
    }
    pedidos.forEach(function (p) {
      var o = p.o;
      var car = txt(o.carrier) || 'Sin transportadora';
      var ciu = txt(o.dest_city) || 'Sin ciudad';
      [g('carrier', clave(car), car), g('ruta', clave(car) + '|' + clave(ciu), car + ' · ' + ciu)].forEach(function (gr) {
        gr.pedidos++;
        if (p.nov.length) gr.conNov++;
        p.nov.forEach(function (n) { gr.novedades++; gr.subtipos[n.subtype] = (gr.subtipos[n.subtype] || 0) + 1; });
      });
      var vistos = {};
      p.nov.forEach(function (n) {
        var gs = g('subtipo', n.subtype, n.subtype);
        gs.novedades++;
        gs.subtipos[n.subtype] = (gs.subtipos[n.subtype] || 0) + 1;
        if (!vistos[n.subtype]) { vistos[n.subtype] = true; gs.conNov++; }
      });
    });
    var lst = Object.keys(grupos).map(function (k) {
      var gr = grupos[k];
      if (gr.dim === 'subtipo') gr.pedidos = total;   // participación del subtipo sobre todos los pedidos
      gr.tasa = gr.pedidos ? gr.conNov / gr.pedidos : 0;
      gr.pesoCliente = gr.novedades ? (gr.subtipos.cliente || 0) / gr.novedades : 0;
      var dom = null;
      Object.keys(gr.subtipos).forEach(function (s) { if (!dom || gr.subtipos[s] > gr.subtipos[dom]) dom = s; });
      gr.dominante = dom;
      if (gr.dim === 'subtipo') gr.estado = 'referencia';
      else if (gr.pedidos < MIN_PEDIDOS) gr.estado = 'pocos';
      else gr.estado = global > 0 && gr.tasa >= FACTOR * global ? 'anomalo' : 'normal';
      return gr;
    });
    var porId = {};
    lst.forEach(function (gr) { porId[gr.id] = gr; });
    return { pedidos: pedidos, total: total, conNov: conNov, global: global, grupos: lst, porId: porId };
  }

  function grupoRuta(a, o) { return a.porId['ruta|' + clave(txt(o.carrier) || 'Sin transportadora') + '|' + clave(txt(o.dest_city) || 'Sin ciudad')]; }
  function grupoCarrier(a, o) { return a.porId['carrier|' + clave(txt(o.carrier) || 'Sin transportadora')]; }
  // Grupo anómalo más específico al que pertenece el pedido (transportadora + ciudad primero).
  function anomaloDe(a, o) {
    var r = grupoRuta(a, o), c = grupoCarrier(a, o);
    if (r && r.estado === 'anomalo') return r;
    if (c && c.estado === 'anomalo') return c;
    return null;
  }
  function r3(x) { return Math.round(x * 1000) / 1000; }

  function marcas(entrada) {
    var a = analiza(entrada.lista, entrada.engine);
    var out = [];
    a.pedidos.forEach(function (p) {
      var o = p.o;
      if (o.historico || !o.current || o.current.base_state !== 'novedad' || o.current.subtype !== 'cliente') return;
      var gr = anomaloDe(a, o);
      if (!gr) return;
      out.push({ order_id: o.order_id, flag: 'en_riesgo', reason_code: 'AUDITOR_PATRON_SOSPECHOSO', severity: 2,
        detail: { combinacion: gr.etiqueta, tasa: r3(gr.tasa), promedio: r3(a.global) } });
    });
    return out;
  }

  window.TorreModulos.registrar({
    id: 'B',
    modulo: 'auditor',
    version: '0.1.0',
    motivos: {
      AUDITOR_PATRON_SOSPECHOSO: 'Patrón de novedad sospechoso',
      AUDITOR_VISITA_NEGADA: 'Comprador niega la visita'
    },
    marcas: marcas,
    _analiza: analiza,   // expuesto para verificar las cifras desde pruebas
    montar: function (seccion) {
      seccion.innerHTML = '<b>Auditor de novedades</b> — calculando patrones.';
    },
    actualizar: function () {}
  });
})();
